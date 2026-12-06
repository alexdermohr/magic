//! Opt-in worker-loss recovery. The host and relay remain alive.
//! Commit-barrier ownership is exclusive to this consumer, not interactive rewind.
use super::*;
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
#[cfg(unix)]
use std::os::unix::fs::{OpenOptionsExt, PermissionsExt};

const MAX_LOG_BYTES: u64 = 64 * 1024 * 1024;
const MAX_ENTRIES: usize = 50_000;
// One dedicated private directory per single-game node; do not silently
// erase retained failed-game evidence or let it grow without bound.
const MAX_JOURNALS_PER_NODE: usize = 4;
const DECISION_TIMEOUT: Duration = Duration::from_secs(30);
fn restore_budget(sequence: u64) -> Duration {
    // Budget the full deterministic replay, not one ordinary engine RPC.
    // 60s cold-start margin + 100ms per consumed decision; bound to 2–10min.
    Duration::from_millis((60_000u64.saturating_add(sequence.saturating_mul(100))).clamp(120_000, 600_000))
}

#[derive(Debug)]
pub(super) enum RecoveryError {
    Storage(String),
    Invalid(String),
}

impl From<String> for RecoveryError {
    fn from(error: String) -> Self { Self::Invalid(error) }
}
impl From<&str> for RecoveryError {
    fn from(error: &str) -> Self { Self::Invalid(error.into()) }
}
impl From<RecoveryError> for String {
    fn from(error: RecoveryError) -> Self {
        match error { RecoveryError::Storage(message) | RecoveryError::Invalid(message) => message }
    }
}

fn decode(raw: &str) -> Result<Value, String> {
    serde_json::from_str(raw).map_err(|_| "invalid recovery JSON".to_string())
}

#[derive(Debug, Clone, PartialEq)]
struct History {
    start: String,
    entries: Vec<Value>,
    boundary: Option<Value>,
}

impl History {
    #[cfg(test)]
    fn journal(&self, count: usize) -> Value {
        json!({"version": 2, "startRequest": self.start, "entries": &self.entries[..count]})
    }

    fn sequence(&self) -> u64 {
        self.entries.len() as u64
    }

    fn validate_entry(entry: &Value, sequence: u64) -> Result<(), String> {
        if entry["sequence"].as_u64() != Some(sequence + 1)
            || !entry["prompt"].is_object()
            || !entry["action"].is_object()
            || !entry["verification"].is_object()
        {
            return Err("invalid recovery journal entry".into());
        }
        let seat = entry["playerIndex"].as_u64().ok_or("missing journal seat")?;
        if entry["prompt"]["decidingPlayerId"].as_str() != Some(format!("player-{seat}").as_str()) {
            return Err("journal deciding seat mismatch".into());
        }
        Ok(())
    }

    fn append_entry(&mut self, entry: Value) -> Result<(), String> {
        if self.entries.len() >= MAX_ENTRIES {
            return Err("oversized recovery journal".into());
        }
        Self::validate_entry(&entry, self.sequence())?;
        self.entries.push(entry);
        Ok(())
    }

    fn validate_boundary(boundary: &Value, sequence: u64, old: Option<&Value>) -> Result<(), String> {
        if boundary["version"].as_u64() != Some(1)
            || boundary["nextSequence"].as_u64() != Some(sequence + 1)
            || !boundary["prompt"].is_object()
            || !boundary["verification"].is_object()
            || boundary["identity"].as_str().is_none_or(str::is_empty)
            || boundary.get("journal").is_some()
        {
            return Err("invalid recovery boundary".into());
        }
        if let Some(old) = old {
            if old["identity"] != boundary["identity"] {
                return Err("recovery engine identity changed".into());
            }
        }
        Ok(())
    }

    fn set_boundary(&mut self, boundary: Value) -> Result<(), String> {
        Self::validate_boundary(&boundary, self.sequence(), self.boundary.as_ref())?;
        self.boundary = Some(boundary);
        Ok(())
    }

    fn snapshot_payload_and_tail(&self) -> Result<(String, &[Value]), String> {
        let boundary = self.boundary.as_ref().ok_or("no verified recovery boundary")?;
        let count = boundary["nextSequence"].as_u64()
            .and_then(|next| next.checked_sub(1))
            .and_then(|count| usize::try_from(count).ok())
            .filter(|&count| count <= self.entries.len())
            .ok_or("invalid recovery boundary cursor")?;
        // Serialize borrowed entries directly; do not clone the full Value tree.
        #[derive(serde::Serialize)]
        #[serde(rename_all = "camelCase")]
        struct Journal<'a> {
            version: u8,
            start_request: &'a str,
            entries: &'a [Value],
        }
        #[derive(serde::Serialize)]
        struct Snapshot<'a> {
            #[serde(flatten)]
            boundary: &'a Value,
            journal: Journal<'a>,
        }
        let payload = serde_json::to_string(&Snapshot {
            boundary,
            journal: Journal { version: 2, start_request: &self.start, entries: &self.entries[..count] },
        }).map_err(|_| "cannot encode recovery snapshot")?;
        Ok((payload, &self.entries[count..]))
    }

    #[cfg(test)]
    fn snapshot_and_tail(&self) -> Result<(Value, &[Value]), String> {
        let (payload, tail) = self.snapshot_payload_and_tail()?;
        Ok((decode(&payload)?, tail))
    }
}

struct Store {
    path: PathBuf,
    file: File,
    committed_len: u64,
    history: History,
}

impl Store {
    #[cfg(unix)]
    fn create(root: &Path, start: String) -> Result<Self, String> {
        let meta = fs::symlink_metadata(root).map_err(|_| "recovery directory is unavailable")?;
        if !root.is_absolute() || !meta.is_dir() || meta.permissions().mode() & 0o077 != 0 {
            return Err("recovery directory must be absolute, private and not a symlink".into());
        }
        let mut count = 0;
        for entry in fs::read_dir(root).map_err(|error| format!("cannot inspect recovery directory: {error}"))? {
            let path = entry.map_err(|error| format!("cannot inspect recovery entry: {error}"))?.path();
            if path.extension().is_some_and(|ext| ext == "journal") {
                count += 1;
                if count >= MAX_JOURNALS_PER_NODE {
                    return Err("retained recovery journal capacity exhausted".into());
                }
            }
        }
        let path = root.join(format!("{}.journal", uuid::Uuid::new_v4()));
        let file = OpenOptions::new().read(true).write(true).create_new(true).mode(0o600)
            .open(&path).map_err(|error| format!("cannot create private recovery log: {error}"))?;
        let mut store = Self {
            path, file, committed_len: 0,
            history: History { start, entries: Vec::new(), boundary: None },
        };
        let result = store.append(&json!({"kind": "start", "startRequest": store.history.start}))
            .map_err(String::from).and_then(|_| store.sync_directory());
        if let Err(error) = result {
            let _ = store.invalidate();
            return Err(error);
        }
        Ok(store)
    }

