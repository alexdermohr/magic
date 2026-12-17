//! Bounded post-game diagnostics. Never a source of replay or recovery truth.
//! Only typed metadata is retained; no private card identities, raw actions,
//! deck contents, snapshots, player names, or free-form protocol errors.
use manabrew_protocol::{
    game::{CardView, GameViewDto, StepKind, ZoneKind},
    prompts::{
        common::AvailableActionKind, ChooseBlockersOutput, ChooseActionOutput, ChooseCardsOutput,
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

// Describe public evidence only. Forge alone decides legality. Never infer
// a legal block from an untapped creature, or a voluntary pass from no prompt.
fn combat_context(state: &GameViewDto) -> Value {
    const LIMIT: usize = 48;
    let mut creatures = Vec::new();
    let mut total = 0usize;
    for card in state.zones.iter().filter(|z| z.zone == ZoneKind::Battlefield)
        .flat_map(|z| &z.cards) {
        let CardView::Visible(c) = card else { continue };
        if !c.is_attacking && !c.types.iter().any(|t| t.eq_ignore_ascii_case("creature")) {
            continue;
        }
        total += 1;
        if creatures.len() >= LIMIT { continue; }
        let name = &c.identity.name;
        let public_name = (!c.is_face_down && name.len() <= 128
            && !name.chars().any(char::is_control)).then_some(name);
        let traits: Vec<_> = ["Flying", "Reach", "Menace", "Fear", "Intimidate",
            "Shadow", "Horsemanship", "Trample", "Double strike", "First strike"]
            .into_iter().filter(|k| !c.is_face_down && c.keywords.iter().chain(&c.granted_keywords)
                .any(|v| v.eq_ignore_ascii_case(k))).collect();
        creatures.push(json!({
            "seat":seat(&c.controller_id), "name":public_name, "tapped":c.tapped,
            "attacking":c.is_attacking, "target_seat":c.attack_target_id.as_deref().and_then(seat),
            "power":c.power.as_deref().and_then(|p| p.parse::<i32>().ok()),
            "toughness":c.toughness.as_deref().and_then(|p| p.parse::<i32>().ok()),
            "traits":traits
        }));
    }
    json!({
        "life":state.players.iter().take(16).map(|p| (seat(&p.id),p.life)).collect::<Vec<_>>(),
        "assignments":state.combat_assignments.len(), "creatures":creatures, "total":total
    })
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
            PromptInput::ChooseBlockers(input) => json!({
                "attackers": input.attackers.len(),
                "available": input.available_blocker_ids.len(),
                "max_total": input.max_total_blockers,
                "options": input.attackers.iter().take(32).map(|a| json!({
                    "valid": a.valid_blocker_ids.len(), "min": a.min_blockers,
                    "max": a.max_blockers, "required": a.must_be_blocked
                })).collect::<Vec<_>>(),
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
        let mut public = json!({
            "turn": state.turn, "step": state.step, "active_seat": seat(&state.active_player_id),
            "priority_seat": seat(&state.priority_player_id), "stack_depth": state.stack.len(),
            "public_sagas_on_stack": sagas
        });
        if matches!(state.step, StepKind::CombatDeclareAttackers | StepKind::CombatDeclareBlockers
            | StepKind::CombatFirstStrikeDamage | StepKind::CombatDamage) {
            public["combat"] = combat_context(state);
        }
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
            PromptOutput::ChooseBlockers(ChooseBlockersOutput::DeclareBlockers { assignments }) =>
                json!({"kind":"declare_blockers","assignments":assignments.len()}),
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
    fn public_combat_separates_offer_from_pass_and_hides_private_fields() {
        let dir = Temp::new();
        let mut audit = DecisionAudit::with_root(Some(dir.0.clone()), &Uuid::new_v4().to_string());
        let mut card = CardDto {
            id: "SECRET_ID".into(), controller_id: "player-2".into(),
            identity: CardIdentity { name: "Urtet".into(), ..Default::default() },
            is_attacking: true, attack_target_id: Some("player-1".into()),
            keywords: vec!["Flying".into(), "SECRET_TEXT".into()], ..Default::default()
        };
        let mut cards = vec![CardView::Visible(card.clone())];
        card.is_face_down = true;
        card.identity.name = "SECRET_FACE".into();
        card.is_attacking = false;
        card.types = vec!["Creature".into()];
        card.tapped = true;
        cards.extend(vec![CardView::Visible(card); 50]);
        let view = GameViewDto {
            step: StepKind::CombatDeclareAttackers,
            zones: vec![ZoneDto {zone:ZoneKind::Battlefield, owner_id:"player-2".into(),cards,count:51}],
            ..Default::default()
        };
        audit.public_state(&view);
        let prompt: AgentPrompt = serde_json::from_value(json!({
            "promptId":11, "decidingPlayerId":"player-1",
            "input":{"type":"chooseBlockers","availableBlockerIds":["SECRET_B"],
                "attackers":[{"attackerId":"SECRET_A","validBlockerIds":["SECRET_B"],
                "minBlockers":1,"mustBeBlocked":false}], "error":"SECRET_ERROR"}
        })).unwrap();
        audit.prompt(&prompt);
        audit.received(1,11,&PromptOutput::ChooseBlockers(
            ChooseBlockersOutput::DeclareBlockers { assignments:vec![] }),Some(&prompt));
        let events: Vec<Value> = audit.events.iter()
            .map(|line| serde_json::from_slice(line).unwrap()).collect();
        let combat = &events[0]["metadata"]["combat"];
        assert_eq!(combat["total"],51);
        assert_eq!(combat["creatures"].as_array().unwrap().len(),48);
        assert_eq!(combat["creatures"][0]["target_seat"],1);
        assert_eq!(combat["creatures"][0]["traits"],json!(["Flying"]));
        assert_eq!(combat["creatures"][1]["tapped"],true);
        assert_eq!(combat["creatures"][1]["traits"],json!([]));
        assert_eq!(events[1]["metadata"]["offer"]["options"][0]["valid"],1);
        assert_eq!(events[2]["metadata"]["response"]["assignments"],0);
        assert!(!json!(events).to_string().contains("SECRET"));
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

    #[test]
    #[ignore = "requires an existing native Forge worker and matching assets"]
    fn real_hosted_game_over_archives_without_recovery_journal() {
        use super::super::{run_hosted_engine_game_inner, ForgeEngine};
        use crate::host::EngineClock;
        use manabrew_protocol::{
            deck_dto::{Deck, DeckCard, DeckCardIdentity},
            transport::{AgentMessage, ClientToServerMessage, DirectiveInput},
        };
        use std::{process::{Command, Stdio}, sync::{Arc, atomic::{AtomicBool, Ordering}, mpsc}, thread};
        let root = Temp::new();
        ensure_private_directory(&root.0).unwrap();
        let recovery_root = root.0.clone();
        let game_id = Uuid::new_v4().to_string();
        let thread_game = game_id.clone();
        let (prompt_tx, prompt_rx) = mpsc::channel();
        let (over_tx, over_rx) = mpsc::channel();
        let mut txs = Vec::new();
        let mut rxs = Vec::new();
        for seat in 0..2 {
            let (tx, rx) = mpsc::channel();
            txs.push(tx);
            rxs.push((seat, rx));
        }
        let cancel = Arc::new(AtomicBool::new(false));
        let worker_cancel = Arc::clone(&cancel);
        let thread = thread::spawn(move || {
            let card = |name: &str| DeckCard {
                identity: DeckCardIdentity { name:name.into(), ..Default::default() },
                ..Default::default()
            };
            let decks = (0..2).map(|seat| Deck {
                name: format!("SYNTHETIC_DECK_{seat}"),
                cards: (0..99).map(|n| card(if n<50 {"Forest"} else {"Llanowar Elves"})).collect(),
                commanders: Some(vec![card("Ghalta, Primal Hunger")]),
                ..Default::default()
            }).collect();
            run_hosted_engine_game_inner(
                thread_game, vec!["SYNTHETIC_PLAYER_A".into(),"SYNTHETIC_PLAYER_B".into()],
                decks, vec![None;2], true, "Commander".into(), None,
                vec![], vec![], 40, prompt_tx, rxs, over_tx, worker_cancel,
                EngineClock::default(),
                || {
                    let binary = std::env::var_os("MANABREW_TEST_NATIVE_NODE").expect("existing native node");
                    let assets = std::env::var_os("MANABREW_TEST_NATIVE_ASSETS").expect("matching assets");
                    let child = Command::new(binary).arg("--forge-engine-worker").arg(assets)
                        .stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped())
                        .spawn().expect("native worker");
                    ForgeEngine::from_test_worker(child)
                },
                Some(recovery_root), None, None,
            )
        });
        let result=std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
            let started=Instant::now();
            let mut answered=0;
            let mut conceded=false;
            let mut saw_live_journal=false;
            let mut saw_game_over=false;
            let mut seen=HashSet::new();
            while started.elapsed()<Duration::from_secs(120) {
                if let Ok(over)=over_rx.try_recv() {
                    assert_eq!(over.game_id,game_id);
                    saw_game_over=true;
                    break;
                }
                let Ok((seat,msg))=prompt_rx.recv_timeout(Duration::from_secs(2)) else {continue};
                let AgentMessage::Prompt(prompt)=msg else {continue};
                if conceded {continue;}
                assert!(seat<2);
                if !seen.insert((seat,prompt.prompt_id)) {continue;}
                saw_live_journal |= fs::read_dir(&root.0).unwrap()
                    .any(|e|e.unwrap().path().extension().is_some_and(|x|x=="journal"));
                let p=serde_json::to_value(&prompt).unwrap();
                let input=&p["input"];
                let kind=input["type"].as_str().unwrap();
                if kind=="chooseAction" && answered>=10 {
                    txs[1].send(ClientToServerMessage::Directive{directive:DirectiveInput::Concede}).unwrap();
                    conceded=true;
                    continue;
                }
                let output=match kind {
                    "diceRolled"=>json!({"type":"diceRolledAcknowledged"}),
                    "chooseStartingPlayer"=>json!({"type":"chooseStartingPlayerDecision","playerId":prompt.deciding_player_id}),
                    "mulligan"=>json!({"type":"mulliganDecision","keep":true}),
                    "mulliganPutBack"=>json!({"type":"mulliganPutBackDecision","cardIds":[]}),
                    "chooseAction"=>json!({"type":"pass"}),
                    "chooseAttackers"=>json!({"type":"declareAttackers","assignments":[]}),
                    "chooseBlockers"=>json!({"type":"declareBlockers","assignments":[]}),
                    "revealCards"=>json!({"type":"revealCardsAcknowledged"}),
                    _=>panic!("unexpected fixture prompt {kind}"),
                };
                let action:PromptOutput=serde_json::from_value(json!({"type":kind,"output":output})).unwrap();
                txs[seat].send(ClientToServerMessage::Response{prompt_id:prompt.prompt_id,action}).unwrap();
                answered+=1;
            }
            assert!(saw_live_journal,"actual live recovery journal was not observed");
            assert!(conceded && saw_game_over,"regular game-over publication missing");
            println!("HOSTED_GAME_OVER game_id={game_id} answers={answered} elapsed_ms={}",started.elapsed().as_millis());
        }));
        if result.is_err() {cancel.store(true,Ordering::Relaxed);}
        let outcome=thread.join().unwrap();
        if let Err(panic)=result {std::panic::resume_unwind(panic);}
        outcome.unwrap();
        assert!(!fs::read_dir(&root.0).unwrap().any(|e|e.unwrap().path().extension().is_some_and(|x|x=="journal")),
            "normal completion must invalidate recovery journal");
        let archive_root=root.0.join("decision-audit-v1");
        let files:Vec<_>=fs::read_dir(&archive_root).unwrap().map(|e|e.unwrap().path()).collect();
        assert_eq!(files.len(),1);
        let bytes=fs::read(&files[0]).unwrap();
        assert!(bytes.len()<=MAX_ARCHIVE_BYTES);
        let text=std::str::from_utf8(&bytes).unwrap();
        let rows:Vec<Value>=text.lines().map(|line|serde_json::from_str(line).unwrap()).collect();
        assert_eq!(rows[0]["game_id"],game_id);
        assert_eq!(rows[0]["records"].as_u64().unwrap() as usize,rows.len()-1);
        assert_eq!(rows[0]["dropped"],0);
        for event in ["prompt_observed","prompt_enqueued","response_received","submit_ok","public_state","directive_received","game_over","loop_exit"] {
            assert!(rows.iter().any(|row|row["event"]==event),"missing {event}");
        }
        for forbidden in ["SYNTHETIC_DECK_","SYNTHETIC_PLAYER_","Llanowar Elves","engine-card-","chosenCardIds","startRequest"] {
            assert!(!text.contains(forbidden),"unexpected private payload {forbidden}");
        }
        println!("HOSTED_ARCHIVE_PASS game_id={game_id} records={} bytes={} recovery_journal_absent=true",rows.len()-1,bytes.len());
    }

    #[test]
    #[ignore = "explicit timing probe; not a deterministic pass/fail performance threshold"]
    fn bounded_projection_cost_probe() {
        use manabrew_protocol::game::{CardDto, CardIdentity, ZoneDto};
        // Use the real serialized protocol shape, not a mock event string.
        let mut cards=Vec::new();
        let mut actions=Vec::new();
        for i in 0..150 {
            let id=format!("private-card-{i}");
            cards.push(CardView::Visible(CardDto {id:id.clone(),identity:CardIdentity{name:"SECRET_FIXTURE_CARD".into(),..Default::default()},types:vec!["Creature".into()],..Default::default()}));
            if i<50 { actions.push(json!({"type":"cast","id":format!("action-{i}"),"cardId":id,"mode":{"type":"normal"},"label":"Cast fixture"})); }
        }
        let prompt:AgentPrompt=serde_json::from_value(json!({"promptId":1,"decidingPlayerId":"player-0","input":{"type":"chooseAction","actions":actions}})).unwrap();
        let view=GameViewDto{zones:vec![ZoneDto{zone:ZoneKind::Hand,owner_id:"player-0".into(),cards,count:150}],..Default::default()};
        let root=Temp::new();
        let game=Uuid::new_v4().to_string();
        let mut audit=DecisionAudit::with_root(Some(root.0.clone()),&game);
        let loops=1000u128;
        let start=Instant::now();
        for _ in 0..loops {
            audit.prompt(&prompt);
            audit.offer_context(&prompt,&view);
            audit.public_state(&view);
        }
        let total=start.elapsed();
        assert!(audit.events.len()<=MAX_RECORDS && audit.bytes<=MAX_EVENT_BYTES);
        let started=Instant::now();
        drop(audit);
        println!("AUDIT_COST loops={loops} projection_us_per_prompt={} archive_ms={}",total.as_micros()/loops,started.elapsed().as_millis());
    }
}
