//! Bounded post-game diagnostics. Never a source of replay or recovery truth.
//! Only typed metadata is retained; no private card identities, raw actions,
//! deck contents, snapshots, player names, or free-form protocol errors.
use manabrew_protocol::{
    game::{CardView, GameViewDto, ZoneKind},
    prompts::{
        common::AvailableActionKind, ChooseActionOutput, ChooseCardsOutput,
        PayManaCostOutput, PromptInput, PromptOutput,
    },
    transport::AgentPrompt,
};
use serde_json::{json, Value};
use std::{
    collections::{HashSet, VecDeque},
    fs::{self, DirBuilder, File, OpenOptions},
    io::{self, Write},
    path::{Path, PathBuf},
    sync::Mutex,
    time::{Duration, Instant, SystemTime, UNIX_EPOCH},
};
use uuid::Uuid;

const MAX_RECORDS: usize = 4096;
const MAX_ARCHIVE_BYTES: usize = 1024 * 1024;
// The header contains only fixed-width ids, bounded counters and build version.
const MAX_EVENT_BYTES: usize = MAX_ARCHIVE_BYTES - 4096;
const MAX_ARCHIVES: usize = 16;
const MAX_AGE: Duration = Duration::from_secs(7 * 24 * 3600);
static ARCHIVE_LOCK: Mutex<()> = Mutex::new(());

pub(super) struct DecisionAudit {
    root: Option<PathBuf>,
    game_id: Option<Uuid>,
    segment: Uuid,
    started: Instant,
    started_unix: u64,
    sequence: u64,
    dropped: u64,
    bytes: usize,
    events: VecDeque<Vec<u8>>,
    last_public: Option<Value>,
}

fn seat(id: &str) -> Option<usize> {
    id.strip_prefix("player-")?.parse().ok()
}

fn prompt_kind(input: &PromptInput) -> &'static str {
    match input {
        PromptInput::ChooseStartingPlayer(_) => "chooseStartingPlayer",
        PromptInput::Mulligan(_) => "mulligan",
        PromptInput::MulliganPutBack(_) => "mulliganPutBack",
        PromptInput::ChooseAction(_) => "chooseAction",
        PromptInput::ChooseAttackers(_) => "chooseAttackers",
        PromptInput::ChooseBlockers(_) => "chooseBlockers",
        PromptInput::ChooseBoardTargets(_) => "chooseBoardTargets",
        PromptInput::ChooseBoolean(_) => "chooseBoolean",
        PromptInput::ChooseFromSelection(_) => "chooseFromSelection",
        PromptInput::GameOver(_) => "gameOver",
        PromptInput::RevealCards(_) => "revealCards",
        PromptInput::Scry(_) => "scry",
        PromptInput::ChooseColor(_) => "chooseColor",
        PromptInput::ChooseNumber(_) => "chooseNumber",
        PromptInput::ChooseDamageAssignmentOrder(_) => "chooseDamageAssignmentOrder",
        PromptInput::ChooseCombatDamageAssignment(_) => "chooseCombatDamageAssignment",
        PromptInput::PayManaCost(_) => "payManaCost",
        PromptInput::ChooseCards(_) => "chooseCards",
        PromptInput::Reorder(_) => "reorder",
        PromptInput::DiceRolled(_) => "diceRolled",
    }
}

fn action_kind(kind: &AvailableActionKind) -> &'static str {
    match kind {
        AvailableActionKind::Cast { label, .. } if label.starts_with("Play ") => "play",
        AvailableActionKind::Cast { .. } => "cast",
        AvailableActionKind::ActivateAbility(_) => "activate",
        AvailableActionKind::UndoMana { .. } => "undoMana",
    }
}

impl DecisionAudit {
    pub(super) fn new(persistent_root: Option<&Path>, game_id: &str) -> Self {
        // Separate directory and lifetime, even when reusing the existing
        // persistent volume. An explicit root also works without recovery.
        let root = std::env::var_os("MANABREW_DECISION_AUDIT_DIR")
            .filter(|value| !value.is_empty())
            .map(PathBuf::from)
            .or_else(|| persistent_root.map(|path| path.join("decision-audit-v1")));
        Self::with_root(root, game_id)
    }