    #[cfg(not(unix))]
    fn create(_root: &Path, _start: String) -> Result<Self, String> {
        Err("private durable hosted recovery is currently supported on Unix only".into())
    }

    fn sync_directory(&self) -> Result<(), String> {
        File::open(self.path.parent().ok_or("recovery log has no directory")?)
            .and_then(|dir| dir.sync_all())
            .map_err(|error| format!("cannot sync recovery directory: {error}"))
    }

    fn append(&mut self, value: &Value) -> Result<(), RecoveryError> {
        let mut bytes = serde_json::to_vec(value).map_err(|_| "cannot encode recovery record")?;
        bytes.push(b'\n');
        let next = self.committed_len.checked_add(bytes.len() as u64)
            .filter(|&size| size <= MAX_LOG_BYTES)
            .ok_or_else(|| RecoveryError::Storage("recovery log capacity exhausted".into()))?;
        let result = self.file.seek(SeekFrom::Start(self.committed_len))
            .and_then(|_| self.file.write_all(&bytes))
            .and_then(|_| self.file.sync_all());
        if let Err(error) = result {
            // Never acknowledge an incomplete record. Preserve the earlier prefix.
            let _ = self.file.set_len(self.committed_len).and_then(|_| self.file.sync_all());
            return Err(RecoveryError::Storage(format!("durable recovery commit failed: {error}")));
        }
        self.committed_len = next;
        Ok(())
    }

    fn commit_entry(&mut self, entry: Value) -> Result<(), RecoveryError> {
        if self.history.entries.len() >= MAX_ENTRIES {
            return Err(RecoveryError::Storage("recovery decision capacity exhausted".into()));
        }
        // Validate before writing. If the write fails, roll back only the
        // in-memory cursor; the old committed prefix remains authoritative.
        self.history.append_entry(entry.clone())?;
        if let Err(error) = self.append(&json!({"kind":"decision", "entry":entry})) {
            self.history.entries.pop();
            return Err(error);
        }
        Ok(())
    }

    fn commit_boundary(&mut self, boundary: Value) -> Result<(), RecoveryError> {
        let old = self.history.boundary.clone();
        self.history.set_boundary(boundary.clone())?;
        if let Err(error) = self.append(&json!({"kind":"boundary", "boundary":boundary})) {
            self.history.boundary = old;
            return Err(error);
        }
        Ok(())
    }

    fn readback(&mut self) -> Result<(), String> {
        // Stream against the live history; do not allocate another complete journal.
        let (start, boundary, sequence) = Self::scan(&mut self.file, self.committed_len, Some(&self.history), |_| Ok(()))?;
        if start != self.history.start || boundary != self.history.boundary || sequence != self.history.entries.len() {
            return Err("recovery log differs from committed history".into());
        }
        Ok(())
    }

    // The same bounded parser validates live readback and reconstruction without
    // the original host heap. The caller still owns room authority and writer exclusion.
    fn scan(
        file: &mut File,
        len: u64,
        expected: Option<&History>,
        mut on_entry: impl FnMut(Value) -> Result<(), String>,
    ) -> Result<(String, Option<Value>, usize), String> {
        if len == 0 || len > MAX_LOG_BYTES || file.metadata().map_err(|_| "cannot stat recovery log")?.len() != len {
            return Err("invalid recovery log length".into());
        }
        file.seek(SeekFrom::Start(0)).map_err(|_| "cannot seek recovery log")?;
        let mut reader = BufReader::new(Read::by_ref(file).take(len + 1));
        let mut raw = Vec::new();
        let mut consumed = 0u64;
        let mut sequence = 0usize;
        let mut start = None;
        let mut boundary: Option<Value> = None;
        loop {
            raw.clear();
            let bytes = reader.read_until(b'\n', &mut raw).map_err(|_| "cannot read recovery log")?;
            if bytes == 0 { break; }
            consumed += bytes as u64;
            if consumed > len || !raw.ends_with(b"\n") {
                return Err("incomplete recovery log".into());
            }
            let mut record: Value = serde_json::from_slice(&raw).map_err(|_| "invalid recovery record")?;
            if start.is_none() {
                let manifest = record["startRequest"].as_str().ok_or("missing recovery manifest")?;
                if record["kind"] != "start" || !decode(manifest)?.is_object()
                    || expected.is_some_and(|history| manifest != history.start)
                {
                    return Err("recovery manifest mismatch".into());
                }
                start = Some(manifest.to_owned());
                continue;
            }
            match record["kind"].as_str() {
                Some("decision") => {
                    let entry = record["entry"].take();
                    History::validate_entry(&entry, sequence as u64)?;
                    if sequence >= MAX_ENTRIES || boundary.is_none()
                        || expected.is_some_and(|history| history.entries.get(sequence) != Some(&entry))
                    {
                        return Err("invalid recovery decision prefix".into());
                    }
                    on_entry(entry)?;
                    sequence += 1;
                }
                Some("boundary") => {
                    let next = record["boundary"].take();
                    History::validate_boundary(&next, sequence as u64, boundary.as_ref())?;
                    boundary = Some(next);
                }
                _ => return Err("unknown recovery record".into()),
            }
        }
        if consumed != len {
            return Err("recovery log length changed".into());
        }
        Ok((start.ok_or("missing recovery manifest")?, boundary, sequence))
    }

    #[cfg(all(test, unix))]
    fn reopen_for_test(path: &Path) -> Result<Self, String> {
        // Explicit file only. Never discover or automatically resume a legacy
        // journal: this is not a persisted room authority or writer lease.
        let meta = fs::symlink_metadata(path).map_err(|_| "recovery log unavailable")?;
        if !path.is_absolute() || !meta.is_file() || meta.permissions().mode() & 0o077 != 0 {
            return Err("recovery log must be a private regular file".into());
        }
        let mut file = OpenOptions::new().read(true).write(true).open(path)
            .map_err(|_| "cannot open recovery log")?;
        let mut entries = Vec::new();
        let (start, boundary, _) = Self::scan(&mut file, meta.len(), None, |entry| {
            entries.push(entry);
            Ok(())
        })?;
        if boundary.is_none() {
            return Err("no verified recovery boundary".into());
        }
        Ok(Self {
            path: path.to_owned(), file, committed_len: meta.len(),
            history: History { start, entries, boundary },
        })
    }

    fn invalidate(&mut self) -> Result<(), String> {
        // This live-host pilot never discovers or resumes files on node restart.
        // Remove the private log on a deliberate leave or completed game.
        fs::remove_file(&self.path).map_err(|error| format!("cannot remove recovery log: {error}"))?;
        self.sync_directory()
    }
}

