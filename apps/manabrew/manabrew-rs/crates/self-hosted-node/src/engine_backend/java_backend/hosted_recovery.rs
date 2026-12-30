//! Durable worker-loss recovery and opt-in retained hosted Forge recovery.
//! Commit-barrier ownership is exclusive to this consumer, not interactive rewind.
use super::*;
use std::fs::{self, File, OpenOptions};
use std::io::{BufRead, BufReader, Read, Seek, SeekFrom};
#[cfg(unix)]
use std::os::unix::fs::{MetadataExt, OpenOptionsExt, PermissionsExt};

const MAX_LOG_BYTES: u64 = 64 * 1024 * 1024;
const MAX_ENTRIES: usize = 50_000;
// One dedicated private directory per single-game node; do not silently
// erase retained failed-game evidence or let it grow without bound.
const MAX_JOURNALS_PER_NODE: usize = 4;
const DECISION_TIMEOUT: Duration = Duration::from_secs(30);
// How long the engine may compute between two prompts, bot turns included.
const THINK_TIMEOUT: Duration = Duration::from_secs(300);
const RETAINED_NAME: &str = "retained.journal";
const RETAINED_PENDING: &str = ".retained.journal.new";
const PROMPT_RESERVATION: u32 = 65_536;

// The release Dockerfile pins Rust 1.88. File::try_lock is unstable there;
// use the already locked workspace fs4 crate's native nonblocking flock.
//
// A flock belongs to the open file description, which a child process shares
// between fork and exec. Any concurrent spawn (the engine worker, or another
// test in this binary) can therefore hold a just-released lock for a moment,
// so contention is retried briefly before it counts as a live owner.
#[cfg(unix)]
const LOCK_CONTENTION_RETRIES: u32 = 20;
#[cfg(unix)]
const LOCK_CONTENTION_PAUSE: Duration = Duration::from_millis(5);

#[cfg(unix)]
fn try_exclusive_lock(file: &File, failure: &str) -> Result<(), String> {
    for attempt in 0..=LOCK_CONTENTION_RETRIES {
        match fs4::fs_std::FileExt::try_lock_exclusive(file) {
            Ok(true) => return Ok(()),
            Ok(false) if attempt < LOCK_CONTENTION_RETRIES => std::thread::sleep(LOCK_CONTENTION_PAUSE),
            Ok(false) | Err(_) => break,
        }
    }
    Err(failure.into())
}

#[cfg(unix)]
fn private_root(root: &Path) -> Result<fs::Metadata, String> {
    let meta = fs::symlink_metadata(root).map_err(|_| "recovery directory is unavailable")?;
    if !root.is_absolute() || !meta.is_dir() || meta.permissions().mode() & 0o077 != 0 {
        return Err("recovery directory must be absolute, private and not a symlink".into());
    }
    Ok(meta)
}

#[cfg(unix)]
fn private_open(path: &Path, write: bool) -> Result<File, String> {
    let root = private_root(path.parent().ok_or("recovery file has no directory")?)?;
    let before = fs::symlink_metadata(path).map_err(|_| "recovery file unavailable")?;
    let valid = |m: &fs::Metadata| {
        m.is_file() && m.uid() == root.uid() && m.nlink() == 1
            && m.permissions().mode() & 0o077 == 0
            && m.dev() == before.dev() && m.ino() == before.ino()
    };
    if !valid(&before) {
        return Err("recovery file must be a private regular file".into());
    }
    let file = OpenOptions::new().read(true).write(write).open(path)
        .map_err(|_| "cannot open private recovery file")?;
    if !valid(&file.metadata().map_err(|_| "cannot stat recovery file")?)
        || !valid(&fs::symlink_metadata(path).map_err(|_| "recovery path changed")?)
    {
        return Err("recovery file identity changed".into());
    }
    Ok(file)
}