    fn with_root(root: Option<PathBuf>, game_id: &str) -> Self {
        Self {
            root, game_id: Uuid::parse_str(game_id).ok(), segment: Uuid::new_v4(),
            started: Instant::now(),
            started_unix: SystemTime::now().duration_since(UNIX_EPOCH).unwrap_or_default().as_secs(),
            sequence: 0, dropped: 0, bytes: 0, events: VecDeque::new(), last_public: None,
        }
    }

    fn enabled(&self) -> bool {
        self.root.is_some() && self.game_id.is_some()
    }

    fn record(&mut self, kind: &'static str, metadata: Value) {
        if !self.enabled() { return; }
        self.sequence = self.sequence.saturating_add(1);
        let Ok(line) = serde_json::to_vec(&json!({
            "sequence": self.sequence, "elapsed_ms": self.started.elapsed().as_millis() as u64,
            "event": kind, "metadata": metadata
        })) else { return; };
        let size = line.len() + 1;
        if size > MAX_EVENT_BYTES {
            self.dropped = self.dropped.saturating_add(1);
            return;
        }
        while self.events.len() >= MAX_RECORDS || self.bytes + size > MAX_EVENT_BYTES {
            let Some(old) = self.events.pop_front() else { break; };
            self.bytes -= old.len() + 1;
            self.dropped = self.dropped.saturating_add(1);
        }
        self.bytes += size;
        self.events.push_back(line);
    }

    pub(super) fn mark(&mut self, kind: &'static str) {
        self.record(kind, json!({}));
    }

    pub(super) fn prompt(&mut self, prompt: &AgentPrompt) {
        if !self.enabled() { return; }
        let detail = match &prompt.input {
            PromptInput::ChooseAction(input) => json!({
                "actions": input.actions.len(),
                "cast_actions": input.actions.iter().filter(|a| action_kind(&a.kind) == "cast").count(),
                "play_actions": input.actions.iter().filter(|a| action_kind(&a.kind) == "play").count(),
            }),
            PromptInput::ChooseCards(input) => json!({
                "candidates": input.cards.len(), "min": input.min, "max": input.max
            }),
            PromptInput::PayManaCost(input) => json!({
                "payment_actions": input.actions.len(), "can_confirm_from_pool": input.can_confirm_from_pool,
                "cancellable": input.cancellable
            }),
            _ => json!({}),
        };
        self.record("prompt_observed", json!({
            "prompt_id": prompt.prompt_id, "seat": seat(&prompt.deciding_player_id),
            "kind": prompt_kind(&prompt.input), "offer": detail
        }));
    }

    // Only classify offered actions using a state already prepared for that
    // seat. Hidden identities, ids and all snapshot contents are discarded.
    pub(super) fn offer_context(&mut self, prompt: &AgentPrompt, state: &GameViewDto) {
        if !self.enabled() { return; }
        let PromptInput::ChooseAction(input) = &prompt.input else { return; };
        let mut visible = HashSet::new();
        let mut creatures = HashSet::new();
        for card in state.zones.iter().flat_map(|z| &z.cards) {
            let CardView::Visible(card) = card else { continue; };
            if card.is_face_down { continue; }
            visible.insert(card.id.as_str());
            if card.types.iter().any(|kind| kind == "Creature") {
                creatures.insert(card.id.as_str());
            }
        }
        let mut creature_actions = 0;
        let mut unknown_actions = 0;
        for action in &input.actions {
            if let AvailableActionKind::Cast { card_id, label, .. } = &action.kind {
                if label.starts_with("Play ") { continue; }
                if creatures.contains(card_id.as_str()) { creature_actions += 1; }
                else if !visible.contains(card_id.as_str()) { unknown_actions += 1; }
            }
        }
        self.record("offer_context", json!({
            "prompt_id": prompt.prompt_id, "seat": seat(&prompt.deciding_player_id),
            "creature_cast_actions": creature_actions, "unclassified_cast_actions": unknown_actions
        }));
    }