pub(super) struct HostedRecovery {
    store: Store,
    last_recovery: Option<u64>,
    finished: bool,
}

impl HostedRecovery {
    pub(super) fn root() -> Option<PathBuf> {
        env_path("SELF_HOSTED_NODE_FORGE_RECOVERY_DIR")
    }

    pub(super) fn start_or_continue(
        root: &Path, engine: &ForgeEngine, session: &str, request: &Value,
    ) -> Result<Option<Self>, String> {
        match Self::start(root, engine, session, request) {
            Ok(active) => Ok(Some(active)),
            Err(RecoveryError::Storage(reason)) => {
                Self::release_live_barrier(engine, session, &reason)?;
                Ok(None)
            }
            Err(error) => Err(error.into()),
        }
    }

    fn start(
        root: &Path, engine: &ForgeEngine, session: &str, request: &Value,
    ) -> Result<Self, RecoveryError> {
        let manifest = decode(&engine.recovery_read(session)?)?;
        let start = manifest["startRequest"].as_str().ok_or("missing recovery start request")?;
        if manifest["version"] != 2 || manifest["commitBarrier"] != true
            || manifest["nextSequence"] != 1
            || manifest.get("unavailableReason").is_some()
            || manifest["entries"].as_array().is_none_or(|entries| !entries.is_empty())
            || decode(start)? != *request || request["gameId"].as_str() != Some(session)
        {
            return Err("invalid hosted recovery start manifest".into());
        }
        let store = Store::create(root, start.to_owned()).map_err(RecoveryError::Storage)?;
        let mut recovery = Self { store, last_recovery: None, finished: false };
        engine.recovery_ack(session, 0)?;
        if let Err(error) = recovery.capture_boundary(engine, session) {
            if matches!(error, RecoveryError::Storage(_)) {
                if let Err(cleanup) = recovery.store.invalidate() {
                    warn!(session, %cleanup, "initial hosted recovery journal cleanup failed");
                }
            }
            return Err(error);
        }
        Ok(recovery)
    }

    pub(super) fn finished(&self) -> bool {
        self.finished
    }

    fn capture_boundary(&mut self, engine: &ForgeEngine, session: &str) -> Result<(), RecoveryError> {
        if engine.is_game_over(session)? {
            self.finished = true;
            return Ok(());
        }
        // Capture on the game thread, after the action (including directives
        // that do not advance promptId). Only the compact witness crosses the
        // bridge; Store validates the sequence against its committed history.
        let raw = match engine.recovery_boundary(session) {
            Ok(raw) => raw,
            Err(error) => {
                if engine.transport_failed() {
                    return Err(error.into());
                }
                // Forge may have ended the rules game but not yet published
                // its final views. The boundary RPC refuses this transition.
                // Only wait on the known live-threaded-session rejection;
                // unrelated errors still fail promptly.
                let terminal_transition = error.contains("replay snapshots require a live threaded journal session");
                let deadline = Instant::now() + DECISION_TIMEOUT;
                loop {
                    if engine.is_game_over(session)? {
                        self.finished = true;
                        return Ok(());
                    }
                    if !terminal_transition || Instant::now() >= deadline {
                        return Err(error.into());
                    }
                    std::thread::sleep(Duration::from_millis(10));
                }
            }
        };
        if self.finished {
            return Err("terminal replay did not reach game over".into());
        }
        self.store.commit_boundary(decode(&raw)?)
    }

    fn next_entry(
        engine: &ForgeEngine, session: &str, sequence: u64, action: &Value,
    ) -> Result<Value, String> {
        let deadline = Instant::now() + DECISION_TIMEOUT;
        loop {
            let raw = engine.recovery_read(session)?;
            if !raw.is_empty() {
                let batch = decode(&raw)?;
                let entries = batch["entries"].as_array().ok_or("invalid journal batch")?;
                if batch["version"] != 2 || batch["commitBarrier"] != true
                    || batch.get("unavailableReason").is_some()
                    || batch.get("startRequest").is_some()
                    || entries.len() != 1
                    || batch["nextSequence"].as_u64() != Some(sequence + 1)
                    || entries[0]["sequence"].as_u64() != Some(sequence)
                    || entries[0]["action"] != *action
                {
                    return Err("journal consumption mismatch".into());
                }
                return Ok(entries[0].clone());
            }
            if engine.is_game_over(session)? || Instant::now() >= deadline {
                return Err("submitted action was not journaled".into());
            }
            std::thread::sleep(Duration::from_millis(10));
        }
    }

    pub(super) fn submit(
        &mut self, engine: &ForgeEngine, session: &str, action_json: &str,
    ) -> Result<(), RecoveryError> {
        if self.finished {
            return Err("recovery session has already ended".into());
        }
        let action = decode(action_json)?;
        let sequence = self.store.history.sequence() + 1;
        engine.submit_action(session, action_json)?;
        let entry = Self::next_entry(engine, session, sequence, &action)?;
        self.store.commit_entry(entry)?;
        // Do not move this ACK before the durable commit.
        engine.recovery_ack(session, sequence)?;
        self.capture_boundary(engine, session)
    }

    // The host removes this recovery object before entering this operation.
    // In particular, a transport error during abandonment must never replay
    // the now uncertain (possibly consumed) input from an older checkpoint.
    pub(super) fn abandon(
        mut self, engine: &ForgeEngine, session: &str, reason: &str,
    ) -> Result<(), String> {
        Self::release_live_barrier(engine, session, reason)?;
        // This is no longer a valid recovery prefix. Do not retain it as
        // a candidate for resumption. Cleanup error cannot abort live play.
        if let Err(error) = self.store.invalidate() {
            warn!(session, %error, "abandoned hosted recovery journal cleanup failed");
        }
        Ok(())
    }

    fn release_live_barrier(engine: &ForgeEngine, session: &str, reason: &str) -> Result<(), String> {
        warn!(session, reason, "hosted Forge recovery unavailable; continuing live game without recovery");
        if let Err(error) = engine.recovery_abandon(session) {
            if engine.transport_failed() || !engine.is_game_over(session)? {
                return Err(error);
            }
        }
        Ok(())
    }

    pub(super) fn restore_with(
        &mut self, engine: &ForgeEngine, session: &str, cancel: &Arc<AtomicBool>,
        spawn: impl FnOnce() -> Result<ForgeEngine, String>,
    ) -> Result<(), String> {
        if !engine.transport_failed() || cancel.load(std::sync::atomic::Ordering::Relaxed) {
            return Err("worker recovery is not eligible".into());
        }
        let sequence = self.store.history.sequence();
        if self.last_recovery == Some(sequence) {
            return Err("worker failed again without committed progress".into());
        }
        self.last_recovery = Some(sequence);
        self.store.readback()?;
        let replacement = spawn()?;
        self.restore_into(&replacement, session, cancel)?;
        engine.promote_recovery(&replacement)?;
        info!(session, sequence, "hosted Forge worker recovered from durable journal");
        Ok(())
    }