#[cfg(unix)]
pub(super) fn prepare_retained_startup(config: &crate::config::Config) -> Result<RetainedStartup, String> {
    let root = HostedRecovery::root().ok_or("cold recovery requires SELF_HOSTED_NODE_FORGE_RECOVERY_DIR")?;
    private_root(&root)?;
    let root_lock = File::open(&root).map_err(|_| "cannot open recovery directory")?;
    try_exclusive_lock(&root_lock, "recovery directory already owned or locking unavailable")?;
    // The start record is committed to its private temporary file before
    // publication. Under the exclusive root lock, an interrupted temporary
    // file cannot have been acknowledged to the worker or any client.
    let pending = root.join(RETAINED_PENDING);
    match fs::symlink_metadata(&pending) {
        Ok(_) => {
            drop(private_open(&pending, false)?);
            fs::remove_file(&pending).and_then(|_| root_lock.sync_all())
                .map_err(|_| "cannot clear interrupted retained journal creation")?;
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
        Err(_) => return Err("cannot inspect interrupted retained journal".into()),
    }
    let path = root.join(RETAINED_NAME);
    let journal = match fs::symlink_metadata(&path) {
        Ok(_) => {
            let store = Store::reopen(&path, true)?;
            let binding = store.history.binding.as_ref().ok_or("unbound journal cannot be resumed")?;
            let binding: RetainedBinding = serde_json::from_value(binding.clone())
                .map_err(|_| "invalid retained binding")?;
            if binding.relay_url != config.relay_url {
                return Err("retained journal belongs to another relay".into());
            }
            Some(RetainedJournal { binding, store })
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => None,
        Err(_) => return Err("cannot inspect retained journal".into()),
    };
    #[derive(Serialize, serde::Deserialize)]
    struct Identity {
        version: u8,
        username: String,
        device: String,
        relay_url: String,
    }
    let identity_path = root.join("host.identity");
    let identity = match fs::symlink_metadata(&identity_path) {
        Ok(_) => {
            let mut raw = String::new();
            private_open(&identity_path, false)?.take(1025).read_to_string(&mut raw)
                .map_err(|_| "cannot read recovery host identity")?;
            if raw.len() > 1024 {
                return Err("invalid recovery host identity size".into());
            }
            serde_json::from_str::<Identity>(&raw).map_err(|_| "invalid recovery host identity")?
        }
        Err(error) if error.kind() == std::io::ErrorKind::NotFound && journal.is_none() => {
            let identity = Identity {
                version: 1, username: config.username.clone(),
                device: uuid::Uuid::new_v4().simple().to_string(),
                relay_url: config.relay_url.clone(),
            };
            let raw = serde_json::to_vec(&identity).map_err(|_| "cannot encode host identity")?;
            // No authenticated session can use an incompletely written identity.
            let temp = root.join(".host.identity.new");
            match fs::remove_file(&temp) {
                Ok(()) => {}
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                Err(_) => return Err("cannot clear interrupted identity creation".into()),
            }
            let mut file = OpenOptions::new().write(true).create_new(true).mode(0o600)
                .open(&temp).map_err(|_| "cannot create recovery host identity")?;
            file.write_all(&raw).and_then(|_| file.sync_all())
                .and_then(|_| fs::rename(&temp, &identity_path))
                .and_then(|_| root_lock.sync_all()).map_err(|_| "cannot commit recovery host identity")?;
            identity
        }
        Err(_) => return Err("retained host identity is missing or inaccessible".into()),
    };
    if identity.version != 1 || identity.username.is_empty()
        || identity.relay_url != config.relay_url
        || identity.device.len() != 32 || uuid::Uuid::parse_str(&identity.device).is_err()
        || journal.as_ref().is_some_and(|journal| journal.binding.host_username != identity.username)
    {
        return Err("invalid or mismatched recovery host identity".into());
    }
    Ok(RetainedStartup { username: identity.username, device: identity.device, journal, _root_lock: root_lock })
}

fn validate_binding(binding: &Value, start: &Value) -> Result<(), String> {
    let binding: RetainedBinding = serde_json::from_value(binding.clone())
        .map_err(|_| "invalid retained room binding")?;
    let spec = &binding.request;
    let players = start["players"].as_array().ok_or("missing retained start players")?;
    if binding.version != 1 || binding.host_username.is_empty() || binding.host_player_id.is_empty()
        || binding.relay_url.is_empty() || spec.room_id.is_empty() || spec.resume_token.is_empty()
        || spec.game_id.is_empty() || !spec.hosted
        || spec.engine != manabrew_relay_protocol::EngineKind::Forge
        || spec.official_key.is_some() || spec.password.is_some()
        || spec.draft_config.is_some() || spec.sealed_config.is_some()
        || players.len() < 2 || players.len() != spec.player_order.len()
        || spec.player_decks.len() != players.len()
        || spec.seat_indices.as_ref().is_none_or(|indices| indices.len() != players.len())
        || start["gameId"].as_str() != Some(spec.game_id.as_str())
        || start["startingLife"].as_i64() != Some(spec.starting_life as i64)
    {
        return Err("retained room/start identity mismatch".into());
    }
    for (player, name) in players.iter().zip(&spec.player_order) {
        let bot = spec.bot_players.contains(name);
        if player["name"].as_str() != Some(name.as_str())
            || player["ai"].as_bool() != Some(bot && binding.forge_ai)
            || player["bot"].as_bool() != Some(bot && !binding.forge_ai)
            || spec.player_decks.iter().filter(|deck| deck.username == *name).count() != 1
        {
            return Err("retained player or bot identity mismatch".into());
        }
    }
    if binding.owned_bots.iter().any(|name| !spec.bot_players.contains(name)) {
        return Err("retained local bot roster mismatch".into());
    }
    Ok(())
}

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
    binding: Option<Value>,
    prompt_fence: u32,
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

pub(super) struct Store {
    path: PathBuf,
    file: File,
    committed_len: u64,
    history: History,
    invalidated: bool,
    torn_len: Option<u64>,
}

impl Store {
    #[cfg(unix)]
    fn create(root: &Path, start: String, binding: Option<Value>) -> Result<Self, String> {
        private_root(root)?;
        if let Some(binding) = binding.as_ref() {
            validate_binding(binding, &decode(&start)?)?;
        }
        let mut journals = Vec::new();
        for entry in fs::read_dir(root).map_err(|error| format!("cannot inspect recovery directory: {error}"))? {
            let entry = entry.map_err(|error| format!("cannot inspect recovery entry: {error}"))?;
            let path = entry.path();
            if path.extension().is_some_and(|ext| ext == "journal") {
                let modified = entry.metadata().and_then(|meta| meta.modified())
                    .map_err(|error| format!("cannot inspect recovery entry: {error}"))?;
                journals.push((modified, path));
            }
        }
        journals.sort();
        while journals.len() >= MAX_JOURNALS_PER_NODE {
            // Only a bound host owns the directory, so its other journals are retired evidence.
            if binding.is_none() || journals[0].1.file_name().is_some_and(|name| name == RETAINED_NAME) {
                return Err("retained recovery journal capacity exhausted".into());
            }
            let (_, oldest) = journals.remove(0);
            fs::remove_file(&oldest).map_err(|error| format!("cannot drop the oldest retired journal: {error}"))?;
        }
        let final_path = binding.as_ref().map(|_| root.join(RETAINED_NAME));
        if let Some(path) = &final_path {
            match fs::symlink_metadata(path) {
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
                _ => return Err("retained recovery journal already exists or is inaccessible".into()),
            }
        }
        let path = if final_path.is_some() {
            root.join(RETAINED_PENDING)
        } else {
            root.join(format!("{}.journal", uuid::Uuid::new_v4()))
        };
        let file = OpenOptions::new().read(true).write(true).create_new(true).mode(0o600)
            .open(&path).map_err(|error| format!("cannot create private recovery log: {error}"))?;
        try_exclusive_lock(&file, "cannot lock recovery journal")?;
        let mut store = Self {
            path, file, committed_len: 0, invalidated: false, torn_len: None,
            history: History { start, entries: Vec::new(), boundary: None, binding, prompt_fence: 0 },
        };
        let mut record = json!({"kind": "start", "startRequest": store.history.start});
        if let Some(binding) = &store.history.binding {
            record["retainedBinding"] = binding.clone();
        }
        let result = store.append(&record).map_err(String::from).and_then(|_| {
            if let Some(path) = final_path {
                // A retained host holds the exclusive directory lock for
                // its lifetime. No other retained writer may replace this.
                fs::rename(&store.path, &path).map_err(|_| "cannot publish retained journal")?;
                store.path = path;
            }
            store.sync_directory()
        });
        if let Err(error) = result {
            let _ = store.invalidate();
            return Err(error);
        }
        Ok(store)
    }

    #[cfg(not(unix))]
    fn create(_root: &Path, _start: String, _binding: Option<Value>) -> Result<Self, String> {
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
        let (observed, sequence, _) = Self::scan(&mut self.file, self.committed_len, Some(&self.history), false, |_| Ok(()))?;
        if observed.start != self.history.start || observed.boundary != self.history.boundary
            || observed.binding != self.history.binding || observed.prompt_fence != self.history.prompt_fence
            || sequence != self.history.entries.len()
        {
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
        allow_torn_tail: bool,
        mut on_entry: impl FnMut(Value) -> Result<(), String>,
    ) -> Result<(History, usize, u64), String> {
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
        let mut binding = None;
        let mut prompt_fence = 0u32;
        let mut torn_tail = false;
        loop {
            raw.clear();
            let bytes = reader.read_until(b'\n', &mut raw).map_err(|_| "cannot read recovery log")?;
            if bytes == 0 { break; }
            let end = consumed + bytes as u64;
            if end > len {
                return Err("recovery log length changed".into());
            }
            if !raw.ends_with(b"\n") {
                // A killed writer can leave only an unterminated final record.
                // Acknowledgements and prompt exposure follow a complete fsync,
                // so no acknowledged input depends on these partial bytes.
                if allow_torn_tail && end == len && start.is_some() && binding.is_some() {
                    torn_tail = true;
                    break;
                }
                return Err("incomplete recovery log".into());
            }
            consumed = end;
            let mut record: Value = serde_json::from_slice(&raw).map_err(|_| "invalid recovery record")?;
            if start.is_none() {
                let manifest = record["startRequest"].as_str().ok_or("missing recovery manifest")?;
                if record["kind"] != "start" || !decode(manifest)?.is_object()
                    || expected.is_some_and(|history| manifest != history.start)
                {
                    return Err("recovery manifest mismatch".into());
                }
                if let Some(value) = record.get("retainedBinding") {
                    validate_binding(value, &decode(manifest)?)?;
                    binding = Some(value.clone());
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
                Some("promptFence") => {
                    let through = record["through"].as_u64().and_then(|n| u32::try_from(n).ok())
                        .ok_or("invalid recovery prompt fence")?;
                    if binding.is_none() || boundary.is_none() || through <= prompt_fence {
                        return Err("invalid recovery prompt fence".into());
                    }
                    prompt_fence = through;
                }
                _ => return Err("unknown recovery record".into()),
            }
        }
        if consumed != len && !torn_tail {
            return Err("recovery log length changed".into());
        }
        Ok((History {
            start: start.ok_or("missing recovery manifest")?,
            entries: Vec::new(), boundary, binding, prompt_fence,
        }, sequence, consumed))
    }

    #[cfg(unix)]
    fn reopen(path: &Path, retained: bool) -> Result<Self, String> {
        let mut file = private_open(path, true)?;
        try_exclusive_lock(&file, "recovery journal already owned or locking unavailable")?;
        let len = file.metadata().map_err(|_| "cannot stat recovery journal")?.len();
        let mut entries = Vec::new();
        let (mut history, _, committed_len) = Self::scan(&mut file, len, None, retained, |entry| {
            entries.push(entry);
            Ok(())
        })?;
        if retained && history.binding.is_none() {
            return Err("unbound journal cannot be resumed".into());
        }
        if history.boundary.is_none() && (!retained || !entries.is_empty() || history.prompt_fence != 0) {
            return Err("no verified recovery boundary".into());
        }
        history.entries = entries;
        Ok(Self {
            path: path.to_owned(), file, committed_len, history, invalidated: false,
            torn_len: (committed_len != len).then_some(len),
        })
    }

    #[cfg(all(test, unix))]
    fn reopen_for_test(path: &Path) -> Result<Self, String> {
        Self::reopen(path, false)
    }

    fn trim_torn_tail(&mut self) -> Result<(), String> {
        if let Some(len) = self.torn_len {
            if self.file.metadata().map_err(|_| "cannot stat recovery log")?.len() != len {
                return Err("recovery log changed since inspection".into());
            }
            self.file.set_len(self.committed_len).and_then(|_| self.file.sync_all())
                .map_err(|_| "cannot remove incomplete recovery record")?;
            self.torn_len = None;
        }
        Ok(())
    }

    fn reserve_prompt(&mut self, prompt_id: u32) -> Result<(), String> {
        if self.history.binding.is_none() || prompt_id <= self.history.prompt_fence {
            return Ok(());
        }
        let through = prompt_id.saturating_add(PROMPT_RESERVATION - 1);
        self.append(&json!({"kind":"promptFence", "through":through})).map_err(String::from)?;
        self.history.prompt_fence = through;
        Ok(())
    }

    pub(super) fn retire(&mut self) -> Result<(), String> {
        if self.invalidated || self.history.binding.is_none() {
            return Ok(());
        }
        let path = self.path.with_file_name(format!("{}.journal", uuid::Uuid::new_v4()));
        fs::rename(&self.path, path).map_err(|_| "cannot retire retained journal")?;
        self.invalidated = true;
        self.sync_directory()
    }

    fn invalidate(&mut self) -> Result<(), String> {
        if self.invalidated {
            return Ok(());
        }
        fs::remove_file(&self.path).map_err(|error| format!("cannot remove recovery log: {error}"))?;
        self.invalidated = true;
        self.sync_directory()
    }
}

pub(super) struct HostedRecovery {
    store: Store,
    last_recovery: Option<u64>,
    finished: bool,
}

// The engine reports a boundary it has not reached yet as pending and keeps the
// request queued, so asking again never captures twice. The bridge rejects the
// next call once the game is cancelled.
fn await_prompt<T>(session: &str, mut ask: impl FnMut() -> Result<T, String>) -> Result<T, String> {
    let deadline = Instant::now() + THINK_TIMEOUT;
    loop {
        match ask() {
            Err(error) if error.starts_with("snapshot pending: ") && Instant::now() < deadline => {
                warn!(session, %error, "engine is still computing the next prompt");
            }
            result => return result,
        }
    }
}

impl HostedRecovery {
    pub(super) fn root() -> Option<PathBuf> {
        env_path("SELF_HOSTED_NODE_FORGE_RECOVERY_DIR")
    }

    pub(super) fn start_or_continue(
        root: &Path, engine: &ForgeEngine, session: &str, request: &Value,
        binding: Option<RetainedBinding>,
    ) -> Result<Option<Self>, String> {
        let bound = binding.is_some();
        match Self::start(root, engine, session, request, binding) {
            Ok(active) => Ok(Some(active)),
            Err(RecoveryError::Storage(reason)) if !bound => {
                Self::release_live_barrier(engine, session, &reason)?;
                Ok(None)
            }
            Err(error) => Err(error.into()),
        }
    }

    fn start(
        root: &Path, engine: &ForgeEngine, session: &str, request: &Value,
        binding: Option<RetainedBinding>,
    ) -> Result<Self, RecoveryError> {
        let start = Self::verified_start(engine, session, request)?;
        let binding = binding.map(serde_json::to_value).transpose()
            .map_err(|_| "cannot encode retained binding")?;
        let store = Store::create(root, start, binding).map_err(RecoveryError::Storage)?;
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

    fn verified_start(engine: &ForgeEngine, session: &str, request: &Value) -> Result<String, String> {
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
        Ok(start.to_owned())
    }

    pub(super) fn resume(
        journal: RetainedJournal, engine: &ForgeEngine, session: &str, request: &Value,
        cancel: &Arc<AtomicBool>,
    ) -> Result<(Self, u32), String> {
        let original = decode(&journal.store.history.start)?;
        let mut candidate = request.clone();
        candidate["seed"] = original["seed"].clone();
        if candidate != original || original["gameId"].as_str() != Some(session) {
            return Err("retained Forge start request mismatch".into());
        }
        let offset = journal.store.history.prompt_fence;
        let mut active = Self { store: journal.store, last_recovery: None, finished: false };
        active.store.trim_torn_tail()?;
        active.store.readback()?;
        if active.store.history.boundary.is_none() {
            // The start manifest was durable, but no initial boundary (and
            // therefore no state or prompt) was ever published. Reuse its seed.
            if cancel.load(std::sync::atomic::Ordering::Relaxed) {
                return Err("retained recovery cancelled".into());
            }
            let restored = engine.start_game(&active.store.history.start)?;
            if restored != session {
                return Err("retained initial game identity changed".into());
            }
            Self::verified_start(engine, session, &original)?;
            engine.recovery_ack(session, 0)?;
            active.capture_boundary(engine, session)?;
        } else {
            active.restore_into(engine, session, cancel)?;
        }
        Ok((active, offset))
    }

    pub(super) fn reserve_prompt(&mut self, id: u32) -> Result<(), String> {
        self.store.reserve_prompt(id)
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
        let raw = match await_prompt(session, || engine.recovery_boundary(session)) {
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
        engine: &ForgeEngine, session: &str, sequence: u64, action: &Value, timeout: Duration,
    ) -> Result<Value, String> {
        // Counted in polls, so a host that was suspended as a whole does not come back to an expired clock.
        let mut remaining = timeout.as_millis() / 10;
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
            if engine.is_game_over(session)? || remaining == 0 {
                return Err("submitted action was not journaled".into());
            }
            remaining -= 1;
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
        let entry = Self::next_entry(engine, session, sequence, &action, DECISION_TIMEOUT)?;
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
        // For a cold-start candidate revocation must be durable before the
        // worker can advance without a journal. Never revive that old prefix.
        if self.store.history.binding.is_some() {
            self.store.invalidate()?;
            return Self::release_live_barrier(engine, session, reason);
        }
        Self::release_live_barrier(engine, session, reason)?;
        // Legacy worker-only journals are not cold-start candidates.
        if let Err(error) = self.store.invalidate() {
            warn!(session, %error, "abandoned hosted recovery journal cleanup failed");
        }
        Ok(())
    }

    fn release_live_barrier(engine: &ForgeEngine, session: &str, reason: &str) -> Result<(), String> {
        warn!(session, reason, "hosted Forge recovery unavailable; continuing live game without recovery");
        if let Err(error) = await_prompt(session, || engine.recovery_abandon(session)) {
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
            if Self::next_entry(replacement, session, sequence, action, THINK_TIMEOUT)? != *entry {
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

impl Drop for HostedRecovery {
    fn drop(&mut self) {
        // Orderly failures leave evidence but cannot be mistaken for an
        // abruptly lost host. SIGKILL cannot run this destructor.
        if let Err(error) = self.store.retire() {
            warn!(%error, "retained journal retirement failed");
        }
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

    fn fixture_binding() -> Value {
        let names: Vec<_> = (0..4).map(|seat| format!("Seat {seat}")).collect();
        let decks: Vec<_> = names.iter().map(|name| json!({
            "username":name, "deck_name":name, "deck":Deck::default(),
        })).collect();
        json!({
            "version":1, "relay_url":"ws://127.0.0.1:29443",
            "host_username":"fixture-host", "host_player_id":"fixture-host-id",
            "forge_ai":true, "owned_bots":["Seat 1"],
            "request":{
                "room_id":"fixture-room", "resume_token":"fixture-token",
                "room_name":"fixture", "max_players":4, "format":"Commander",
                "hosted":true, "engine":"Forge", "player_order":names,
                "seat_indices":[0,1,2,3], "player_decks":decks, "starting_life":40,
                "bot_players":["Seat 1","Seat 2","Seat 3"],
                "game_id":"native-durable-recovery-fixture"
            }
        })
    }

    #[test]
    fn recovery_directory_lock_is_nonblocking_and_released_on_close() {
        let root = TestDir::new();
        let first = File::open(&root.0).unwrap();
        let second = File::open(&root.0).unwrap();
        try_exclusive_lock(&first, "directory busy").unwrap();
        assert_eq!(try_exclusive_lock(&second, "directory busy"), Err("directory busy".into()));
        drop(first);
        try_exclusive_lock(&second, "directory busy").unwrap();
    }

    #[test]
    fn retained_journal_exclusive_and_prompt_reservation_survives_reopen() {
        let root = TestDir::new();
        let binding = fixture_binding();
        let start = fixture_request().to_string();
        let mut bad = binding.clone();
        bad["request"]["game_id"] = json!("foreign-game");
        assert!(Store::create(&root.0, start.clone(), Some(bad)).is_err());
        let mut store = Store::create(&root.0, start, Some(binding.clone())).unwrap();
        assert_eq!(store.path, root.0.join(RETAINED_NAME));
        store.commit_boundary(boundary(1)).unwrap();
        store.reserve_prompt(1).unwrap();
        let fence = store.history.prompt_fence;
        assert_eq!(fence, PROMPT_RESERVATION);
        let len = store.committed_len;
        store.reserve_prompt(fence).unwrap();
        assert_eq!(store.committed_len, len);
        assert!(Store::reopen(&store.path, true).is_err(), "live writer owns the journal");
        let path = store.path.clone();
        drop(store);
        let mut reopened = Store::reopen(&path, true).unwrap();
        assert_eq!(reopened.history.binding, Some(binding));
        assert_eq!(reopened.history.prompt_fence, fence);
        reopened.reserve_prompt(fence + 1).unwrap();
        assert_eq!(reopened.history.prompt_fence, fence + PROMPT_RESERVATION);
        reopened.readback().unwrap();
        reopened.retire().unwrap();
        assert!(!path.exists());
        assert_eq!(fs::read_dir(&root.0).unwrap().count(), 1);
    }

    #[test]
    fn retained_torn_suffix_is_only_trimmed_after_open_and_validation() {
        let root = TestDir::new();
        let mut store = Store::create(&root.0, fixture_request().to_string(), Some(fixture_binding())).unwrap();
        let path = store.path.clone();
        let initial_len = store.committed_len;
        store.file.seek(SeekFrom::End(0)).unwrap();
        store.file.write_all(b"{\"kind\":\"bound").unwrap();
        store.file.sync_all().unwrap();
        drop(store);
        let mut reopened = Store::reopen(&path, true).unwrap();
        assert!(reopened.history.boundary.is_none());
        assert_eq!(reopened.committed_len, initial_len);
        assert!(reopened.torn_len.is_some());
        assert!(fs::metadata(&path).unwrap().len() > initial_len);
        reopened.trim_torn_tail().unwrap();
        reopened.readback().unwrap();
        reopened.commit_boundary(boundary(1)).unwrap();
        reopened.reserve_prompt(10).unwrap();
        reopened.commit_entry(entry(1)).unwrap();
        let expected = reopened.history.clone();
        let committed_len = reopened.committed_len;
        reopened.file.seek(SeekFrom::End(0)).unwrap();
        reopened.file.write_all(b"{\"kind\":\"decision\",\"entry\":").unwrap();
        reopened.file.sync_all().unwrap();
        drop(reopened);
        let mut resumed = Store::reopen(&path, true).unwrap();
        assert_eq!(resumed.history, expected);
        resumed.trim_torn_tail().unwrap();
        assert_eq!(fs::metadata(&path).unwrap().len(), committed_len);
        resumed.readback().unwrap();
        resumed.file.seek(SeekFrom::End(0)).unwrap();
        resumed.file.write_all(b"not-json\n").unwrap();
        drop(resumed);
        assert!(Store::reopen(&path, true).is_err(), "complete corrupt records are not repaired");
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
        let mut store = Store::create(&root.0, "{}".into(), None).unwrap();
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
        let mut store = Store::create(&root.0, "{}".into(), None).unwrap();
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
        let incomplete = Store::create(&root.0, "{}".into(), None).unwrap();
        assert!(Store::reopen_for_test(&incomplete.path).is_err());
    }

    #[test]
    fn gap_and_corrupt_file_fail_closed() {
        let root = TestDir::new();
        let mut store = Store::create(&root.0, "{}".into(), None).unwrap();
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
        let mut store = Store::create(&root.0, "{}".into(), None).unwrap();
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
        let mut store = Store::create(&root.0, "{}".into(), None).unwrap();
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
        assert!(Store::create(&root.0, "{}".into(), None).is_err());
        assert_eq!(fs::read_dir(&root.0).unwrap().count(), MAX_JOURNALS_PER_NODE);
        for n in 0..MAX_JOURNALS_PER_NODE {
            assert_eq!(fs::read_to_string(root.0.join(format!("{n}.journal"))).unwrap(), "retained");
        }
    }

    #[test]
    fn a_bound_host_drops_only_its_oldest_retired_journal() {
        let root = TestDir::new();
        for n in 0..MAX_JOURNALS_PER_NODE {
            let file = fs::File::create(root.0.join(format!("{n}.journal"))).unwrap();
            file.set_modified(std::time::UNIX_EPOCH + Duration::from_secs(100 - n as u64)).unwrap();
        }
        let store = Store::create(&root.0, fixture_request().to_string(), Some(fixture_binding())).unwrap();
        assert!(store.path.exists());
        let oldest = MAX_JOURNALS_PER_NODE - 1;
        assert!(!root.0.join(format!("{oldest}.journal")).exists());
        assert!((0..oldest).all(|n| root.0.join(format!("{n}.journal")).exists()));
    }

    #[test]
    fn nonprivate_directory_rejected() {
        let root = TestDir::new();
        fs::set_permissions(&root.0, fs::Permissions::from_mode(0o755)).unwrap();
        assert!(Store::create(&root.0, "{}".into(), None).is_err());
    }

    #[test]
    fn failed_write_preserves_previous_cursor_and_bytes() {
        let root = TestDir::new();
        let mut store = Store::create(&root.0, "{}".into(), None).unwrap();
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
    fn native_retained_start_before_first_boundary_uses_original_seed() {
        let root = TestDir::new();
        let request = fixture_request();
        let session = request["gameId"].as_str().unwrap();
        let binding = fixture_binding();
        let (reference, _) = native_worker();
        assert_eq!(reference.start_game(&request.to_string()).unwrap(), session);
        let start = HostedRecovery::verified_start(&reference, session, &request).unwrap();
        let store = Store::create(&root.0, start, Some(binding.clone())).unwrap();
        let path = store.path.clone();
        reference.recovery_ack(session, 0).unwrap();
        reference.recovery_boundary(session).unwrap();
        let prompt = raw_prompt(&reference, session);
        let views = all_views(&reference, session);
        drop(reference);
        drop(store);
        let store = Store::reopen(&path, true).unwrap();
        assert!(store.history.boundary.is_none());
        let journal = RetainedJournal { binding: serde_json::from_value(binding).unwrap(), store };
        let (fresh, _) = native_worker();
        let cancel = Arc::new(AtomicBool::new(false));
        let (mut active, offset) = HostedRecovery::resume(journal, &fresh, session, &request, &cancel).unwrap();
        assert_eq!(offset, 0);
        assert_eq!(raw_prompt(&fresh, session), prompt);
        assert_eq!(all_views(&fresh, session), views);
        active.reserve_prompt(prompt["promptId"].as_u64().unwrap() as u32).unwrap();
        active.submit(&fresh, session, &answer(&prompt).to_string()).unwrap();
        assert_eq!(active.store.history.sequence(), 1);
        active.invalidate().unwrap();
        assert!(!path.exists());
        println!("NATIVE_RETAINED_INITIAL_BOUNDARY_RECOVERY_PASS");
    }

    #[test]
    #[ignore = "requires Linux native Forge worker and matching assets"]
    fn native_worker_loss_before_and_after_durable_commit() {
        let root = TestDir::new();
        let cancel = Arc::new(AtomicBool::new(false));
        let (engine, _) = native_worker();
        let request = fixture_request();
        let session = engine.start_game(&request.to_string()).unwrap();
        let mut recovery = HostedRecovery::start(&root.0, &engine, &session, &request, None).unwrap();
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
        let uncommitted = HostedRecovery::next_entry(&engine, &session, sequence, &action, DECISION_TIMEOUT).unwrap();
        engine.kill_test_worker();
        recovery.restore_with(&engine, &session, &cancel, || Ok(native_worker().0)).unwrap();
        assert_eq!(raw_prompt(&engine, &session), p);
        assert_eq!(all_views(&engine, &session), views);
        assert_eq!(recovery.store.history.sequence(), sequence-1);
        // Deliberately submit again at the restored prompt, like a new user
        // response. The host must not have automatically applied this input.
        engine.submit_action(&session, &action.to_string()).unwrap();
        let committed = HostedRecovery::next_entry(&engine, &session, sequence, &action, DECISION_TIMEOUT).unwrap();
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
        let reference_entry = HostedRecovery::next_entry(&reference, &session, next, &action, DECISION_TIMEOUT).unwrap();
        reference.recovery_ack(&session, next).unwrap();
        let mut reference_history = recovery.store.history.clone();
        reference_history.append_entry(reference_entry.clone()).unwrap();
        let reference_boundary = decode(&reference.recovery_export(
            &session, &reference_history.journal(next as usize)).unwrap()).unwrap();
        let expected_views = all_views(&reference, &session);
        let expected_prompt = reference_boundary["prompt"].clone();
        drop(reference);
        engine.submit_action(&session, &action.to_string()).unwrap();
        let entry = HostedRecovery::next_entry(&engine, &session, next, &action, DECISION_TIMEOUT).unwrap();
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
        let mut recovery = HostedRecovery::start(&root.0, &engine, &session, &request, None).unwrap();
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
        let entry = HostedRecovery::next_entry(&reference, &session, sequence, &action, DECISION_TIMEOUT).unwrap();
        reference.recovery_ack(&session, sequence).unwrap();
        let mut expected_history = recovery.store.history.clone();
        expected_history.append_entry(entry.clone()).unwrap();
        let expected = decode(&reference.recovery_export(&session, &expected_history.journal(sequence as usize)).unwrap()).unwrap();
        let views = all_views(&reference, &session);
        drop(reference);
        drop(expected_history);
        drop(snapshot);

        engine.submit_action(&session, &action.to_string()).unwrap();
        assert_eq!(HostedRecovery::next_entry(&engine, &session, sequence, &action, DECISION_TIMEOUT).unwrap(), entry);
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
            let mut active = HostedRecovery::start(&root.0, &engine, &session, &request, None).unwrap();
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
            let entry = HostedRecovery::next_entry(&reference, &session, seq, &action, DECISION_TIMEOUT).unwrap();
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
        assert!(HostedRecovery::start_or_continue(&root.0, &engine, &session, &request, None).unwrap().is_none());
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
    fn pending_snapshot_is_asked_for_again() {
        let mut replies = vec![Ok("boundary"), Err("snapshot pending: a.B.c:1".to_owned()), Err("snapshot pending: ".to_owned())];
        assert_eq!(await_prompt("slow", || replies.pop().unwrap()).unwrap(), "boundary");
        assert!(replies.is_empty());
        let mut calls = 0;
        let failed = await_prompt("broken", || { calls += 1; Err::<(), _>("snapshot failed: x".to_owned()) });
        assert_eq!((failed.unwrap_err().as_str(), calls), ("snapshot failed: x", 1));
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
            store: Store::create(&root.0, "{}".into(), None).unwrap(),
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
        let mut recovery = HostedRecovery::start(&root.0, &engine, &session, &request, None).unwrap();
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
                None,
                None,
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
            assert!(old.last_taken_prompt_id.is_some_and(|taken| taken > 0 && taken < old.prompt_id));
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
                    AgentMessage::Prompt(prompt) if seat==0 && prompt.prompt_id>restored.prompt_id=>break prompt,
                    AgentMessage::Prompt(prompt) if prompt.prompt_id>restored.prompt_id=>{
                        let action=serde_json::from_value(answer(&serde_json::to_value(&prompt).unwrap())).unwrap();
                        txs[seat].send(ClientToServerMessage::Response {prompt_id:prompt.prompt_id,action}).unwrap();
                    }
                    _=>{}
                }
            };
            assert!(stale_rejected);
            assert_eq!(advanced.last_taken_prompt_id, Some(restored.prompt_id));
            txs[1].send(ClientToServerMessage::Directive {directive:DirectiveInput::Concede}).unwrap();
            let reissued=loop {
                let (seat,msg)=prompt_rx.recv_timeout(Duration::from_secs(60)).unwrap();
                match msg {
                    AgentMessage::Prompt(prompt) if seat==0 && prompt.prompt_id>advanced.prompt_id=>break prompt,
                    _=>{}
                }
            };
            assert_eq!(serde_json::to_value(&reissued.input).unwrap()["type"],serde_json::to_value(&advanced.input).unwrap()["type"]);
            assert_eq!(reissued.last_taken_prompt_id, Some(restored.prompt_id),"a concession takes no answer of another seat");
            let advanced=advanced.prompt_id;
            println!("HOSTED_LOOP_NATIVE_RECOVERY_PASS old={} restored={} next={advanced}",old.prompt_id,restored.prompt_id);
        }));
        cancel.store(true,std::sync::atomic::Ordering::Relaxed);
        let outcome=thread.join().unwrap();
        if let Err(panic)=result { std::panic::resume_unwind(panic); }
        outcome.unwrap();
        assert_eq!(fs::read_dir(&root.0).unwrap().count(),0,"explicit leave must invalidate journal");
    }
}