    // Public phase/priority and public Sagas on the stack. A card name is
    // retained only if independently present as visible, face-up battlefield
    // data in the observer view. Never read a hand, library or prompt source
    // identity to populate this context.
    pub(super) fn public_state(&mut self, state: &GameViewDto) {
        if !self.enabled() { return; }
        let mut sagas = Vec::new();
        for item in &state.stack {
            if sagas.len() == 4 { break; }
            let Some(card) = state.zones.iter()
                .filter(|zone| zone.zone == ZoneKind::Battlefield)
                .flat_map(|zone| &zone.cards)
                .find_map(|card| match card {
                    CardView::Visible(card) if card.id == item.source_id && !card.is_face_down
                        && card.final_chapter.is_some() => Some(card),
                    _ => None,
                }) else { continue; };
            let name = &card.identity.name;
            if name.is_empty() || name.len() > 128 || name.chars().any(char::is_control) { continue; }
            sagas.push(json!({
                "name": name, "controller": seat(&card.controller_id),
                "lore": card.counters.get("Lore"), "final_chapter": card.final_chapter
            }));
        }
        let public = json!({
            "turn": state.turn, "step": state.step, "active_seat": seat(&state.active_player_id),
            "priority_seat": seat(&state.priority_player_id), "stack_depth": state.stack.len(),
            "public_sagas_on_stack": sagas
        });
        if self.last_public.as_ref() != Some(&public) {
            self.last_public = Some(public.clone());
            self.record("public_state", public);
        }
    }

    pub(super) fn received(&mut self, who: usize, prompt_id: u32,
                          response: &PromptOutput, open: Option<&AgentPrompt>) {
        if !self.enabled() { return; }
        let detail = match response {
            PromptOutput::ChooseAction(ChooseActionOutput::Pass { until, exhaust_stack }) =>
                json!({"kind":"pass", "until":until.is_some(), "exhaust_stack":exhaust_stack}),
            PromptOutput::ChooseAction(ChooseActionOutput::Act { action_id }) => {
                let selected = open.filter(|p| p.prompt_id == prompt_id)
                    .and_then(|p| match &p.input {
                        PromptInput::ChooseAction(input) => input.actions.iter()
                            .find(|a| a.id == *action_id).map(|a| action_kind(&a.kind)),
                        _ => None
                    });
                json!({"kind":"act", "action_class":selected})
            }
            PromptOutput::PayManaCost(PayManaCostOutput::Act { .. }) => json!({"kind":"payment_act"}),
            PromptOutput::PayManaCost(PayManaCostOutput::Pay { auto }) => json!({"kind":"pay","auto":auto}),
            PromptOutput::PayManaCost(PayManaCostOutput::Cancel) => json!({"kind":"cancel"}),
            PromptOutput::ChooseCards(ChooseCardsOutput::ChooseCardsDecision { chosen_card_ids }) =>
                json!({"kind":"choose_cards","selected":chosen_card_ids.len()}),
            _ => json!({"kind":"other"}),
        };
        self.record("response_received", json!({"seat":who, "prompt_id":prompt_id, "response":detail}));
    }

    pub(super) fn rejected(&mut self, who: usize, prompt_id: u32, reason: &'static str) {
        self.record("response_rejected", json!({"seat":who,"prompt_id":prompt_id,"reason":reason}));
    }

    pub(super) fn submitted(&mut self, who: usize, prompt_id: u32, fenced: bool) {
        // Successful host submission is NOT proof of client reception. A
        // fence can also follow storage abandonment; do not call it a commit.
        self.record("submit_ok", json!({"seat":who,"prompt_id":prompt_id,"prompt_fenced":fenced}));
    }

    pub(super) fn enqueued(&mut self, who: usize, prompt_id: u32) {
        self.record("prompt_enqueued", json!({"seat":who,"prompt_id":prompt_id}));
    }

    pub(super) fn directive(&mut self, who: usize, concede: bool) {
        self.record("directive_received", json!({"seat":who,"concede":concede}));
    }