    fn restore_into(
        &mut self, replacement: &ForgeEngine, session: &str, cancel: &Arc<AtomicBool>,
    ) -> Result<(), String> {
        if cancel.load(std::sync::atomic::Ordering::Relaxed) {
            return Err("worker recovery cancelled".into());
        }
        let sequence = self.store.history.sequence();
        let (snapshot, tail) = self.store.history.snapshot_payload_and_tail()?;
        let tail = tail.to_vec();
        replacement.recovery_limits(Some(Instant::now() + restore_budget(sequence)), cancel);
        let restored = replacement.recovery_restore_payload(&snapshot);
        drop(snapshot);
        if restored? != session {
            return Err("restored worker changed game identity".into());
        }
        // Only committed tail entries are replayed. A timed-out submit is
        // never blindly retried, and each actual consumption must match.
        for entry in &tail {
            let sequence = entry["sequence"].as_u64().ok_or("invalid committed sequence")?;
            let action = &entry["action"];
            replacement.submit_action(session, &action.to_string())?;
            if Self::next_entry(replacement, session, sequence, action)? != *entry {
                return Err("committed recovery tail diverged".into());
            }
            replacement.recovery_ack(session, sequence)?;
        }
        if !tail.is_empty() {
            self.capture_boundary(replacement, session)?;
        }
        if self.finished {
            // Terminal input fencing must not prohibit restoring an outcome
            // that has not yet been handed off by the host.
            if !replacement.is_game_over(session)? {
                return Err("terminal replay did not reach game over".into());
            }
        } else {
            let prompt = replacement.get_prompt(session, 0)?.ok_or("restored worker has no prompt")?;
            serde_json::from_str::<AgentPrompt>(&prompt).map_err(|_| "invalid restored prompt")?;
            serde_json::from_str::<GameViewDto>(&replacement.get_snapshot(session, None)?)
                .map_err(|_| "invalid restored observer state")?;
        }
        if cancel.load(std::sync::atomic::Ordering::Relaxed) {
            return Err("worker recovery cancelled".into());
        }
        replacement.recovery_limits(None, cancel);
        Ok(())
    }

    pub(super) fn invalidate(&mut self) -> Result<(), String> {
        self.finished = true;
        self.store.invalidate()
    }
}

#[cfg(all(test, unix))]
mod tests {
    use super::*;
    use std::os::unix::fs::DirBuilderExt;