    fn archive(&self) -> io::Result<()> {
        let (Some(root), Some(game)) = (&self.root, self.game_id) else { return Ok(()); };
        if self.events.is_empty() { return Ok(()); }
        let _lock = ARCHIVE_LOCK.lock().map_err(|_| io::Error::other("audit archive lock"))?;
        ensure_private_directory(root)?;
        prune(root)?;
        let stem = format!("audit-{game}_{}", self.segment);
        let temp = root.join(format!("{stem}.partial"));
        let final_path = root.join(format!("{stem}.jsonl"));
        let mut options = OpenOptions::new();
        options.create_new(true).write(true);
        #[cfg(unix)] {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let mut file = options.open(&temp)?;
        let result = (|| {
            let header = serde_json::to_vec(&json!({
                "schema":1,"game_id":game.to_string(),"segment":self.segment.to_string(),"native_version":env!("CARGO_PKG_VERSION"),
                "started_unix":self.started_unix,"records":self.events.len(),"dropped":self.dropped,
                "archive_complete":true
            })).map_err(io::Error::other)?;
            if header.len() + 1 + self.bytes > MAX_ARCHIVE_BYTES {
                return Err(io::Error::other("audit archive limit"));
            }
            file.write_all(&header)?;
            file.write_all(b"\n")?;
            for line in &self.events {
                file.write_all(line)?;
                file.write_all(b"\n")?;
            }
            file.sync_all()?;
            drop(file);
            fs::rename(&temp, final_path)?;
            #[cfg(unix)]
            File::open(root)?.sync_all()?;
            Ok(())
        })();
        if result.is_err() { let _ = fs::remove_file(temp); }
        result
    }
}

impl Drop for DecisionAudit {
    fn drop(&mut self) {
        // Diagnostics never gate gameplay, ACKs, recovery, or release.
        if let Err(error) = self.archive() {
            tracing::warn!(game_id=?self.game_id, kind=?error.kind(), "decision audit archive unavailable");
        }
    }
}

fn ensure_private_directory(root: &Path) -> io::Result<()> {
    let mut builder = DirBuilder::new();
    #[cfg(unix)] {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    match builder.create(root) {
        Ok(()) => {}
        Err(error) if error.kind() == io::ErrorKind::AlreadyExists => {}
        Err(error) => return Err(error),
    }
    let metadata = fs::symlink_metadata(root)?;
    if !metadata.is_dir() {
        return Err(io::Error::other("audit root is not a directory"));
    }
    #[cfg(unix)] {
        use std::os::unix::fs::PermissionsExt;
        if metadata.permissions().mode() & 0o077 != 0 {
            return Err(io::Error::other("audit root is not private"));
        }
    }
    Ok(())
}

fn is_archive_name(name: &str) -> bool {
    let Some(stem) = name.strip_prefix("audit-")
        .and_then(|n| n.strip_suffix(".jsonl").or_else(|| n.strip_suffix(".partial"))) else { return false; };
    let Some((game, segment)) = stem.split_once('_') else { return false; };
    Uuid::parse_str(game).is_ok() && Uuid::parse_str(segment).is_ok()
}

fn prune(root: &Path) -> io::Result<()> {
    let now = SystemTime::now();
    let mut kept = Vec::new();
    for entry in fs::read_dir(root)? {
        let entry = entry?;
        if !entry.file_type()?.is_file() || !is_archive_name(&entry.file_name().to_string_lossy()) {
            continue;
        }
        let modified = entry.metadata()?.modified()?;
        if now.duration_since(modified).is_ok_and(|age| age >= MAX_AGE) {
            fs::remove_file(entry.path())?;
        } else {
            kept.push((modified, entry.path()));
        }
    }
    kept.sort_unstable();
    let remove = kept.len().saturating_sub(MAX_ARCHIVES - 1);
    for (_, path) in kept.into_iter().take(remove) {
        fs::remove_file(path)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use manabrew_protocol::{
        game::{CardDto, CardIdentity, StackObjectDto, ZoneDto},
    };

    struct Temp(PathBuf);
    impl Temp {
        fn new() -> Self {
            Self(std::env::temp_dir().join(format!("manabrew-audit-test-{}", Uuid::new_v4())))
        }
    }
    impl Drop for Temp {
        fn drop(&mut self) { let _ = fs::remove_dir_all(&self.0); }
    }

    #[test]
    fn typed_projection_omits_private_payload_and_retains_public_saga() {
        let dir = Temp::new();
        let game = Uuid::new_v4().to_string();
        let mut audit = DecisionAudit::with_root(Some(dir.0.clone()), &game);
        let secret = CardDto { id:"secret-id".into(),
            identity:CardIdentity { name:"SECRET_LIBRARY_CARD".into(), ..Default::default() },
            ..Default::default() };
        let p: AgentPrompt = serde_json::from_value(json!({
            "promptId":7,"decidingPlayerId":"player-0",
            "sourceCard":secret,
            "input":{"type":"chooseCards","presentation":{"title":"SECRET_TITLE"},
                "cards":[secret],"min":0,"max":1}
        })).expect("real prompt DTO");
        audit.prompt(&p);
        audit.received(0,7,&PromptOutput::ChooseCards(ChooseCardsOutput::ChooseCardsDecision{
            chosen_card_ids: vec!["secret-id".into()]
        }),Some(&p));
        let mut saga = CardDto { id:"public-id".into(),
            identity:CardIdentity { name:"Urza's Saga".into(), ..Default::default() },
            final_chapter:Some(3),controller_id:"player-0".into(),..Default::default() };
        saga.counters.insert("Lore".into(),3);
        let view = GameViewDto { turn:7,
            zones:vec![
                ZoneDto {zone:ZoneKind::Hand,owner_id:"player-0".into(),cards:vec![CardView::Visible(secret)],count:1},
                ZoneDto {zone:ZoneKind::Battlefield,owner_id:"player-0".into(),cards:vec![CardView::Visible(saga)],count:1}
            ],
            stack:vec![StackObjectDto{source_id:"public-id".into(),text:"SECRET_STACK_TEXT".into(),..Default::default()}],
            ..Default::default() };
        audit.public_state(&view);
        audit.public_state(&view);
        assert_eq!(audit.events.len(),3);
        drop(audit);
        let file = fs::read_dir(&dir.0).unwrap().next().unwrap().unwrap().path();
        let text = fs::read_to_string(file).unwrap();
        assert!(text.contains("Urza's Saga") && text.contains("\"lore\":3"));
        for forbidden in ["SECRET_LIBRARY_CARD","secret-id","SECRET_TITLE","SECRET_STACK_TEXT","public-id"] {
            assert!(!text.contains(forbidden), "{forbidden}");
        }
    }

    #[test]
    fn ring_and_archive_limits_and_recovery_isolation() {
        let dir = Temp::new();
        ensure_private_directory(&dir.0).unwrap();
        let unrelated = dir.0.join("retained.journal");
        fs::write(&unrelated,b"unchanged").unwrap();
        for _ in 0..MAX_ARCHIVES+2 {
            let game = Uuid::new_v4().to_string();
            let mut audit = DecisionAudit::with_root(Some(dir.0.clone()), &game);
            for _ in 0..MAX_RECORDS+1 { audit.mark("test"); }
            assert!(audit.events.len() <= MAX_RECORDS && audit.bytes <= MAX_EVENT_BYTES && audit.dropped > 0);
        }
        let archives: Vec<_> = fs::read_dir(&dir.0).unwrap().map(|e| e.unwrap())
            .filter(|e| is_archive_name(&e.file_name().to_string_lossy())).collect();
        assert_eq!(archives.len(),MAX_ARCHIVES);
        for entry in archives {
            assert!(entry.metadata().unwrap().len() <= MAX_ARCHIVE_BYTES as u64);
            #[cfg(unix)] {
                use std::os::unix::fs::PermissionsExt;
                assert_eq!(entry.metadata().unwrap().permissions().mode() & 0o077,0);
            }
        }
        assert_eq!(fs::read(unrelated).unwrap(),b"unchanged");
    }

    #[test]
    fn storage_error_does_not_escape_drop() {
        let dir = Temp::new();
        ensure_private_directory(&dir.0).unwrap();
        let not_dir = dir.0.join("ordinary-file");
        fs::write(&not_dir,b"untouched").unwrap();
        let mut audit = DecisionAudit::with_root(Some(not_dir.clone()), &Uuid::new_v4().to_string());
        audit.mark("cancelled");
        drop(audit);
        assert_eq!(fs::read(not_dir).unwrap(),b"untouched");
    }
}