    struct TestDir(PathBuf);
    impl TestDir {
        fn new() -> Self {
            let path = env::temp_dir().join(format!("hosted-recovery-test-{}", uuid::Uuid::new_v4()));
            fs::DirBuilder::new().mode(0o700).create(&path).unwrap();
            Self(path)
        }
    }
    impl Drop for TestDir {
        fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); }
    }

    fn entry(sequence: u64) -> Value {
        json!({"sequence":sequence, "playerIndex":0,
            "prompt":{"decidingPlayerId":"player-0","promptId":1},
            "action":{"type":"test"}, "verification":{"state":"test","rng":0}})
    }
    fn boundary(next: u64) -> Value {
        json!({"version":1,"identity":"test","nextSequence":next,
            "prompt":{"decidingPlayerId":"player-0","promptId":1},
            "verification":{"state":"test","rng":0}})
    }

    #[test]
    fn recovery_budget_scales_and_is_bounded() {
        assert_eq!(restore_budget(0), Duration::from_secs(120));
        assert_eq!(restore_budget(4000), Duration::from_secs(460));
        assert_eq!(restore_budget(u64::MAX), Duration::from_secs(600));
    }

    #[test]
    fn durable_prefix_and_same_prompt_tail_are_reconstructed() {
        let root = TestDir::new();
        let mut store = Store::create(&root.0, "{}".into()).unwrap();
        store.commit_boundary(boundary(1)).unwrap();
        store.commit_entry(entry(1)).unwrap();
        store.commit_boundary(boundary(2)).unwrap();
        // Crash after commit before ACK or boundary capture. The prompt id
        // deliberately does not advance (for example an unrelated concede).
        store.commit_entry(entry(2)).unwrap();
        store.readback().unwrap();
        let (snapshot, tail) = store.history.snapshot_and_tail().unwrap();
        assert_eq!(snapshot["nextSequence"], 2);
        assert_eq!(snapshot["journal"]["entries"], json!([entry(1)]));
        assert_eq!(tail, &[entry(2)]);
        assert_eq!(fs::metadata(&store.path).unwrap().permissions().mode() & 0o777, 0o600);
        store.invalidate().unwrap();
        assert!(!store.path.exists());
    }

    #[test]
    fn disk_only_prefix_reconstructs_and_rejects_bad_records() {
        let root = TestDir::new();
        let mut store = Store::create(&root.0, "{}".into()).unwrap();
        store.commit_boundary(boundary(1)).unwrap();
        store.commit_entry(entry(1)).unwrap();
        store.commit_boundary(boundary(2)).unwrap();
        store.commit_entry(entry(2)).unwrap();
        let path = store.path.clone();
        let expected = store.history.clone();
        drop(store);
        let reopened = Store::reopen_for_test(&path).unwrap();
        assert_eq!(reopened.history, expected);
        drop(reopened);
        let bytes = fs::read(&path).unwrap();
        fs::write(&path, &bytes[..bytes.len()-1]).unwrap();
        assert!(Store::reopen_for_test(&path).is_err());
        let altered = String::from_utf8(bytes.clone()).unwrap().replace("\"sequence\":2", "\"sequence\":3");
        assert_ne!(altered.as_bytes(), bytes);
        fs::write(&path, altered).unwrap();
        assert!(Store::reopen_for_test(&path).is_err());
        fs::write(&path, &bytes).unwrap();
        fs::set_permissions(&path, fs::Permissions::from_mode(0o644)).unwrap();
        assert!(Store::reopen_for_test(&path).is_err());
        fs::set_permissions(&path, fs::Permissions::from_mode(0o600)).unwrap();
        let alias = root.0.join("alias.journal");
        std::os::unix::fs::symlink(&path, &alias).unwrap();
        assert!(Store::reopen_for_test(&alias).is_err());
        assert_eq!(fs::read(&path).unwrap(), bytes);
        let incomplete = Store::create(&root.0, "{}".into()).unwrap();
        assert!(Store::reopen_for_test(&incomplete.path).is_err());
    }

    #[test]
    fn gap_and_corrupt_file_fail_closed() {
        let root = TestDir::new();
        let mut store = Store::create(&root.0, "{}".into()).unwrap();
        assert!(store.commit_entry(entry(2)).is_err());
        assert_eq!(store.history.sequence(), 0);
        store.commit_boundary(boundary(1)).unwrap();
        store.commit_entry(entry(1)).unwrap();
        store.file.set_len(store.committed_len - 1).unwrap();
        assert!(store.readback().is_err());
    }

    #[test]
    fn same_length_journal_tampering_is_rejected() {
        let root = TestDir::new();
        let mut store = Store::create(&root.0, "{}".into()).unwrap();
        store.commit_boundary(boundary(1)).unwrap();
        store.commit_entry(entry(1)).unwrap();
        store.commit_boundary(boundary(2)).unwrap();
        store.readback().unwrap();
        let raw = fs::read_to_string(&store.path).unwrap();
        let altered = raw.replace("\"type\":\"test\"", "\"type\":\"pass\"");
        assert_ne!(raw, altered);
        assert_eq!(raw.len(), altered.len());
        fs::write(&store.path, altered).unwrap();
        assert!(store.readback().is_err());
    }

    #[test]
    fn capacity_failure_does_not_advance_cursor() {
        let root = TestDir::new();
        let mut store = Store::create(&root.0, "{}".into()).unwrap();
        store.committed_len = MAX_LOG_BYTES;
        assert!(store.commit_entry(entry(1)).is_err());
        assert_eq!(store.history.sequence(), 0);
    }

    #[test]
    fn retained_journals_are_bounded_and_not_erased() {
        let root = TestDir::new();
        for n in 0..MAX_JOURNALS_PER_NODE {
            fs::write(root.0.join(format!("{n}.journal")), "retained").unwrap();
        }
        assert!(Store::create(&root.0, "{}".into()).is_err());
        assert_eq!(fs::read_dir(&root.0).unwrap().count(), MAX_JOURNALS_PER_NODE);
        for n in 0..MAX_JOURNALS_PER_NODE {
            assert_eq!(fs::read_to_string(root.0.join(format!("{n}.journal"))).unwrap(), "retained");
        }
    }

    #[test]
    fn nonprivate_directory_rejected() {
        let root = TestDir::new();
        fs::set_permissions(&root.0, fs::Permissions::from_mode(0o755)).unwrap();
        assert!(Store::create(&root.0, "{}".into()).is_err());
    }

    #[test]
    fn failed_write_preserves_previous_cursor_and_bytes() {
        let root = TestDir::new();
        let mut store = Store::create(&root.0, "{}".into()).unwrap();
        store.commit_boundary(boundary(1)).unwrap();
        let before = fs::read(&store.path).unwrap();
        store.file = File::open(&store.path).unwrap();
        assert!(store.commit_entry(entry(1)).is_err());
        assert_eq!(store.history.sequence(), 0);
        assert_eq!(fs::read(&store.path).unwrap(), before);
        assert!(store.readback().is_ok());
    }

    fn native_worker() -> (ForgeEngine, u32) {
        let binary = env::var_os("MANABREW_TEST_NATIVE_NODE").expect("native node binary");
        let assets = env::var_os("MANABREW_TEST_NATIVE_ASSETS").expect("native Forge assets");
        let child = Command::new(binary).arg("--forge-engine-worker").arg(assets)
            .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped())
            .spawn().expect("native worker");
        let pid = child.id();
        (ForgeEngine::from_test_worker(child).unwrap(), pid)
    }

    fn answer(prompt: &Value) -> Value {
        let input = &prompt["input"];
        let kind = input["type"].as_str().unwrap();
        let output = match kind {
            "diceRolled" => json!({"type":"diceRolledAcknowledged"}),
            "chooseStartingPlayer" => json!({"type":"chooseStartingPlayerDecision","playerId":prompt["decidingPlayerId"]}),
            "mulligan" => json!({"type":"mulliganDecision","keep":true}),
            "revealCards" => json!({"type":"revealCardsAcknowledged"}),
            "payManaCost" => json!({"type":"pay","auto":!input["canConfirmFromPool"].as_bool().unwrap_or(false)}),
            "chooseAction" => input["actions"].as_array().unwrap().iter()
                .find(|a| a["type"]=="cast")
                .map(|a| json!({"type":"act","actionId":a["id"]}))
                .unwrap_or_else(|| json!({"type":"pass"})),
            "chooseAttackers" => json!({"type":"declareAttackers","assignments":[]}),
            "chooseBlockers" => json!({"type":"declareBlockers","assignments":[]}),
            "chooseBoardTargets" => json!({"type":"boardTargetsDecision","chosen":[input["candidates"][0]]}),
            "chooseBoolean" => json!({"type":"decision","value":true}),
            "chooseNumber" => json!({"type":"numberDecision","chosenNumber":input["min"].as_u64().unwrap_or(0)}),
            "chooseCards" => {
                let min = input["min"].as_u64().unwrap_or(0) as usize;
                let max = input["max"].as_u64().unwrap_or(1) as usize;
                let cards: Vec<_> = input["cards"].as_array().unwrap().iter()
                    .take(min.max(1.min(max))).map(|card| card["id"].clone()).collect();
                json!({"type":"chooseCardsDecision","chosenCardIds":cards})
            }
            _ => panic!("unsupported synthetic fixture prompt: {kind}"),
        };
        json!({"type":kind,"output":output})
    }

    fn fixture_request() -> Value {
        let players: Vec<_> = (0..4).map(|seat| {
            let mut deck: Vec<_> = (0..99).map(|card| {
                json!({"name": if seat != 0 && card >= 40 {"Llanowar Elves"} else {"Forest"}})
            }).collect();
            deck.push(json!({"name":"Ghalta, Primal Hunger","commander":true}));
            json!({"name":format!("Seat {seat}"),"ai":seat!=0,
                "bot":false,"commanderNames":["Ghalta, Primal Hunger"],"deck":deck})
        }).collect();
        json!({"gameId":"native-durable-recovery-fixture","variant":"Commander","startingLife":40,
            "seed":424242,"snapshotRecording":false,"decisionJournal":true,
            "journalRewind":false,"decisionJournalCommitBarrier":true,
            "forgeAiPolicy":"deterministic-v1","players":players})
    }

    fn raw_prompt(engine: &ForgeEngine, session: &str) -> Value {
        decode(&engine.get_prompt(session, 0).unwrap().unwrap()).unwrap()
    }

    fn all_views(engine: &ForgeEngine, session: &str) -> Vec<Value> {
        std::iter::once(None).chain((0..4).map(Some))
            .map(|viewer| decode(&engine.get_snapshot(session, viewer).unwrap()).unwrap())
            .collect()
    }

    #[test]
    #[ignore = "requires Linux native Forge worker and matching assets"]
    fn native_worker_loss_before_and_after_durable_commit() {
        let root = TestDir::new();
        let cancel = Arc::new(AtomicBool::new(false));
        let (engine, _) = native_worker();
        let request = fixture_request();
        let session = engine.start_game(&request.to_string()).unwrap();
        let mut recovery = HostedRecovery::start(&root.0, &engine, &session, &request).unwrap();
        for _ in 0..15 {
            let p = raw_prompt(&engine, &session);
            recovery.submit(&engine, &session, &answer(&p).to_string()).unwrap();
        }
        let history = recovery.store.history.journal(15);
        let mut full = decode(&engine.recovery_export(&session, &history).unwrap()).unwrap();
        let compact = decode(&engine.recovery_boundary(&session).unwrap()).unwrap();
        assert_eq!(full.as_object_mut().unwrap().remove("journal"), Some(history));
        assert_eq!(compact, full, "compact boundary must preserve the complete replay witness");
        assert_eq!(compact, recovery.store.history.boundary.clone().unwrap());
        println!("COMPACT_REPLAY_BOUNDARY_BYTES {}", compact.to_string().len());
        let p = raw_prompt(&engine, &session);
        let views = all_views(&engine, &session);
        let action = answer(&p);
        let sequence = recovery.store.history.sequence() + 1;
        engine.submit_action(&session, &action.to_string()).unwrap();
        let uncommitted = HostedRecovery::next_entry(&engine, &session, sequence, &action).unwrap();
        engine.kill_test_worker();
        recovery.restore_with(&engine, &session, &cancel, || Ok(native_worker().0)).unwrap();
        assert_eq!(raw_prompt(&engine, &session), p);
        assert_eq!(all_views(&engine, &session), views);
        assert_eq!(recovery.store.history.sequence(), sequence-1);
        // Deliberately submit again at the restored prompt, like a new user
        // response. The host must not have automatically applied this input.
        engine.submit_action(&session, &action.to_string()).unwrap();
        let committed = HostedRecovery::next_entry(&engine, &session, sequence, &action).unwrap();
        assert_eq!(committed, uncommitted);
        recovery.store.commit_entry(committed).unwrap();
        // Keep the worker's actual post-commit state as an independent
        // comparison target, but do not save that boundary to the host log.
        engine.recovery_ack(&session, sequence).unwrap();
        let history = recovery.store.history.journal(sequence as usize);
        let expected = decode(&engine.recovery_export(&session, &history).unwrap()).unwrap();
        let expected_views = all_views(&engine, &session);
        engine.kill_test_worker();
        recovery.restore_with(&engine, &session, &cancel, || Ok(native_worker().0)).unwrap();
        assert_eq!(raw_prompt(&engine, &session), expected["prompt"]);
        assert_eq!(all_views(&engine, &session), expected_views);
        assert_eq!(decode(&engine.recovery_export(&session, &history).unwrap()).unwrap(), expected);
        // A genuine new decision must advance the durable cursor.
        recovery.submit(&engine, &session, &answer(&expected["prompt"]).to_string()).unwrap();
        assert_eq!(recovery.store.history.sequence(), sequence + 1);
        // Independent reference for the narrow fsync-before-ACK crash window.
        let (snapshot, tail) = recovery.store.history.snapshot_and_tail().unwrap();
        assert!(tail.is_empty());
        let (reference, _) = native_worker();
        assert_eq!(reference.recovery_restore(&snapshot).unwrap(), session);
        let action = answer(&raw_prompt(&engine, &session));
        let next = sequence + 2;
        reference.submit_action(&session, &action.to_string()).unwrap();
        let reference_entry = HostedRecovery::next_entry(&reference, &session, next, &action).unwrap();
        reference.recovery_ack(&session, next).unwrap();
        let mut reference_history = recovery.store.history.clone();
        reference_history.append_entry(reference_entry.clone()).unwrap();
        let reference_boundary = decode(&reference.recovery_export(
            &session, &reference_history.journal(next as usize)).unwrap()).unwrap();
        let expected_views = all_views(&reference, &session);
        let expected_prompt = reference_boundary["prompt"].clone();
        drop(reference);
        engine.submit_action(&session, &action.to_string()).unwrap();
        let entry = HostedRecovery::next_entry(&engine, &session, next, &action).unwrap();
        assert_eq!(entry, reference_entry);
        recovery.store.commit_entry(entry).unwrap();
        engine.kill_test_worker(); // ACK has deliberately not been sent.
        recovery.restore_with(&engine, &session, &cancel, || Ok(native_worker().0)).unwrap();
        assert_eq!(all_views(&engine, &session), expected_views);
        assert_eq!(raw_prompt(&engine, &session), expected_prompt);
        assert_eq!(recovery.store.history.sequence(), next);
        recovery.invalidate().unwrap();
        assert!(!recovery.store.path.exists());
        println!("NATIVE_HOST_DURABLE_PREFIX_CONTINUED sequence={next}");
    }

    #[test]
    #[ignore = "requires Linux native Forge worker and matching assets"]
    fn native_disk_only_reconstruction_after_lost_host_history() {
        let root = TestDir::new();
        let cancel = Arc::new(AtomicBool::new(false));
        let (engine, _) = native_worker();
        let request = fixture_request();
        let session = engine.start_game(&request.to_string()).unwrap();
        let mut recovery = HostedRecovery::start(&root.0, &engine, &session, &request).unwrap();
        for _ in 0..15 {
            let p = raw_prompt(&engine, &session);
            recovery.submit(&engine, &session, &answer(&p).to_string()).unwrap();
        }
        // Independent expected post-action state, including the crash window
        // after the decision fsync but before the worker acknowledgement.
        let (snapshot, tail) = recovery.store.history.snapshot_and_tail().unwrap();
        assert!(tail.is_empty());
        let (reference, _) = native_worker();
        assert_eq!(reference.recovery_restore(&snapshot).unwrap(), session);
        let action = answer(&raw_prompt(&engine, &session));
        let sequence = recovery.store.history.sequence() + 1;
        reference.submit_action(&session, &action.to_string()).unwrap();
        let entry = HostedRecovery::next_entry(&reference, &session, sequence, &action).unwrap();
        reference.recovery_ack(&session, sequence).unwrap();
        let mut expected_history = recovery.store.history.clone();
        expected_history.append_entry(entry.clone()).unwrap();
        let expected = decode(&reference.recovery_export(&session, &expected_history.journal(sequence as usize)).unwrap()).unwrap();
        let views = all_views(&reference, &session);
        drop(reference);
        drop(expected_history);
        drop(snapshot);

        engine.submit_action(&session, &action.to_string()).unwrap();
        assert_eq!(HostedRecovery::next_entry(&engine, &session, sequence, &action).unwrap(), entry);
        recovery.store.commit_entry(entry).unwrap();
        let path = recovery.store.path.clone();
        engine.kill_test_worker();
        drop(engine);
        drop(recovery); // No old Store, File handle, History or source worker.

        let store = Store::reopen_for_test(&path).unwrap();
        assert_eq!(store.history.sequence(), sequence);
        let mut recovered = HostedRecovery { store, last_recovery: None, finished: false };
        let (fresh, _) = native_worker();
        recovered.restore_into(&fresh, &session, &cancel).unwrap();
        assert_eq!(raw_prompt(&fresh, &session), expected["prompt"]);
        assert_eq!(all_views(&fresh, &session), views);
        assert_eq!(recovered.store.history.boundary.as_ref().unwrap()["nextSequence"], sequence+1);
        recovered.submit(&fresh, &session, &answer(&expected["prompt"]).to_string()).unwrap();
        assert_eq!(recovered.store.history.sequence(), sequence+1);
        recovered.store.readback().unwrap();
        recovered.invalidate().unwrap();
        assert!(!path.exists());
        println!("NATIVE_DISK_ONLY_RECONSTRUCTION_PASS sequence={sequence}");
    }

    #[test]
    #[ignore = "requires Linux native Forge worker and matching assets"]
    fn native_storage_failure_keeps_live_game_and_drops_recovery() {
        for disk_failure in [false, true] {
            let root = TestDir::new();
            let (engine, _) = native_worker();
            let request = fixture_request();
            let session = engine.start_game(&request.to_string()).unwrap();
            let mut active = HostedRecovery::start(&root.0, &engine, &session, &request).unwrap();
            for _ in 0..15 {
                let p = raw_prompt(&engine, &session);
                active.submit(&engine, &session, &answer(&p).to_string()).unwrap();
            }
            // Independent engine with durable delivery as the comparison
            // target for the action that will fail storage in the source.
            let (snapshot, tail) = active.store.history.snapshot_and_tail().unwrap();
            assert!(tail.is_empty());
            let (reference, _) = native_worker();
            assert_eq!(reference.recovery_restore(&snapshot).unwrap(), session);
            let action = answer(&raw_prompt(&engine, &session));
            let seq = active.store.history.sequence() + 1;
            reference.submit_action(&session, &action.to_string()).unwrap();
            let entry = HostedRecovery::next_entry(&reference, &session, seq, &action).unwrap();
            let mut expected_history = active.store.history.clone();
            expected_history.append_entry(entry).unwrap();
            reference.recovery_ack(&session, seq).unwrap();
            let expected = decode(&reference.recovery_export(
                &session, &expected_history.journal(seq as usize)).unwrap()).unwrap();
            let expected_views = all_views(&reference, &session);

            if disk_failure {
                active.store.file = File::open(&active.store.path).unwrap();
            } else {
                active.store.committed_len = MAX_LOG_BYTES;
            }
            let mut recovery = Some(active);
            assert!(submit_hosted_action(&engine, &session, &action.to_string(), &mut recovery).unwrap());
            assert!(recovery.is_none(), "must not attempt replay of an abandoned prefix");
            assert_eq!(raw_prompt(&engine, &session), expected["prompt"]);
            assert_eq!(all_views(&engine, &session), expected_views);
            assert!(engine.recovery_read(&session).is_err());
            assert!(engine.recovery_boundary(&session).is_err());
            assert_eq!(fs::read_dir(&root.0).unwrap().count(), 0);

            let old_prompt = raw_prompt(&engine, &session);
            assert!(!submit_hosted_action(&engine, &session, &answer(&old_prompt).to_string(), &mut recovery).unwrap());
            let deadline = Instant::now()+Duration::from_secs(30);
            loop {
                if engine.is_game_over(&session).unwrap() { break; }
                if let Some(raw) = engine.get_prompt(&session, 0).unwrap() {
                    let prompt = decode(&raw).unwrap();
                    if prompt["promptId"] != old_prompt["promptId"] { break; }
                }
                assert!(Instant::now()<deadline, "game stalled after relinquishing recovery");
                std::thread::sleep(Duration::from_millis(10));
            }
            println!("NATIVE_STORAGE_FAILURE_CONTINUES disk_failure={disk_failure}");
        }
    }

    #[test]
    #[ignore = "requires Linux native Forge worker and matching assets"]
    fn native_unavailable_storage_at_start_allows_live_play() {
        let root = TestDir::new();
        for n in 0..MAX_JOURNALS_PER_NODE {
            fs::write(root.0.join(format!("{n}.journal")), "retained").unwrap();
        }
        let (engine, _) = native_worker();
        let request = fixture_request();
        let session = engine.start_game(&request.to_string()).unwrap();
        assert!(HostedRecovery::start_or_continue(&root.0, &engine, &session, &request).unwrap().is_none());
        let before = raw_prompt(&engine, &session);
        engine.submit_action(&session, &answer(&before).to_string()).unwrap();
        let deadline = Instant::now()+Duration::from_secs(30);
        loop {
            if let Some(raw) = engine.get_prompt(&session, 0).unwrap() {
                let prompt = decode(&raw).unwrap();
                if prompt["promptId"] != before["promptId"] { break; }
            }
            assert!(Instant::now()<deadline, "game stalled after initial storage failure");
            std::thread::sleep(Duration::from_millis(10));
        }
        assert_eq!(fs::read_dir(&root.0).unwrap().count(), MAX_JOURNALS_PER_NODE);
        println!("NATIVE_START_WITHOUT_STORAGE_CONTINUES");
    }

    #[test]
    fn terminal_boundary_waits_for_final_publication() {
        let root = TestDir::new();
        let script = r#"
import json, sys
polls = 0
for line in sys.stdin:
    request = json.loads(line)
    if request["command"] == "getGameOver":
        polls += 1
        result = {"ok": True, "result": "true" if polls >= 3 else "false"}
    elif request["command"] == "exportReplayBoundary":
        result = {"ok": False, "error": "replay snapshots require a live threaded journal session"}
    else:
        raise RuntimeError(request["command"])
    print(json.dumps(result), flush=True)
"#;
        let child = Command::new("python3").args(["-u", "-c", script])
            .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped()).spawn().unwrap();
        let engine = ForgeEngine::from_test_worker(child).unwrap();
        let mut recovery = HostedRecovery {
            store: Store::create(&root.0, "{}".into()).unwrap(),
            last_recovery: None,
            finished: false,
        };
        recovery.capture_boundary(&engine, "terminal").unwrap();
        assert!(recovery.finished());
    }

    #[test]
    #[ignore = "requires Linux native Forge worker and matching assets"]
    fn native_terminal_reconstruction_preserves_completed_game() {
        let root = TestDir::new();
        let cancel = Arc::new(AtomicBool::new(false));
        let (engine, _) = native_worker();
        let request = fixture_request();
        let session = engine.start_game(&request.to_string()).unwrap();
        let mut recovery = HostedRecovery::start(&root.0, &engine, &session, &request).unwrap();
        for _ in 0..15 {
            let p = raw_prompt(&engine, &session);
            recovery.submit(&engine, &session, &answer(&p).to_string()).unwrap();
        }
        for seat in 1..4 {
            recovery.submit(&engine, &session, &directive_json(seat, DirectiveInput::Concede)).unwrap();
        }
        assert!(recovery.finished());
        assert!(engine.is_game_over(&session).unwrap());
        let views = all_views(&engine, &session);
        let sequence = recovery.store.history.sequence();
        engine.kill_test_worker();
        recovery.restore_with(&engine, &session, &cancel, || Ok(native_worker().0)).unwrap();
        assert!(recovery.finished());
        assert!(engine.is_game_over(&session).unwrap());
        assert_eq!(all_views(&engine, &session), views);
        assert_eq!(recovery.store.history.sequence(), sequence);
        assert!(recovery.submit(&engine, &session, "{}").is_err());
        recovery.invalidate().unwrap();
        assert!(!recovery.store.path.exists());
        println!("NATIVE_TERMINAL_RECOVERY_PASS sequence={sequence}");
    }

    #[test]
    #[ignore = "requires Linux native Forge worker and matching assets"]
    fn hosted_loop_recovers_same_game_and_fences_old_prompt() {
        use manabrew_protocol::deck_dto::DeckCard;
        let root = TestDir::new();
        let recovery_root = root.0.clone();
        let (pid_tx, pid_rx) = std_mpsc::channel();
        let (prompt_tx, prompt_rx) = std_mpsc::channel();
        let (over_tx, _over_rx) = std_mpsc::channel();
        let mut txs = Vec::new();
        let mut rxs = Vec::new();
        for seat in 0..4 {
            let (tx, rx) = std_mpsc::channel();
            txs.push(tx);
            rxs.push((seat, rx));
        }
        let cancel = Arc::new(AtomicBool::new(false));
        let worker_cancel = Arc::clone(&cancel);
        let engine_clock = EngineClock::default();
        let worker_clock = engine_clock.clone();
        let thread = std::thread::spawn(move || {
            let card = |name: &str| DeckCard {
                identity: DeckCardIdentity { name:name.into(), ..Default::default() },
                ..Default::default()
            };
            let decks = (0..4).map(|seat| Deck {
                name: format!("Seat {seat}"),
                cards: (0..99).map(|n| card(if seat!=0 && n>=40 {"Llanowar Elves"} else {"Forest"})).collect(),
                commanders: Some(vec![card("Ghalta, Primal Hunger")]),
                ..Default::default()
            }).collect();
            run_hosted_engine_game_inner(
                "hosted-loop-recovery-test".into(), (0..4).map(|seat| format!("Seat {seat}")).collect(),
                decks, vec![None;4], true, "Commander".into(), None,
                vec![1,2,3], vec![], 40, prompt_tx, rxs, over_tx, worker_cancel,
                worker_clock.clone(),
                || {
                    let (engine,pid)=native_worker();
                    pid_tx.send((pid, worker_clock.recovery_status())).unwrap();
                    Ok(engine)
                },
                Some(recovery_root),
            )
        });
        let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let (source, initial_status) = pid_rx.recv_timeout(Duration::from_secs(30)).unwrap();
            assert_eq!(initial_status, None);
            let deadline = Instant::now()+Duration::from_secs(180);
            let mut states = HashMap::new();
            let mut answered = 0;
            let old = loop {
                assert!(Instant::now()<deadline, "no live fixture decision");
                let (seat,msg)=prompt_rx.recv_timeout(Duration::from_secs(45)).unwrap();
                match msg {
                    AgentMessage::State(state) => { states.insert(seat,serde_json::to_value(state.game_view).unwrap()); }
                    AgentMessage::Prompt(prompt) => {
                        let p = serde_json::to_value(&prompt).unwrap();
                        if seat==0 && p["input"]["type"]=="chooseAction" && answered>=10 {
                            break prompt;
                        }
                        let action: PromptOutput = serde_json::from_value(answer(&p)).unwrap();
                        txs[seat].send(ClientToServerMessage::Response {prompt_id:prompt.prompt_id,action}).unwrap();
                        answered+=1;
                    }
                    AgentMessage::Error(error) => panic!("unexpected initial error: {:?}",error.code),
                    _=>{}
                }
            };
            assert_eq!(states.len(),5);
            let expected=states.clone();
            assert!(Command::new("kill").args(["-KILL",&source.to_string()]).status().unwrap().success());
            let (replacement, replacement_status)=pid_rx.recv_timeout(Duration::from_secs(150)).unwrap();
            assert_ne!(source,replacement);
            assert_eq!(replacement_status, Some(HostedRecoveryStatus::Restoring));
            let restored=loop {
                let (seat,msg)=prompt_rx.recv_timeout(Duration::from_secs(150)).unwrap();
                match msg {
                    AgentMessage::State(state) => { states.insert(seat,serde_json::to_value(state.game_view).unwrap()); }
                    AgentMessage::Prompt(prompt) if seat==0 && prompt.prompt_id>old.prompt_id => break prompt,
                    AgentMessage::Error(error) => panic!("unexpected recovery error: {:?}",error.code),
                    _=>{}
                }
            };
            assert_eq!(engine_clock.recovery_status(), Some(HostedRecoveryStatus::Ready));
            let mut normalized=serde_json::to_value(&restored).unwrap();
            normalized["promptId"]=json!(old.prompt_id);
            assert_eq!(normalized,serde_json::to_value(&old).unwrap());
            assert_eq!(states,expected,"all seat/observer views must survive worker replacement");
            let action: PromptOutput=serde_json::from_value(answer(&normalized)).unwrap();
            txs[0].send(ClientToServerMessage::Response {prompt_id:old.prompt_id,action:action.clone()}).unwrap();
            txs[0].send(ClientToServerMessage::Response {prompt_id:restored.prompt_id,action}).unwrap();
            let mut stale_rejected=false;
            let advanced=loop {
                let (seat,msg)=prompt_rx.recv_timeout(Duration::from_secs(60)).unwrap();
                match msg {
                    AgentMessage::Error(error) if seat==0 => {
                        assert!(matches!(error.code,ProtocolErrorCode::StalePrompt));
                        stale_rejected=true;
                    }
                    AgentMessage::Prompt(prompt) if prompt.prompt_id>restored.prompt_id=>break prompt.prompt_id,
                    _=>{}
                }
            };
            assert!(stale_rejected);
            println!("HOSTED_LOOP_NATIVE_RECOVERY_PASS old={} restored={} next={advanced}",old.prompt_id,restored.prompt_id);
        }));
        cancel.store(true,std::sync::atomic::Ordering::Relaxed);
        let outcome=thread.join().unwrap();
        if let Err(panic)=result { std::panic::resume_unwind(panic); }
        outcome.unwrap();
        assert_eq!(fs::read_dir(&root.0).unwrap().count(),0,"explicit leave must invalidate journal");
    }
}
