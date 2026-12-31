use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};

use manabrew_agent_interface::game_view_dto::{
    CardDto, CardView, GameViewDto, StepKind, TargetingIntent, ZoneKind,
};
use manabrew_agent_interface::prompt::*;

use super::BotAgent;

mod roles;
use roles::Roles;

/// How many recent prompts to remember when detecting a stuck loop.
const LOOP_WINDOW: usize = 6;

fn bot_warn(msg: &str) {
    #[cfg(target_arch = "wasm32")]
    if web_sys::window()
        .and_then(|window| window.local_storage().ok().flatten())
        .and_then(|storage| storage.get_item("manabrew.debugPrompts").ok().flatten())
        .as_deref()
        == Some("1")
    {
        web_sys::console::warn_1(&format!("[wasm-bot] {msg}").into());
    }
    #[cfg(not(target_arch = "wasm32"))]
    tracing::debug!(target: "wasm-bot", "{msg}");
}

/// Baseline AI: casts spells when possible, otherwise passes priority, with a
/// memoized anti-loop heuristic so a stuck `ChooseAction` doesn't repeat the
/// same non-pass choice indefinitely.
#[derive(Default)]
pub struct SimpleAi {
    recent_prompts: VecDeque<String>,
    last_attack_declaration: Vec<(String, String)>,
    failed_attack_targets: HashSet<String>,
    view: Option<GameViewDto>,
    pending_view: Option<String>,
    card_locations: HashMap<String, (usize, usize)>,
    turn: Option<u32>,
    attempted_actions: HashSet<String>,
    payment_attempt: Option<String>,
    payment_manual_attempt: Option<String>,
    payment_life_sources: HashSet<String>,
    has_command_cards: bool,
}

struct Combatant {
    id: String,
    power: i32,
    lethal: i32,
    value: i32,
    deathtouch: bool,
    first_strike: bool,
    double_strike: bool,
    indestructible: bool,
    trample: bool,
}

impl SimpleAi {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn observe_lazy(&mut self, view_json: String) {
        self.pending_view = Some(view_json);
    }

    fn ensure_view(&mut self) {
        if let Some(json) = self.pending_view.take() {
            match serde_json::from_str::<GameViewDto>(&json) {
                Ok(view) => self.observe(view),
                Err(error) => bot_warn(&format!("invalid game view: {error}")),
            }
        }
    }

    fn needs_view(prompt: &PromptInput) -> bool {
        match prompt {
            PromptInput::ChooseAction(input) => input.actions.iter().any(|action| {
                !matches!(
                    &action.kind,
                    AvailableActionKind::UndoMana { .. }
                        | AvailableActionKind::ActivateAbility(ActivatableAbilityInfo {
                            is_mana_ability: true,
                            ..
                        })
                )
            }),
            PromptInput::PayManaCost(_)
            | PromptInput::RevealCards(_)
            | PromptInput::DiceRolled(_)
            | PromptInput::Reorder(_)
            | PromptInput::GameOver(_) => false,
            _ => true,
        }
    }

    /// Detects infinite response loops from the bot
    /// to avoid getting it stuck
    fn looping_on(&mut self, signature: String) -> bool {
        let seen = self.recent_prompts.contains(&signature);
        if seen {
            bot_warn(&format!(
                "loop-breaker engaged on repeated prompt: {signature}"
            ));
        }
        self.remember(signature);
        seen
    }

    fn looping_on_consecutive(&mut self, signature: String) -> bool {
        let consecutive = self.recent_prompts.back() == Some(&signature);
        if consecutive {
            bot_warn(&format!(
                "loop-breaker engaged on consecutive prompt: {signature}"
            ));
        }
        self.remember(signature);
        consecutive
    }

    fn remember(&mut self, signature: String) {
        self.recent_prompts.push_back(signature);
        while self.recent_prompts.len() > LOOP_WINDOW {
            self.recent_prompts.pop_front();
        }
    }

    fn fail_attack_target(&mut self, card_id: &str) {
        if let Some((_, target_id)) = self
            .last_attack_declaration
            .iter()
            .find(|(a, _)| a == card_id)
        {
            self.failed_attack_targets.insert(target_id.clone());
        }
    }

    fn pay_mana_cost(
        &mut self,
        input: &manabrew_protocol::prompts::pay_mana_cost::PayManaCostInput,
    ) -> PayManaCostOutput {
        self.payment_life_sources = input
            .actions
            .iter()
            .filter_map(|action| match &action.kind {
                manabrew_protocol::prompts::common::PaymentActionKind::ActivateManaAbility(
                    info,
                ) if info.is_mana_ability
                    && info.cost.as_deref().is_some_and(|cost| {
                        cost.split(',')
                            .any(|part| part.trim().eq_ignore_ascii_case("Pay 1 life"))
                    }) =>
                {
                    Some(info.card_id.clone())
                }
                _ => None,
            })
            .collect();
        if input.can_confirm_from_pool {
            self.failed_attack_targets.clear();
            self.payment_attempt = None;
            self.payment_manual_attempt = None;
            return PayManaCostOutput::Pay { auto: false };
        }
        let has_usable_action = input.actions.iter().any(|action| {
            !matches!(
                &action.kind,
                manabrew_protocol::prompts::common::PaymentActionKind::UndoMana { .. }
                    | manabrew_protocol::prompts::common::PaymentActionKind::ReleaseResource { .. }
            )
        });
        let already_manual = self.payment_manual_attempt.as_deref() == Some(input.card_id.as_str());
        if !has_usable_action || already_manual {
            self.fail_attack_target(&input.card_id);
            self.payment_attempt = None;
            self.payment_manual_attempt = None;
            return PayManaCostOutput::Cancel;
        }
        if self.payment_attempt.as_deref() != Some(input.card_id.as_str()) {
            self.payment_attempt = Some(input.card_id.clone());
            return PayManaCostOutput::Pay { auto: true };
        }
        let manual_action = input
            .actions
            .iter()
            .find(|action| {
                matches!(
                    &action.kind,
                    manabrew_protocol::prompts::common::PaymentActionKind::UseResource {
                        resource:
                            manabrew_protocol::prompts::common::PaymentResourceKind::Waterbend,
                        ..
                    }
                )
            })
            .or_else(|| {
                input.actions.iter().find(|action| matches!(
                    &action.kind,
                    manabrew_protocol::prompts::common::PaymentActionKind::ActivateManaAbility(info)
                        if info.cost.as_deref().is_some_and(|cost|
                            cost.chars().any(|c| c.is_ascii_digit()))
                ))
            });
        if let Some(action) = manual_action {
            self.payment_manual_attempt = Some(input.card_id.clone());
            PayManaCostOutput::Act {
                action_id: action.id.clone(),
            }
        } else {
            self.fail_attack_target(&input.card_id);
            self.payment_attempt = None;
            PayManaCostOutput::Cancel
        }
    }

    fn card_zone(&self, id: &str) -> Option<ZoneKind> {
        let (zone_index, _) = *self.card_locations.get(id)?;
        self.view
            .as_ref()?
            .zones
            .get(zone_index)
            .map(|zone| zone.zone)
    }

    fn card(&self, id: &str) -> Option<&CardDto> {
        let (zone_index, card_index) = *self.card_locations.get(id)?;
        match self
            .view
            .as_ref()?
            .zones
            .get(zone_index)?
            .cards
            .get(card_index)?
        {
            CardView::Visible(card) => Some(card),
            CardView::Hidden { .. } => None,
        }
    }

    fn card_value(card: &CardDto) -> i32 {
        let power = card
            .power
            .as_deref()
            .and_then(|value| value.parse::<i32>().ok())
            .unwrap_or(0);
        let toughness = card
            .toughness
            .as_deref()
            .and_then(|value| value.parse::<i32>().ok())
            .unwrap_or(0);
        let keyword_value = card
            .keywords
            .iter()
            .map(|keyword| match keyword.to_ascii_lowercase().as_str() {
                "flying" => power * 2,
                "double strike" => power * 3,
                "first strike" | "lifelink" | "trample" => power,
                "deathtouch" => 4,
                "hexproof" | "indestructible" => 3,
                "vigilance" | "menace" => 2,
                _ => 0,
            })
            .sum::<i32>();
        power * 3 + toughness * 2 + card.cmc + keyword_value
    }

    fn action_key(action: &AvailableAction) -> String {
        match &action.kind {
            AvailableActionKind::Cast { card_id, mode, .. } => format!("cast:{card_id}:{mode:?}"),
            AvailableActionKind::ActivateAbility(info) => {
                format!("ability:{}:{}", info.card_id, info.description)
            }
            AvailableActionKind::UndoMana { card_id } => format!("undo:{card_id}"),
        }
    }

    pub fn reconcile_cast_attempt(
        &mut self,
        actions: &[AvailableAction],
        proposed_id: &str,
        executed_id: &str,
    ) -> bool {
        let Some(proposed) = actions.iter().find(|action| action.id == proposed_id) else {
            return false;
        };
        let Some(executed) = actions.iter().find(|action| action.id == executed_id) else {
            return false;
        };
        if !matches!(&proposed.kind, AvailableActionKind::Cast { .. })
            || !matches!(&executed.kind, AvailableActionKind::Cast { .. })
        {
            return false;
        }
        let proposed_key = Self::action_key(proposed);
        let executed_key = Self::action_key(executed);
        if !self.attempted_actions.contains(&proposed_key)
            || self.attempted_actions.contains(&executed_key)
        {
            return false;
        }
        self.attempted_actions.remove(&proposed_key);
        self.attempted_actions.insert(executed_key);
        true
    }

    fn prefers_creatures(&self, player_id: &str) -> bool {
        self.view.as_ref().is_some_and(|view| {
            view.zones
                .iter()
                .filter(|zone| matches!(zone.zone, ZoneKind::Command | ZoneKind::Battlefield))
                .flat_map(|zone| &zone.cards)
                .any(|card| {
                    matches!(
                        card,
                        CardView::Visible(card)
                            if card.owner_id == player_id
                                && card.text.to_ascii_lowercase().contains("creature spells")
                    )
                })
        })
    }

    fn land_colors(card: &CardDto) -> HashSet<char> {
        let mut colors = HashSet::new();
        for subtype in &card.subtypes {
            match subtype.as_str() {
                "Plains" => colors.insert('W'),
                "Island" => colors.insert('U'),
                "Swamp" => colors.insert('B'),
                "Mountain" => colors.insert('R'),
                "Forest" => colors.insert('G'),
                _ => false,
            };
        }
        for segment in card.text.split("Add ").skip(1) {
            for symbol in segment.split(['.', '\n']).next().unwrap_or("").chars() {
                if "WUBRG".contains(symbol) {
                    colors.insert(symbol);
                }
            }
        }
        colors
    }

    fn missing_colors(&self, player_id: &str) -> HashSet<char> {
        let have = self
            .battlefield(player_id)
            .filter(|card| card.types.iter().any(|ty| ty == "Land"))
            .flat_map(Self::land_colors)
            .collect::<HashSet<_>>();
        self.view
            .iter()
            .flat_map(|view| &view.zones)
            .filter(|zone| {
                matches!(zone.zone, ZoneKind::Hand | ZoneKind::Command)
                    && zone.owner_id == player_id
            })
            .flat_map(|zone| &zone.cards)
            .filter_map(|card| match card {
                CardView::Visible(card) => Some(card),
                CardView::Hidden { .. } => None,
            })
            .flat_map(|card| card.mana_cost.chars().filter(|c| "WUBRG".contains(*c)))
            .filter(|color| !have.contains(color))
            .collect()
    }

    fn is_land_play(&self, action: &AvailableAction) -> bool {
        match &action.kind {
            AvailableActionKind::Cast { card_id, label, .. } => {
                label.starts_with("Play ")
                    || self
                        .card(card_id)
                        .is_some_and(|card| card.types.iter().any(|ty| ty == "Land"))
            }
            _ => false,
        }
    }

    fn opponent_creatures(&self, player_id: &str) -> Vec<&CardDto> {
        self.view
            .iter()
            .flat_map(|view| &view.zones)
            .filter(|zone| zone.zone == ZoneKind::Battlefield && zone.owner_id != player_id)
            .flat_map(|zone| &zone.cards)
            .filter_map(|card| match card {
                CardView::Visible(card) if card.types.iter().any(|ty| ty == "Creature") => {
                    Some(card)
                }
                _ => None,
            })
            .collect()
    }

    fn mana_symbols_in_clause(clause: &str) -> i32 {
        let count = |option: &str| {
            option
                .as_bytes()
                .windows(3)
                .filter(|part| part[0] == b'{' && b"WUBRGC".contains(&part[1]) && part[2] == b'}')
                .count() as i32
        };
        if clause.contains(" or ") {
            let options = clause.replace(", or ", ", ").replace(" or ", ", ");
            options.split(',').map(count).max().unwrap_or(0)
        } else {
            count(clause)
        }
    }

    fn mana_output(card: &CardDto) -> Option<([i32; 5], i32, i32)> {
        let mut colors = [0i32; 5];
        let mut any = 0;
        let mut amount = 0;
        for subtype in &card.subtypes {
            if let Some(i) = ["Plains", "Island", "Swamp", "Mountain", "Forest"]
                .iter()
                .position(|basic| basic == subtype)
            {
                colors[i] += 1;
                amount = amount.max(1);
            }
        }
        for segment in card.text.split("Add ").skip(1) {
            let clause = segment.split(['.', '\n']).next().unwrap_or("");
            let lower = clause.to_ascii_lowercase();
            let symbols = Self::mana_symbols_in_clause(clause);
            let mut produced = 0;
            for symbol in clause.chars() {
                if let Some(i) = "WUBRG".find(symbol) {
                    colors[i] += 1;
                    produced = produced.max(1);
                }
            }
            if lower.contains("any color")
                || lower.contains("any type")
                || lower.contains("any one color")
            {
                let count = if lower.starts_with("two") {
                    2
                } else if lower.starts_with("three") {
                    3
                } else {
                    1
                };
                any += count;
                produced = produced.max(count);
            }
            amount = amount.max(produced.max(symbols));
        }
        (amount > 0).then_some((colors, any, amount))
    }

    fn can_cover_colored_cost(pips: &[i32; 5], sources: &[([i32; 5], i32, i32)]) -> bool {
        (1u8..32).all(|subset| {
            let required: i32 = (0..5)
                .filter(|&i| subset & (1 << i) != 0)
                .map(|i| pips[i])
                .sum();
            if required == 0 {
                return true;
            }
            let available: i32 = sources
                .iter()
                .map(|(colors, wildcard, amount)| {
                    let colored: i32 = (0..5)
                        .filter(|&i| subset & (1 << i) != 0)
                        .map(|i| colors[i])
                        .sum();
                    (colored + wildcard).min(*amount)
                })
                .sum();
            available >= required
        })
    }

    fn colored_mana_sources(&self, player_id: &str) -> Vec<([i32; 5], i32, i32)> {
        self.battlefield(player_id)
            .filter(|card| !card.tapped)
            .filter(|card| {
                !card.types.iter().any(|ty| ty == "Creature")
                    || (!card.summoning_sick && card.text.contains("{T}: Add"))
            })
            .filter_map(Self::mana_output)
            .collect()
    }

    fn mana_sources(&self, player_id: &str) -> ([i32; 5], i32, i32) {
        let mut colors = [0i32; 5];
        let mut any = 0;
        let mut total = 0;
        for card in self.battlefield(player_id).filter(|card| !card.tapped) {
            let creature = card.types.iter().any(|ty| ty == "Creature");
            if creature && (card.summoning_sick || !card.text.contains("{T}: Add")) {
                continue;
            }
            if let Some((produced, wild, amount)) = Self::mana_output(card) {
                total += amount;
                any += wild;
                for i in 0..5 {
                    colors[i] += produced[i];
                }
            }
        }
        (colors, any, total)
    }

    fn affordable(&self, card: &CardDto, player_id: &str) -> bool {
        let cost = card
            .effective_mana_cost
            .as_deref()
            .unwrap_or(card.mana_cost.as_str());
        if cost.contains('X') || cost.contains('/') || cost.is_empty() {
            return true;
        }
        let (colors, any, total) = self.mana_sources(player_id);
        let tax = card.commander_tax.unwrap_or(0);
        if card.cmc + tax > total {
            return false;
        }
        let mut pips = [0i32; 5];
        for symbol in cost.chars() {
            if let Some(i) = "WUBRG".find(symbol) {
                pips[i] += 1;
            }
        }
        let short: i32 = (0..5).map(|i| (pips[i] - colors[i]).max(0)).sum();
        short <= any && Self::can_cover_colored_cost(&pips, &self.colored_mana_sources(player_id))
    }

    fn roles(card: &CardDto) -> Roles {
        roles::lookup(&card.identity.name)
    }

    fn opponent_permanents(&self, player_id: &str) -> usize {
        self.view
            .iter()
            .flat_map(|view| &view.zones)
            .filter(|zone| zone.zone == ZoneKind::Battlefield && zone.owner_id != player_id)
            .flat_map(|zone| &zone.cards)
            .filter(|card| match card {
                CardView::Visible(card) => !card.types.iter().any(|ty| ty == "Land"),
                CardView::Hidden { .. } => false,
            })
            .count()
    }

    // The existing DTO distinguishes pending casts, permanent spells and
    // visible source zones. A nonpermanent item is not automatically a spell:
    // battlefield abilities (e.g. draw triggers) are a different target class.
    // Unknown/LKI source metadata is deliberately not treated as a proof.
    fn stack_is_spell(item: &manabrew_protocol::game::StackObjectDto) -> Option<bool> {
        if item.is_casting {
            return None;
        }
        if item.is_permanent_spell {
            return Some(true);
        }
        let source = item.source_card.as_ref()?;
        if source.zone.is_some() {
            return Some(false);
        }
        let text = item.source_ability_text.as_deref().unwrap_or(&item.text)
            .trim_start().to_ascii_lowercase();
        if ["when ", "whenever ", "at "].iter().any(|prefix| text.starts_with(*prefix)) {
            return Some(false);
        }
        source.types.iter().any(|ty| ty == "Instant" || ty == "Sorcery").then_some(true)
    }

    // Only the explicit, unrestricted target classes are interpreted here.
    // More specialized counter restrictions retain their existing handling.
    fn counter_classes(text: &str) -> Option<(bool, bool)> {
        let target = text.trim().strip_prefix("counter target ")?;
        let matches_class = |class: &str| target == class ||
            target.strip_prefix(class).is_some_and(|tail|
                tail.starts_with('.') || tail.starts_with(" unless "));
        if matches_class("spell or ability") {
            Some((true, true))
        } else if matches_class("spell") {
            Some((true, false))
        } else if ["activated or triggered ability", "ability"].iter().any(|kind| matches_class(kind)) {
            Some((false, true))
        } else {
            None
        }
    }

    fn threatens_own_spell(&self, item: &manabrew_protocol::game::StackObjectDto,
                           player_id: &str) -> bool {
        let Some(view) = &self.view else { return false };
        let own_spell = |entry: &&manabrew_protocol::game::StackObjectDto| {
            entry.id != item.id && entry.controller_id == player_id
                && Self::stack_is_spell(entry) == Some(true)
        };
        if item.targets.iter().any(|target| target.kind == TargetKind::Spell
            && target.intent == Some(TargetingIntent::Counter)
            && view.stack.iter().filter(own_spell).any(|entry| entry.id == target.id)) {
            return true;
        }
        // Some Forge counter descriptions have no typed spell target in the
        // DTO. Accept only the exact, unique visible stack target annotation,
        // not a substring or an inferred target from the card's Oracle text.
        if !item.targets.is_empty() {
            return false;
        }
        let Some((effect, annotation)) = item.text.rsplit_once(" (Targeting: ") else {
            return false;
        };
        let Some(annotation) = annotation.strip_suffix("))") else { return false };
        let Some((name, printed_number)) = annotation.rsplit_once(" (") else {
            return false;
        };
        // Forge's displayed card number is NOT the engine DTO card ID.
        // Match an exact name only when the visible spell is unique.
        if !effect.ends_with("Counter target spell.") || printed_number.is_empty()
            || !printed_number.bytes().all(|b| b.is_ascii_digit()) || name.is_empty()
        {
            return false;
        }
        let mut matching = view.stack.iter().filter(|entry| entry.id != item.id
            && Self::stack_is_spell(entry) == Some(true)
            && entry.source_card.as_ref().is_some_and(|card| card.identity.name == name));
        matching.next().is_some_and(|entry| entry.controller_id == player_id)
            && matching.next().is_none()

    }

    fn counter_value(&self, item: &manabrew_protocol::game::StackObjectDto,
                     player_id: &str, counter_text: &str) -> Option<i32> {
        if item.is_casting {
            return None;
        }
        if item.controller_id != player_id {
            return Some(1000);
        }
        // An own counter directed at an own spell can itself be worth
        // countering. A productive own removal/permanent normally is not.
        if self.threatens_own_spell(item, player_id) {
            return Some(800);
        }
        let source = item.source_card.as_ref()?;
        if counter_text.contains("its controller may draw") && counter_text.contains("you draw") {
            if self.view.as_ref().is_some_and(|view| view.stack.iter().any(|entry|
                !entry.is_casting && entry.controller_id != player_id
                && entry.targets.iter().any(|target| target.kind == TargetKind::Spell
                    && target.intent == Some(TargetingIntent::Counter) && target.id == item.id)))
            {
                return Some(500);
            }
            if !item.is_permanent_spell && item.targets.is_empty() {
                // A self-counter draw interaction may be profitable; do not
                // assert negative utility from an unbound target/effect.
                return None;
            }
        }
        Some(-1000 - Self::card_value(source).max(0))
    }

    fn counter_utility(&self, text: &str, player_id: &str) -> Option<i32> {
        let (spells, abilities) = Self::counter_classes(text)?;
        let view = self.view.as_ref()?;
        Some(view.stack.iter().filter(|item| {
            matches!(Self::stack_is_spell(item), Some(true)) && spells
                || matches!(Self::stack_is_spell(item), Some(false)) && abilities
        }).filter_map(|item| self.counter_value(item, player_id, text)).max().unwrap_or(0))
    }

    fn free_mode_utility(&self, label: &str, source: &CardDto, player_id: &str) -> Option<i32> {
        let label = label.trim().to_ascii_lowercase();
        if let Some(value) = self.counter_utility(&label, player_id) {
            return Some(value);
        }
        let view = self.view.as_ref()?;
        let library = view.zones.iter().find(|zone|
            zone.zone == ZoneKind::Library && zone.owner_id == player_id);
        let hand = view.zones.iter().find(|zone|
            zone.zone == ZoneKind::Hand && zone.owner_id == player_id);
        let life = view.players.iter().find(|player| player.id == player_id)
            .map(|player| player.life);
        let own_turn = view.active_player_id == player_id;
        let low_life = life.is_some_and(|life| life <= 10);
        let few_cards = hand.is_some_and(|zone| zone.count <= 2);
        // Narrow, affirmative free-effect recognizers, not general rules
        // parsing. Unknown, paid and harmful modes receive no optional bonus.
        if label == "exile the top card of your library. until the end of your next turn, you may play it." {
            // Only a public library count is needed. The permission lasts
            // through the next turn; current untapped mana is not a gate.
            return Some(if library.is_some_and(|zone| zone.count > 0) {
                60 + if few_cards { 35 } else { 0 }
            } else { 0 });
        }
        if label == "target player draws a card." || label == "draw a card." {
            return Some(if library.is_some_and(|zone| zone.count > 0) {
                70 + if few_cards { 35 } else { 0 }
            } else { 0 });
        }
        let self_buff = format!("put a +1/+1 counter on {}. it gains trample until end of turn.",
            source.identity.name.to_ascii_lowercase());
        if label == self_buff {
            return Some(self.battlefield(player_id).find(|card| card.id == source.id
                && card.controller_id == player_id && !card.phased_out
                && card.types.iter().any(|ty| ty == "Creature")).map_or(0, |card| {
                    let ready = own_turn && !card.tapped && !card.summoning_sick
                        && matches!(view.step, StepKind::Main1 | StepKind::CombatBegin
                            | StepKind::CombatDeclareAttackers | StepKind::CombatDeclareBlockers);
                    25 + if ready { 35 } else { 0 }
                }));
        }
        if let Some(body) = label.strip_prefix("create a ") {
            if (body.ends_with(" creature token.") || body.ends_with(" creature token with flying."))
                && !body.trim_end_matches('.').contains('.')
                && !["target", "opponent", "sacrifice", "pay ", "lose ", "unless", "if ", "then", "and "]
                    .iter().any(|word| body.contains(word))
            {
                return Some(55 + if low_life { 65 } else { 0 });
            }
        }
        if label == "create a token that's a copy of target creature you control." {
            return Some(self.battlefield(player_id)
                .filter(|card| card.controller_id == player_id && !card.phased_out
                    && card.types.iter().any(|ty| ty == "Creature")
                    && !Self::has_keyword(card, "Shroud"))
                .map(Self::card_value).max().unwrap_or(0).max(0));
        }
        // The real Simic Charm and Collective Resistance failures were
        // caused by selecting a target class with only the wrong controller.
        // Score only these simple, visible target classes; do not infer
        // legality from names or parse arbitrary additional costs.
        let visible = view.zones.iter().filter(|zone| zone.zone == ZoneKind::Battlefield)
            .flat_map(|zone| &zone.cards).filter_map(|card| match card {
                CardView::Visible(card) if !card.phased_out
                    && !Self::has_keyword(card, "Shroud") => Some(card),
                _ => None,
            });
        if label == "target creature gets +3/+3 until end of turn." {
            return Some(visible.filter(|card| card.controller_id == player_id
                && card.types.iter().any(|ty| ty == "Creature"))
                .map(|card| if card.is_attacking || card.would_die_in_combat { 65 } else { 10 })
                .max().unwrap_or(-1000));
        }
        let target_kind = match label.as_str() {
            "return target nonland permanent to its owner's hand." => Some("Nonland"),
            "return target creature to its owner's hand." => Some("Creature"),
            "destroy target artifact." => Some("Artifact"),
            "destroy target enchantment." => Some("Enchantment"),
            _ => None,
        };
        if let Some(kind) = target_kind {
            let destroys = label.starts_with("destroy ");
            let mut matching = visible.filter(|card|
                (kind == "Nonland" && !card.types.iter().any(|ty| ty == "Land"))
                || card.types.iter().any(|ty| ty == kind));
            let mut best = None;
            let mut own = false;
            for card in &mut matching {
                if destroys && Self::has_keyword(card, "Indestructible") {
                    continue;
                }
                if card.controller_id == player_id {
                    own = true;
                } else if !Self::has_keyword(card, "Hexproof") {
                    let score = Self::card_value(card).max(1);
                    best = Some(best.map_or(score, |value: i32| value.max(score)));
                }
            }
            return Some(best.unwrap_or(if own { -1000 } else { 0 }));
        }
        None
    }

    // Explicit paw-print budgets are selection weights, not additional
    // mana or life costs. The observed five-paw prompt has repeatable
    // modes and a zero minimum, so the ordinary minimum chooser wasted
    // the whole spell. Handle only this verified budget shape.
    fn pawn_modal_selection(&self,
        options: &[manabrew_protocol::prompts::choose_from_selection::SelectionOption],
        min: usize, max: usize, source: &CardDto, player_id: &str,
    ) -> Option<Vec<usize>> {
        const HEADER: &str = "Choose up to five {P} worth of modes. You may choose the same mode more than once.";
        const BUFF: &str = "Put a +1/+1 counter on a creature you control. It gains vigilance and trample until end of turn.";
        const DRAW: &str = "Draw cards equal to the greatest power among creatures you control.";
        if source.controller_id != player_id || min != 0 || max > 5
            || !source.text.lines().any(|line| line.trim() == HEADER)
            || options.iter().any(|option| !option.can_repeat || option.weight == 0
                || option.weight > 5 || !source.text.lines().any(|line|
                    line.trim() == option.label.trim()))
        {
            return None;
        }
        let view = self.view.as_ref()?;
        let mut greatest = 0;
        let mut buff = 0;
        for card in self.battlefield(player_id).filter(|card|
            card.controller_id == player_id && !card.phased_out
                && card.types.iter().any(|ty| ty == "Creature")) {
            greatest = greatest.max(Self::stat(card.power.as_deref()));
            if !Self::has_keyword(card, "Shroud") {
                buff = buff.max(if card.is_attacking { 45 } else { 25 });
            }
        }
        let library = view.zones.iter().find(|zone|
            zone.zone == ZoneKind::Library && zone.owner_id == player_id);
        let mut values = Vec::new();
        for option in options {
            let (prefix, effect) = option.label.trim().split_once(" — ")?;
            // Reject mismatches, including ordinary mana-cost prefixes.
            if prefix != "{P}".repeat(option.weight) {
                return None;
            }
            let value = match effect {
                BUFF if option.weight == 1 => buff,
                // Leave headroom for the preceding +1/+1 modes; do not
                // choose a draw that could consume the visible library.
                DRAW if option.weight == 3 && greatest > 0
                    && library.is_some_and(|zone| zone.count > greatest as usize + max)
                    => greatest.min(20) * 30,
                // The artifact/enchantment wipe has a further choice. Its
                // utility is not proven by this prompt, so do not select it
                // blindly (particularly with our own mana artifacts).
                _ => 0,
            };
            values.push(value);
        }
        let mut remaining = max;
        let mut chosen = Vec::new();
        while let Some(index) = (0..options.len())
            .filter(|&i| options[i].weight <= remaining && values[i] > 0)
            .max_by_key(|&i| values[i] * 60 / options[i].weight as i32)
        {
            chosen.push(index);
            remaining -= options[index].weight;
        }
        Some(chosen)
    }

    const HEIST_MODES: [(&'static str, &'static str, i32, i32); 3] = [
        ("{2}{R}", "Untap all creatures you control. If it's your combat phase, there is an additional combat phase after this phase.", 3, 1),
        ("{2}", "Creatures you control get +1/+0 and gain first strike until end of turn.", 2, 0),
        ("{R}", "Choose target opponent. Whenever a creature you control deals combat damage to that player this turn, create a tapped Treasure token.", 1, 1),
    ];

    fn is_train_heist(card: &CardDto) -> bool {
        card.identity.name == "Great Train Heist" && card.mana_cost == "{R}"
            && card.text.lines().any(|line| line.trim() == "Spree (Choose one or more additional costs.)")
            && Self::HEIST_MODES.iter().all(|(cost, effect, _, _)|
                card.text.lines().any(|line| line.trim() == format!("+ {cost} — {effect}")))
    }

    fn heist_attackers(&self, player_id: &str) -> HashMap<String, i32> {
        let mut targets = HashMap::new();
        let Some(view) = self.view.as_ref() else { return targets };
        for card in self.battlefield(player_id).filter(|card|
            card.controller_id == player_id && !card.phased_out && card.is_attacking
                && Self::stat(card.power.as_deref()) > 0) {
            let Some(target) = card.attack_target_id.as_ref().or(card.attacking_player_id.as_ref())
                else { continue };
            if target == player_id || !view.players.iter().any(|p| p.id == *target
                && p.status == manabrew_protocol::game::PlayerStatus::Playing) {
                continue;
            }
            // Prefer a currently unblocked attacker; this is a utility
            // estimate, not a promise of future combat damage.
            let blocked = view.combat_assignments.iter().any(|a| a.attacker_id == card.id);
            let weight = if blocked { 1 } else { 3 };
            *targets.entry(target.clone()).or_insert(0) += weight;
        }
        targets
    }

    fn heist_values(&self, player_id: &str) -> Option<[i32; 3]> {
        self.complete_own_zone(player_id, ZoneKind::Battlefield)?;
        let view = self.view.as_ref()?;
        let own_turn = view.active_player_id == player_id;
        let combat = matches!(view.step, StepKind::CombatBegin | StepKind::CombatDeclareAttackers
            | StepKind::CombatDeclareBlockers | StepKind::CombatFirstStrikeDamage
            | StepKind::CombatDamage | StepKind::CombatEnd);
        let before_damage = matches!(view.step, StepKind::CombatDeclareAttackers
            | StepKind::CombatDeclareBlockers | StepKind::CombatFirstStrikeDamage);
        let own = self.battlefield(player_id).filter(|card|
            card.controller_id == player_id && !card.phased_out
                && card.types.iter().any(|ty| ty == "Creature")).collect::<Vec<_>>();
        // Heist untaps creatures now, not at the start of the added combat.
        // Before attackers are declared, an already untapped ordinary
        // attacker gets no extra attack from casting this mode yet. A tapped
        // attack-ready creature can regain its first attack, and vigilance
        // can preserve readiness for both combats. After declaration the
        // additional combat can use creatures untapped by this spell.
        let extra_power: i32 = own.iter().filter(|card|
            !card.summoning_sick || Self::has_keyword(card, "Haste"))
            .filter(|card| view.step != StepKind::CombatBegin
                || card.tapped || Self::has_keyword(card, "Vigilance"))
            .map(|card| Self::stat(card.power.as_deref()).clamp(0, 20)).sum();
        let attackers = self.heist_attackers(player_id);
        let attacking = own.iter().any(|c| c.is_attacking);
        let incoming = !own_turn && self.opponent_creatures(player_id).iter().any(|c|
            c.is_attacking && c.attacking_player_id.as_deref() == Some(player_id));
        let can_untap_blocker = incoming && view.step == StepKind::CombatDeclareAttackers
            && own.iter().any(|c| c.tapped);
        let blocking = view.combat_assignments.iter().any(|a|
            own.iter().any(|card| card.id == a.blocker_id));
        let untap = if own_turn && combat && extra_power > 0 {
            60 + extra_power.min(20) * 8
        } else if can_untap_blocker {
            80
        } else { 0 };
        let pump = if before_damage && (attacking || blocking) {
            45 + own.iter().filter(|c| c.is_attacking
                || view.combat_assignments.iter().any(|a| a.blocker_id == c.id)).count().min(20) as i32 * 8
        } else { 0 };
        let treasure = if own_turn && before_damage {
            attackers.values().copied().max().unwrap_or(0) * 12
        } else { 0 };
        Some([untap, pump, treasure])
    }

    // Reuse the ordinary visible-mana estimate, including the floating pool.
    // These are printed costs, not the engine's full adjusted payment offer.
    // Never use an estimate of missing mana as proof that a discounted or
    // unusual legal spell is uncastable.
    fn heist_visible_funding(&self, player_id: &str, total: i32, red: i32) -> bool {
        use manabrew_protocol::game::ManaColor;
        let Some(player) = self.view.as_ref().and_then(|v|
            v.players.iter().find(|p| p.id == player_id)) else { return false };
        let pool_total: i32 = player.mana_pool.values().map(|n| (*n).min(1000) as i32).sum();
        let pool_red = player.mana_pool.get(&ManaColor::Red).copied().unwrap_or(0).min(1000) as i32;
        let mut sources = self.colored_mana_sources(player_id);
        if pool_red > 0 {
            sources.push(([0, 0, 0, pool_red, 0], 0, pool_red));
        }
        let (_, _, board_total) = self.mana_sources(player_id);
        board_total + pool_total >= total
            && Self::can_cover_colored_cost(&[0, 0, 0, red, 0], &sources)
    }

    // A negative printed-cost estimate is not a general payment proof.
    // In the reproduced ordinary two-Mountain window there are no other
    // visible resource or adjustment mechanisms. Restrict the pre-cast
    // funding veto to that transparent class; unknown rules text, zones,
    // pending effects and adjusted costs keep the engine-owned path.
    fn heist_plain_funding_context(&self, source: &CardDto, player_id: &str) -> bool {
        let Some(view) = self.view.as_ref() else { return false };
        if source.effective_mana_cost.is_some() || !view.stack.is_empty()
            || source.commander_tax.is_some_and(|tax| tax != 0)
            || view.active_plane_names.as_ref().is_some_and(|names| !names.is_empty())
            || view.players.iter().any(|p| !p.player_keywords.is_empty())
            || self.complete_own_zone(player_id, ZoneKind::Hand).is_none()
            || self.complete_own_zone(player_id, ZoneKind::Battlefield).is_none()
        {
            return false;
        }
        let plain_card = |card: &CardDto| {
            if card.phased_out || card.is_face_down || card.is_double_faced
                || !card.granted_keywords.is_empty()
                || (!card.keywords.is_empty() && !(Self::is_train_heist(card)
                    && card.keywords.iter().all(|keyword| keyword == "Spree")))
            {
                return false;
            }
            // Only basic one-mana lands, vanilla cards and the exact
            // tested spell. A reduction such as Ruby Medallion deliberately
            // makes this proof unavailable rather than becoming a ban.
            card.text.trim().is_empty() || Self::is_train_heist(card)
                || (card.types.iter().any(|ty| ty == "Land")
                    && ["W", "U", "B", "R", "G"].iter().any(|color|
                        card.text.trim() == format!("({{T}}: Add {{{color}}}.)")
                        || card.text.trim() == format!("{{T}}: Add {{{color}}}.")))
        };
        view.zones.iter().filter(|z|
            z.zone == ZoneKind::Battlefield || z.zone == ZoneKind::Command
                || z.zone == ZoneKind::Graveyard || z.zone == ZoneKind::Exile
                || (z.zone == ZoneKind::Hand && z.owner_id == player_id))
            .all(|zone| zone.count == zone.cards.len() && zone.cards.iter().all(|card|
                matches!(card, CardView::Visible(card) if plain_card(card))))
    }

    // Cast value can exist independently of a spell's selected mode.
    // The observed counterexample is a lethal flying attacker before
    // blockers, with a visible Shark Typhoon trigger and no existing
    // flying/reach blocker. Do not treat every cast trigger as an excuse
    // to buy a meaningless modal spell.
    fn heist_emergency_cast(&self, player_id: &str) -> bool {
        let Some(view) = self.view.as_ref() else { return false };
        if view.active_player_id == player_id || view.step != StepKind::CombatDeclareAttackers
            || !self.heist_visible_funding(player_id, 2, 2)
        {
            return false;
        }
        let Some(life) = view.players.iter().find(|p| p.id == player_id).map(|p| p.life)
            else { return false };
        let own = self.battlefield(player_id).filter(|c| c.controller_id == player_id
            && !c.phased_out).collect::<Vec<_>>();
        let shark = own.iter().any(|c| c.identity.name == "Shark Typhoon"
            && c.text.lines().any(|line| line.trim() ==
                "Whenever you cast a noncreature spell, create an X/X blue Shark creature token with flying, where X is that spell's mana value."));
        if !shark || own.iter().any(|c| c.types.iter().any(|ty| ty == "Creature")
            && !c.tapped && (Self::has_keyword(c, "Flying") || Self::has_keyword(c, "Reach")))
        {
            return false;
        }
        let incoming = self.opponent_creatures(player_id);
        let mut attackers = incoming.iter().filter(|c| c.is_attacking
            && c.attacking_player_id.as_deref() == Some(player_id));
        let Some(attacker) = attackers.next() else { return false };
        // One blockable, lethal flyer, not trample or menace. No simulated
        // damage resolution and no promise that an opponent cannot respond.
        attackers.next().is_none() && Self::stat(attacker.power.as_deref()) >= life.max(1)
            && Self::has_keyword(attacker, "Flying")
            && !Self::has_keyword(attacker, "Trample")
            && !Self::has_keyword(attacker, "Menace")
            && !attacker.text.to_ascii_lowercase().contains("can't be blocked")
    }

    fn heist_selection(&self,
        options: &[manabrew_protocol::prompts::choose_from_selection::SelectionOption],
        min: usize, max: usize, source: &CardDto, player_id: &str,
    ) -> Option<Vec<usize>> {
        if !Self::is_train_heist(source) || source.controller_id != player_id
            || min != 1 || max < min || options.is_empty() || options.len() > 3
            || options.iter().any(|o| o.weight != 1 || o.can_repeat) {
            return None;
        }
        let modes = options.iter().map(|o| Self::HEIST_MODES.iter().position(|m|
            o.label.trim() == m.1)).collect::<Option<Vec<_>>>()?;
        if modes.iter().copied().collect::<HashSet<_>>().len() != modes.len() {
            return None;
        }
        let values = self.heist_values(player_id)?;
        let mut best: Option<((bool, bool, i32, i32), Vec<usize>)> = None;
        for mask in 1usize..(1 << modes.len()) {
            let chosen = (0..modes.len()).filter(|i| mask & (1 << i) != 0).collect::<Vec<_>>();
            if chosen.len() > max { continue }
            // Mandatory fallback: prefer one inexpensive mode if no useful
            // mode is visible. Never buy gratuitous extra modes or return
            // an illegal empty selection.
            if chosen.len() > 1 && chosen.iter().any(|&i| values[modes[i]] <= 0) {
                continue;
            }
            let total = 1 + chosen.iter().map(|&i| Self::HEIST_MODES[modes[i]].2).sum::<i32>();
            let red = 1 + chosen.iter().map(|&i| Self::HEIST_MODES[modes[i]].3).sum::<i32>();
            let fits = self.heist_visible_funding(player_id, total, red);
            // Ranking is conservative, not a second legality check. On
            // unknown/reduced costs retain a useful mandatory choice and
            // leave confirmation/cancellation to the existing payment path.
            if !fits && chosen.len() > 1 { continue }
            let utility = chosen.iter().map(|&i| values[modes[i]]).sum::<i32>();
            let net = if fits { utility - 12 * total } else { -total };
            let score = (utility > 0, fits, net, -total);
            if best.as_ref().is_none_or(|(old, _)| score > *old) {
                best = Some((score, chosen));
            }
        }
        best.map(|(_, chosen)| chosen)
    }

    const GRIFT_MODES: [(&'static str, &'static str, i32); 3] = [
        ("Creature", "Exchange control of two target creatures.", 2),
        ("Artifact", "Exchange control of two target artifacts.", 1),
        ("Enchantment", "Exchange control of two target enchantments.", 1),
    ];

    fn is_shifting_grift(card: &CardDto) -> bool {
        card.identity.name == "Shifting Grift" && card.mana_cost == "{U}{U}"
            && card.text.lines().any(|line| line.trim() == "Spree (Choose one or more additional costs.)")
            && Self::GRIFT_MODES.iter().all(|(_, effect, cost)|
                card.text.lines().any(|line| line.trim() == format!("+{{{cost}}} — {effect}")
                    || line.trim() == format!("+ {{{cost}}} — {effect}")))
    }

    // Only the selected exchange clause, not the three printed Spree options,
    // identifies a target group. Ambiguous multi-mode views use the old path.
    fn grift_effect(text: &str) -> Option<usize> {
        let mut selected = None;
        for line in text.lines().map(str::trim).filter(|line| !line.is_empty()) {
            if Self::GRIFT_MODES.iter().any(|(_, effect, cost)|
                line == format!("+ {{{cost}}} — {effect}") || line == format!("+{{{cost}}} — {effect}")) {
                continue;
            }
            let mode = Self::GRIFT_MODES.iter().position(|(_, effect, _)| line == *effect)?;
            if selected.replace(mode).is_some() { return None; }
        }
        selected
    }

    // Complete public battlefield snapshots are a precondition for the
    // strategic estimate. Never turn missing information into a cancellation.
    fn grift_board(&self) -> Option<Vec<&CardDto>> {
        let view = self.view.as_ref()?;
        for p in view.players.iter().filter(|p|
            p.status == manabrew_protocol::game::PlayerStatus::Playing) {
            self.complete_own_zone(&p.id, ZoneKind::Battlefield)?;
        }
        Some(view.zones.iter().filter(|z| z.zone == ZoneKind::Battlefield)
            .flat_map(|z| &z.cards).filter_map(|c| match c {
                CardView::Visible(c) if !c.phased_out && !c.is_face_down
                    && view.players.iter().any(|p| p.id == c.controller_id
                        && p.status == manabrew_protocol::game::PlayerStatus::Playing) => Some(c),
                _ => None,
            }).collect())
    }

    fn grift_value(card: &CardDto) -> i32 {
        // A bounded comparison proxy, not a legality or complete synergy
        // model. Recurring mana is worth more than a one-shot sacrifice.
        let recurring_mana = if card.text.contains("{T}: Add ") {
            Self::mana_output(card).map_or(0, |(_, _, n)| n.clamp(0, 5) * 4)
        } else { 0 };
        Self::card_value(card).clamp(0, 1000) + recurring_mana
    }

    fn grift_give_value(card: &CardDto) -> i32 {
        // Giving up a commander or a visible ongoing cast engine has an
        // opportunity cost not captured by mana value or combat stats.
        Self::grift_value(card) + if card.commander_tax.is_some() { 100 } else { 0 }
            + if card.text.lines().any(|line| line.trim().starts_with("Whenever you cast ")) {
                32
            } else { 0 }
    }

    fn grift_strength(board: &[&CardDto]) -> HashMap<String, i32> {
        let mut totals = HashMap::new();
        for c in board {
            let v = totals.entry(c.controller_id.clone()).or_insert(0i32);
            *v = v.saturating_add(Self::grift_value(c));
        }
        totals
    }

    fn grift_pair_value(a: &CardDto, b: &CardDto, player_id: &str,
                        strength: &HashMap<String, i32>) -> i32 {
        if a.controller_id == b.controller_id { return 0; }
        if a.controller_id == player_id { return Self::grift_value(b) - Self::grift_give_value(a); }
        if b.controller_id == player_id { return Self::grift_value(a) - Self::grift_give_value(b); }
        // Opponent-to-opponent exchanges can help by reducing the largest
        // visible opposing board, but are less valuable than a direct gain.
        let av = *strength.get(&a.controller_id).unwrap_or(&0);
        let bv = *strength.get(&b.controller_id).unwrap_or(&0);
        let delta = Self::grift_value(b) - Self::grift_value(a);
        (av.max(bv) - av.saturating_add(delta).max(bv.saturating_sub(delta))) / 2
    }

    fn grift_best_pair<'a>(cards: &[&'a CardDto], prefix: Option<&'a CardDto>,
                           player_id: &str, strength: &HashMap<String, i32>)
        -> Option<(i32, &'a CardDto, &'a CardDto)> {
        let mut best = None;
        let mut consider = |a: &'a CardDto, b: &'a CardDto| {
            if a.id == b.id { return; }
            let value = Self::grift_pair_value(a, b, player_id, strength);
            if best.as_ref().is_none_or(|(old, _, _)| value > *old) {
                best = Some((value, a, b));
            }
        };
        if let Some(first) = prefix {
            for &c in cards { consider(first, c); }
        } else {
            // Equivalent token swarms need at most two representatives:
            // the score depends only on controller and these two values.
            // Retain order for deterministic tie-breaking.
            let mut seen = HashMap::new();
            let unique = cards.iter().copied().filter(|c| {
                let key = (c.controller_id.as_str(), Self::grift_value(c),
                    Self::grift_give_value(c));
                let count = seen.entry(key).or_insert(0usize);
                if *count >= 2 { false } else { *count += 1; true }
            }).collect::<Vec<_>>();
            for (i, &a) in unique.iter().enumerate() {
                for &b in &unique[i+1..] { consider(a, b); }
            }
        }
        best
    }

    fn grift_nominal_funding(&self, player_id: &str) -> Option<(i32, bool)> {
        use manabrew_protocol::game::ManaColor;
        let p = self.view.as_ref()?.players.iter().find(|p| p.id == player_id)?;
        let blue = p.mana_pool.get(&ManaColor::Blue).copied().unwrap_or(0).min(1000) as i32;
        let pool_total: i32 = p.mana_pool.values().map(|n| (*n).min(1000) as i32).sum();
        let mut sources = self.colored_mana_sources(player_id);
        if blue > 0 { sources.push(([0, blue, 0, 0, 0], 0, blue)); }
        let (_, _, board_total) = self.mana_sources(player_id);
        Some((board_total + pool_total,
            Self::can_cover_colored_cost(&[0, 2, 0, 0, 0], &sources)))
    }

    fn grift_selection(&self,
        options: &[manabrew_protocol::prompts::choose_from_selection::SelectionOption],
        min: usize, max: usize, source: &CardDto, player_id: &str,
    ) -> Option<Vec<usize>> {
        if !Self::is_shifting_grift(source) || source.controller_id != player_id
            || min != 1 || max < min || options.is_empty() || options.len() > 3
            || options.iter().any(|o| o.weight != 1 || o.can_repeat) { return None; }
        let modes = options.iter().map(|o| Self::GRIFT_MODES.iter().position(|m|
            o.label.trim() == m.1)).collect::<Option<Vec<_>>>()?;
        if modes.iter().copied().collect::<HashSet<_>>().len() != modes.len() { return None; }
        let board = self.grift_board()?;
        let strength = Self::grift_strength(&board);
        let (mana, blue) = self.grift_nominal_funding(player_id)?;
        // Keep the existing single mandatory mode policy. Independent best
        // pairs are not proof that several exchanges compose profitably.
        // At this prompt the engine has not offered the actual target lists.
        let mut best = None;
        for (index, &mode) in modes.iter().enumerate() {
            let (kind, _, additional) = Self::GRIFT_MODES[mode];
            let cards = board.iter().copied().filter(|c| c.types.iter().any(|ty| ty == kind)
                && !Self::has_keyword(c, "Shroud")
                && (c.controller_id == player_id || !Self::has_keyword(c, "Hexproof")))
                .collect::<Vec<_>>();
            let value = Self::grift_best_pair(&cards, None, player_id, &strength)
                .map_or(-1000, |(value, _, _)| value);
            let total = 2 + additional;
            let fits = blue && mana >= total;
            // Funding is a ranking hint, not a veto on engine-offered
            // adjusted costs. Prefer useful choices, otherwise the least
            // harmful mandatory choice, then cheaper printed cost.
            let score = (value > 0, value >= 0, fits, value - total, -total);
            if best.as_ref().is_none_or(|(old, _)| score > *old) {
                best = Some((score, index));
            }
        }
        best.map(|(_, index)| vec![index])
    }

    // Cancellation requires an affirmative narrow no-independent-reward
    // context, not merely a missing positive pair. Riku, other cast
    // triggers, unknown rules text and pending effects preserve the cast.
    fn grift_plain_no_reward_context(&self, player_id: &str) -> bool {
        let Some(view) = self.view.as_ref() else { return false };
        if view.stack.len() != 1 || view.players.iter().any(|p| !p.player_keywords.is_empty())
            || view.active_plane_names.as_ref().is_some_and(|names| !names.is_empty())
            || self.complete_own_zone(player_id, ZoneKind::Hand).is_none() {
            return false;
        }
        view.zones.iter().filter(|z| matches!(z.zone, ZoneKind::Battlefield | ZoneKind::Command
            | ZoneKind::Graveyard | ZoneKind::Exile) || z.zone == ZoneKind::Hand && z.owner_id == player_id)
            .all(|z| z.count == z.cards.len() && z.cards.iter().all(|c| {
                matches!(c, CardView::Visible(c) if !c.is_face_down && !c.phased_out
                    && c.granted_keywords.is_empty()
                    && (c.text.trim().is_empty() && c.keywords.is_empty()
                        || Self::is_shifting_grift(c)
                        || c.types.iter().any(|ty| ty == "Land") && c.keywords.is_empty()
                            && ["W","U","B","R","G","C"].iter().any(|color|
                                c.text.trim() == format!("({{T}}: Add {{{color}}}.)")
                                || c.text.trim() == format!("{{T}}: Add {{{color}}}."))))
            }))
    }

    fn grift_targets(&self, source: Option<&CardDto>, ability: Option<&str>,
                     candidates: &[TargetRef], intent: TargetingIntent,
                     min: i32, max: i32, chosen: i32, cancellable: bool, player_id: &str)
        -> Option<ChooseBoardTargetsOutput> {
        let source = source?;
        if !Self::is_shifting_grift(source) || source.controller_id != player_id
            || intent != TargetingIntent::GainControl || min != 2 || max != 2
            || !matches!(chosen, 0 | 1) || candidates.iter().any(|t| t.kind != TargetKind::Card) {
            return None;
        }
        let mode = Self::grift_effect(ability?)?;
        let view = self.view.as_ref()?;
        let mut casting = view.stack.iter().filter(|e| e.is_casting
            && e.controller_id == player_id && e.source_id == source.id);
        let entry = casting.next()?;
        if casting.next().is_some() || entry.targets.len() != chosen as usize
            || Self::grift_effect(entry.source_ability_text.as_deref().unwrap_or(&entry.text)) != Some(mode) {
            return None;
        }
        let board = self.grift_board()?;
        let strength = Self::grift_strength(&board);
        let kind = Self::GRIFT_MODES[mode].0;
        let find = |id: &str| board.iter().copied().find(|c|
            c.id == id && c.types.iter().any(|ty| ty == kind));
        let prefix = if let Some(t) = entry.targets.first() {
            if t.kind != TargetKind::Card || Self::grift_effect(t.oracle.as_deref()?) != Some(mode) {
                return None;
            }
            Some(find(&t.id)?)
        } else { None };
        let cards = candidates.iter().map(|t| find(&t.id)).collect::<Option<Vec<_>>>()?;
        let (value, a, b) = Self::grift_best_pair(&cards, prefix, player_id, &strength)?;
        // A non-positive utility estimate alone is not proof of no effect.
        // Cancel only a known same-controller group in a plain context,
        // and never discard a potentially useful other selected mode.
        let same_controller_only = cards.iter().all(|c| c.controller_id == a.controller_id)
            && prefix.is_none_or(|c| c.controller_id == a.controller_id);
        let other_exchange_possible = Self::GRIFT_MODES.iter().enumerate()
            .filter(|(i, _)| *i != mode).any(|(_, (ty, _, _))| {
                let mut controllers = board.iter().filter(|c| c.types.iter().any(|t| t == ty))
                    .map(|c| c.controller_id.as_str());
                controllers.next().is_some_and(|first| controllers.any(|c| c != first))
            });
        if value == 0 && same_controller_only && !other_exchange_possible
            && cancellable && self.grift_plain_no_reward_context(player_id) {
            return Some(ChooseBoardTargetsOutput::Cancel);
        }
        // Actual offered references only. The first target of a sequential
        // prompt belongs to Forge, not a new local target-history cache.
        let ids = if prefix.is_some() { vec![b.id.as_str()] }
            else { vec![a.id.as_str(), b.id.as_str()] };
        Some(ChooseBoardTargetsOutput::BoardTargets {
            chosen: ids.into_iter().map(|id| candidates.iter().find(|t| t.id == id).cloned())
                .collect::<Option<Vec<_>>>()?,
        })
    }

    fn modal_selection(&self, options: &[manabrew_protocol::prompts::choose_from_selection::SelectionOption],
                       min: usize, max: usize, source: Option<&CardDto>,
                       player_id: &str) -> Option<Vec<usize>> {
        let source = source?;
        if let Some(chosen) = self.heist_selection(options, min, max, source, player_id) {
            return Some(chosen);
        }
        if let Some(chosen) = self.grift_selection(options, min, max, source, player_id) {
            return Some(chosen);
        }
        if let Some(chosen) = self.pawn_modal_selection(options, min, max, source, player_id) {
            return Some(chosen);
        }
        // Do not change weighted, repeatable, paid-cost or arbitrary
        // selection semantics. The recognized modal choices are independent
        // unit-weight options from the visible source's own bullet list.
        if source.controller_id != player_id || min > max || min > options.len()
            || options.iter().any(|option| option.weight != 1 || option.can_repeat)
            || !options.iter().all(|option| source.text.lines().any(|line|
                line.trim().strip_prefix('•').is_some_and(|mode|
                    mode.trim().eq_ignore_ascii_case(option.label.trim()))))
        {
            return None;
        }
        let values = options.iter().map(|option|
            self.free_mode_utility(&option.label, source, player_id)).collect::<Vec<_>>();
        if !values.iter().any(Option::is_some) {
            return None;
        }
        let mut order = (0..options.len()).collect::<Vec<_>>();
        order.sort_by_key(|index| std::cmp::Reverse(values[*index].unwrap_or(0)));
        // Escalate explicitly charges for modes beyond the first. Rank the
        // mandatory choices, but do not spend extra mana based on a free-mode
        // score. Other weighted/paid selection shapes keep their old path.
        let paid_extra = source.text.lines().any(|line|
            line.trim_start().starts_with("Escalate "));
        let limit = if paid_extra { min } else { max };
        let mut chosen = order.iter().copied().filter(|index|
            values[*index].is_some_and(|value| value > 0)).take(limit).collect::<Vec<_>>();
        // Mandatory selection still has to be legal even if all effects
        // are neutral/negative. Prefer unknown/neutral to known harm.
        for index in order {
            if chosen.len() >= min { break; }
            if !chosen.contains(&index) { chosen.push(index); }
        }
        Some(chosen)
    }

    fn sane(&self, action: &AvailableAction, player_id: &str) -> bool {
        let AvailableActionKind::Cast { card_id, mode, .. } = &action.kind else {
            return true;
        };
        if self.is_land_play(action) {
            return true;
        }
        let Some(card) = self.card(card_id) else {
            return true;
        };
        if Self::is_train_heist(card) && matches!(mode, manabrew_protocol::prompts::common::PlayCardMode::Normal) {
            if let Some(values) = self.heist_values(player_id) {
                // In the five real pre-combat main-phase failures none of
                // the offered effects had current tactical value. Defer
                // before initiating the obligatory modal prompt. For a
                // positive window let the engine's offered cast stand:
                // printed-cost estimates can miss reductions, alternative
                // sources and already floating mana.
                if self.heist_emergency_cast(player_id) {
                    return true;
                }
                let useful = values.iter().any(|&value| value > 0);
                if useful && self.heist_plain_funding_context(card, player_id) {
                    return values.iter().enumerate().any(|(i, &value)| value > 0
                        && self.heist_visible_funding(player_id,
                            1 + Self::HEIST_MODES[i].2, 1 + Self::HEIST_MODES[i].3));
                }
                return useful;
            }
        }
        if !self.affordable(card, player_id) {
            return false;
        }
        let Some(view) = self.view.as_ref() else {
            return true;
        };
        let text = card.text.to_ascii_lowercase();
        let own_turn = view.active_player_id == player_id;
        let stack_empty = view.stack.is_empty();
        let foreign_stack = view
            .stack
            .iter()
            .any(|item| item.controller_id != player_id);
        let opponents = self.opponent_creatures(player_id);
        let roles = Self::roles(card);
        let creature_removal = text.contains("destroy target creature")
            || text.contains("exile target creature")
            || (text.contains("damage to target creature") && !text.contains("player"));
        if creature_removal && opponents.is_empty() {
            return false;
        }
        if roles.contains(Roles::REMOVAL)
            && !roles.contains(Roles::BURN)
            && self.opponent_permanents(player_id) == 0
        {
            return false;
        }
        if let Some(value) = self.counter_utility(&text, player_id) {
            if value <= 0 {
                return false;
            }
        } else if (roles.contains(Roles::COUNTERSPELL) || text.starts_with("counter target"))
            && !foreign_stack
        {
            return false;
        }
        let redirect = "you may choose new targets for target spell or ability.";
        let pure_redirect = text.lines().any(|line| line == redirect)
            && text.lines().all(|line| {
                line == redirect
                    || line == "if you control a commander, you may cast this spell without paying its mana cost."
                    || line.is_empty()
            });
        if pure_redirect
            && !view
                .stack
                .iter()
                .any(|item| !item.is_casting && !item.targets.is_empty())
        {
            return false;
        }
        if roles.contains(Roles::COMBAT_PUMP)
            && stack_empty
            && !card.types.iter().any(|ty| ty == "Creature")
            && !matches!(
                view.step,
                StepKind::CombatDeclareAttackers
                    | StepKind::CombatDeclareBlockers
                    | StepKind::CombatFirstStrikeDamage
            )
        {
            return false;
        }
        let wipe = roles.contains(Roles::SWEEPER)
            || text.contains("destroy all creatures")
            || text.contains("exile all creatures")
            || text.contains("each creature")
                && (text.contains("destroy") || text.contains("-x/-x"));
        if wipe {
            let mine: i32 = self
                .battlefield(player_id)
                .filter(|c| c.types.iter().any(|ty| ty == "Creature"))
                .map(Self::card_value)
                .sum();
            let theirs: i32 = opponents.iter().map(|c| Self::card_value(c)).sum();
            if mine >= theirs {
                return false;
            }
        }
        let instant = card.types.iter().any(|ty| ty == "Instant")
            || (card
                .keywords
                .iter()
                .any(|k| k.eq_ignore_ascii_case("flash"))
                && !card.types.iter().any(|ty| ty == "Creature"));
        if instant && stack_empty {
            let step = view.step;
            let quiet_own = own_turn && matches!(step, StepKind::Upkeep | StepKind::Draw);
            let quiet_theirs = !own_turn
                && matches!(
                    step,
                    StepKind::Untap
                        | StepKind::Upkeep
                        | StepKind::Draw
                        | StepKind::Main1
                        | StepKind::Main2
                        | StepKind::CombatBegin
                );
            if quiet_own || quiet_theirs {
                return false;
            }
        }
        true
    }

    fn land_choice_score(&self, card: &CardDto, player_id: &str, alternatives: &[&CardDto]) -> i32 {
        let mut supply = [0i32; 5];
        let lands = self.lands_in_play(player_id) as i32;
        for land in self
            .battlefield(player_id)
            .filter(|c| c.types.iter().any(|ty| ty == "Land"))
        {
            for color in Self::land_colors(land) {
                if let Some(i) = "WUBRG".find(color) {
                    supply[i] += 1;
                }
            }
        }
        let mut demand = [0i32; 5];
        for hand_card in self
            .view
            .iter()
            .flat_map(|view| &view.zones)
            .filter(|zone| {
                matches!(zone.zone, ZoneKind::Hand | ZoneKind::Command)
                    && zone.owner_id == player_id
            })
            .flat_map(|zone| &zone.cards)
            .filter_map(|card| match card {
                CardView::Visible(card) => Some(card),
                CardView::Hidden { .. } => None,
            })
            .filter(|c| !c.types.iter().any(|ty| ty == "Land") && c.cmc <= lands + 1)
        {
            let mut pips = [0i32; 5];
            for symbol in hand_card.mana_cost.chars() {
                if let Some(i) = "WUBRG".find(symbol) {
                    pips[i] += 1;
                }
            }
            for i in 0..5 {
                demand[i] = demand[i].max(pips[i]);
            }
        }
        let fixes = Self::land_colors(card)
            .into_iter()
            .filter_map(|color| "WUBRG".find(color))
            .filter(|&i| demand[i] > supply[i])
            .count()
            .min(2) as i32;
        let enters_tapped = card.text.contains("enters tapped");
        let untapped_alternative = alternatives
            .iter()
            .any(|other| other.id != card.id && !other.text.contains("enters tapped"));
        fixes * 20 - i32::from(enters_tapped && untapped_alternative) * 5
    }

    fn action_score(&self, action: &AvailableAction, player_id: &str) -> i32 {
        match &action.kind {
            AvailableActionKind::Cast { card_id, label, .. } => {
                let Some(card) = self.card(card_id) else {
                    return if label.starts_with("Play ") { 900 } else { 300 };
                };
                if label.starts_with("Play ")
                    || card.types.iter().any(|card_type| card_type == "Land")
                {
                    return 1_000 + self.land_choice_score(card, player_id, &[]);
                }
                let own_turn = self
                    .view
                    .as_ref()
                    .is_some_and(|view| view.active_player_id == player_id);
                let main_phase = self
                    .view
                    .as_ref()
                    .is_some_and(|view| matches!(view.step, StepKind::Main1 | StepKind::Main2));
                let permanent = card.types.iter().any(|card_type| {
                    matches!(
                        card_type.as_str(),
                        "Creature" | "Artifact" | "Enchantment" | "Planeswalker" | "Battle"
                    )
                });
                let instant = card.types.iter().any(|card_type| card_type == "Instant");
                let mut score = if own_turn && main_phase {
                    if permanent {
                        500
                    } else {
                        420
                    }
                } else if instant {
                    430
                } else {
                    250
                };
                score += Self::card_value(card) - card.cmc * 8;
                if self.card_zone(card_id) == Some(ZoneKind::Command) {
                    score += 160;
                }
                if self.prefers_creatures(player_id)
                    && card.types.iter().any(|card_type| card_type == "Creature")
                {
                    score += (120 - card.cmc * 12).max(0);
                }
                let text = card.text.to_ascii_lowercase();
                let roles = Self::roles(card);
                let ramp = Self::is_mana_source(card)
                    || roles.intersects(Roles::RAMP | Roles::MANA_DORK | Roles::LAND_FETCH)
                    || (text.contains("search your library for") && text.contains("land card"));
                if ramp && self.lands_in_play(player_id) < 6 {
                    score += 60;
                }
                if roles.contains(Roles::DRAW)
                    || text.contains("draw a card")
                    || text.contains("draw two")
                {
                    score += 35;
                }
                if roles.contains(Roles::REMOVAL) {
                    score += 30;
                }
                if roles.contains(Roles::TOKENS) {
                    score += 20;
                }
                if text.contains("whenever you cast")
                    && text.contains("creature spell")
                    && text.contains("draw")
                {
                    score += 180;
                }
                if text.contains("destroy target") || text.contains("exile target") {
                    score += 30;
                }
                if text.contains("create a") || text.contains("search your library") {
                    score += 20;
                }
                score
            }
            AvailableActionKind::ActivateAbility(info) if !info.is_mana_ability => {
                let text = info.description.to_ascii_lowercase();
                if let Some(gain) = self.conversion_gain(info, player_id) {
                    return 120 + gain.clamp(0, 40);
                }
                if text.contains("search your library") {
                    240
                } else if text.contains("draw") || text.contains("create") {
                    210
                } else if text.contains("destroy") || text.contains("exile") {
                    200
                } else if text.contains("sacrifice") || text.contains("pay ") {
                    80
                } else {
                    120
                }
            }
            _ => 0,
        }
    }

    fn useful_land_fetch(&self, info: &ActivatableAbilityInfo, player_id: &str) -> bool {
        let Some(cost) = info.cost.as_deref() else {
            return false;
        };
        match cost.to_ascii_lowercase().as_str() {
            "{t}, sacrifice cardname" => {}
            "{t}, pay 1 life, sacrifice cardname" => {
                if !self.view.as_ref().is_some_and(|view| {
                    view.players
                        .iter()
                        .any(|player| player.id == player_id && player.life > 1)
                }) {
                    return false;
                }
            }
            _ => return false,
        }
        if self.card_zone(&info.card_id) != Some(ZoneKind::Battlefield)
            || !self.card(&info.card_id).is_some_and(|card| {
                card.controller_id == player_id && card.types.iter().any(|ty| ty == "Land")
            })
        {
            return false;
        }
        let description = info.description.to_ascii_lowercase();
        let Some(target) = description
            .split_once(": ")
            .and_then(|(_, effect)| {
                effect.strip_prefix("search your library for a ")
                    .or_else(|| effect.strip_prefix("search your library for an "))
            })
            .and_then(|effect| {
                effect.strip_suffix(" card, put it onto the battlefield, then shuffle.")
                    .or_else(|| effect.strip_suffix(" card, put it onto the battlefield tapped, then shuffle."))
            })
        else {
            return false;
        };
        matches!(target, "land" | "basic land")
            || target.split(" or ").all(|ty| {
                matches!(ty, "plains" | "island" | "swamp" | "mountain" | "forest")
            })
    }

    // Recognize only an exact life-only cost and standalone Scry/Surveil.
    // Unknown, mixed, and mana-paid abilities retain the ordinary policy.
    fn life_only_filter_cost(text: &str) -> Option<i32> {
        let (cost, effect) = text.split_once(": ")?;
        let life: i32 = cost.strip_prefix("pay ")?.strip_suffix(" life")?.parse().ok()?;
        if life <= 0 {
            return None;
        }
        let (effect, rest) = effect.split_once('.').unwrap_or((effect, ""));
        let (kind, amount) = effect.split_once(' ')?;
        if !matches!(kind, "scry" | "surveil") || amount.parse::<u32>().ok()? == 0 {
            return None;
        }
        if !rest.is_empty() {
            let reminder = rest.strip_prefix(" (look at the top ")?.strip_suffix(')')?;
            if reminder.contains(['(', ')']) || !reminder.contains("of your library") {
                return None;
            }
        }
        Some(life)
    }

    fn life_paid_library_filter(info: &ActivatableAbilityInfo, text: &str) -> Option<i32> {
        let cost = info.cost.as_deref()?.to_ascii_lowercase();
        if text.split_once(": ")?.0 != cost {
            return None;
        }
        Self::life_only_filter_cost(text)
    }

    fn visible_library_top(&self, player_id: &str) -> Option<&CardDto> {
        // Forge's player view contains only the top card when visible to that
        // player. No inference from library count or previous revealed cards.
        let zone = self.view.as_ref()?.zones.iter()
            .find(|zone| zone.zone == ZoneKind::Library && zone.owner_id == player_id)?;
        match zone.cards.first()? {
            CardView::Visible(card) if !card.identity.name.is_empty() && !card.is_face_down => Some(card),
            _ => None,
        }
    }

    fn library_effect(&self, predicate: impl Fn(&manabrew_protocol::game::StackObjectDto, &str) -> bool) -> bool {
        self.view.as_ref().is_some_and(|view| view.stack.iter().any(|entry| {
            if entry.is_casting {
                return false;
            }
            let text = entry.source_ability_text.as_deref().unwrap_or(&entry.text)
                .to_ascii_lowercase();
            // The reminder can describe other effects, not their execution.
            predicate(entry, text.split(" (").next().unwrap_or(&text))
        }))
    }

    fn pending_clash(&self, player_id: &str) -> bool {
        self.library_effect(|entry, text| {
            // A winning-Clash trigger is not another Clash.
            entry.controller_id == player_id && text.contains("clash with ")
        })
    }

    fn known_clash_already_wins(&self, player_id: &str) -> bool {
        let Some(top) = self.visible_library_top(player_id) else {
            return false;
        };
        let Some(view) = &self.view else {
            return false;
        };
        let mut opponents = view.players.iter().filter(|player| {
            player.id != player_id && player.status == manabrew_protocol::game::PlayerStatus::Playing
        }).peekable();
        // Sufficient, not necessary: a visible strict win against every live
        // opponent is enough to decline; missing visibility or a tie is not.
        opponents.peek().is_some() && opponents.all(|opponent| {
            self.visible_library_top(&opponent.id).is_some_and(|other| top.cmc > other.cmc)
        })
    }

    fn pending_draw(&self, player_id: &str) -> bool {
        self.library_effect(|entry, text| {
            // Forge's ability text can contain an activation cost or a
            // completed trigger event. Look for an actual draw instruction
            // in the effect, not merely the words "you draw".
            let effect = text.split_once(": ").map_or(text, |(_, effect)| effect);
            effect.split([',', '.', ';']).any(|clause| {
                let clause = clause.trim();
                let clause = clause.strip_prefix("then ").unwrap_or(clause);
                let own = entry.controller_id == player_id;
                // Recognize explicit draw instructions, not mentions of
                // earlier events. Interpret recipients relative to the
                // stack object's controller; this is a FFA benefit
                // heuristic, not a legality or target-resolution engine.
                let draws = |subject: &str| clause.strip_prefix(subject).is_some_and(|rest| {
                    ["draw ", "draws ", "may draw ", "each draw ", "may each draw ", "each may draw "]
                        .iter().any(|prefix| rest.starts_with(prefix))
                });
                if ["each player ", "all players "].iter().any(|subject| draws(subject)) {
                    // Unknown exclusions do not prove a benefit. "You"
                    // denotes the ability's controller, not our agent.
                    if clause.contains(" except ") || clause.contains(" other than ") {
                        return !own && (clause.ends_with(" except you")
                            || clause.ends_with(" other than you"));
                    }
                    return true;
                }
                if ["each other player ", "all other players ", "each opponent ", "all opponents ",
                    "each player except you ", "each player other than you ",
                    "all players except you ", "all players other than you "]
                    .iter().any(|subject| draws(subject))
                {
                    return !own;
                }
                if ["you and each opponent ", "you and each other player "]
                    .iter().any(|subject| draws(subject))
                {
                    return true;
                }
                // TargetRefs already identify the chosen recipients. Bind a
                // single explicit player-target draw to an unambiguous target;
                // do not attribute an unrelated sub-ability's target to it.
                let targeted_draw = draws("target player ") || draws("you and target player ")
                    || (!own && (draws("target opponent ") || draws("you and target opponent ")));
                if targeted_draw && effect.matches("target ").count() == 1
                    && entry.targets.len() == 1
                {
                    let target = &entry.targets[0];
                    if target.kind == TargetKind::Player && target.id == player_id
                        && target.oracle.as_deref().is_none_or(|oracle|
                            oracle == entry.text || entry.source_ability_text.as_deref() == Some(oracle))
                    {
                        return true;
                    }
                }
                if !own {
                    return false;
                }
                // A selected additional recipient need not be known to
                // establish the controlling player's own draw.
                if ["you and target opponent ", "you and an opponent ",
                    "you and target player ", "you and another player "]
                    .iter().any(|subject| draws(subject))
                {
                    return true;
                }
                let clause = clause.strip_prefix("you ").unwrap_or(clause);
                let clause = clause.strip_prefix("may ").unwrap_or(clause);
                clause.starts_with("draw ")
            })
        })
    }

    fn complete_own_zone(&self, player_id: &str, kind: ZoneKind) -> Option<&manabrew_protocol::game::ZoneDto> {
        let zone = self.view.as_ref()?.zones.iter()
            .find(|zone| zone.zone == kind && zone.owner_id == player_id)?;
        (zone.count == zone.cards.len() && zone.cards.iter().all(|card| {
            matches!(card, CardView::Visible(card) if !card.is_face_down && !card.identity.name.is_empty())
        })).then_some(zone)
    }

    fn nominal_mana_capacity(&self, player_id: &str) -> Option<i32> {
        self.complete_own_zone(player_id, ZoneKind::Battlefield)?;
        // Next-use capacity, not an actual legal-payment calculation.
        Some(self.battlefield(player_id).filter(|card| !card.phased_out).map(|card| {
            let land = card.types.iter().any(|ty| ty == "Land");
            if card.types.iter().any(|ty| ty == "Creature") && !card.text.contains("{T}: Add") {
                return 0;
            }
            Self::mana_output(card).map_or(0, |(_, _, amount)| amount).max(i32::from(land))
        }).sum())
    }

    fn independent_filter_use(&self, player_id: &str, description: &str) -> bool {
        let Some((_, effect)) = description.split_once(": ") else { return false };
        let Some((event, _)) = effect.split_once(' ') else { return false };
        let reward = |line: &str| {
            let Some(trigger) = line.strip_prefix("whenever you ") else { return false };
            let matches = |prefix: &str| trigger.strip_prefix(prefix)
                .is_some_and(|tail| tail.starts_with([',', ' ']));
            matches(event) || matches("scry or surveil") || matches("surveil or scry")
                || matches("lose life") || matches("pay life")
        };
        // Preserve the prior policy for visible independent rewards and
        // top-of-library play permissions; this is not a trigger/legal-use
        // evaluator. Conditions and activation limits remain Forge's domain.
        if self.battlefield(player_id).filter(|card| !card.is_face_down && !card.phased_out).any(|card| {
            let rules = card.text.to_ascii_lowercase();
            rules.lines().any(reward)
                || rules.contains("play the top card of your library")
                || rules.contains("cast spells from the top of your library")
                || rules.contains("play lands from the top of your library")
        }) {
            return true;
        }
        let grave = self.complete_own_zone(player_id, ZoneKind::Graveyard);
        if grave.is_some_and(|zone| zone.cards.iter().any(|card| matches!(card,
            CardView::Visible(card) if card.text.to_ascii_lowercase().lines().any(|line|
                reward(line) && line.contains("from your graveyard"))))) {
            return true;
        }
        if event != "surveil" { return false; }
        let Some(hand) = self.complete_own_zone(player_id, ZoneKind::Hand) else { return false };
        let Some(grave) = grave else { return false };
        let Some(capacity) = self.nominal_mana_capacity(player_id) else { return false };
        let has_creature = grave.cards.iter().any(|card| matches!(card,
            CardView::Visible(card) if card.types.iter().any(|ty| ty == "Creature")));
        hand.cards.iter().any(|card| matches!(card, CardView::Visible(card) if
            (Self::has_keyword(card, "Delve") && card.cmc > capacity + grave.count as i32)
            || (Self::roles(card).contains(Roles::REANIMATION) && !has_creature)))
    }

    // (missing land, missing deployable spell, approximate mana capacity).
    // Only positive, visible resource shortages justify paying for draw quality.
    fn draw_filter_need(&self, player_id: &str) -> Option<(bool, bool, i32)> {
        let view = self.view.as_ref()?;
        let pre_draw = view.active_player_id == player_id && view.step == StepKind::Upkeep;
        if !pre_draw && !self.pending_draw(player_id) {
            return None;
        }
        let hand = self.complete_own_zone(player_id, ZoneKind::Hand)?;
        let capacity = self.nominal_mana_capacity(player_id)?;
        let mut land = false;
        let mut deployable = false;
        let mut one_mana_short = false;
        for card in &hand.cards {
            let CardView::Visible(card) = card else { continue };
            if card.types.iter().any(|ty| ty == "Land") {
                land = true;
            } else {
                // Be conservative about alternate/discounted costs: an
                // expensive printed value alone is not proof of a dead hand.
                deployable |= card.cmc <= capacity
                    || card.effective_mana_cost.as_deref().is_some_and(|cost| cost != card.mana_cost)
                    || card.mana_cost.contains('X') || card.mana_cost.contains('/')
                    || Self::has_keyword(card, "Delve")
                    || card.text.to_ascii_lowercase().contains("cycling");
                one_mana_short |= card.cmc == capacity + 1;
            }
        }
        let wants_land = !land && (capacity == 0 || (!deployable && one_mana_short));
        let wants_spell = capacity > 0 && !deployable;
        (wants_land || wants_spell).then_some((wants_land, wants_spell, capacity))
    }

    fn filter_draw_fit(card: &CardDto, need: (bool, bool, i32)) -> bool {
        let (land, spell, capacity) = need;
        if card.types.iter().any(|ty| ty == "Land") {
            land
        } else {
            spell && card.cmc <= capacity
        }
    }

    fn wasted_life_paid_filter(&self, info: &ActivatableAbilityInfo, text: &str, player_id: &str) -> bool {
        let Some(cost) = Self::life_paid_library_filter(info, text) else {
            return false;
        };
        let Some(view) = &self.view else {
            return true;
        };
        let Some(player) = view.players.iter().find(|player| player.id == player_id) else {
            return true;
        };
        if player.life <= cost {
            return true;
        }
        if self.independent_filter_use(player_id, text) {
            return false;
        }
        if view.zones.iter().any(|zone| {
            zone.owner_id == player_id && zone.zone == ZoneKind::Library && zone.count == 0
        }) {
            return true;
        }
        if self.pending_clash(player_id) {
            return self.known_clash_already_wins(player_id);
        }
        let Some(need) = self.draw_filter_need(player_id) else {
            return true;
        };
        if self.visible_library_top(player_id).is_some_and(|top| Self::filter_draw_fit(top, need)) {
            return true;
        }
        // The existing reserve heuristic applies to preparation, not a
        // concrete draw on the stack that may provide a needed answer.
        !self.pending_draw(player_id) && Self::life_in_danger(player.life, cost, false)
    }


    // This exact temporary type change does not itself increase combat power.
    // Recognize only the observed tap-cost ability and two complete ETB
    // patterns. Unknown uses keep the ordinary policy.
    const ARTIFACT_CONVERSION: &'static str =
        "{T}: Target nonland permanent becomes an artifact in addition to its other types until end of turn.";

    fn artifact_destroy_entry(card: &CardDto) -> bool {
        let name = &card.identity.name;
        if card.is_face_down || name.is_empty() || !card.types.iter().any(|ty| ty == "Creature") {
            return false;
        }
        let destroy = format!("When {name} enters, destroy target artifact.");
        let modal = format!("When {name} enters, choose one —\n• Destroy up to one target artifact.\n• Sacrifice an artifact. If you do, put two +1/+1 counters on {name}.");
        card.text.lines().any(|line| line.trim() == destroy) || card.text.contains(&modal)
    }

    fn paid_artifact_entry(&self, player: &str) -> bool {
        // Do not guess sequencing or target allocation across multiple pending entries.
        self.view.as_ref().is_some_and(|view| {
            view.stack.iter().filter(|item| {
                item.controller_id == player && item.is_permanent_spell && !item.is_casting
                    && item.targets.is_empty() && item.source_card.as_ref().is_some_and(|card| {
                        item.source_id == card.id && Self::artifact_destroy_entry(card)
                    })
            }).take(2).count() == 1
        })
    }

    fn conversion_source(&self, id: &str, player: &str) -> Option<&CardDto> {
        let card = self.card(id)?;
        (self.card_zone(id) == Some(ZoneKind::Battlefield) && card.controller_id == player
            && !card.phased_out && !card.is_face_down
            && card.text.lines().any(|line| line.trim() == Self::ARTIFACT_CONVERSION))
            .then_some(card)
    }

    fn conversion_independent_use(&self, player: &str, source: &str) -> bool {
        // An independent visible artifact payoff is a reason not to apply
        // this narrow ETB-only restriction, not a proof of legal activation.
        self.battlefield(player).filter(|card| card.controller_id == player
            && card.id != source && !card.phased_out && !card.is_face_down)
            .any(|card| {
                let rules = card.text.to_ascii_lowercase();
                rules.lines().any(|line| {
                    let line = line.trim();
                    line.starts_with("artifacts you control ")
                        || line.starts_with("artifact creatures you control ")
                        || (line.starts_with("whenever ") && line.contains("becomes an artifact"))
                        || line.split_once(": ").is_some_and(|(cost, _)| {
                            cost.contains("sacrifice an artifact")
                        })
                })
            })
    }

    fn unpaid_artifact_entry(&self, player: &str) -> bool {
        let Some(view) = self.view.as_ref() else { return false };
        if !view.stack.is_empty() || view.active_player_id != player
            || !matches!(view.step, StepKind::Main1 | StepKind::Main2)
        {
            return false;
        }
        self.complete_own_zone(player, ZoneKind::Hand).is_some_and(|zone|
            zone.cards.iter().any(|card| matches!(card, CardView::Visible(card)
                if Self::artifact_destroy_entry(card))))
    }

    fn artifact_followup_value(card: &CardDto, player: &str) -> i32 {
        // The modal follow-up only selects destruction. An own artifact
        // is neither a conversion payoff nor a competing sacrifice option.
        if card.controller_id == player {
            return 0;
        }
        if card.keywords.iter().any(|keyword| {
            let k = keyword.to_ascii_lowercase();
            matches!(k.as_str(), "indestructible" | "hexproof" | "shroud")
                || k.starts_with("protection") || k.starts_with("ward")
        }) {
            return 0;
        }
        Self::card_value(card).max(1)
    }

    fn conversion_threshold(board: &[&CardDto], source: &CardDto, player: &str) -> i32 {
        let existing = board.iter().filter(|card| card.types.iter().any(|ty| ty == "Artifact"))
            .map(|card| Self::artifact_followup_value(card, player))
            .max().unwrap_or(0);
        // Tapping a mana source has an opportunity cost. A paid ETB is
        // already funded, so never demand its mana again or count this
        // source both for conversion and payment. This is a utility proxy,
        // not an engine legality/payment calculation.
        existing + Self::mana_output(source).map_or(0, |(_, _, amount)| amount)
    }

    fn conversion_new_value(card: &CardDto, player: &str) -> i32 {
        if card.types.iter().any(|ty| matches!(ty.as_str(), "Land" | "Artifact"))
            || Self::has_keyword(card, "Shroud")
        {
            return 0;
        }
        Self::artifact_followup_value(card, player)
    }

    fn conversion_gain(&self, info: &ActivatableAbilityInfo, player: &str) -> Option<i32> {
        if info.is_mana_ability || info.cost.as_deref() != Some("{T}")
            || info.description != Self::ARTIFACT_CONVERSION
        {
            return None;
        }
        let source = self.conversion_source(&info.card_id, player)?;
        if self.conversion_independent_use(player, &source.id) {
            return None;
        }
        if !self.paid_artifact_entry(player) {
            // These are creature spells with a later ETB target, not spells
            // that need an artifact target before casting. Let the actual
            // offered cast/payment happen first. Printed-cost guesses would
            // miss Cradle, reductions and other legitimate mana sources.
            return self.unpaid_artifact_entry(player).then_some(0);
        }
        let board = self.grift_board()?;
        let threshold = Self::conversion_threshold(&board, source, player);
        Some(board.iter().map(|card| Self::conversion_new_value(card, player))
            .max().unwrap_or(0) - threshold)
    }

    fn conversion_targets(&self, source: Option<&CardDto>, ability: Option<&str>,
        candidates: &[TargetRef], min: i32, max: i32, chosen: i32,
        cancellable: bool, player: &str) -> Option<ChooseBoardTargetsOutput> {
        if ability != Some(Self::ARTIFACT_CONVERSION) || (min, max, chosen) != (1, 1, 0) {
            return None;
        }
        let source = self.conversion_source(&source?.id, player)?;
        if self.conversion_independent_use(player, &source.id) {
            return None;
        }
        if !self.paid_artifact_entry(player) {
            return (cancellable && self.unpaid_artifact_entry(player))
                .then_some(ChooseBoardTargetsOutput::Cancel);
        }
        let board = self.grift_board()?;
        let threshold = Self::conversion_threshold(&board, source, player);
        let offered = candidates.iter().filter_map(|target| {
            if target.kind != TargetKind::Card { return None; }
            let card = board.iter().copied().find(|card| card.id == target.id)?;
            Some((target, card))
        }).collect::<Vec<_>>();
        let best = offered.iter().filter_map(|(target, card)| {
            let value = Self::conversion_new_value(card, player);
            (value > threshold).then_some((*target, value))
        }).max_by_key(|(_, value)| *value);
        // Only the conversion target is an actual legal offer. The later
        // ETB mode, target and resolution remain under Forge's authority.
        if let Some((target, _)) = best {
            return Some(ChooseBoardTargetsOutput::BoardTargets { chosen: vec![target.clone()] });
        }
        if cancellable {
            return Some(ChooseBoardTargetsOutput::Cancel);
        }
        // A forced old prompt must still receive an offered answer. Prefer
        // an already-artifact no-op, then avoid sacrificing own high value.
        let (target, _) = offered.into_iter().max_by_key(|(_, card)| (
            card.types.iter().any(|ty| ty == "Artifact"),
            card.controller_id != player,
            if card.controller_id == player { -Self::grift_give_value(card) } else { 0 }
        ))?;
        Some(ChooseBoardTargetsOutput::BoardTargets { chosen: vec![target.clone()] })
    }

    fn wasted_activation(&self, info: &ActivatableAbilityInfo, player_id: &str) -> bool {
        if self.conversion_gain(info, player_id).is_some_and(|gain| gain <= 0) {
            return true;
        }
        let text = info.description.to_ascii_lowercase();
        if self.wasted_life_paid_filter(info, &text, player_id) {
            return true;
        }
        if (info
            .cost
            .as_deref()
            .is_some_and(|cost| cost.to_ascii_lowercase().contains("sac"))
            && !self.useful_land_fetch(info, player_id))
            || text.contains("any player may activate")
            || (text.contains(" loses ") && !text.contains("life"))
        {
            return true;
        }
        let pure_combat_buff = text
            .split_once(": ")
            .and_then(|(_, effect)| effect.strip_suffix(" until end of turn."))
            .and_then(|effect| effect.split_once(" gains "))
            .filter(|(target, keyword)| {
                matches!(*target, "target creature" | "target legendary creature")
                    && matches!(
                        *keyword,
                        "fear" | "intimidate" | "flying" | "menace" | "trample"
                            | "first strike" | "double strike" | "haste" | "vigilance"
                    )
            });
        if let Some((target, _)) = pure_combat_buff {
            let legendary = target == "target legendary creature";
            if self.view.as_ref().is_some_and(|view| {
                view.active_player_id == player_id
                    && view.zones.iter().any(|zone| {
                        zone.zone == ZoneKind::Battlefield && zone.owner_id == player_id
                    })
                    && !view.zones.iter().any(|zone| {
                        zone.zone == ZoneKind::Battlefield
                            && zone.owner_id == player_id
                            && (zone.count != zone.cards.len()
                                || zone.cards.iter().any(|card| match card {
                                    CardView::Hidden { .. } => true,
                                    CardView::Visible(card) => {
                                        card.types.iter().any(|ty| ty == "Creature")
                                            && (!legendary
                                                || card.supertypes.iter().any(|ty| ty == "Legendary"))
                                    }
                                }))
                    })
            }) {
                return true;
            }
        }
        let main_phase = self
            .view
            .as_ref()
            .is_some_and(|view| matches!(view.step, StepKind::Main1 | StepKind::Main2));
        main_phase
            && text.contains("until end of turn")
            && (text.contains("gets +") || text.contains("get +") || text.contains("gains "))
    }

    fn has_keyword(card: &CardDto, keyword: &str) -> bool {
        card.keywords
            .iter()
            .any(|value| value.eq_ignore_ascii_case(keyword))
    }

    fn is_constructed_duel(&self) -> bool {
        !self.has_command_cards
            && self
                .view
                .as_ref()
                .is_some_and(|view| view.players.len() == 2)
    }

    fn blockers_to_keep(&self, player_id: &str, attackers: &[String]) -> HashSet<String> {
        let mut keep = HashSet::new();
        let Some(view) = &self.view else {
            return keep;
        };
        let life = view
            .players
            .iter()
            .find(|player| player.id == player_id)
            .map_or(20, |player| player.life);
        let mut threats = view
            .players
            .iter()
            .filter(|player| player.id != player_id)
            .map(|player| {
                let mut powers = view
                    .zones
                    .iter()
                    .filter(|zone| zone.zone == ZoneKind::Battlefield && zone.owner_id == player.id)
                    .flat_map(|zone| &zone.cards)
                    .filter_map(|card| match card {
                        CardView::Visible(card) if card.types.iter().any(|ty| ty == "Creature") => {
                            Some(Self::stat(card.power.as_deref()).max(0))
                        }
                        _ => None,
                    })
                    .collect::<Vec<_>>();
                powers.sort_unstable_by(|left, right| right.cmp(left));
                powers
            })
            .max_by_key(|powers| powers.iter().sum::<i32>())
            .unwrap_or_default();
        let mut incoming = threats.iter().sum::<i32>();
        if !Self::life_in_danger(life, incoming, false) {
            return keep;
        }
        let mut candidates = attackers
            .iter()
            .filter_map(|id| self.combatant(id))
            .filter(|creature| {
                !self
                    .card(&creature.id)
                    .is_some_and(|card| Self::has_keyword(card, "Vigilance"))
            })
            .collect::<Vec<_>>();
        candidates.sort_by_key(|creature| std::cmp::Reverse((creature.lethal, creature.power)));
        for creature in candidates {
            if !Self::life_in_danger(life, incoming, false) {
                break;
            }
            if threats.is_empty() {
                break;
            }
            incoming -= threats.remove(0);
            keep.insert(creature.id);
        }
        keep
    }

    fn battlefield<'a>(&'a self, player_id: &'a str) -> impl Iterator<Item = &'a CardDto> + 'a {
        self.view
            .iter()
            .flat_map(|view| &view.zones)
            .filter(move |zone| zone.zone == ZoneKind::Battlefield && zone.owner_id == player_id)
            .flat_map(|zone| &zone.cards)
            .filter_map(|card| match card {
                CardView::Visible(card) => Some(card),
                CardView::Hidden { .. } => None,
            })
    }

    fn is_mana_source(card: &CardDto) -> bool {
        card.types.iter().any(|ty| ty == "Land")
            || (!card.types.iter().any(|ty| ty == "Creature")
                && card.text.to_ascii_lowercase().contains("{t}: add"))
    }

    fn net_mana_from_text(text: &str, source_name: &str) -> i32 {
        let mut best = 0;
        for line in text.lines() {
            let Some((cost, produced)) = line.split_once(": Add ") else {
                continue;
            };
            // Quoted abilities generally belong to other permanents. Some
            // cards explicitly grant one to themselves (Urza's Saga chapter I).
            let lower_cost = cost.to_ascii_lowercase();
            if cost.bytes().filter(|byte| *byte == b'"').count() % 2 != 0
                && !lower_cost.contains(&format!("{} gains \"", source_name.to_ascii_lowercase()))
            {
                continue;
            }
            let self_sacrifice = lower_cost.contains("sacrifice this")
                || lower_cost.contains(&format!("sacrifice {}", source_name.to_ascii_lowercase()));
            // Loyalty and triggered effects are not immediately usable mana abilities.
            // Only count an activation with a mana-symbol cost or self-sacrifice.
            if !cost.contains('{') && !self_sacrifice {
                continue;
            }
            if (lower_cost.contains("sacrifice") && !self_sacrifice)
                || lower_cost
                    .split(|character: char| !character.is_ascii_alphabetic())
                    .any(|word| word == "tap")
                || ["discard ", "exile ", "remove ", "pay "]
                    .iter()
                    .any(|prerequisite| lower_cost.contains(prerequisite))
            {
                continue;
            }
            let restriction = produced.to_ascii_lowercase();
            if (restriction.contains("spend") || restriction.contains("spent"))
                && (restriction.contains("only")
                    || restriction.contains("cannot")
                    || restriction.contains("can't"))
            {
                continue;
            }
            let clause = produced.split('.').next().unwrap_or("");
            let lower = clause.to_ascii_lowercase();
            let nominal =
                Self::mana_symbols_in_clause(clause).max(if lower.starts_with("three mana") {
                    3
                } else if lower.starts_with("two mana") {
                    2
                } else if lower.contains("one mana") || lower.contains("any color") {
                    1
                } else {
                    0
                });
            let mut activation_mana = 0;
            for part in cost.split('{').skip(1) {
                let symbol = part.split('}').next().unwrap_or("");
                if let Ok(generic) = symbol.parse::<i32>() {
                    activation_mana += generic;
                } else if symbol.len() == 1 && "WUBRGC".contains(symbol) {
                    activation_mana += 1;
                } else if symbol.contains('/') && symbol.chars().any(|c| "WUBRGC".contains(c)) {
                    activation_mana += 1;
                }
            }
            best = best.max((nominal - activation_mana).max(0));
        }
        best
    }

    fn available_mana(&self, player_id: &str) -> i32 {
        self.battlefield(player_id)
            .filter(|card| !card.tapped)
            .filter(|card| {
                !card.types.iter().any(|ty| ty == "Creature")
                    || (!card.summoning_sick && card.text.contains("{T}: Add"))
            })
            .map(|card| {
                let baseline = card.subtypes.iter().any(|subtype| {
                    ["Plains", "Island", "Swamp", "Mountain", "Forest"].contains(&subtype.as_str())
                });
                Self::net_mana_from_text(&card.text, &card.identity.name).max(i32::from(baseline))
            })
            .sum()
    }

    fn color_code(name: &str) -> Option<char> {
        match name.trim().to_ascii_lowercase().as_str() {
            "w" | "white" => Some('W'),
            "u" | "blue" => Some('U'),
            "b" | "black" => Some('B'),
            "r" | "red" => Some('R'),
            "g" | "green" => Some('G'),
            _ => None,
        }
    }

    fn is_mana_color_prompt(
        &self,
        title: &str,
        source_text: &str,
        source_card: Option<&CardDto>,
        player_id: &str,
    ) -> bool {
        title.to_ascii_lowercase().contains("mana")
            || source_text.contains("add ")
            || self.payment_attempt.is_some()
            || source_card.is_some_and(|card| Self::mana_output(card).is_some())
            || self.battlefield(player_id).any(|card| {
                card.identity.name.eq_ignore_ascii_case(title) && Self::mana_output(card).is_some()
            })
    }

    fn color_choices(
        valid_colors: &[String],
        amount: u32,
        repeat_allowed: bool,
        missing: &HashSet<char>,
    ) -> BTreeMap<String, u32> {
        let mut colors = valid_colors.iter().collect::<Vec<_>>();
        colors.sort_by_key(|color| {
            !Self::color_code(color).is_some_and(|code| missing.contains(&code))
        });
        let mut chosen = BTreeMap::new();
        if repeat_allowed {
            let desired = colors
                .iter()
                .take_while(|color| {
                    Self::color_code(color).is_some_and(|code| missing.contains(&code))
                })
                .count()
                .min(amount as usize);
            for color in colors.iter().take(desired) {
                *chosen.entry((**color).clone()).or_insert(0) += 1;
            }
            if let Some(first) = colors.first() {
                let remaining = amount - desired as u32;
                if remaining > 0 {
                    *chosen.entry((**first).clone()).or_insert(0) += remaining;
                }
            }
        } else {
            for color in colors.into_iter().take(amount as usize) {
                chosen.insert(color.clone(), 1);
            }
        }
        chosen
    }

    fn lands_in_play(&self, player_id: &str) -> usize {
        self.battlefield(player_id)
            .filter(|card| card.types.iter().any(|ty| ty == "Land"))
            .count()
    }

    fn should_attack(&self, attacker_id: &str, target_id: &str) -> bool {
        let (Some(attacker), Some(me)) = (self.card(attacker_id), self.combatant(attacker_id))
        else {
            return true;
        };
        if me.power <= 0 {
            return false;
        }
        let Some(view) = &self.view else {
            return true;
        };
        let flying = Self::has_keyword(attacker, "Flying");
        let menace = Self::has_keyword(attacker, "Menace");
        let blockers: Vec<Combatant> = view
            .zones
            .iter()
            .filter(|zone| zone.zone == ZoneKind::Battlefield && zone.owner_id == target_id)
            .flat_map(|zone| &zone.cards)
            .filter_map(|card| match card {
                CardView::Visible(card)
                    if card.types.iter().any(|card_type| card_type == "Creature")
                        && !card.tapped
                        && (!flying
                            || Self::has_keyword(card, "Flying")
                            || Self::has_keyword(card, "Reach")) =>
                {
                    self.combatant(&card.id)
                }
                _ => None,
            })
            .collect();
        let losing = |blocker: &Combatant| {
            Self::can_destroy(blocker, &me) && !Self::can_destroy(&me, blocker)
        };
        if menace {
            let killers = blockers.iter().filter(|b| losing(b)).count();
            return killers < 2;
        }
        !blockers.iter().any(losing)
    }

    fn stat(value: Option<&str>) -> i32 {
        value
            .and_then(|value| value.parse::<i32>().ok())
            .unwrap_or(0)
    }

    fn combatant(&self, id: &str) -> Option<Combatant> {
        let card = self.card(id)?;
        Some(Combatant {
            id: id.to_string(),
            power: Self::stat(card.power.as_deref()).max(0),
            lethal: (Self::stat(card.toughness.as_deref()) - card.damage).max(1),
            value: Self::card_value(card),
            deathtouch: Self::has_keyword(card, "Deathtouch"),
            first_strike: Self::has_keyword(card, "First strike")
                || Self::has_keyword(card, "Double strike"),
            double_strike: Self::has_keyword(card, "Double strike"),
            indestructible: Self::has_keyword(card, "Indestructible"),
            trample: Self::has_keyword(card, "Trample"),
        })
    }

    fn can_destroy(striker: &Combatant, target: &Combatant) -> bool {
        if target.indestructible || striker.power <= 0 {
            return false;
        }
        let damage = if striker.double_strike {
            striker.power * 2
        } else {
            striker.power
        };
        let kills = striker.deathtouch || damage >= target.lethal;
        let struck_first = target.first_strike
            && !striker.first_strike
            && (target.deathtouch || target.power >= striker.lethal);
        kills && !struck_first
    }

    fn life_in_danger(life: i32, unblocked: i32, serious: bool) -> bool {
        let threshold = if serious { 1 } else { 4.min(life) };
        life - unblocked < threshold
    }

    fn declare_blockers(
        &self,
        attackers: &[manabrew_protocol::prompts::choose_blockers::BlockableAttackerDto],
        available_blocker_ids: &[String],
        max_total_blockers: Option<u32>,
        player_id: &str,
    ) -> Vec<BlockAssignment> {
        let life = self.view.as_ref().map_or(20, |view| {
            view.players
                .iter()
                .find(|player| player.id == player_id)
                .map_or(20, |player| player.life)
        });
        let mut attackers = attackers
            .iter()
            .filter_map(|attacker| {
                let combatant = self.combatant(&attacker.attacker_id)?;
                let at_me = self
                    .card(&attacker.attacker_id)
                    .is_some_and(|card| card.attacking_player_id.as_deref() == Some(player_id));
                Some((attacker, combatant, at_me))
            })
            .collect::<Vec<_>>();
        attackers.sort_by_key(|(_, combatant, _)| {
            std::cmp::Reverse((!combatant.trample, combatant.power, combatant.value))
        });
        let mut blockers = available_blocker_ids
            .iter()
            .filter_map(|id| self.combatant(id))
            .collect::<Vec<_>>();
        blockers.sort_by_key(|blocker| (blocker.power, blocker.value));

        let mut assignments: Vec<BlockAssignment> = Vec::new();
        let mut blocked: HashSet<String> = HashSet::new();
        let mut used: HashSet<String> = HashSet::new();
        let unblocked_damage = |blocked: &HashSet<String>| {
            attackers
                .iter()
                .filter(|(attacker, _, at_me)| *at_me && !blocked.contains(&attacker.attacker_id))
                .map(|(_, combatant, _)| combatant.power)
                .sum::<i32>()
        };
        let limit = max_total_blockers.map_or(usize::MAX, |max| max as usize);
        let can_fit =
            |attacker: &manabrew_protocol::prompts::choose_blockers::BlockableAttackerDto,
             used: &HashSet<String>,
             count: usize| {
                count >= attacker.min_blockers as usize
                    && attacker
                        .max_blockers
                        .is_none_or(|max| count <= max as usize)
                    && count <= limit.saturating_sub(used.len())
            };
        let candidates =
            |attacker: &manabrew_protocol::prompts::choose_blockers::BlockableAttackerDto,
             used: &HashSet<String>| {
                blockers
                    .iter()
                    .filter(|blocker| {
                        !used.contains(&blocker.id)
                            && attacker.valid_blocker_ids.contains(&blocker.id)
                    })
                    .collect::<Vec<_>>()
            };
        let assign = |attacker_id: &str,
                      blocker: &Combatant,
                      assignments: &mut Vec<BlockAssignment>,
                      blocked: &mut HashSet<String>,
                      used: &mut HashSet<String>| {
            assignments.push(BlockAssignment {
                blocker_id: blocker.id.clone(),
                attacker_id: attacker_id.to_string(),
            });
            blocked.insert(attacker_id.to_string());
            used.insert(blocker.id.clone());
        };

        let good_blocks = |assignments: &mut Vec<BlockAssignment>,
                           blocked: &mut HashSet<String>,
                           used: &mut HashSet<String>| {
            for (attacker, combatant, _) in &attackers {
                if !can_fit(attacker, used, 1) || blocked.contains(&attacker.attacker_id) {
                    continue;
                }
                let options = candidates(attacker, used);
                let safe = options
                    .iter()
                    .filter(|blocker| !Self::can_destroy(combatant, blocker))
                    .copied()
                    .collect::<Vec<_>>();
                let pick = safe
                    .iter()
                    .find(|blocker| Self::can_destroy(blocker, combatant))
                    .or_else(|| safe.iter().find(|_| !combatant.trample))
                    .copied();
                if let Some(blocker) = pick {
                    assign(&attacker.attacker_id, blocker, assignments, blocked, used);
                }
            }
        };
        let gang_blocks = |assignments: &mut Vec<BlockAssignment>,
                           blocked: &mut HashSet<String>,
                           used: &mut HashSet<String>| {
            for (attacker, combatant, _) in &attackers {
                if blocked.contains(&attacker.attacker_id) || !can_fit(attacker, used, 2) {
                    continue;
                }
                let options = candidates(attacker, used);
                let pair = options.iter().enumerate().find_map(|(index, first)| {
                    options[index + 1..].iter().find_map(|second| {
                        let kills = first.power + second.power >= combatant.lethal
                            && !combatant.indestructible;
                        let loses = [first, second]
                            .into_iter()
                            .filter(|blocker| Self::can_destroy(combatant, blocker))
                            .map(|blocker| blocker.value)
                            .max()
                            .unwrap_or(0);
                        let both_die = combatant.power >= first.lethal + second.lethal
                            || (combatant.deathtouch && combatant.power >= 2);
                        (kills && !both_die && loses <= combatant.value).then_some((first, second))
                    })
                });
                if let Some((first, second)) = pair {
                    assign(&attacker.attacker_id, first, assignments, blocked, used);
                    assign(&attacker.attacker_id, second, assignments, blocked, used);
                }
            }
        };
        let trade_blocks = |danger: bool,
                            assignments: &mut Vec<BlockAssignment>,
                            blocked: &mut HashSet<String>,
                            used: &mut HashSet<String>| {
            for (attacker, combatant, _) in &attackers {
                if !can_fit(attacker, used, 1) || blocked.contains(&attacker.attacker_id) {
                    continue;
                }
                let pick = candidates(attacker, used).into_iter().find(|blocker| {
                    Self::can_destroy(blocker, combatant)
                        && (danger || blocker.value <= combatant.value)
                });
                if let Some(blocker) = pick {
                    assign(&attacker.attacker_id, blocker, assignments, blocked, used);
                }
            }
        };
        let chump_blocks = |serious: bool,
                            assignments: &mut Vec<BlockAssignment>,
                            blocked: &mut HashSet<String>,
                            used: &mut HashSet<String>| {
            for (attacker, _, at_me) in &attackers {
                if !at_me
                    || blocked.contains(&attacker.attacker_id)
                    || !Self::life_in_danger(life, unblocked_damage(blocked), serious)
                {
                    continue;
                }
                let need = attacker.min_blockers.max(1) as usize;
                if !can_fit(attacker, used, need) {
                    continue;
                }
                let picks = candidates(attacker, used)
                    .into_iter()
                    .take(need)
                    .collect::<Vec<_>>();
                if picks.len() < need {
                    continue;
                }
                for blocker in picks {
                    assign(&attacker.attacker_id, blocker, assignments, blocked, used);
                }
            }
        };

        let required_blocks = |assignments: &mut Vec<BlockAssignment>,
                               blocked: &mut HashSet<String>,
                               used: &mut HashSet<String>| {
            for (attacker, _, _) in &attackers {
                if !attacker.must_be_blocked || blocked.contains(&attacker.attacker_id) {
                    continue;
                }
                let need = attacker.min_blockers.max(1) as usize;
                if !can_fit(attacker, used, need) {
                    continue;
                }
                let picks = candidates(attacker, used)
                    .into_iter()
                    .take(need)
                    .collect::<Vec<_>>();
                if picks.len() == need {
                    for blocker in picks {
                        assign(&attacker.attacker_id, blocker, assignments, blocked, used);
                    }
                }
            }
        };
        // Do not spend a scarce global blocking slot on an optional block first.
        if max_total_blockers.is_some() {
            required_blocks(&mut assignments, &mut blocked, &mut used);
        }
        good_blocks(&mut assignments, &mut blocked, &mut used);
        gang_blocks(&mut assignments, &mut blocked, &mut used);
        let danger = Self::life_in_danger(life, unblocked_damage(&blocked), false);
        trade_blocks(danger, &mut assignments, &mut blocked, &mut used);
        if danger {
            chump_blocks(false, &mut assignments, &mut blocked, &mut used);
        }
        if Self::life_in_danger(life, unblocked_damage(&blocked), true) {
            assignments.clear();
            blocked.clear();
            used.clear();
            if max_total_blockers.is_some() {
                required_blocks(&mut assignments, &mut blocked, &mut used);
            }
            chump_blocks(true, &mut assignments, &mut blocked, &mut used);
            trade_blocks(true, &mut assignments, &mut blocked, &mut used);
            good_blocks(&mut assignments, &mut blocked, &mut used);
            gang_blocks(&mut assignments, &mut blocked, &mut used);
        }
        required_blocks(&mut assignments, &mut blocked, &mut used);
        assignments
    }

    fn damage_amount(text: &str) -> Option<i32> {
        let lower = text.to_ascii_lowercase();
        let at = lower.find("deals ")?;
        let rest = &lower[at + "deals ".len()..];
        let number = rest.split(' ').next()?;
        if !rest.contains("damage") {
            return None;
        }
        number.parse().ok()
    }

    fn damage_target_score(&self, target: &TargetRef, player_id: &str, damage: i32) -> i32 {
        match target.kind {
            TargetKind::Player => {
                if target.id == player_id {
                    return -1_000;
                }
                let life = self
                    .view
                    .as_ref()
                    .and_then(|view| view.players.iter().find(|player| player.id == target.id))
                    .map_or(20, |player| player.life);
                if damage >= life {
                    10_000
                } else {
                    1_000 + self.attack_target_score(&target.id) / 8
                }
            }
            TargetKind::Card => {
                let Some(card) = self.card(&target.id) else {
                    return 0;
                };
                if card.controller_id == player_id {
                    return -Self::card_value(card);
                }
                let lethal = (Self::stat(card.toughness.as_deref()) - card.damage).max(1);
                if card.types.iter().any(|ty| ty == "Creature") && lethal > damage {
                    Self::card_value(card) / 4
                } else {
                    1_000 + Self::card_value(card) * 4
                }
            }
            TargetKind::Spell => 0,
        }
    }

    fn target_score(&self, target: &TargetRef, player_id: &str, prompt_hostile: bool) -> i32 {
        let hostile = prompt_hostile
            || matches!(
                target.intent,
                Some(
                    TargetingIntent::Damage
                        | TargetingIntent::Destroy
                        | TargetingIntent::Sacrifice
                        | TargetingIntent::Exile
                        | TargetingIntent::Bounce
                        | TargetingIntent::Mill
                        | TargetingIntent::Discard
                        | TargetingIntent::Counter
                        | TargetingIntent::Tap
                        | TargetingIntent::Debuff
                        | TargetingIntent::LoseLife
                        | TargetingIntent::GainControl
                        | TargetingIntent::Fight
                        | TargetingIntent::Hostile
                )
            );
        match target.kind {
            TargetKind::Player => {
                let value = self.attack_target_score(&target.id);
                let own = target.id == player_id;
                if hostile == own {
                    -value
                } else {
                    value + 1_000
                }
            }
            TargetKind::Card => {
                let Some(card) = self.card(&target.id) else {
                    return 0;
                };
                let value = Self::card_value(card);
                let own = card.controller_id == player_id;
                if hostile == own {
                    -value
                } else {
                    value + 1_000
                }
            }
            TargetKind::Spell => self
                .view
                .as_ref()
                .and_then(|view| view.stack.iter().find(|item| item.id == target.id))
                .map_or(0, |item| {
                    if item.controller_id == player_id {
                        -1_000
                    } else {
                        1_000
                    }
                }),
        }
    }

    /// Prioritize a player who can lose to 21 combat damage from this
    /// *specific* commander. Damage dealt by a different commander must not
    /// affect the target choice, including in partner Commander games.
    fn attack_target_score_for_attacker(&self, attacker_id: &str, target_id: &str) -> i32 {
        let baseline = self.attack_target_score(target_id);
        let (Some(attacker), Some(view)) = (self.card(attacker_id), self.view.as_ref()) else {
            return baseline;
        };
        // Target the defender a creature can profitably attack, not merely
        // the opponent with the most threatening battlefield. Otherwise the
        // follow-up should_attack guard can skip an attack that would have
        // been safe against another legal defender.
        if !self.should_attack(attacker_id, target_id) {
            return baseline.saturating_sub(1_000_000);
        }
        // The engine marks the actual physical Commander card (not an arbitrary
        // legendary creature) with its commander-tax field in the public view.
        if attacker.commander_tax.is_none() {
            return baseline;
        }
        let Some(defender) = view.players.iter().find(|player| player.id == target_id) else {
            return baseline;
        };
        let dealt = defender
            .commander_damage
            .get(attacker_id)
            .copied()
            .unwrap_or(0);
        let power = Self::stat(attacker.power.as_deref());
        baseline.saturating_add(Self::commander_damage_attack_bonus(
            dealt,
            power,
            Self::has_keyword(attacker, "Double strike"),
        ))
    }

    fn commander_damage_attack_bonus(already_dealt: i32, power: i32, double_strike: bool) -> i32 {
        let damage = already_dealt.clamp(0, 20);
        let potential = power.max(0).min(21) * if double_strike { 2 } else { 1 };
        if potential == 0 {
            0
        } else if damage + potential >= 21 {
            // A commander-damage win is worth more than routine board pressure.
            10_000
        } else {
            // Preserve the previous ranking when no commander damage was dealt.
            damage * damage * 2
        }
    }

    fn attack_target_score(&self, id: &str) -> i32 {
        let Some(view) = &self.view else {
            return 0;
        };
        let Some(player) = view.players.iter().find(|player| player.id == id) else {
            return self.card(id).map_or(0, Self::card_value);
        };
        let life = player.life.max(0);
        let board = view
            .zones
            .iter()
            .filter(|zone| zone.zone == ZoneKind::Battlefield && zone.owner_id == id)
            .flat_map(|zone| &zone.cards)
            .filter_map(|card| match card {
                CardView::Visible(card) if card.types.iter().any(|ty| ty == "Creature") => {
                    Some(Self::card_value(card))
                }
                _ => None,
            })
            .sum::<i32>();
        let life_deficit = (20 - life).max(0);
        board * 2 + life_deficit * life_deficit
    }
}

impl BotAgent for SimpleAi {
    fn observe(&mut self, view: GameViewDto) {
        self.pending_view = None;
        self.has_command_cards |= view
            .zones
            .iter()
            .any(|zone| zone.zone == ZoneKind::Command && zone.count > 0);
        if self.turn != Some(view.turn) {
            self.turn = Some(view.turn);
            self.attempted_actions.clear();
            self.payment_attempt = None;
            self.payment_manual_attempt = None;
            self.recent_prompts.clear();
            self.failed_attack_targets.clear();
        }
        self.card_locations.clear();
        for (zone_index, zone) in view.zones.iter().enumerate() {
            for (card_index, card) in zone.cards.iter().enumerate() {
                if let CardView::Visible(card) = card {
                    self.card_locations
                        .insert(card.id.clone(), (zone_index, card_index));
                }
            }
        }
        self.view = Some(view);
    }

    fn decide(&mut self, prompt: AgentPrompt) -> Option<PromptOutput> {
        if Self::needs_view(&prompt.input) {
            self.ensure_view();
        }
        let deciding_player_id = prompt.deciding_player_id.clone();
        let prompt_source_id = prompt
            .source_card
            .as_ref()
            .map_or_else(|| "none".to_string(), |card| card.id.clone());
        let prompt_source_text = prompt
            .source_ability_text
            .as_deref()
            .unwrap_or_default()
            .to_ascii_lowercase();
        match prompt.input {
            PromptInput::ChooseStartingPlayer(input) => {
                use manabrew_protocol::prompts::ChooseStartingPlayerOutput;
                let player_id = if input.player_ids.contains(&deciding_player_id) {
                    deciding_player_id
                } else {
                    input.player_ids.into_iter().next()?
                };
                Some(PromptOutput::ChooseStartingPlayer(
                    ChooseStartingPlayerOutput::ChooseStartingPlayerDecision { player_id },
                ))
            }
            PromptInput::Mulligan(manabrew_protocol::prompts::mulligan::MulliganInput {
                hand_card_ids,
                mulligan_count,
            }) => {
                let lands = hand_card_ids
                    .iter()
                    .filter_map(|card_id| self.card(card_id))
                    .filter(|card| card.types.iter().any(|card_type| card_type == "Land"))
                    .count();
                let keep = mulligan_count >= 2 || (2..=5).contains(&lands);
                Some(PromptOutput::Mulligan(MulliganOutput::MulliganDecision { keep }))
            }
            PromptInput::MulliganPutBack(manabrew_protocol::prompts::mulligan_put_back::MulliganPutBackInput {
                mut hand_card_ids,
                count,
                ..
            }) => {
                let lands = hand_card_ids
                    .iter()
                    .filter_map(|card_id| self.card(card_id))
                    .filter(|card| card.types.iter().any(|card_type| card_type == "Land"))
                    .count();
                hand_card_ids.sort_by_key(|card_id| {
                    let Some(card) = self.card(card_id) else {
                        return 0;
                    };
                    if lands > 3 && card.types.iter().any(|card_type| card_type == "Land") {
                        -1
                    } else {
                        Self::card_value(card)
                    }
                });
                Some(PromptOutput::MulliganPutBack(MulliganPutBackOutput::MulliganPutBackDecision {
                    card_ids: hand_card_ids.into_iter().take(count).collect(),
                }))
            }
            PromptInput::ChooseAction(manabrew_protocol::prompts::choose_action::ChooseActionInput { actions }) => {
                let pick = actions
                    .iter()
                    .filter(|action| {
                        !matches!(&action.kind, AvailableActionKind::UndoMana { .. })
                            && !matches!(
                                &action.kind,
                                AvailableActionKind::ActivateAbility(info) if info.is_mana_ability
                            )
                            && !self.attempted_actions.contains(&Self::action_key(action))
                            && !matches!(
                                &action.kind,
                                AvailableActionKind::ActivateAbility(info) if self.wasted_activation(info, &deciding_player_id)
                            )
                            && self.sane(action, &deciding_player_id)
                    })
                    .max_by_key(|action| self.action_score(action, &deciding_player_id));
                let pick = pick.map(|action| {
                    (action.id.clone(), Self::action_key(action))
                });
                self.payment_attempt = None;
                self.payment_manual_attempt = None;
                if let Some((_, key)) = &pick {
                    self.attempted_actions.insert(key.clone());
                }
                Some(PromptOutput::ChooseAction(match pick {
                    Some((action_id, _)) => ChooseActionOutput::Act { action_id },
                    None => ChooseActionOutput::Pass {
                        until: Some(PassUntil {
                            player_id: deciding_player_id.clone(),
                            phase: manabrew_protocol::game::StepKind::Main1,
                            through_combat: false,
                        }),
                        exhaust_stack: true,
                    },
                }))
            }
            PromptInput::ChooseAttackers(manabrew_protocol::prompts::choose_attackers::ChooseAttackersInput {
                attackers,
                attack_targets,
                ..
            }) => {
                let default_target = attack_targets
                    .iter()
                    .max_by_key(|target| self.attack_target_score(&target.id))
                    .map(|target| target.id.clone())
                    .unwrap_or_else(|| "player-1".to_string());
                let attack_power = attackers
                    .iter()
                    .filter_map(|attacker| self.card(&attacker.attacker_id))
                    .filter_map(|card| card.power.as_deref())
                    .filter_map(|power| power.parse::<i32>().ok())
                    .sum::<i32>();
                let lethal_target = self.view.as_ref().is_some_and(|view| {
                    view.players
                        .iter()
                        .find(|player| player.id == default_target)
                        .is_some_and(|player| player.life > 0 && attack_power >= player.life)
                });
                let signature = format!(
                    "attack:{}|{}",
                    attackers
                        .iter()
                        .map(|a| format!("{}:{}", a.attacker_id, a.valid_target_ids.join("+")))
                        .collect::<Vec<_>>()
                        .join(","),
                    attack_targets
                        .iter()
                        .map(|t| t.id.as_str())
                        .collect::<Vec<_>>()
                        .join(",")
                );
                let reprompted = self.looping_on_consecutive(signature);
                let keep = if lethal_target {
                    HashSet::new()
                } else {
                    self.blockers_to_keep(
                        &deciding_player_id,
                        &attackers.iter().map(|a| a.attacker_id.clone()).collect::<Vec<_>>(),
                    )
                };
                let mut assignments = Vec::new();
                if reprompted {
                    assignments.extend(attackers.iter().filter_map(|a| {
                        a.suggested_target_id.as_ref().map(|target_id| AttackAssignment {
                            attacker_id: a.attacker_id.clone(),
                            target_id: target_id.clone(),
                        })
                    }));
                } else {
                    for a in &attackers {
                        if keep.contains(&a.attacker_id) && !a.must_attack {
                            continue;
                        }
                        let target_id = if lethal_target
                            && a.valid_target_ids.contains(&default_target)
                            && !self.failed_attack_targets.contains(&default_target)
                        {
                            default_target.clone()
                        } else {
                            match a
                                .valid_target_ids
                                .iter()
                                .filter(|target| !self.failed_attack_targets.contains(*target))
                                .max_by_key(|target| {
                                    self.attack_target_score_for_attacker(&a.attacker_id, target)
                                }) {
                                Some(t) => t.clone(),
                                None if a.valid_target_ids.is_empty() => default_target.clone(),
                                None => continue,
                            }
                        };
                        if a.must_attack
                            || (lethal_target && target_id == default_target)
                            || self.should_attack(&a.attacker_id, &target_id)
                        {
                            assignments.push(AttackAssignment {
                                attacker_id: a.attacker_id.clone(),
                                target_id,
                            });
                        }
                    }
                }
                self.last_attack_declaration = assignments
                    .iter()
                    .map(|a| (a.attacker_id.clone(), a.target_id.clone()))
                    .collect();
                Some(PromptOutput::ChooseAttackers(ChooseAttackersOutput::DeclareAttackers {
                    assignments,
                }))
            }
            PromptInput::ChooseBlockers(manabrew_protocol::prompts::choose_blockers::ChooseBlockersInput {
                attackers,
                available_blocker_ids,
                max_total_blockers,
                ..
            }) => {
                let assignments = self.declare_blockers(
                    &attackers,
                    &available_blocker_ids,
                    max_total_blockers,
                    &deciding_player_id,
                );
                Some(PromptOutput::ChooseBlockers(ChooseBlockersOutput::DeclareBlockers { assignments }))
            }
            PromptInput::ChooseBoardTargets(manabrew_protocol::prompts::choose_board_targets::ChooseBoardTargetsInput {
                candidates, hostile, intent, min_targets, max_targets, chosen_targets, cancellable, ..
            }) => {
                if let Some(output) = self.grift_targets(prompt.source_card.as_ref(),
                    prompt.source_ability_text.as_deref(), &candidates, intent, min_targets,
                    max_targets, chosen_targets, cancellable, &deciding_player_id) {
                    return Some(PromptOutput::ChooseBoardTargets(output));
                }
                if let Some(output) = self.conversion_targets(prompt.source_card.as_ref(),
                    prompt.source_ability_text.as_deref(), &candidates, min_targets,
                    max_targets, chosen_targets, cancellable, &deciding_player_id) {
                    return Some(PromptOutput::ChooseBoardTargets(output));
                }
                let required = (min_targets - chosen_targets).max(0) as usize;
                let take = (max_targets - chosen_targets).max(min_targets - chosen_targets).max(0)
                    as usize;
                let damage = prompt
                    .source_ability_text
                    .as_deref()
                    .and_then(Self::damage_amount)
                    .or_else(|| prompt.source_card.as_ref().and_then(|card| Self::damage_amount(&card.text)));
                let mut candidates = candidates;
                let heist_targets = prompt.source_card.as_ref().filter(|card|
                    Self::is_train_heist(card) && candidates.iter().all(|t| t.kind == TargetKind::Player))
                    .map(|_| self.heist_attackers(&deciding_player_id));
                let counter_score = |target: &TargetRef| {
                    (intent == TargetingIntent::Counter && target.kind == TargetKind::Spell)
                        .then(|| self.view.as_ref()?.stack.iter()
                            .find(|item| item.id == target.id)
                            .and_then(|item| self.counter_value(item, &deciding_player_id, &prompt_source_text)))
                        .flatten()
                };
                if intent == TargetingIntent::Counter && required > 0 && cancellable
                    && !candidates.is_empty()
                    && candidates.iter().all(|target| counter_score(target).is_some_and(|value| value < 0))
                {
                    return Some(PromptOutput::ChooseBoardTargets(ChooseBoardTargetsOutput::Cancel));
                }
                candidates.sort_by_key(|target| {
                    std::cmp::Reverse(match damage {
                        Some(damage) if hostile => {
                            self.damage_target_score(target, &deciding_player_id, damage)
                        }
                        _ => counter_score(target).unwrap_or_else(|| {
                            let ordinary = self.target_score(target, &deciding_player_id, hostile);
                            heist_targets.as_ref().and_then(|targets| targets.get(&target.id))
                                .map_or(ordinary, |value| ordinary.saturating_add(value.saturating_mul(100_000)))
                        }),
                    })
                });
                Some(PromptOutput::ChooseBoardTargets(ChooseBoardTargetsOutput::BoardTargets {
                    chosen: candidates.into_iter().enumerate()
                        .filter(|(index, target)| {
                            if intent == TargetingIntent::Counter
                                && *index >= required
                                && counter_score(target).is_some_and(|value| value < 0)
                            {
                                return false;
                            }
                            *index < required
                                || !hostile
                                || !matches!(intent, TargetingIntent::Debuff)
                                || !matches!(target.kind, TargetKind::Card)
                                || !self.card(&target.id).is_some_and(|card| {
                                    card.controller_id == deciding_player_id
                                })
                        })
                        .map(|(_, target)| target)
                        .take(take)
                        .collect(),
                }))
            }
            PromptInput::Scry(manabrew_protocol::prompts::scry::ScryInput { mut cards, zones, .. }) => {
                use manabrew_protocol::prompts::scry::ScryDestination;
                let mut zone_card_ids = vec![Vec::new(); zones.len()];
                let paid_filter = prompt.source_ability_text.as_deref().is_some_and(|text| {
                    Self::life_only_filter_cost(&text.to_ascii_lowercase()).is_some()
                });
                if paid_filter && zones.iter().all(|zone| matches!(zone,
                    ScryDestination::LibraryTop | ScryDestination::LibraryBottom | ScryDestination::Graveyard))
                {
                    if let Some(top) = zones.iter().position(|zone| matches!(zone, ScryDestination::LibraryTop)) {
                        if self.pending_clash(&deciding_player_id) {
                            // Highest revealed mana value first; keep the other
                            // cards rather than discard useful future draws.
                            cards.sort_by_key(|card| std::cmp::Reverse(card.cmc));
                            zone_card_ids[top] = cards.iter().map(|card| card.id.clone()).collect();
                            return Some(PromptOutput::Scry(ScryOutput::ScryDecision { zone_card_ids }));
                        }
                        if let Some(need) = self.draw_filter_need(&deciding_player_id) {
                            if cards.iter().any(|card| Self::filter_draw_fit(card, need)) {
                                cards.sort_by_key(|card| !Self::filter_draw_fit(card, need));
                                zone_card_ids[top] = cards.iter().map(|card| card.id.clone()).collect();
                                return Some(PromptOutput::Scry(ScryOutput::ScryDecision { zone_card_ids }));
                            }
                        }
                    }
                }
                let away = zones.iter().position(|zone| {
                    matches!(
                        zone,
                        manabrew_protocol::prompts::scry::ScryDestination::LibraryBottom
                            | manabrew_protocol::prompts::scry::ScryDestination::Graveyard
                    )
                });
                let lands = self.lands_in_play(&deciding_player_id);
                for card in &cards {
                    let land = card.types.iter().any(|ty| ty == "Land");
                    let keep = if land { lands < 7 } else { card.cmc as usize <= lands + 2 };
                    let zone = if keep { 0 } else { away.unwrap_or(0) };
                    zone_card_ids[zone].push(card.id.clone());
                }
                Some(PromptOutput::Scry(ScryOutput::ScryDecision { zone_card_ids }))
            }
            PromptInput::RevealCards(manabrew_protocol::prompts::reveal::RevealCardsInput { .. }) => Some(PromptOutput::RevealCards(RevealCardsOutput::RevealCardsAcknowledged)),
            PromptInput::ChooseBoolean(manabrew_protocol::prompts::choose_boolean::ChooseBooleanInput {
                presentation,
                confirm_label,
                deny_label,
            }) => {
                let title = presentation.title.to_ascii_lowercase();
                let mana_life_prompt = title == "pay 1 life"
                    && self.payment_attempt.is_some()
                    && self.payment_life_sources.contains(&prompt_source_id)
                    && prompt.source_card.as_ref().is_some_and(|card|
                        card.controller_id == deciding_player_id);
                let mut signature = format!(
                    "bool:{prompt_source_id}|{}|{confirm_label}|{deny_label}",
                    presentation.title
                );
                if mana_life_prompt {
                    signature.push_str(self.payment_attempt.as_deref().unwrap_or_default());
                }
                let repeated = self.looping_on(signature);
                let always_accept = title.contains("cancel search")
                    || title.starts_with("do you want to draw")
                    || (title.contains("commander")
                        && title.contains("put it into the command zone"));
                let constructed_duel = self.is_constructed_duel();
                let duel_cost = title.starts_with("pay 1 life")
                    || title.starts_with("pay 2 life")
                    || title.starts_with("pay {e}")
                    || title.starts_with("pay return an artifact")
                    || title.starts_with("sacrifice ");
                let own_activation_cost = (title.starts_with("pay ") || title.starts_with("sacrifice "))
                    && (self
                        .attempted_actions
                        .iter()
                        .any(|key| key.starts_with(&format!("ability:{prompt_source_id}:")))
                        || (title.starts_with("sacrifice ") && self.payment_attempt.is_some()));
                let life = self.view.as_ref().and_then(|view| {
                    view.players
                        .iter()
                        .find(|player| player.id == deciding_player_id)
                        .map(|player| player.life)
                });
                let untapped_land = presentation
                    .text
                    .as_deref()
                    .is_some_and(|text| text.contains("enters tapped"))
                    && title.starts_with("pay ")
                    && life.is_some_and(|life| life >= 20);
                let accept_once = title.contains("search your library?")
                    || (constructed_duel && duel_cost)
                    || own_activation_cost
                    || (mana_life_prompt && life.is_some_and(|life| life > 1))
                    || untapped_land
                    || title.contains("sacrifice evolving wilds")
                    || title.contains("sacrifice bountiful landscape")
                    || title.contains("sacrifice strip mine")
                    || title.contains("exile simian spirit guide")
                    || title.starts_with("use triggered ability");
                let value = always_accept || (accept_once && !repeated);
                Some(PromptOutput::ChooseBoolean(ChooseBooleanOutput::Decision { value }))
            }
            PromptInput::ChooseFromSelection(manabrew_protocol::prompts::choose_from_selection::ChooseFromSelectionInput {
                presentation,
                options,
                min_total,
                max_total,
            }) => {
                if let Some(chosen_indices) = self.modal_selection(&options, min_total, max_total,
                    prompt.source_card.as_ref(), &deciding_player_id) {
                    return Some(PromptOutput::ChooseFromSelection(ChooseFromSelectionOutput::SelectionDecision {
                        chosen_indices,
                    }));
                }
                let signature =
                    format!("select:{}|{min_total}|{max_total}|{}", presentation.title, options.len());
                let search = presentation.title.to_ascii_lowercase().contains("search");
                let own_activation = self
                    .attempted_actions
                    .iter()
                    .any(|key| key.starts_with(&format!("ability:{prompt_source_id}:")));
                let target = if search || self.looping_on(signature) {
                    max_total
                } else if own_activation {
                    min_total.max(1).min(max_total)
                } else {
                    min_total
                };
                let counterable = self.view.as_ref().is_some_and(|view| {
                    view.stack
                        .iter()
                        .any(|item| item.controller_id != deciding_player_id)
                });
                let mut order = (0..options.len())
                    .filter(|index| {
                        counterable
                            || !options[*index]
                                .label
                                .to_ascii_lowercase()
                                .contains("counter target")
                    })
                    .collect::<Vec<_>>();
                order.sort_by_key(|index| {
                    options[*index]
                        .label
                        .split(':')
                        .next()
                        .map_or(0, |cost| cost.matches('{').count())
                });
                let mut chosen_indices = Vec::new();
                let mut total = 0;
                while total < target {
                    let before = total;
                    for index in order.iter().copied() {
                        let option = &options[index];
                        if total + option.weight > target {
                            continue;
                        }
                        if !option.can_repeat && chosen_indices.contains(&index) {
                            continue;
                        }
                        chosen_indices.push(index);
                        total += option.weight;
                        if total == target {
                            break;
                        }
                    }
                    if total == before {
                        break;
                    }
                }
                Some(PromptOutput::ChooseFromSelection(ChooseFromSelectionOutput::SelectionDecision {
                    chosen_indices,
                }))
            }
            PromptInput::ChooseColor(manabrew_protocol::prompts::choose_color::ChooseColorInput { presentation, valid_colors, amount, repeat_allowed }) => {
                let mana_choice = self.is_mana_color_prompt(
                    &presentation.title,
                    &prompt_source_text,
                    prompt.source_card.as_ref(),
                    &deciding_player_id,
                );
                let missing = if mana_choice {
                    self.missing_colors(&deciding_player_id)
                } else {
                    HashSet::new()
                };
                Some(PromptOutput::ChooseColor(ChooseColorOutput::ColorDecision {
                    chosen_colors: Self::color_choices(&valid_colors, amount, repeat_allowed, &missing),
                }))
            }
            PromptInput::ChooseNumber(manabrew_protocol::prompts::choose_number::ChooseNumberInput { presentation, min, max }) => {
                let x_cost = presentation.title.to_ascii_lowercase().ends_with("for x");
                let chosen = if x_cost {
                    let fixed = prompt.source_card.as_ref().map_or(0, |card| card.cmc);
                    (self.available_mana(&deciding_player_id) - fixed).clamp(min.max(1), max)
                } else {
                    min.max(1).min(max)
                };
                Some(PromptOutput::ChooseNumber(ChooseNumberOutput::NumberDecision {
                    chosen_number: Some(chosen),
                }))
            }
            PromptInput::ChooseDamageAssignmentOrder(manabrew_protocol::prompts::choose_damage_assignment_order::ChooseDamageAssignmentOrderInput { mut blocker_ids, .. }) => {
                blocker_ids.sort_by_key(|blocker_id| {
                    self.card(blocker_id)
                        .and_then(|card| card.toughness.as_deref())
                        .and_then(|value| value.parse::<i32>().ok())
                        .unwrap_or(i32::MAX)
                });
                Some(PromptOutput::ChooseDamageAssignmentOrder(ChooseDamageAssignmentOrderOutput::DamageAssignmentOrderDecision {
                    ordered_blocker_ids: blocker_ids,
                }))
            }
            PromptInput::ChooseCombatDamageAssignment(manabrew_protocol::prompts::choose_combat_damage_assignment::ChooseCombatDamageAssignmentInput {
                blocker_ids,
                defender_id,
                total_damage,
                attacker_has_deathtouch,
                ..
            }) => {
                let mut remaining = total_damage.max(0);
                let mut assignments = Vec::new();
                for blocker_id in &blocker_ids {
                    if remaining == 0 {
                        break;
                    }
                    let lethal = if attacker_has_deathtouch {
                        1
                    } else {
                        self.card(blocker_id)
                            .and_then(|card| card.toughness.as_deref().map(|value| (value, card.damage)))
                            .and_then(|(value, damage)| value.parse::<i32>().ok().map(|toughness| toughness - damage))
                            .unwrap_or(remaining)
                            .max(1)
                    };
                    let damage = remaining.min(lethal);
                    remaining -= damage;
                    assignments.push(CombatDamageAssignmentEntry {
                        assignee_id: blocker_id.clone(),
                        damage,
                    });
                }
                if remaining > 0 {
                    if let Some(defender_id) = defender_id {
                        assignments.push(CombatDamageAssignmentEntry {
                            assignee_id: defender_id,
                            damage: remaining,
                        });
                    } else if let Some(last) = assignments.last_mut() {
                        last.damage += remaining;
                    }
                }
                Some(PromptOutput::ChooseCombatDamageAssignment(ChooseCombatDamageAssignmentOutput::CombatDamageAssignmentDecision { assignments }))
            }
            PromptInput::PayManaCost(input) => Some(PromptOutput::PayManaCost(self.pay_mana_cost(&input))),
            PromptInput::ChooseCards(manabrew_protocol::prompts::choose_cards::ChooseCardsInput {
                presentation,
                mut cards,
                min,
                max,
            }) => {
                let title = presentation.title.to_ascii_lowercase();
                let discard = title.contains("discard");
                let hand_reorder = prompt_source_text.contains("from your hand on top")
                    || prompt_source_text.contains("from your hand on the bottom");
                let prefer_low = title.contains("sacrifice")
                    || discard
                    || title.contains("graveyard")
                    || title.contains("bottom")
                    || title.contains("kor skyfisher")
                    || title.contains("glint hawk")
                    || hand_reorder;
                let lands = self.lands_in_play(&deciding_player_id);
                let missing = self.missing_colors(&deciding_player_id);
                cards.sort_by_key(|card| {
                    let land = card.types.iter().any(|ty| ty == "Land");
                    let value = if land {
                        let fixes = Self::land_colors(card)
                            .iter()
                            .filter(|color| missing.contains(color))
                            .count() as i32;
                        if lands < 6 { 40 + fixes * 10 } else { fixes * 10 }
                    } else if prefer_low {
                        Self::card_value(card) - (card.cmc - lands as i32 - 3).max(0) * 10
                    } else {
                        Self::card_value(card)
                    };
                    if prefer_low { value } else { -value }
                });
                let paying_cost = presentation.description.as_deref().is_some_and(|text| {
                    text.contains("for cost") || text.contains("to discard")
                });
                let count = if (discard || hand_reorder || paying_cost) && min == 0 {
                    max
                } else if prefer_low {
                    min
                } else {
                    max
                };
                Some(PromptOutput::ChooseCards(ChooseCardsOutput::ChooseCardsDecision {
                    chosen_card_ids: cards.iter().take(count).map(|card| card.id.clone()).collect(),
                }))
            }
            PromptInput::Reorder(manabrew_protocol::prompts::reorder::ReorderInput { items, .. }) => {
                Some(PromptOutput::Reorder(ReorderOutput::ReorderDecision {
                    ordered_ids: items.iter().map(|item| item.id.clone()).collect(),
                }))
            }
            PromptInput::GameOver(manabrew_protocol::prompts::game_over::GameOverInput { .. }) => None,
            // Display-only acknowledgements: the engine `await`s these so
            // every transport must produce an ack — keeps the engine's
            // broadcast loop polymorphic (no `if is_human` branching).
            PromptInput::DiceRolled(_) => Some(PromptOutput::DiceRolled(
                DiceRolledOutput::DiceRolledAcknowledged,
            )),
        }
    }
}
#[cfg(test)]
mod commander_pressure_tests {
    use super::{BotAgent, SimpleAi};
    use manabrew_agent_interface::game_view_dto::{
        CardDto, CardView, GameViewDto, PlayerDto, ZoneDto, ZoneKind,
    };
    use manabrew_agent_interface::prompt::{
        AgentPrompt, ChooseAttackersInput, ChooseAttackersOutput, PromptInput, PromptOutput,
    };
    use manabrew_protocol::prompts::choose_attackers::AttackerOptionDto;
    use manabrew_protocol::prompts::common::{AttackTargetDto, AttackTargetKind};
    use serde_json::json;
    use std::collections::HashMap;

    // Exercise the same public prompt/response contract used by Forge, not
    // merely the internal target score. The engine still owns all legal IDs.
    fn declare_attacks(ai: &mut SimpleAi, attacker_ids: &[&str]) -> HashMap<String, String> {
        let input = PromptInput::ChooseAttackers(ChooseAttackersInput {
            error: None,
            possible_blocks: None,
            attackers: attacker_ids
                .iter()
                .map(|id| AttackerOptionDto {
                    attacker_id: (*id).into(),
                    valid_target_ids: vec!["player-1".into(), "player-2".into()],
                    must_attack: false,
                    suggested_target_id: None,
                })
                .collect(),
            attack_targets: ["player-1", "player-2"]
                .iter()
                .map(|id| AttackTargetDto {
                    id: (*id).into(),
                    label: (*id).into(),
                    kind: AttackTargetKind::Player,
                })
                .collect(),
        });
        let output = ai
            .decide(AgentPrompt {
                prompt_id: 1,
                deciding_player_id: "player-0".into(),
                source_card: None,
                source_ability_text: None,
                last_taken_prompt_id: None,
                input: input.clone(),
            })
            .expect("legal attack decision");
        assert_eq!(input.validate_response(&output), Ok(()));
        let PromptOutput::ChooseAttackers(ChooseAttackersOutput::DeclareAttackers { assignments }) =
            output
        else {
            panic!("expected legal attacker assignments");
        };
        assignments
            .into_iter()
            .map(|a| (a.attacker_id, a.target_id))
            .collect()
    }

    fn player(id: &str, life: i32, commander: &str, damage: i32) -> PlayerDto {
        serde_json::from_value(json!({
            "id": id, "name": id, "status": "playing", "isHuman": false,
            "life": life, "counters": {}, "manaPool": {},
            "commanderDamage": {commander: damage},
            "hasCityBlessing": false, "hasEnduringStory": false,
            "ringLevel": 0, "speed": 0
        }))
        .expect("minimal public player view")
    }

    #[test]
    fn global_blocker_limit_respects_complete_assignments() {
        use manabrew_protocol::prompts::choose_blockers::{
            BlockableAttackerDto, ChooseBlockersInput,
        };
        use manabrew_protocol::prompts::ChooseBlockersOutput;

        let mut ai = SimpleAi::new();
        let card = |id: &str, power: i32, toughness: i32, attacker: bool| {
            let mut card = CardDto::default();
            card.id = id.into();
            card.types = vec!["Creature".into()];
            card.power = Some(power.to_string());
            card.toughness = Some(toughness.to_string());
            card.controller_id = if attacker { "player-1" } else { "player-0" }.into();
            if attacker {
                card.attacking_player_id = Some("player-0".into());
            }
            CardView::Visible(card)
        };
        let available: Vec<String> = ["b1", "b2", "b3"].iter().map(|id| (*id).into()).collect();
        ai.observe(GameViewDto {
            players: vec![
                player("player-0", 40, "unused", 0),
                player("player-1", 40, "unused", 0),
            ],
            zones: vec![
                ZoneDto {
                    zone: ZoneKind::Battlefield,
                    owner_id: "player-0".into(),
                    cards: vec![
                        card("b1", 2, 5, false),
                        card("b2", 2, 5, false),
                        card("b3", 2, 5, false),
                    ],
                    count: 3,
                },
                ZoneDto {
                    zone: ZoneKind::Battlefield,
                    owner_id: "player-1".into(),
                    cards: vec![card("a1", 4, 4, true), card("a2", 3, 3, true)],
                    count: 2,
                },
            ],
            ..GameViewDto::default()
        });
        let attacker = |id: &str, min, max, required| BlockableAttackerDto {
            attacker_id: id.into(),
            valid_blocker_ids: available.clone(),
            min_blockers: min,
            max_blockers: max,
            must_be_blocked: required,
        };
        let mut decide = |attackers: Vec<BlockableAttackerDto>, cap: Option<u32>| {
            let input = PromptInput::ChooseBlockers(ChooseBlockersInput {
                attackers: attackers.clone(),
                available_blocker_ids: available.clone(),
                max_total_blockers: cap,
                error: None,
            });
            let output = ai
                .decide(AgentPrompt {
                    prompt_id: 1,
                    deciding_player_id: "player-0".into(),
                    source_card: None,
                    source_ability_text: None,
                    last_taken_prompt_id: None,
                    input: input.clone(),
                })
                .expect("block decision");
            assert_eq!(input.validate_response(&output), Ok(()));
            let PromptOutput::ChooseBlockers(ChooseBlockersOutput::DeclareBlockers { assignments }) =
                output
            else {
                panic!("expected block assignments");
            };
            let unique: std::collections::HashSet<_> =
                assignments.iter().map(|a| &a.blocker_id).collect();
            assert_eq!(unique.len(), assignments.len());
            assert!(cap.is_none_or(|max| unique.len() <= max as usize));
            for a in &attackers {
                let count = assignments
                    .iter()
                    .filter(|b| b.attacker_id == a.attacker_id)
                    .count();
                assert!(count == 0 || count >= a.min_blockers as usize);
                assert!(a.max_blockers.is_none_or(|max| count <= max as usize));
            }
            assignments
        };
        let ordinary = || {
            vec![
                attacker("a1", 1, None, false),
                attacker("a2", 1, None, false),
            ]
        };
        assert!(decide(ordinary(), Some(0)).is_empty());
        assert_eq!(decide(ordinary(), Some(1)).len(), 1);
        assert_eq!(decide(ordinary(), Some(2)).len(), 2);
        assert_eq!(decide(ordinary(), None).len(), 2);
        assert!(decide(vec![attacker("a1", 2, None, false)], Some(1)).is_empty());
        assert_eq!(
            decide(vec![attacker("a1", 2, None, false)], Some(2)).len(),
            2
        );
        assert!(decide(vec![attacker("a1", 3, None, false)], Some(2)).is_empty());
        assert!(decide(vec![attacker("a1", 1, Some(0), false)], None).is_empty());
        let required = decide(
            vec![
                attacker("a1", 1, None, false),
                attacker("a2", 1, None, true),
            ],
            Some(1),
        );
        assert_eq!(required.len(), 1);
        assert_eq!(required[0].attacker_id, "a2");
    }

    #[test]
    fn a_commander_prefers_its_own_nearly_lethal_damage_over_low_opponent_life() {
        let mut commander = CardDto::default();
        commander.id = "commander-1".into();
        commander.power = Some("2".into());
        commander.commander_tax = Some(0);
        let mut ordinary = CardDto::default();
        ordinary.id = "creature-2".into();
        ordinary.power = Some("2".into());
        let mut ai = SimpleAi::new();
        ai.observe(GameViewDto {
            players: vec![
                player("player-1", 40, "commander-1", 20),
                player("player-2", 10, "commander-1", 0),
            ],
            zones: vec![ZoneDto {
                zone: ZoneKind::Battlefield,
                owner_id: "player-0".into(),
                cards: vec![CardView::Visible(commander), CardView::Visible(ordinary)],
                count: 2,
            }],
            ..GameViewDto::default()
        });
        assert!(ai.attack_target_score("player-2") > ai.attack_target_score("player-1"));
        assert!(
            ai.attack_target_score_for_attacker("commander-1", "player-1")
                > ai.attack_target_score_for_attacker("commander-1", "player-2")
        );
        assert!(
            ai.attack_target_score_for_attacker("creature-2", "player-2")
                > ai.attack_target_score_for_attacker("creature-2", "player-1")
        );
        let assignments = declare_attacks(&mut ai, &["commander-1", "creature-2"]);
        assert_eq!(
            assignments.get("commander-1").map(String::as_str),
            Some("player-1")
        );
        assert_eq!(
            assignments.get("creature-2").map(String::as_str),
            Some("player-2")
        );
    }

    #[test]
    fn partner_commander_cannot_claim_damage_dealt_by_the_other_partner() {
        let mut first = CardDto::default();
        first.id = "partner-a".into();
        first.power = Some("2".into());
        first.commander_tax = Some(0);

        let mut second = first.clone();
        second.id = "partner-b".into();

        let mut ai = SimpleAi::new();
        ai.observe(GameViewDto {
            players: vec![
                player("player-1", 40, "partner-a", 20),
                player("player-2", 10, "partner-a", 0),
            ],
            zones: vec![ZoneDto {
                zone: ZoneKind::Battlefield,
                owner_id: "player-0".into(),
                cards: vec![CardView::Visible(first), CardView::Visible(second)],
                count: 2,
            }],
            ..GameViewDto::default()
        });

        assert!(
            ai.attack_target_score_for_attacker("partner-a", "player-1")
                > ai.attack_target_score_for_attacker("partner-a", "player-2")
        );
        assert!(
            ai.attack_target_score_for_attacker("partner-b", "player-2")
                > ai.attack_target_score_for_attacker("partner-b", "player-1")
        );
        let assignments = declare_attacks(&mut ai, &["partner-a", "partner-b"]);
        assert_eq!(
            assignments.get("partner-a").map(String::as_str),
            Some("player-1")
        );
        assert_eq!(
            assignments.get("partner-b").map(String::as_str),
            Some("player-2")
        );
    }

    #[test]
    fn blocked_commander_does_not_forfeit_a_safe_attack_for_damage_pressure() {
        let mut commander = CardDto::default();
        commander.id = "commander-1".into();
        commander.power = Some("2".into());
        commander.toughness = Some("2".into());
        commander.commander_tax = Some(0);
        let mut giant = CardDto::default();
        giant.id = "blocker".into();
        giant.types = vec!["Creature".into()];
        giant.power = Some("10".into());
        giant.toughness = Some("10".into());
        let mut ai = SimpleAi::new();
        ai.observe(GameViewDto {
            players: vec![
                player("player-1", 40, "commander-1", 20),
                player("player-2", 10, "commander-1", 0),
            ],
            zones: vec![
                ZoneDto {
                    zone: ZoneKind::Battlefield,
                    owner_id: "player-0".into(),
                    cards: vec![CardView::Visible(commander)],
                    count: 1,
                },
                ZoneDto {
                    zone: ZoneKind::Battlefield,
                    owner_id: "player-1".into(),
                    cards: vec![CardView::Visible(giant)],
                    count: 1,
                },
            ],
            ..GameViewDto::default()
        });
        assert!(!ai.should_attack("commander-1", "player-1"));
        assert!(ai.should_attack("commander-1", "player-2"));
        assert!(
            ai.attack_target_score_for_attacker("commander-1", "player-1")
                < ai.attack_target_score("player-1")
        );
        assert!(
            ai.attack_target_score_for_attacker("commander-1", "player-2")
                > ai.attack_target_score_for_attacker("commander-1", "player-1")
        );
        let assignments = declare_attacks(&mut ai, &["commander-1"]);
        assert_eq!(
            assignments.get("commander-1").map(String::as_str),
            Some("player-2")
        );
    }

    #[test]
    fn lethal_group_attack_survives_one_profitable_opponent_block() {
        let mut attackers = Vec::new();
        for i in 0..4 {
            let mut card = CardDto::default();
            card.id = format!("attacker-{i}");
            card.types = vec!["Creature".into()];
            card.power = Some("2".into());
            card.toughness = Some("2".into());
            attackers.push(CardView::Visible(card));
        }
        let mut blocker = CardDto::default();
        blocker.id = "blocker".into();
        blocker.types = vec!["Creature".into()];
        blocker.power = Some("3".into());
        blocker.toughness = Some("3".into());

        let mut ai = SimpleAi::new();
        ai.observe(GameViewDto {
            players: vec![
                player("player-1", 4, "unused", 0),
                player("player-2", 40, "unused", 0),
            ],
            zones: vec![
                ZoneDto {
                    zone: ZoneKind::Battlefield,
                    owner_id: "player-0".into(),
                    cards: attackers,
                    count: 4,
                },
                ZoneDto {
                    zone: ZoneKind::Battlefield,
                    owner_id: "player-1".into(),
                    cards: vec![CardView::Visible(blocker)],
                    count: 1,
                },
            ],
            ..GameViewDto::default()
        });
        assert!(ai.attack_target_score("player-1") > ai.attack_target_score("player-2"));
        assert!(!ai.should_attack("attacker-0", "player-1"));
        let assignments = declare_attacks(
            &mut ai,
            &["attacker-0", "attacker-1", "attacker-2", "attacker-3"],
        );
        assert_eq!(assignments.len(), 4);
        for i in 0..4 {
            assert_eq!(
                assignments
                    .get(&format!("attacker-{i}"))
                    .map(String::as_str),
                Some("player-1")
            );
        }
    }

    #[test]
    fn partners_track_commander_damage_per_card_and_double_strike() {
        assert_eq!(
            SimpleAi::commander_damage_attack_bonus(20, 1, false),
            10_000
        );
        assert_eq!(SimpleAi::commander_damage_attack_bonus(19, 1, false), 722);
        assert_eq!(SimpleAi::commander_damage_attack_bonus(19, 1, true), 10_000);
        assert_eq!(SimpleAi::commander_damage_attack_bonus(0, 2, true), 0);
        assert_eq!(SimpleAi::commander_damage_attack_bonus(20, 0, true), 0);
        assert_eq!(
            SimpleAi::commander_damage_attack_bonus(20, 21, false),
            10_000
        );
    }
}

#[cfg(test)]
mod learned_cast_attempt_tests {
    use super::{AvailableAction, AvailableActionKind, BotAgent, SimpleAi};
    use manabrew_protocol::prompts::common::PlayCardMode;

    fn cast(id: &str, card: &str) -> AvailableAction {
        AvailableAction {
            id: id.to_owned(),
            kind: AvailableActionKind::Cast {
                card_id: card.to_owned(),
                mode: PlayCardMode::Normal,
                label: format!("Cast {card}"),
                face_index: None,
                cost: None,
            },
        }
    }

    #[test]
    fn pure_redirect_requires_a_stack_object_with_targets() {
        use manabrew_protocol::game::{
            CardDto, CardView, GameViewDto, StackObjectDto, ZoneDto, ZoneKind,
        };
        let action = cast("prompt-action-0", "redirect");
        let card = CardDto {
            id: "redirect".into(),
            types: vec!["Instant".into()],
            text: "If you control a commander, you may cast this spell without paying its mana cost.\nYou may choose new targets for target spell or ability.".into(),
            ..Default::default()
        };
        let mut view = GameViewDto {
            active_player_id: "player-0".into(),
            zones: vec![ZoneDto {
                zone: ZoneKind::Hand,
                owner_id: "player-0".into(),
                cards: vec![CardView::Visible(card)],
                count: 1,
            }],
            stack: vec![StackObjectDto {
                id: "draw".into(),
                controller_id: "player-0".into(),
                text: "Draw two cards.".into(),
                ..Default::default()
            }],
            ..Default::default()
        };
        let mut ai = SimpleAi::new();
        ai.observe(view.clone());
        assert!(!ai.sane(&action, "player-0"));

        view.stack[0].targets.push(
            serde_json::from_value(serde_json::json!({
                "kind": "card", "id": "creature"
            }))
            .expect("valid target"),
        );
        view.stack[0].is_casting = true;
        ai.observe(view.clone());
        assert!(!ai.sane(&action, "player-0"));
        view.stack[0].is_casting = false;
        ai.observe(view);
        assert!(ai.sane(&action, "player-0"));
    }

    #[test]
    fn overriding_cast_replaces_attempted_card_but_keeps_proposed_spell_available() {
        let original = cast("prompt-action-0", "spell-A");
        let replacement = cast("prompt-action-1", "spell-B");
        let mut ai = SimpleAi::new();
        let old_key = SimpleAi::action_key(&original);
        let new_key = SimpleAi::action_key(&replacement);
        ai.attempted_actions.insert(old_key.clone());

        assert!(ai.reconcile_cast_attempt(
            &[original.clone(), replacement.clone()],
            &original.id,
            &replacement.id
        ));
        assert!(!ai.attempted_actions.contains(&old_key));
        assert!(ai.attempted_actions.contains(&new_key));
        assert!(!ai.reconcile_cast_attempt(
            &[original.clone(), replacement.clone()],
            &original.id,
            &replacement.id
        ));
        assert!(!ai.reconcile_cast_attempt(&[original, replacement], "missing", "prompt-action-1"));
        assert_eq!(ai.attempted_actions.len(), 1);
    }
}

#[cfg(test)]
mod color_choice_tests {
    use super::SimpleAi;
    use std::collections::HashSet;

    fn colors() -> Vec<String> {
        ["White", "Blue", "Black", "Red", "Green"]
            .into_iter()
            .map(str::to_string)
            .collect()
    }

    #[test]
    fn mana_color_prefers_a_missing_color() {
        let needed = HashSet::from(['R']);
        let chosen = SimpleAi::color_choices(&colors(), 1, true, &needed);
        assert_eq!(chosen.get("Red"), Some(&1));
        assert_eq!(chosen.len(), 1);
    }

    #[test]
    fn multiple_mana_colors_cover_two_missing_colors() {
        let needed = HashSet::from(['R', 'U']);
        let chosen = SimpleAi::color_choices(&colors(), 2, true, &needed);
        assert_eq!(chosen.get("Red"), Some(&1));
        assert_eq!(chosen.get("Blue"), Some(&1));
        assert_eq!(chosen.len(), 2);
    }

    #[test]
    fn repeated_mana_color_is_allowed_for_one_missing_color() {
        let needed = HashSet::from(['R']);
        let chosen = SimpleAi::color_choices(&colors(), 2, true, &needed);
        assert_eq!(chosen.get("Red"), Some(&2));
    }

    #[test]
    fn non_mana_color_choice_keeps_original_priority() {
        let chosen = SimpleAi::color_choices(&colors(), 1, false, &HashSet::new());
        assert_eq!(chosen.get("White"), Some(&1));
    }

    #[test]
    fn dual_lands_produce_one_mana_not_two() {
        assert_eq!(SimpleAi::mana_symbols_in_clause("{U} or {B}"), 1);
        assert_eq!(SimpleAi::mana_symbols_in_clause("{W}, {U}, or {B}"), 1);
    }

    #[test]
    fn filter_lands_produce_two_mana_not_six() {
        assert_eq!(
            SimpleAi::mana_symbols_in_clause("{U}{U}, {U}{B}, or {B}{B}"),
            2
        );
    }

    #[test]
    fn simultaneous_mana_is_counted_in_full() {
        assert_eq!(SimpleAi::mana_symbols_in_clause("{C}{C}"), 2);
        assert_eq!(SimpleAi::mana_symbols_in_clause("{W}{U}{B}{R}{G}"), 5);
        assert_eq!(SimpleAi::mana_symbols_in_clause("{T}"), 0);
    }

    #[test]
    fn two_duals_cannot_pay_four_colored_pips_with_two_colorless_rocks() {
        let dual = ([0, 1, 1, 0, 0], 0, 1);
        let colorless = ([0; 5], 0, 1);
        let sources = [dual, dual, colorless, colorless];
        assert!(!SimpleAi::can_cover_colored_cost(
            &[0, 2, 2, 0, 0],
            &sources
        ));
    }

    #[test]
    fn duals_can_split_colors_between_two_pips() {
        let dual = ([0, 1, 1, 0, 0], 0, 1);
        assert!(SimpleAi::can_cover_colored_cost(
            &[0, 1, 1, 0, 0],
            &[dual, dual]
        ));
    }

    #[test]
    fn a_fixed_pair_cannot_make_two_mana_of_one_color() {
        let fixed_pair = ([0, 1, 1, 0, 0], 0, 2);
        assert!(!SimpleAi::can_cover_colored_cost(
            &[0, 2, 0, 0, 0],
            &[fixed_pair]
        ));
        assert!(SimpleAi::can_cover_colored_cost(
            &[0, 1, 1, 0, 0],
            &[fixed_pair]
        ));
    }

    #[test]
    fn any_color_and_multi_mana_sources_remain_usable() {
        let any_color = ([0; 5], 1, 1);
        let double_blue = ([0, 2, 0, 0, 0], 0, 2);
        assert!(SimpleAi::can_cover_colored_cost(
            &[0, 2, 1, 0, 0],
            &[double_blue, any_color]
        ));
        assert!(!SimpleAi::can_cover_colored_cost(
            &[0, 1, 2, 0, 0],
            &[double_blue, any_color]
        ));
    }

    fn expensive_payment_input() -> manabrew_protocol::prompts::pay_mana_cost::PayManaCostInput {
        use manabrew_protocol::prompts::common::{
            ActivatableAbilityInfo, PaymentAction, PaymentActionKind, PromptPresentation,
        };
        manabrew_protocol::prompts::pay_mana_cost::PayManaCostInput {
            presentation: PromptPresentation {
                title: "Pay for Malcolm".to_string(),
                description: None,
                text: None,
                targets: Vec::new(),
            },
            card_id: "malcolm".to_string(),
            card_name: "Malcolm".to_string(),
            mana_cost: "{2}{U}".to_string(),
            can_confirm_from_pool: false,
            cancellable: true,
            actions: vec![PaymentAction {
                id: "three-tree-city-expensive".to_string(),
                kind: PaymentActionKind::ActivateManaAbility(ActivatableAbilityInfo {
                    card_id: "three-tree-city".to_string(),
                    ability_index: 1,
                    description: "Add mana".to_string(),
                    is_mana_ability: true,
                    level_up: None,
                    cost: Some("{2}, {T}".to_string()),
                    produced_mana: None,
                }),
            }],
        }
    }

    #[test]
    fn one_life_mana_cost_requires_an_offered_own_source_and_active_payment() {
        use super::{BotAgent, CardDto, GameViewDto};
        use manabrew_agent_interface::prompt::{
            AgentPrompt, ChooseBooleanOutput, PromptInput, PromptOutput,
        };
        use manabrew_protocol::game::PlayerDto;
        use manabrew_protocol::prompts::choose_boolean::ChooseBooleanInput;
        use manabrew_protocol::prompts::common::{PaymentActionKind, PromptPresentation};

        let mut input = expensive_payment_input();
        let PaymentActionKind::ActivateManaAbility(info) = &mut input.actions[0].kind else {
            panic!("expected mana ability");
        };
        info.cost = Some("{T}, Pay 1 life".into());
        let source_id = info.card_id.clone();

        let view = |life| GameViewDto {
            players: vec![serde_json::from_value::<PlayerDto>(serde_json::json!({
                "id": "player-0", "name": "player-0", "status": "playing",
                "isHuman": false, "life": life, "counters": {}, "manaPool": {},
                "commanderDamage": {}, "hasCityBlessing": false,
                "hasEnduringStory": false, "ringLevel": 0, "speed": 0
            }))
            .expect("player view")],
            ..Default::default()
        };
        let prompt = |source: &str, owner: &str| AgentPrompt {
            prompt_id: 1,
            deciding_player_id: "player-0".into(),
            source_card: Some(CardDto {
                id: source.into(),
                controller_id: owner.into(),
                ..Default::default()
            }),
            source_ability_text: None,
            last_taken_prompt_id: None,
            input: PromptInput::ChooseBoolean(ChooseBooleanInput {
                presentation: PromptPresentation {
                    title: "Pay 1 life".into(),
                    description: None,
                    text: None,
                    targets: Vec::new(),
                },
                confirm_label: "Accept".into(),
                deny_label: "Decline".into(),
            }),
        };
        let accept = |bot: &mut SimpleAi, source: &str, owner: &str| {
            matches!(
                bot.decide(prompt(source, owner)),
                Some(PromptOutput::ChooseBoolean(ChooseBooleanOutput::Decision {
                    value: true
                }))
            )
        };
        let mut bot = SimpleAi::new();
        bot.observe(view(28));
        assert!(!accept(&mut bot, &source_id, "player-0"));
        bot.pay_mana_cost(&input);
        assert!(!accept(&mut bot, "unoffered", "player-0"));
        assert!(!accept(&mut bot, &source_id, "player-1"));
        assert!(accept(&mut bot, &source_id, "player-0"));
        assert!(!accept(&mut bot, &source_id, "player-0"));
        input.can_confirm_from_pool = true;
        bot.pay_mana_cost(&input);
        input.can_confirm_from_pool = false;
        input.card_id = "another-spell".into();
        bot.pay_mana_cost(&input);
        assert!(accept(&mut bot, &source_id, "player-0"));
        let mut near_death = SimpleAi::new();
        near_death.observe(view(1));
        near_death.pay_mana_cost(&input);
        assert!(!accept(&mut near_death, &source_id, "player-0"));
    }

    #[test]
    fn costly_mana_ability_is_not_used_before_auto_payment() {
        use manabrew_protocol::prompts::pay_mana_cost::PayManaCostOutput;
        let mut bot = SimpleAi::new();
        let input = expensive_payment_input();
        assert!(matches!(
            bot.pay_mana_cost(&input),
            PayManaCostOutput::Pay { auto: true }
        ));
        assert!(matches!(
            bot.pay_mana_cost(&input),
            PayManaCostOutput::Act { action_id } if action_id == "three-tree-city-expensive"
        ));
        assert!(matches!(
            bot.pay_mana_cost(&input),
            PayManaCostOutput::Cancel
        ));
    }

    #[test]
    fn payment_confirmation_clears_pending_fallback() {
        use manabrew_protocol::prompts::pay_mana_cost::PayManaCostOutput;
        let mut bot = SimpleAi::new();
        let mut input = expensive_payment_input();
        bot.pay_mana_cost(&input);
        input.can_confirm_from_pool = true;
        assert!(matches!(
            bot.pay_mana_cost(&input),
            PayManaCostOutput::Pay { auto: false }
        ));
        input.can_confirm_from_pool = false;
        assert!(matches!(
            bot.pay_mana_cost(&input),
            PayManaCostOutput::Pay { auto: true }
        ));
    }

    #[test]
    fn generic_forge_color_prompt_is_mana_during_payment() {
        let mut bot = SimpleAi::new();
        assert!(!bot.is_mana_color_prompt("Choose a color", "", None, "player-0"));
        bot.payment_attempt = Some("card-1".to_string());
        assert!(bot.is_mana_color_prompt("Choose a color", "", None, "player-0"));
        bot.payment_attempt = None;
        assert!(bot.is_mana_color_prompt("Choose mana color", "", None, "player-0"));
    }

    #[test]
    fn x_mana_estimate_subtracts_paid_activation_costs() {
        assert_eq!(
            SimpleAi::net_mana_from_text("{1}, {T}: Add {U}{B}.", "Dimir Signet"),
            1
        );
        assert_eq!(
            SimpleAi::net_mana_from_text("{T}: Add {C}{C}.", "Sol Ring"),
            2
        );
        assert_eq!(SimpleAi::net_mana_from_text("{T}: Add {B}.", "Swamp"), 1);
        assert_eq!(
            SimpleAi::net_mana_from_text("{2}, {T}: Add {G}{G}{G}.", "Mana Source"),
            1
        );
    }

    #[test]
    fn x_mana_estimate_uses_best_single_ability_per_permanent() {
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "{T}: Add {C}.\n{R/W}, {T}: Add {R}{R}, {R}{W}, or {W}{W}.",
                "Filter Land",
            ),
            1
        );
        assert_eq!(
            SimpleAi::net_mana_from_text("{T}: Add three mana of any one color.", "Gilded Lotus"),
            3
        );
        assert_eq!(
            SimpleAi::net_mana_from_text("{T}: Add one mana of any color.", "Mana Rock"),
            1
        );
    }

    #[test]
    fn x_mana_ignores_mana_requiring_other_tapped_permanents() {
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "{T}, Tap an untapped creature you control: Add one mana of any color.",
                "Springleaf Drum",
            ),
            0
        );
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "{T}, Tap an untapped artifact you control: Add {C}{C}.",
                "Test Artifact",
            ),
            0
        );
        assert_eq!(
            SimpleAi::net_mana_from_text("{T}: Add {C}.", "Colorless Land"),
            1
        );
    }

    #[test]
    fn x_mana_ignores_restricted_spending_without_losing_unrestricted_mode() {
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "{T}: Add {C}.\n{T}: Add {C}{C}. Spend this mana only to cast colorless Eldrazi spells or activate abilities of colorless Eldrazi.",
                "Eldrazi Temple",
            ),
            1
        );
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "{T}: Add {G}{G}. Spend this mana only to cast creature spells.",
                "Restricted Mana",
            ),
            0
        );
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "{T}: Add {C}{C}. This mana can be spent only to cast artifacts.",
                "Restricted Mana",
            ),
            0
        );
    }

    #[test]
    fn x_mana_ignores_unavailable_sacrifice_mana_abilities() {
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "Sacrifice a creature: Add one mana of any color.",
                "Phyrexian Altar"
            ),
            0
        );
        assert_eq!(
            SimpleAi::net_mana_from_text("Sacrifice a creature: Add {C}{C}.", "Ashnod's Altar"),
            0
        );
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "{T}: Add {C}.\n{T}, Sacrifice a creature: Add {B}{B}.",
                "Phyrexian Tower"
            ),
            1
        );
    }

    #[test]
    fn x_mana_retains_self_sacrifice_but_not_discard_costs() {
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "{T}, Sacrifice this artifact: Add one mana of any color.",
                "Treasure"
            ),
            1
        );
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "Sacrifice Lotus Petal: Add one mana of any color.",
                "Lotus Petal"
            ),
            1
        );
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "Discard your hand, Sacrifice Lion's Eye Diamond: Add three mana of any one color.",
                "Lion's Eye Diamond"
            ),
            0
        );
    }

    #[test]
    fn x_mana_ignores_loyalty_and_conditional_mana() {
        assert_eq!(
            SimpleAi::net_mana_from_text("0: Add {C}{C}{C}.", "Ugin, Eye of the Storms"),
            0
        );
        assert_eq!(
            SimpleAi::net_mana_from_text("+2: Add {C}.", "Loyalty Walker"),
            0
        );
        assert_eq!(
            SimpleAi::net_mana_from_text("Whenever a creature dies: Add {B}.", "Triggered Mana"),
            0
        );
        assert_eq!(SimpleAi::net_mana_from_text("{T}: Add {C}.", "Wastes"), 1);
    }

    #[test]
    fn x_mana_ignores_abilities_granted_to_treasures() {
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "Treasures you control have \"{T}, Sacrifice this artifact: Add two mana of any one color.\"",
                "Alchemist's Talent",
            ),
            0
        );
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "{T}: Add {G}.\nTreasures you control have \"{T}, Sacrifice this artifact: Add two mana of any one color.\"",
                "Mana Land",
            ),
            1
        );
    }

    #[test]
    fn x_mana_counts_self_granted_saga_ability_but_not_other_grants() {
        assert_eq!(
            SimpleAi::net_mana_from_text("I — Urza's Saga gains \"{T}: Add {C}.\"", "Urza's Saga",),
            1
        );
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "I — Urza's Saga gains \"{T}: Add {C}.\"\nII — Urza's Saga gains \"{2}, {T}: Create a 0/0 colorless Construct artifact creature token.\"",
                "Urza's Saga",
            ),
            1
        );
        assert_eq!(
            SimpleAi::net_mana_from_text("Other lands gain \"{T}: Add {C}{C}.\"", "Urza's Saga",),
            0
        );
        assert_eq!(
            SimpleAi::net_mana_from_text(
                "Treasures you control have \"{T}, Sacrifice this artifact: Add two mana of any one color.\"",
                "Alchemist's Talent",
            ),
            0
        );
    }

    #[test]
    fn color_codes_distinguish_blue_and_black() {
        assert_eq!(SimpleAi::color_code("Blue"), Some('U'));
        assert_eq!(SimpleAi::color_code("Black"), Some('B'));
        assert_eq!(SimpleAi::color_code("C"), None);
    }
}
#[cfg(test)]
mod beneficial_activation_tests {
    use super::*;
    use manabrew_protocol::game::ZoneDto;
    use manabrew_protocol::prompts::choose_action::ChooseActionInput;

    const LEGENDARY_BUFF: &str =
        "{B}, {T}: Target legendary creature gains fear until end of turn.";
    const ORDINARY_BUFF: &str = "{U}, {T}: Target creature gains flying until end of turn.";

    fn creature(legendary: bool) -> CardView {
        CardView::Visible(CardDto {
            id: "own-creature".into(),
            controller_id: "player-0".into(),
            types: vec!["Creature".into()],
            supertypes: if legendary {
                vec!["Legendary".into()]
            } else {
                vec![]
            },
            power: Some("3".into()),
            toughness: Some("3".into()),
            ..Default::default()
        })
    }

    fn chose_activation(
        description: &str,
        own_zone: Option<(Vec<CardView>, usize)>,
        active_player: &str,
    ) -> bool {
        let zones = own_zone
            .into_iter()
            .map(|(cards, count)| ZoneDto {
                zone: ZoneKind::Battlefield,
                owner_id: "player-0".into(),
                cards,
                count,
            })
            .collect();
        let mut ai = SimpleAi::new();
        ai.observe(GameViewDto {
            active_player_id: active_player.into(),
            priority_player_id: "player-0".into(),
            step: StepKind::Upkeep,
            zones,
            ..Default::default()
        });
        let input = PromptInput::ChooseAction(ChooseActionInput {
            actions: vec![AvailableAction {
                id: "buff".into(),
                kind: AvailableActionKind::ActivateAbility(ActivatableAbilityInfo {
                    card_id: "source".into(),
                    ability_index: 1,
                    description: description.into(),
                    is_mana_ability: false,
                    level_up: None,
                    cost: Some("{B}, {T}".into()),
                    produced_mana: None,
                }),
            }],
        });
        let output = ai
            .decide(AgentPrompt {
                prompt_id: 1,
                deciding_player_id: "player-0".into(),
                source_card: None,
                source_ability_text: None,
                last_taken_prompt_id: None,
                input: input.clone(),
            })
            .expect("legal action decision");
        assert_eq!(input.validate_response(&output), Ok(()));
        matches!(output, PromptOutput::ChooseAction(ChooseActionOutput::Act {action_id}) if action_id == "buff")
    }

    #[test]
    fn legendary_combat_buff_requires_a_possible_friendly_target() {
        assert!(!chose_activation(
            LEGENDARY_BUFF,
            Some((vec![], 0)),
            "player-0"
        ));
        assert!(!chose_activation(
            LEGENDARY_BUFF,
            Some((vec![creature(false)], 1)),
            "player-0"
        ));
        assert!(chose_activation(
            LEGENDARY_BUFF,
            Some((vec![creature(true)], 1)),
            "player-0"
        ));
    }

    #[test]
    fn ordinary_combat_buff_accepts_nonlegendary_creatures() {
        assert!(!chose_activation(
            ORDINARY_BUFF,
            Some((vec![], 0)),
            "player-0"
        ));
        assert!(chose_activation(
            ORDINARY_BUFF,
            Some((vec![creature(false)], 1)),
            "player-0"
        ));
    }

    #[test]
    fn unknown_own_battlefield_does_not_count_as_empty() {
        assert!(chose_activation(LEGENDARY_BUFF, None, "player-0"));
        assert!(chose_activation(
            LEGENDARY_BUFF,
            Some((vec![], 1)),
            "player-0"
        ));
        assert!(chose_activation(
            LEGENDARY_BUFF,
            Some((
                vec![CardView::Hidden {
                    id: "hidden".into()
                }],
                1
            )),
            "player-0"
        ));
    }

    #[test]
    fn mixed_effects_and_other_turns_remain_eligible() {
        assert!(chose_activation(
            &format!("{LEGENDARY_BUFF} Draw a card."),
            Some((vec![], 0)),
            "player-0"
        ));
        assert!(chose_activation(
            LEGENDARY_BUFF,
            Some((vec![], 0)),
            "player-1"
        ));
        assert!(chose_activation(
            "{B}, {T}: Destroy target creature.",
            Some((vec![], 0)),
            "player-0"
        ));
        assert!(chose_activation(
            "Equip {1} ({1}: Attach to target creature you control. Equip only as a sorcery.)",
            Some((vec![creature(false)], 1)),
            "player-0"
        ));
    }
}

#[cfg(test)]
mod fetchland_activation_tests {
    use super::*;
    use manabrew_protocol::game::{PlayerDto, ZoneDto};
    use manabrew_protocol::prompts::choose_action::ChooseActionInput;
    use serde_json::json;

    const FETCH_COST: &str = "{T}, Pay 1 life, Sacrifice CARDNAME";
    const FETCH_EFFECT: &str = "{T}, Pay 1 life, Sacrifice Test Fetch: Search your library for a Island or Mountain card, put it onto the battlefield, then shuffle.";

    fn activates(
        cost: &str,
        description: &str,
        life: Option<i32>,
        source_owner: &str,
        source_type: &str,
        zone: ZoneKind,
    ) -> bool {
        let card = CardDto {
            id: "fetch".into(),
            controller_id: source_owner.into(),
            types: vec![source_type.into()],
            ..Default::default()
        };
        let players = life
            .into_iter()
            .map(|life| {
                serde_json::from_value::<PlayerDto>(json!({
                    "id": "player-0", "name": "player-0", "status": "playing",
                    "isHuman": false, "life": life, "counters": {}, "manaPool": {},
                    "commanderDamage": {}, "hasCityBlessing": false, "hasEnduringStory": false,
                    "ringLevel": 0, "speed": 0
                }))
                .unwrap()
            })
            .collect();
        let mut ai = SimpleAi::new();
        ai.observe(GameViewDto {
            active_player_id: "player-0".into(),
            priority_player_id: "player-0".into(),
            step: StepKind::Upkeep,
            players,
            zones: vec![ZoneDto {
                zone,
                owner_id: source_owner.into(),
                cards: vec![CardView::Visible(card)],
                count: 1,
            }],
            ..Default::default()
        });
        let input = PromptInput::ChooseAction(ChooseActionInput {
            actions: vec![AvailableAction {
                id: "fetch".into(),
                kind: AvailableActionKind::ActivateAbility(ActivatableAbilityInfo {
                    card_id: "fetch".into(),
                    ability_index: 0,
                    description: description.into(),
                    is_mana_ability: false,
                    level_up: None,
                    cost: Some(cost.into()),
                    produced_mana: None,
                }),
            }],
        });
        let output = ai
            .decide(AgentPrompt {
                prompt_id: 1,
                deciding_player_id: "player-0".into(),
                source_card: None,
                source_ability_text: None,
                last_taken_prompt_id: None,
                input: input.clone(),
            })
            .unwrap();
        assert_eq!(input.validate_response(&output), Ok(()));
        matches!(output, PromptOutput::ChooseAction(ChooseActionOutput::Act {action_id}) if action_id == "fetch")
    }

    fn own_land(cost: &str, description: &str, life: Option<i32>) -> bool {
        activates(
            cost,
            description,
            life,
            "player-0",
            "Land",
            ZoneKind::Battlefield,
        )
    }

    #[test]
    fn fetchland_can_exchange_itself_for_a_land() {
        assert!(own_land(FETCH_COST, FETCH_EFFECT, Some(14)));
        assert!(own_land("{T}, Sacrifice CARDNAME", "{T}, Sacrifice Test Fetch: Search your library for a basic land card, put it onto the battlefield tapped, then shuffle.", Some(1)));
    }

    #[test]
    fn lethal_or_unknown_life_payment_stays_blocked() {
        assert!(!own_land(FETCH_COST, FETCH_EFFECT, Some(1)));
        assert!(!own_land(FETCH_COST, FETCH_EFFECT, None));
    }

    #[test]
    fn does_not_allow_sacrificing_other_permanents_or_mixed_effects() {
        assert!(!own_land(
            "{T}, Sacrifice another creature",
            FETCH_EFFECT,
            Some(14)
        ));
        assert!(!own_land(
            "{T}, Pay 2 life, Sacrifice CARDNAME",
            FETCH_EFFECT,
            Some(14)
        ));
        assert!(!own_land(
            FETCH_COST,
            &format!("{FETCH_EFFECT} Draw a card."),
            Some(14)
        ));
        assert!(!own_land(FETCH_COST, "{T}, Pay 1 life, Sacrifice Test Fetch: Search your library for a creature card, put it onto the battlefield, then shuffle.", Some(14)));
    }

    #[test]
    fn requires_controlled_battlefield_land() {
        assert!(!activates(
            FETCH_COST,
            FETCH_EFFECT,
            Some(14),
            "player-1",
            "Land",
            ZoneKind::Battlefield
        ));
        assert!(!activates(
            FETCH_COST,
            FETCH_EFFECT,
            Some(14),
            "player-0",
            "Artifact",
            ZoneKind::Battlefield
        ));
        assert!(!activates(
            FETCH_COST,
            FETCH_EFFECT,
            Some(14),
            "player-0",
            "Land",
            ZoneKind::Graveyard
        ));
    }
}

#[cfg(test)]
mod cancellable_cost_tests {
    use super::*;
    use manabrew_protocol::prompts::choose_cards::ChooseCardsInput;
    use manabrew_protocol::prompts::common::PromptPresentation;

    #[test]
    fn pays_a_cost_it_could_cancel() {
        let input = PromptInput::ChooseCards(ChooseCardsInput {
            presentation: PromptPresentation {
                title: "Glint Hawk".into(),
                description: Some("Return cards for cost".into()),
                text: None,
                targets: vec![],
            },
            cards: vec![CardDto {
                id: "ornithopter".into(),
                ..Default::default()
            }],
            min: 0,
            max: 1,
        });
        let output = SimpleAi::new().decide(AgentPrompt {
            prompt_id: 1,
            deciding_player_id: "player-0".into(),
            source_card: None,
            source_ability_text: None,
            last_taken_prompt_id: None,
            input,
        });
        let Some(PromptOutput::ChooseCards(ChooseCardsOutput::ChooseCardsDecision {
            chosen_card_ids,
        })) = output
        else {
            panic!("expected cards")
        };
        assert_eq!(chosen_card_ids, vec!["ornithopter"]);
    }
}

#[cfg(test)]
mod optional_debuff_targets_tests {
    use super::*;
    use manabrew_protocol::game::ZoneDto;
    use manabrew_protocol::prompts::choose_board_targets::ChooseBoardTargetsInput;
    use manabrew_protocol::prompts::common::PromptPresentation;

    fn select(
        ids: &[&str],
        intent: TargetingIntent,
        hostile: bool,
        min: i32,
        max: i32,
        already: i32,
    ) -> Vec<String> {
        let own = CardDto {
            id: "own".into(),
            controller_id: "player-0".into(),
            types: vec!["Creature".into()],
            power: Some("3".into()),
            toughness: Some("3".into()),
            ..Default::default()
        };
        let opponent = CardDto {
            id: "other".into(),
            controller_id: "player-1".into(),
            types: vec!["Creature".into()],
            power: Some("5".into()),
            toughness: Some("5".into()),
            ..Default::default()
        };
        let mut ai = SimpleAi::new();
        ai.observe(GameViewDto {
            zones: vec![
                ZoneDto {
                    zone: ZoneKind::Battlefield,
                    owner_id: "player-0".into(),
                    cards: vec![CardView::Visible(own)],
                    count: 1,
                },
                ZoneDto {
                    zone: ZoneKind::Battlefield,
                    owner_id: "player-1".into(),
                    cards: vec![CardView::Visible(opponent)],
                    count: 1,
                },
            ],
            ..Default::default()
        });
        let input = PromptInput::ChooseBoardTargets(ChooseBoardTargetsInput {
            presentation: PromptPresentation {
                title: "Choose targets".into(),
                description: None,
                text: None,
                targets: vec![],
            },
            candidates: ids
                .iter()
                .map(|id| TargetRef {
                    kind: TargetKind::Card,
                    id: (*id).into(),
                    intent: None,
                    oracle: None,
                })
                .collect(),
            hostile,
            intent,
            min_targets: min,
            max_targets: max,
            chosen_targets: already,
            cancellable: false,
        });
        let output = ai
            .decide(AgentPrompt {
                prompt_id: 1,
                deciding_player_id: "player-0".into(),
                source_card: None,
                source_ability_text: None,
                last_taken_prompt_id: None,
                input: input.clone(),
            })
            .unwrap();
        assert_eq!(input.validate_response(&output), Ok(()));
        let PromptOutput::ChooseBoardTargets(ChooseBoardTargetsOutput::BoardTargets { chosen }) =
            output
        else {
            panic!("expected targets")
        };
        chosen.into_iter().map(|t| t.id).collect()
    }

    #[test]
    fn optional_debuff_avoids_own_cards() {
        assert!(select(&["own"], TargetingIntent::Debuff, true, 0, 3, 0).is_empty());
        assert_eq!(
            select(&["own", "other"], TargetingIntent::Debuff, true, 0, 3, 0),
            vec!["other"]
        );
        assert!(select(&["own"], TargetingIntent::Debuff, true, 1, 3, 1).is_empty());
    }

    #[test]
    fn required_debuff_keeps_legal_minimum() {
        assert_eq!(
            select(&["own"], TargetingIntent::Debuff, true, 1, 3, 0),
            vec!["own"]
        );
        assert_eq!(
            select(&["own", "other"], TargetingIntent::Debuff, true, 2, 3, 0).len(),
            2
        );
    }

    #[test]
    fn unrelated_targeting_keeps_existing_semantics() {
        assert_eq!(
            select(&["own"], TargetingIntent::Buff, false, 0, 3, 0),
            vec!["own"]
        );
        assert_eq!(
            select(&["own"], TargetingIntent::Sacrifice, true, 0, 3, 0),
            vec!["own"]
        );
        assert_eq!(
            select(&["unknown"], TargetingIntent::Debuff, true, 0, 3, 0),
            vec!["unknown"]
        );
    }
}

#[cfg(test)]
mod life_paid_library_filter_tests {
    use super::*;
    use manabrew_protocol::game::{PlayerDto, StackObjectDto, ZoneDto};
    use manabrew_protocol::prompts::choose_action::ChooseActionInput;
    use manabrew_protocol::prompts::scry::{ScryDestination, ScryInput};
    use serde_json::json;

    const SURVEIL: &str = "Pay 2 life: Surveil 2. (Look at the top two cards of your library, then put any number of them into your graveyard and the rest on top of your library in any order.)";
    const SCRY: &str = "Pay 1 life: Scry 1.";

    fn card(id: &str, ty: &str, cmc: i32) -> CardDto {
        CardDto { id: id.into(), identity: manabrew_protocol::game::CardIdentity { name: id.into(), ..Default::default() }, types: vec![ty.into()], cmc, ..Default::default() }
    }

    fn zone(kind: ZoneKind, owner: &str, cards: Vec<CardView>, count: usize) -> ZoneDto {
        ZoneDto { zone: kind, owner_id: owner.into(), count, cards }
    }

    fn player(id: &str, life: i32) -> PlayerDto {
        serde_json::from_value(json!({
            "id": id, "name": id, "status": "playing",
            "isHuman": false, "life": life, "counters": {}, "manaPool": {},
            "commanderDamage": {}, "hasCityBlessing": false, "hasEnduringStory": false,
            "ringLevel": 0, "speed": 0
        })).unwrap()
    }

    fn view(life: i32, active: &str, step: StepKind, effect: Option<(&str, &str)>) -> GameViewDto {
        let stack = effect.into_iter().map(|(owner, text)| {
            serde_json::from_value::<StackObjectDto>(json!({
                "id": "stack-1", "sourceId": "stack-source", "controllerId": owner,
                "ownerId": owner, "text": text, "isPermanentSpell": false,
                "isCasting": false, "targets": []
            })).unwrap()
        }).collect();
        GameViewDto {
            active_player_id: active.into(), priority_player_id: "player-0".into(),
            step, players: vec![player("player-0",life),player("player-1",40)],
            stack, zones: vec![
                zone(ZoneKind::Hand,"player-0",vec![],0),
                zone(ZoneKind::Battlefield,"player-0", (0..3).map(|i| CardView::Visible(card(&format!("land-{i}"),"Land",0))).collect(),3),
                zone(ZoneKind::Library,"player-0",vec![],80),
                zone(ZoneKind::Library,"player-1",vec![],80),
            ], ..Default::default()
        }
    }

    fn hand(v: &mut GameViewDto, cards: Vec<CardDto>) {
        v.zones[0].count = cards.len();
        v.zones[0].cards = cards.into_iter().map(CardView::Visible).collect();
    }

    fn top(v: &mut GameViewDto, seat: usize, cmc: i32) {
        v.zones[seat+2].cards = vec![CardView::Visible(card(&format!("top-{seat}"),"Creature",cmc))];
    }

    fn acts(cost: &str, description: &str, v: GameViewDto) -> bool {
        let mut ai = SimpleAi::new();
        ai.observe(v);
        let input = PromptInput::ChooseAction(ChooseActionInput {
            actions: vec![AvailableAction {
                id: "filter".into(),
                kind: AvailableActionKind::ActivateAbility(ActivatableAbilityInfo {
                    card_id: "source".into(), ability_index: 0,
                    description: description.into(), is_mana_ability: false,
                    level_up: None, cost: Some(cost.into()), produced_mana: None,
                }),
            }],
        });
        let result = ai.decide(AgentPrompt {
            prompt_id: 1, deciding_player_id: "player-0".into(),
            source_card: None, source_ability_text: None, last_taken_prompt_id: None, input: input.clone(),
        }).unwrap();
        assert_eq!(input.validate_response(&result), Ok(()));
        matches!(result, PromptOutput::ChooseAction(ChooseActionOutput::Act {action_id}) if action_id == "filter")
    }

    #[test]
    fn unrelated_priority_in_any_turn_does_not_create_value() {
        for (active,step,effect) in [
            ("player-0",StepKind::Main1,None),
            ("player-1",StepKind::EndOfTurn,None),
            ("player-1",StepKind::Main1,Some(("player-1","Draw a card."))),
            ("player-0",StepKind::Main1,Some(("player-0","Cast a creature."))),
            ("player-1",StepKind::Main1,Some(("player-0","Target opponent draws a card."))),
        ] {
            assert!(!acts("Pay 2 life",SURVEIL,view(35,active,step,effect)));
        }
    }

    #[test]
    fn pending_draw_distinguishes_effect_from_completed_trigger_or_cost() {
        for effect in [
            "Whenever you draw a card, create a 1/1 blue and red Insect creature token with flying and haste.",
            "Whenever you draw your second card each turn, create a Treasure token.",
            "If you draw a card, reveal it.",
            "Target opponent draws a card.",
            "Draw a card: Create a Treasure token.",
        ] {
            assert!(!acts("Pay 2 life", SURVEIL,
                view(20, "player-1", StepKind::Main1, Some(("player-0", effect)))),
                "{effect}");
        }
        for effect in [
            "{2}{U}{R}: Draw a card, then discard a card.",
            "{T}: You may draw a card.",
            "Whenever you draw a card, draw another card.",
            "Whenever you win a clash, draw a card. Then you may cast a spell.",
            "Draw up to two cards.",
            "Create a Treasure token, then draw a card.",
            "If you do, you may draw a card.",
        ] {
            assert!(acts("Pay 2 life", SURVEIL,
                view(20, "player-1", StepKind::Main1, Some(("player-0", effect)))),
                "{effect}");
        }
    }

    #[test]
    fn pending_table_wide_draw_includes_me_but_other_player_draw_does_not() {
        for controller in ["player-0", "player-1"] {
            for effect in [
                "{3}{U}: Each player draws a card.",
                "Each player may draw a card.",
                "All players draw a card.",
                "Each player discards a card, then each player draws a card.",
            ] {
                assert!(acts("Pay 2 life", SURVEIL,
                    view(20, "player-1", StepKind::Main1, Some((controller, effect)))),
                    "{controller}: {effect}");
            }
            for effect in [
                "Whenever each player draws a card, create a Treasure token.",
                "If each player draws a card, create a Treasure token.",
                "Target opponent draws a card.",
                "Draw a card: Create a Treasure token.",
            ] {
                assert!(!acts("Pay 2 life", SURVEIL,
                    view(20, "player-1", StepKind::Main1, Some((controller, effect)))),
                    "{controller}: {effect}");
            }
            for effect in [
                "Each other player draws a card.",
                "Each opponent draws a card.",
                "Each player draws a card except you.",
                "Each player other than you draws a card.",
                "Each player except you draws a card.",
            ] {
                assert_eq!(acts("Pay 2 life", SURVEIL,
                    view(20, "player-1", StepKind::Main1, Some((controller, effect)))),
                    controller != "player-0", "{controller}: {effect}");
            }
            for effect in [
                "You and each opponent draw a card.",
                "You and each other player each draw a card.",
                "If you do, each player draws a card.",
                "Whenever a creature dies, each player may draw a card.",
            ] {
                assert!(acts("Pay 2 life", SURVEIL,
                    view(20, "player-1", StepKind::Main1, Some((controller, effect)))),
                    "{controller}: {effect}");
            }
            for effect in [
                "You and target opponent each draw a card.",
                "You and an opponent each draw a card.",
                "If you do, you and target player may each draw a card.",
                "You and another player draw a card.",
            ] {
                assert_eq!(acts("Pay 2 life", SURVEIL,
                    view(20, "player-1", StepKind::Main1, Some((controller, effect)))),
                    controller == "player-0", "{controller}: {effect}");
            }
        }
        assert!(!acts("Pay 2 life", SURVEIL,
            view(20, "player-1", StepKind::Main1, Some(("player-1", "Draw a card.")))));
    }

    #[test]
    fn pending_targeted_draw_uses_bound_player_target() {
        let cases = [
            ("player-0", "Target player draws two cards and loses 2 life.", "player-0", "player", true),
            ("player-1", "Target player draws two cards and loses 2 life.", "player-0", "player", true),
            ("player-0", "Target player draws two cards and loses 2 life.", "player-1", "player", false),
            ("player-1", "Target player draws two cards and loses 2 life.", "player-1", "player", false),
            ("player-1", "Target opponent draws a card.", "player-0", "player", true),
            ("player-0", "Target opponent draws a card.", "player-0", "player", false),
            ("player-1", "You and target player each draw a card.", "player-0", "player", true),
            ("player-1", "You and target opponent may each draw a card.", "player-0", "player", true),
            ("player-1", "You and target player each draw a card.", "player-1", "player", false),
            ("player-0", "You and target player each draw a card.", "player-1", "player", true),
            ("player-1", "Target player draws a card.", "player-0", "card", false),
            ("player-1", "Whenever target player draws a card, create a token.", "player-0", "player", false),
            ("player-1", "Target player draws a card: Create a token.", "player-0", "player", false),
            ("player-1", "{T}: Target player may draw a card.", "player-0", "player", true),
            ("player-1", "If you do, target player draws a card.", "player-0", "player", true),
            ("player-1", "Target player discards a card, then target player draws a card.", "player-0", "player", false),
        ];
        for (controller, effect, id, kind, expected) in cases {
            let mut v = view(20, "player-1", StepKind::Main1, Some((controller, effect)));
            let entry = &mut v.stack[0];
            // Forge's root target oracle can be the resolved stack description,
            // not the source's literal rules text.
            entry.source_ability_text = Some(effect.into());
            entry.text = "Resolved stack description".into();
            entry.targets = vec![serde_json::from_value(json!({
                "kind": kind, "id": id, "oracle": entry.text
            })).unwrap()];
            assert_eq!(acts("Pay 2 life", SURVEIL, v), expected,
                "{controller}: {effect} -> {kind} {id}");
        }
        let mut v = view(20, "player-1", StepKind::Main1,
            Some(("player-1", "Target player draws a card.")));
        assert!(!acts("Pay 2 life", SURVEIL, v.clone()));
        v.stack[0].targets = vec![serde_json::from_value(json!({
            "kind": "player", "id": "player-0", "oracle": "Target player discards a card."
        })).unwrap()];
        assert!(!acts("Pay 2 life", SURVEIL, v.clone()));
        v.stack[0].targets[0].oracle = None;
        assert!(acts("Pay 2 life", SURVEIL, v.clone()));
        v.stack[0].targets.push(serde_json::from_value(json!({
            "kind": "player", "id": "player-1"
        })).unwrap());
        assert!(!acts("Pay 2 life", SURVEIL, v));
    }

    #[test]
    fn draw_quality_requires_a_visible_resource_deficit() {
        let v = view(20,"player-1",StepKind::Main1,Some(("player-0","Draw a card.")));
        assert!(acts("Pay 2 life",SURVEIL,v.clone()));
        let mut rich = v.clone();
        hand(&mut rich, vec![card("spell","Creature",2),card("land","Land",0)]);
        assert!(!acts("Pay 2 life",SURVEIL,rich));
        let mut hidden = v.clone();
        hidden.zones[0].count = 1;
        assert!(!acts("Pay 2 life",SURVEIL,hidden));
        let mut sufficient_top = v.clone();
        top(&mut sufficient_top,0,2);
        assert!(!acts("Pay 2 life",SURVEIL,sufficient_top));
        let mut poor_top = v.clone();
        top(&mut poor_top,0,8);
        assert!(acts("Pay 2 life",SURVEIL,poor_top));
        let mut gap = v;
        hand(&mut gap,vec![card("four-drop","Creature",4)]);
        gap.zones[2].cards = vec![CardView::Visible(card("next-land","Land",0))];
        assert!(!acts("Pay 2 life",SURVEIL,gap));
        assert!(acts("Pay 1 life",SCRY,view(20,"player-0",StepKind::Upkeep,None)));
    }

    #[test]
    fn pending_clash_can_use_selection_but_visible_strict_win_does_not_need_it() {
        let v = view(20,"player-1",StepKind::Main1,Some(("player-0","Clash with an opponent.")));
        assert!(acts("Pay 2 life",SURVEIL,v.clone()));
        let mut won = v.clone();
        top(&mut won,0,8);top(&mut won,1,5);
        assert!(!acts("Pay 2 life",SURVEIL,won.clone()));
        top(&mut won,1,8);
        assert!(acts("Pay 2 life",SURVEIL,won.clone()));
        won.zones[3].cards.clear(); // Unknown is not a known win.
        assert!(acts("Pay 2 life",SURVEIL,won));
        let mut reward = view(20,"player-1",StepKind::Main1,Some(("player-0","Whenever you win a clash, draw a card.")));
        hand(&mut reward,vec![card("spell","Creature",2)]);
        assert!(!acts("Pay 2 life",SURVEIL,reward));
    }

    #[test]
    fn nonlethal_concrete_need_is_not_a_blanket_life_floor() {
        assert!(!acts("Pay 2 life",SURVEIL,view(3,"player-0",StepKind::Upkeep,None)));
        assert!(!acts("Pay 2 life",SURVEIL,view(2,"player-1",StepKind::Main1,Some(("player-0","Draw a card.")))));
        assert!(acts("Pay 2 life",SURVEIL,view(3,"player-1",StepKind::Main1,Some(("player-0","Draw a card.")))));
    }

    #[test]
    fn mixed_and_unrelated_abilities_keep_original_policy() {
        for (cost, text) in [
            ("Pay 2 life", "Pay 2 life: Draw a card."),
            ("Pay 2 life", "Pay 2 life: Surveil 2. Draw a card."),
            ("Pay 2 life", "Pay 2 life: Scry 1. Create a Treasure token."),
            ("{U}, Pay 2 life", "{U}, Pay 2 life: Surveil 2."),
            ("{T}", "{T}: Surveil 2."),
            ("Pay 2 life", "Pay 2 life: Surveil 2. (Reminder.) Draw a card."),
        ] {
            assert!(acts(cost,text,view(20,"player-1",StepKind::Main1,None)));
        }
    }

    #[test]
    fn visible_independent_rewards_are_not_suppressed_as_pure_library_filtering() {
        let v = view(20,"player-1",StepKind::Main1,None);
        for (name, rules, cost, effect) in [
            ("Mirko, Obsessive Theorist","Whenever you surveil, put a +1/+1 counter on Mirko, Obsessive Theorist.","Pay 2 life",SURVEIL),
            ("Lost Isle Calling","Whenever you scry, put a verse counter on Lost Isle Calling.","Pay 1 life",SCRY),
            ("Vilis, Broker of Blood","Whenever you lose life, draw that many cards.","Pay 2 life",SURVEIL),
        ] {
            let mut state = v.clone();
            let mut reward = card(name,"Creature",3);reward.text = rules.into();
            state.zones[1].cards.push(CardView::Visible(reward));
            state.zones[1].count += 1;
            assert!(acts(cost,effect,state.clone()),"{name}");
            // An offered action may have a separate reward even with no
            // library cards. Its actual legality/trigger conditions are Forge's.
            state.zones[2].count=0;
            assert!(acts(cost,effect,state.clone()),"independent reward {name}");
            state.players[0].life=1;
            assert!(!acts(cost,effect,state),"lethal payment {name}");
        }
        let mut state=v.clone();
        let mut cruise=card("Treasure Cruise","Sorcery",8);cruise.keywords.push("Delve".into());
        hand(&mut state,vec![cruise]);
        state.zones.push(zone(ZoneKind::Graveyard,"player-0",vec![],0));
        assert!(acts("Pay 2 life",SURVEIL,state.clone()));
        assert!(!acts("Pay 1 life",SCRY,state.clone()));
        state.zones.last_mut().unwrap().cards=(0..8).map(|i|CardView::Visible(card(&format!("grave-{i}"),"Land",0))).collect();
        state.zones.last_mut().unwrap().count=8;
        assert!(!acts("Pay 2 life",SURVEIL,state));
        let mut state=v;
        hand(&mut state,vec![card("Reanimate","Sorcery",1)]);
        state.zones.push(zone(ZoneKind::Graveyard,"player-0",vec![],0));
        assert!(acts("Pay 2 life",SURVEIL,state.clone()));
        state.zones.last_mut().unwrap().cards=vec![CardView::Visible(card("target","Creature",6))];
        state.zones.last_mut().unwrap().count=1;
        assert!(!acts("Pay 2 life",SURVEIL,state));
    }

    #[test]
    fn conditional_trigger_and_visible_top_play_are_independent_uses() {
        let v = view(20,"player-1",StepKind::Main1,None);
        for (name, rules, cost, effect) in [
            ("Whispering Snitch","Whenever you surveil for the first time each turn, Whispering Snitch deals 1 damage to each opponent and you gain 1 life.","Pay 2 life",SURVEIL),
            ("One with the Multiverse","You may play lands and cast spells from the top of your library.","Pay 2 life",SURVEIL),
            ("test combined trigger","Whenever you scry or surveil, draw a card.","Pay 2 life",SURVEIL),
        ] {
            let mut state=v.clone();
            let mut payoff=card(name,"Creature",2);payoff.text=rules.into();
            state.zones[1].cards.push(CardView::Visible(payoff));
            state.zones[1].count+=1;
            assert!(acts(cost,effect,state),"{name}");
        }
        let mut state=v;
        let mut reward=card("Council's Deliberation","Instant",2);
        reward.text="Draw a card.\nWhenever you scry, if you control an Island, you may exile Council's Deliberation from your graveyard. If you do, draw a card.".into();
        state.zones.push(zone(ZoneKind::Graveyard,"player-0",vec![CardView::Visible(reward)],1));
        assert!(acts("Pay 1 life",SCRY,state.clone()));
        assert!(!acts("Pay 2 life",SURVEIL,state));
    }

    #[test]
    fn unknown_board_or_hand_does_not_invent_a_resource_shortage() {
        let mut state=view(20,"player-1",StepKind::Main1,Some(("player-0","Draw a card.")));
        state.zones[1].count=4;
        assert!(!acts("Pay 2 life",SURVEIL,state.clone()));
        state.zones[1].count=3;
        state.zones[0].cards=vec![CardView::Hidden {id:"hidden".into()}];
        state.zones[0].count=1;
        assert!(!acts("Pay 2 life",SURVEIL,state));
    }

    fn order(v: GameViewDto, effect: &str, cards: Vec<CardDto>) -> Vec<Vec<String>> {
        let mut ai = SimpleAi::new(); ai.observe(v);
        let input = PromptInput::Scry(ScryInput {
            presentation: serde_json::from_value(json!({"title":"Surveil","targets":[]})).unwrap(),
            cards, zones: vec![ScryDestination::LibraryTop,ScryDestination::Graveyard],
        });
        let result = ai.decide(AgentPrompt {
            prompt_id:1,deciding_player_id:"player-0".into(),
            source_card:None,source_ability_text:Some(effect.into()),last_taken_prompt_id:None,input:input.clone(),
        }).unwrap();
        assert_eq!(input.validate_response(&result),Ok(()));
        let PromptOutput::Scry(ScryOutput::ScryDecision {zone_card_ids}) = result else { panic!("scry") };
        zone_card_ids
    }

    #[test]
    fn paid_filter_uses_revealed_cards_for_actual_clash_or_draw_goal() {
        let v = view(20,"player-0",StepKind::CombatDeclareAttackers,Some(("player-0","Clash with defending player.")));
        let cards = vec![card("low","Land",0),card("high","Creature",8)];
        assert_eq!(order(v.clone(),SURVEIL,cards.clone()), vec![vec!["high","low"],vec![]]);
        assert_eq!(order(v,"Surveil 2.",cards), vec![vec!["low"],vec!["high"]]);
        let v = view(20,"player-1",StepKind::Upkeep,Some(("player-0","Draw a card.")));
        assert_eq!(order(v,SURVEIL,vec![card("expensive","Creature",7),card("action","Creature",2)]), vec![vec!["action","expensive"],vec![]]);
    }
}

#[cfg(test)]
mod mode_utility_292_tests {
    use super::*;
    use manabrew_protocol::game::{PlayerDto, StackObjectDto, ZoneDto};
    use manabrew_protocol::prompts::choose_from_selection::SelectionOption;
    use serde_json::json;

    const EXILE: &str = "Exile the top card of your library. Until the end of your next turn, you may play it.";
    const BUFF: &str = "Put a +1/+1 counter on Example. It gains trample until end of turn.";
    const TOKEN: &str = "Create a 1/1 blue Bird creature token with flying.";
    const SPELL: &str = "Counter target spell.";
    const ABILITY: &str = "Counter target activated or triggered ability.";
    const DRAW: &str = "Target player draws a card.";

    fn source(modes: &[&str]) -> CardDto {
        CardDto {
            id: "source".into(),
            identity: manabrew_protocol::game::CardIdentity {
                name: "Example".into(), ..Default::default()
            },
            controller_id: "me".into(), owner_id: "me".into(),
            types: vec!["Creature".into()], power: Some("3".into()),
            toughness: Some("3".into()), zone: Some(ZoneKind::Battlefield),
            text: modes.iter().map(|mode| format!("• {mode}")).collect::<Vec<_>>().join("\n"),
            ..Default::default()
        }
    }

    fn options(modes: &[&str]) -> Vec<SelectionOption> {
        modes.iter().map(|label| SelectionOption {
            label: (*label).into(), weight: 1, can_repeat: false,
        }).collect()
    }

    fn ai_with(source: &CardDto, life: i32, library: usize, hand: usize) -> SimpleAi {
        let mut ai = SimpleAi::new();
        ai.observe(GameViewDto {
            active_player_id: "me".into(), step: StepKind::Main1,
            players: vec![serde_json::from_value::<PlayerDto>(json!({
                "id": "me", "name": "me", "status": "playing",
                "isHuman": false, "life": life, "counters": {}, "manaPool": {},
                "commanderDamage": {}, "hasCityBlessing": false, "hasEnduringStory": false,
                "ringLevel": 0, "speed": 0
            })).unwrap()],
            zones: vec![
                ZoneDto { owner_id: "me".into(), zone: ZoneKind::Battlefield,
                    count: 1, cards: vec![CardView::Visible(source.clone())] },
                ZoneDto { owner_id: "me".into(), zone: ZoneKind::Library,
                    count: library, cards: vec![] },
                ZoneDto { owner_id: "me".into(), zone: ZoneKind::Hand,
                    count: hand, cards: vec![] },
            ],
            ..Default::default()
        });
        ai
    }

    fn item(id: &str, owner: &str, name: &str, ty: &str, zone: Option<ZoneKind>,
            permanent: bool, text: &str) -> StackObjectDto {
        StackObjectDto {
            id: id.into(), controller_id: owner.into(), is_permanent_spell: permanent,
            source_id: format!("engine-card-{id}"), text: text.into(),
            source_card: Some(CardDto {
                id: format!("engine-card-{id}"), controller_id: owner.into(),
                identity: manabrew_protocol::game::CardIdentity { name: name.into(), ..Default::default() },
                types: vec![ty.into()], zone, cmc: 2, ..Default::default()
            }),
            ..Default::default()
        }
    }

    #[test]
    fn free_modes_use_visible_resources_and_danger_not_maximum_by_default() {
        let modes = [EXILE, BUFF, TOKEN];
        let src = source(&modes);
        let opts = options(&modes);
        let healthy = ai_with(&src, 30, 80, 1);
        assert_eq!(healthy.modal_selection(&opts, 0, 1, Some(&src), "me"), Some(vec![0]));
        let low = ai_with(&src, 5, 80, 1);
        assert_eq!(low.modal_selection(&opts, 0, 1, Some(&src), "me"), Some(vec![2]));
        let mut empty = ai_with(&src, 30, 0, 5);
        empty.view.as_mut().unwrap().zones[0].cards.clear();
        assert_eq!(empty.modal_selection(&opts, 0, 3, Some(&src), "me"), Some(vec![2]));
    }

    #[test]
    fn paid_unknown_weighted_and_repeatable_modes_are_not_optional_free_bonuses() {
        let modes = [TOKEN, "Pay 2 life: Draw a card.", "Sacrifice a creature."];
        let src = source(&modes);
        let mut opts = options(&modes);
        let ai = ai_with(&src, 20, 80, 2);
        assert_eq!(ai.modal_selection(&opts, 0, 3, Some(&src), "me"), Some(vec![0]));
        opts[0].weight = 2;
        assert_eq!(ai.modal_selection(&opts, 0, 3, Some(&src), "me"), None);
        opts[0].weight = 1;
        opts[1].can_repeat = true;
        assert_eq!(ai.modal_selection(&opts, 0, 3, Some(&src), "me"), None);
    }

    #[test]
    fn modal_buff_does_not_target_the_only_enemy_creature() {
        let modes = ["Target creature gets +3/+3 until end of turn.",
            "Permanents you control gain hexproof until end of turn.",
            "Return target creature to its owner's hand."];
        let src = source(&modes);
        let mut ai = ai_with(&src, 38, 90, 5);
        let mut enemy = src.clone();
        enemy.id = "enemy".into();
        enemy.controller_id = "them".into();
        enemy.owner_id = "them".into();
        ai.view.as_mut().unwrap().zones[0].owner_id = "them".into();
        ai.view.as_mut().unwrap().zones[0].cards = vec![CardView::Visible(enemy)];
        assert_eq!(ai.modal_selection(&options(&modes), 1, 1, Some(&src), "me"), Some(vec![2]));
    }

    #[test]
    fn escalate_ranks_first_mode_without_destroying_own_artifact_or_buying_extra_modes() {
        let modes = ["Destroy target artifact.", "Destroy target enchantment.",
            "Target creature gains hexproof and indestructible until end of turn."];
        let mut src = source(&modes);
        src.text = format!("Escalate {{G}} (Pay this cost for each mode chosen beyond the first.)\n{}", src.text);
        let mut ai = ai_with(&src, 19, 70, 2);
        let mut artifact = src.clone();
        artifact.id = "own-artifact".into();
        artifact.types = vec!["Artifact".into()];
        let mut enchantment = src.clone();
        enchantment.id = "enemy-enchantment".into();
        enchantment.types = vec!["Enchantment".into()];
        enchantment.controller_id = "them".into();
        let zones = &mut ai.view.as_mut().unwrap().zones;
        zones[0].cards.push(CardView::Visible(artifact));
        zones[0].count += 1;
        zones.push(ZoneDto { owner_id: "them".into(), zone: ZoneKind::Battlefield,
            cards: vec![CardView::Visible(enchantment)], count: 1 });
        assert_eq!(ai.modal_selection(&options(&modes), 1, 3, Some(&src), "me"), Some(vec![1]));
        let mut enemy_artifact = src.clone();
        enemy_artifact.id = "enemy-artifact".into();
        enemy_artifact.types = vec!["Artifact".into()];
        enemy_artifact.controller_id = "them".into();
        ai.view.as_mut().unwrap().zones.last_mut().unwrap().cards.push(CardView::Visible(enemy_artifact));
        assert_eq!(ai.modal_selection(&options(&modes), 1, 3, Some(&src), "me").unwrap().len(), 1);
    }

    #[test]
    fn weighted_paw_budget_draws_and_buffs_without_forcing_a_wipe() {
        let modes = [
            "{P} — Put a +1/+1 counter on a creature you control. It gains vigilance and trample until end of turn.",
            "{P}{P} — Choose artifact or enchantment. Destroy all permanents of the chosen type.",
            "{P}{P}{P} — Draw cards equal to the greatest power among creatures you control.",
        ];
        let mut src = source(&modes);
        src.text = format!("Choose up to five {{P}} worth of modes. You may choose the same mode more than once.\n{}", modes.join("\n"));
        src.power = Some("5".into());
        let opts = modes.iter().enumerate().map(|(i, label)| SelectionOption {
            label: (*label).into(), weight: i+1, can_repeat: true,
        }).collect::<Vec<_>>();
        let mut ai = ai_with(&src, 20, 76, 2);
        assert_eq!(ai.modal_selection(&opts, 0, 5, Some(&src), "me"), Some(vec![2,0,0]));
        ai.view.as_mut().unwrap().zones[0].cards.clear();
        assert_eq!(ai.modal_selection(&opts, 0, 5, Some(&src), "me"), Some(vec![]));
        let low_library = ai_with(&src, 20, 1, 2);
        assert_eq!(low_library.modal_selection(&opts, 0, 5, Some(&src), "me"), Some(vec![0,0,0,0,0]));
        let mut mismatched = opts;
        mismatched[2].weight = 2;
        assert_eq!(low_library.modal_selection(&mismatched, 0, 5, Some(&src), "me"), None);
    }

    #[test]
    fn foreign_ability_is_not_a_spell_and_modal_choice_keeps_useful_alternatives() {
        let modes = [SPELL, ABILITY, DRAW];
        let src = source(&modes);
        let mut ai = ai_with(&src, 20, 80, 2);
        ai.view.as_mut().unwrap().stack = vec![
            item("1", "me", "Mind Stone", "Artifact", None, true, "Mind Stone"),
            item("2", "them", "Draw engine", "Enchantment", Some(ZoneKind::Battlefield),
                false, "Whenever you cast a spell, draw a card."),
        ];
        assert_eq!(SimpleAi::counter_classes("counter target triggered ability."), None);
        assert_eq!(SimpleAi::counter_classes("counter target spell or ability that targets a creature."), None);
        assert!(ai.counter_utility(&SPELL.to_ascii_lowercase(), "me").unwrap() < 0);
        assert!(ai.counter_utility(&ABILITY.to_ascii_lowercase(), "me").unwrap() > 0);
        assert_eq!(ai.modal_selection(&options(&modes), 1, 3, Some(&src), "me"), Some(vec![1,2]));
        ai.view.as_mut().unwrap().stack.push(
            item("3", "them", "Opponent creature", "Creature", None, true, "Opponent creature"));
        assert!(ai.counter_utility(&SPELL.to_ascii_lowercase(), "me").unwrap() > 0);
    }

    #[test]
    fn own_counter_repair_uses_unique_visible_target_annotation_not_dto_card_number() {
        let src = source(&[SPELL]);
        let mut ai = ai_with(&src, 20, 80, 2);
        let own = item("190", "me", "Mind Stone", "Artifact", None, true, "Mind Stone");
        let counter = item("152", "me", "Counter", "Instant", None, false,
            "Counter (177) - Counter target spell. (Targeting: Mind Stone (149))");
        ai.view.as_mut().unwrap().stack = vec![own, counter.clone()];
        assert!(ai.threatens_own_spell(&counter, "me"));
        assert_eq!(ai.counter_value(&counter, "me", "counter target spell."), Some(800));
        ai.view.as_mut().unwrap().stack.push(
            item("999", "them", "Mind Stone", "Artifact", None, true, "Mind Stone"));
        assert!(!ai.threatens_own_spell(&counter, "me"));
    }

    #[test]
    fn explicit_own_spell_target_preserves_repair_and_draw_synergy() {
        let src = source(&[SPELL]);
        let mut ai = ai_with(&src, 20, 80, 2);
        let own = item("1", "me", "My spell", "Instant", None, false, "Draw a card.");
        let mut counter = item("2", "me", "My counter", "Instant", None, false, SPELL);
        counter.targets.push(serde_json::from_value(json!({
            "kind":"spell","id":"1","intent":"counter"
        })).unwrap());
        ai.view.as_mut().unwrap().stack = vec![own.clone(), counter.clone()];
        assert!(ai.threatens_own_spell(&counter, "me"));
        counter.controller_id = "them".into();
        ai.view.as_mut().unwrap().stack = vec![own.clone(), counter];
        assert_eq!(ai.counter_value(&own, "me",
            "counter target spell. its controller may draw two cards. you draw a card."),
            Some(500));
    }
}

#[cfg(test)]
mod heist_305_tests {
    use super::*;
    use manabrew_protocol::game::{PlayerDto, ZoneDto, CombatAssignmentDto};
    use manabrew_protocol::prompts::choose_from_selection::SelectionOption;
    use manabrew_protocol::prompts::common::PlayCardMode;
    use serde_json::json;

    fn card(id: &str, name: &str, owner: &str, ty: &str) -> CardDto {
        CardDto { id: id.into(), identity: manabrew_protocol::game::CardIdentity {
            name: name.into(), ..Default::default()
        }, controller_id: owner.into(), owner_id: owner.into(),
            types: vec![ty.into()], ..Default::default() }
    }

    fn heist() -> CardDto {
        let mut c = card("heist", "Great Train Heist", "me", "Instant");
        c.mana_cost = "{R}".into();
        c.cmc = 1;
        c.keywords = vec!["Spree".into()];
        c.text = format!("Spree (Choose one or more additional costs.)\n{}",
            SimpleAi::HEIST_MODES.iter().map(|(cost,effect,_,_)|
                format!("+ {cost} — {effect}")).collect::<Vec<_>>().join("\n"));
        c
    }

    fn options() -> Vec<SelectionOption> {
        SimpleAi::HEIST_MODES.iter().map(|(_,effect,_,_)|
            SelectionOption { label: (*effect).into(), weight: 1, can_repeat: false }).collect()
    }

    fn player(id: &str, red: u32) -> PlayerDto {
        serde_json::from_value(json!({
            "id":id,"name":id,"status":"playing","isHuman":false,"life":40,
            "counters":{},"manaPool":{"R":red},"commanderDamage":{},
            "hasCityBlessing":false,"hasEnduringStory":false,"ringLevel":0,"speed":0
        })).unwrap()
    }

    fn zone(owner: &str, kind: ZoneKind, cards: Vec<CardDto>) -> ZoneDto {
        ZoneDto { owner_id: owner.into(), zone:kind, count:cards.len(),
            cards:cards.into_iter().map(CardView::Visible).collect() }
    }

    fn view(active: &str, step: StepKind, bananas: usize, red: u32, attacking: bool) -> GameViewDto {
        let mut creature = card("creature","My creature","me","Creature");
        creature.power=Some("5".into()); creature.toughness=Some("5".into());
        creature.tapped=attacking; creature.is_attacking=attacking;
        creature.attack_target_id=attacking.then(||"them".into());
        let mut own=vec![creature];
        for i in 0..bananas {
            let mut mana=card(&format!("banana{i}"),"Banana","me","Artifact");
            mana.text="{T}, Sacrifice this artifact: Add {R} or {G}. You gain 2 life.".into();
            own.push(mana);
        }
        GameViewDto { active_player_id:active.into(), priority_player_id:"me".into(),step,
            players:vec![player("me",red),player("them",0),player("other",0)],
            zones:vec![zone("me",ZoneKind::Hand,vec![heist()]),
                zone("me",ZoneKind::Battlefield,own),
                zone("them",ZoneKind::Battlefield,vec![]),
                zone("other",ZoneKind::Battlefield,vec![])], ..Default::default() }
    }

    fn cast(ai:&SimpleAi, mode: PlayCardMode) -> bool {
        ai.sane(&AvailableAction { id:"cast".into(), kind:AvailableActionKind::Cast {
            card_id:"heist".into(), mode, label:"Cast Great Train Heist".into(), face_index:None, cost:None
        }},"me")
    }

    fn grift() -> CardDto {
        let mut c=card("grift","Shifting Grift","me","Sorcery");
        c.mana_cost="{U}{U}".into();c.cmc=2;c.keywords=vec!["Spree".into()];
        c.text=format!("Spree (Choose one or more additional costs.)\n{}",
            SimpleAi::GRIFT_MODES.iter().map(|(_,effect,cost)| format!("+{{{cost}}} — {effect}"))
                .collect::<Vec<_>>().join("\n"));
        c
    }

    fn grift_options() -> Vec<SelectionOption> {
        SimpleAi::GRIFT_MODES.iter().map(|(_,effect,_)|
            SelectionOption {label:(*effect).into(),weight:1,can_repeat:false}).collect()
    }

    fn grift_view(own: Vec<CardDto>, enemy: Vec<CardDto>, other: Vec<CardDto>) -> GameViewDto {
        let mut lands=(0..4).map(|i|{
            let mut c=card(&format!("island{i}"),"Island","me","Land");
            c.text="({T}: Add {U}.)".into();c
        }).collect::<Vec<_>>();
        lands.extend(own);
        GameViewDto {active_player_id:"me".into(),priority_player_id:"me".into(),step:StepKind::Main1,
            players:vec![player("me",0),player("them",0),player("other",0)],
            zones:vec![zone("me",ZoneKind::Hand,vec![grift()]),zone("me",ZoneKind::Battlefield,lands),
                zone("them",ZoneKind::Battlefield,enemy),zone("other",ZoneKind::Battlefield,other)],
            ..Default::default()}
    }

    fn grift_creature(id:&str,owner:&str,power:&str)->CardDto {
        let mut c=card(id,id,owner,"Creature");
        c.power=Some(power.into());c.toughness=Some(power.into());c
    }

    fn grift_artifact(id:&str,owner:&str,cmc:i32)->CardDto {
        let mut c=card(id,id,owner,"Artifact");c.cmc=cmc;c
    }

    fn grift_ref(id:&str,oracle:Option<&str>)->TargetRef {
        TargetRef{kind:TargetKind::Card,id:id.into(),intent:None,oracle:oracle.map(str::to_owned)}
    }

    fn grift_casting(v:&mut GameViewDto,mode:usize,prior:&[&str])->String {
        use manabrew_protocol::game::StackObjectDto;
        let source=grift();
        let ability=format!("{}\n\n{}",SimpleAi::GRIFT_MODES.iter().map(|(_,effect,cost)|
            format!("+ {{{cost}}} — {effect}")).collect::<Vec<_>>().join("\n"),
            SimpleAi::GRIFT_MODES[mode].1);
        v.stack=vec![StackObjectDto{id:"casting-grift".into(),source_id:source.id.clone(),
            controller_id:"me".into(),is_casting:true,source_card:Some(source),
            text:ability.clone(),source_ability_text:Some(ability.clone()),
            targets:prior.iter().map(|id|grift_ref(id,Some(&ability))).collect(),..Default::default()}];
        ability
    }

    fn grift_choose(ai:&SimpleAi,ability:&str,candidates:&[&str],chosen:i32,cancellable:bool)
        -> Option<ChooseBoardTargetsOutput> {
        ai.grift_targets(Some(&grift()),Some(ability),&candidates.iter().map(|id|grift_ref(id,None))
            .collect::<Vec<_>>(),TargetingIntent::GainControl,2,2,chosen,cancellable,"me")
    }

    fn grift_ids(output:Option<ChooseBoardTargetsOutput>)->Vec<String>{
        match output {Some(ChooseBoardTargetsOutput::BoardTargets{chosen})=>
            chosen.into_iter().map(|t|t.id).collect(),_=>panic!("expected exchange targets")}
    }


    fn conversion_fixture(sacrifice: bool, mut own: Vec<CardDto>, enemy: Vec<CardDto>)
        -> (GameViewDto, CardDto, ActivatableAbilityInfo) {
        use manabrew_protocol::game::StackObjectDto;
        let mut source = grift_artifact("converter", "me", 2);
        source.text = format!("{{T}}: Add {{C}}.\n{}", SimpleAi::ARTIFACT_CONVERSION);
        own.push(source.clone());
        let mut view = grift_view(own, enemy, vec![]);
        let mut entry = grift_creature("entry", "me", "2");
        entry.text = if sacrifice {
            "When entry enters, choose one —\n• Destroy up to one target artifact.\n• Sacrifice an artifact. If you do, put two +1/+1 counters on entry.".into()
        } else {
            "When entry enters, destroy target artifact.".into()
        };
        view.stack.push(StackObjectDto {
            source_id: entry.id.clone(), controller_id: "me".into(), is_permanent_spell: true,
            source_card: Some(entry), ..Default::default()
        });
        let info = ActivatableAbilityInfo {
            card_id: source.id.clone(), ability_index: 3,
            description: SimpleAi::ARTIFACT_CONVERSION.into(), is_mana_ability: false,
            level_up: None, cost: Some("{T}".into()), produced_mana: None,
        };
        (view, source, info)
    }

    #[test]
    fn conversion_paid_entry_uses_only_offered_incremental_targets() {
        let (view, source, info) = conversion_fixture(false,
            vec![grift_creature("own-big", "me", "9")],
            vec![grift_creature("enemy-high", "them", "8"),
                grift_creature("enemy-offered", "them", "6"), grift_artifact("old", "them", 3)]);
        let mut ai = SimpleAi::new();
        ai.observe(view);
        assert!(ai.conversion_gain(&info, "me").is_some_and(|v| v > 0));
        assert!(!ai.wasted_activation(&info, "me"));
        let decide = |ids: &[&str]| ai.conversion_targets(Some(&source),
            Some(SimpleAi::ARTIFACT_CONVERSION), &ids.iter().map(|id| grift_ref(id, None))
                .collect::<Vec<_>>(), 1, 1, 0, true, "me");
        assert_eq!(grift_ids(decide(&["own-big", "enemy-offered"])), vec!["enemy-offered"]);
        assert!(matches!(decide(&["own-big", "old"]), Some(ChooseBoardTargetsOutput::Cancel)));
    }

    #[test]
    fn conversion_hand_only_defers_and_unknown_use_stays_ordinary() {
        let (mut view, source, info) = conversion_fixture(false, vec![],
            vec![grift_creature("enemy-high", "them", "8")]);
        let entry = view.stack.pop().unwrap().source_card.unwrap();
        view.zones[0].cards.push(CardView::Visible(entry));
        view.zones[0].count += 1;
        let mut ai = SimpleAi::new();
        ai.observe(view.clone());
        assert_eq!(ai.conversion_gain(&info, "me"), Some(0));
        assert!(ai.wasted_activation(&info, "me"));
        view.zones[0].cards.pop();
        view.zones[0].count -= 1;
        ai.observe(view);
        assert_eq!(ai.conversion_gain(&info, "me"), None);
        assert!(ai.conversion_targets(Some(&source), Some(SimpleAi::ARTIFACT_CONVERSION),
            &[grift_ref("enemy-high", None)], 1, 1, 0, true, "me").is_none());
    }

    #[test]
    fn conversion_ignores_unselected_sacrifice_and_preserves_independent_use() {
        let mut disposable = grift_creature("disposable", "me", "0");
        disposable.toughness = Some("1".into());
        let (mut view, source, info) = conversion_fixture(true,
            vec![disposable, grift_creature("own-big", "me", "9")], vec![]);
        let mut ai = SimpleAi::new();
        ai.observe(view.clone());
        assert!(ai.conversion_gain(&info, "me").is_some_and(|v| v <= 0));
        assert!(ai.wasted_activation(&info, "me"));
        let chosen = ai.conversion_targets(Some(&source), Some(SimpleAi::ARTIFACT_CONVERSION),
            &[grift_ref("own-big", None), grift_ref("disposable", None)], 1, 1, 0, true, "me");
        assert!(matches!(chosen, Some(ChooseBoardTargetsOutput::Cancel)));
        // A cheap existing own artifact must not raise the opportunity cost.
        let mut old = grift_artifact("old", "me", 0);
        old.text.clear();
        let enemy = grift_creature("enemy", "them", "2");
        assert_eq!(SimpleAi::artifact_followup_value(&old, "me"), 0);
        let (with_enemy, _, _) = conversion_fixture(true, vec![old], vec![enemy]);
        ai.observe(with_enemy);
        assert!(ai.conversion_gain(&info, "me").is_some_and(|v| v > 0));
        let chosen = ai.conversion_targets(Some(&source), Some(SimpleAi::ARTIFACT_CONVERSION),
            &[grift_ref("old", None), grift_ref("enemy", None)], 1, 1, 0, true, "me");
        assert_eq!(grift_ids(chosen), vec!["enemy"]);
        let mut synergy = grift_creature("synergy", "me", "2");
        synergy.text = "Artifacts you control get +1/+1.".into();
        view.zones[1].cards.push(CardView::Visible(synergy));
        view.zones[1].count += 1;
        ai.observe(view);
        assert_eq!(ai.conversion_gain(&info, "me"), None);
        assert!(ai.conversion_targets(Some(&source), Some(SimpleAi::ARTIFACT_CONVERSION),
            &[grift_ref("own-big", None)], 1, 1, 0, true, "me").is_none());
    }

    #[test]
    fn grift_modes_rank_pairs_and_costs_by_offered_labels() {
        let mut riku=grift_creature("riku","me","5");
        riku.commander_tax=Some(4);riku.text="Whenever you cast a modal spell, draw a card.".into();
        let mut signet=grift_artifact("signet","them",2);signet.text="{T}: Add one mana of any color.".into();
        let v=grift_view(vec![riku,grift_artifact("banana","me",0)],
            vec![grift_creature("goose","them","7"),grift_creature("helga","them","6"),signet],vec![]);
        let mut ai=SimpleAi::new();ai.observe(v);
        let mut opts=grift_options();
        assert_eq!(ai.grift_selection(&opts,1,3,&grift(),"me"),Some(vec![1]));
        opts.swap(0,1);
        assert_eq!(ai.grift_selection(&opts,1,3,&grift(),"me"),Some(vec![0]));
        assert_eq!(ai.grift_selection(&opts[..1],1,1,&grift(),"me"),Some(vec![0]));
        opts[0].weight=2;assert_eq!(ai.grift_selection(&opts,1,3,&grift(),"me"),None);
    }

    #[test]
    fn grift_actual_targets_choose_joint_gain_and_bound_prefix() {
        let mut v=grift_view(vec![grift_creature("small","me","1")],
            vec![grift_creature("big","them","7"),grift_creature("medium","them","5")],vec![]);
        let ability=grift_casting(&mut v,0,&[]);
        let mut ai=SimpleAi::new();ai.observe(v.clone());
        assert_eq!(grift_ids(grift_choose(&ai,&ability,&["big","medium","small"],0,true)),
            vec!["big","small"]);
        grift_casting(&mut v,0,&["big"]);ai.observe(v);
        assert_eq!(grift_ids(grift_choose(&ai,&ability,&["medium","small"],1,true)),vec!["small"]);
    }

    #[test]
    fn grift_preserves_commander_and_cast_trigger_noop_fallback() {
        let mut riku=grift_creature("riku","me","5");riku.commander_tax=Some(4);
        riku.text="Whenever you cast a modal spell, draw a card.".into();
        let mut v=grift_view(vec![riku],vec![grift_creature("goose","them","7"),
            grift_creature("helga","them","6")],vec![]);
        let ability=grift_casting(&mut v,0,&["goose"]);
        let mut ai=SimpleAi::new();ai.observe(v);
        // Already chosen mode: do not sacrifice Riku or cancel its cast
        // reward merely to force a nonzero exchange. Mode ranking fixes
        // the earlier decision when a useful artifact mode is offered.
        assert_eq!(grift_ids(grift_choose(&ai,&ability,&["riku","helga"],1,true)),vec!["helga"]);
    }

    #[test]
    fn grift_opponent_exchange_can_reduce_a_dominant_board() {
        let mut v=grift_view(vec![],vec![grift_creature("big","them","8"),
            grift_creature("other-big","them","9")],vec![grift_creature("small","other","1")]);
        let ability=grift_casting(&mut v,0,&[]);
        let mut ai=SimpleAi::new();ai.observe(v);
        let result=grift_ids(grift_choose(&ai,&ability,&["big","other-big","small"],0,true));
        assert!(result.contains(&"small".to_string()));
        assert!(result.contains(&"big".to_string())||result.contains(&"other-big".to_string()));
    }

    #[test]
    fn grift_safe_cancel_and_conservative_unknown_target_groups() {
        let mut v=grift_view(vec![],vec![grift_creature("one","them","3"),
            grift_creature("two","them","2")],vec![]);
        let ability=grift_casting(&mut v,0,&[]);
        let mut ai=SimpleAi::new();ai.observe(v.clone());
        assert!(matches!(grift_choose(&ai,&ability,&["one","two"],0,true),
            Some(ChooseBoardTargetsOutput::Cancel)));
        assert_eq!(grift_ids(grift_choose(&ai,&ability,&["one","two"],0,false)),vec!["one","two"]);
        let multi=format!("{}\n{}",ability,SimpleAi::GRIFT_MODES[1].1);
        assert!(grift_choose(&ai,&multi,&["one","two"],0,true).is_none());
        // A potentially useful second group prevents cancellation even
        // if the current effect label identifies only this no-op group.
        v.zones[1].cards.push(CardView::Visible(grift_artifact("give","me",0)));
        v.zones[1].count+=1;
        v.zones[2].cards.push(CardView::Visible(grift_artifact("gain","them",3)));
        v.zones[2].count+=1;ai.observe(v.clone());
        assert_eq!(grift_ids(grift_choose(&ai,&ability,&["one","two"],0,true)),vec!["one","two"]);
        grift_casting(&mut v,0,&["one"]);v.stack[0].targets[0].oracle=None;
        ai.observe(v);
        assert!(grift_choose(&ai,&ability,&["two"],1,true).is_none());
    }

    #[test]
    fn grift_preserves_filtered_real_artifact_pair_and_second_target() {
        let mut signet=grift_artifact("signet","them",2);
        signet.text="{T}: Add one mana of any color in your commander's color identity.".into();
        let mut v=grift_view(vec![grift_artifact("crypt","me",0)],vec![signet],vec![]);
        let ability=grift_casting(&mut v,1,&[]);
        let mut ai=SimpleAi::new();ai.observe(v.clone());
        assert_eq!(ai.grift_selection(&grift_options()[1..2],1,1,&grift(),"me"),Some(vec![0]));
        assert_eq!(grift_ids(grift_choose(&ai,&ability,&["crypt","signet"],0,true)),vec!["crypt","signet"]);
        grift_casting(&mut v,1,&["crypt"]);ai.observe(v);
        assert_eq!(grift_ids(grift_choose(&ai,&ability,&["signet"],1,true)),vec!["signet"]);
    }

    #[test]
    fn heist_defers_wasteful_main_phase_cast_but_preserves_mandatory_choice() {
        for (active,bananas) in [("them",1),("them",3),("them",4),("me",2)] {
            let mut ai=SimpleAi::new();
            ai.observe(view(active,StepKind::Main1,bananas,0,false));
            assert!(!cast(&ai,PlayCardMode::Normal));
            assert_eq!(ai.heist_selection(&options(),1,3,&heist(),"me"),Some(vec![2]));
        }
    }

    #[test]
    fn heist_combat_begin_defers_extra_combat_for_ordinary_untapped_attacker() {
        let mut ai=SimpleAi::new();
        ai.observe(view("me",StepKind::CombatBegin,4,0,false));
        assert_eq!(ai.heist_values("me"),Some([0,0,0]));
        assert!(!cast(&ai,PlayCardMode::Normal));
        // A mandatory selection remains legal and inexpensive.
        assert_eq!(ai.heist_selection(&options(),1,3,&heist(),"me"),Some(vec![2]));
    }

    #[test]
    fn heist_combat_begin_preserves_real_untap_or_vigilance_benefit() {
        for (tapped,vigilance,granted,sick,haste,expected) in [
            (true,false,false,false,false,true),
            (false,true,false,false,false,true),
            (false,true,true,false,false,true),
            (true,false,false,true,false,false),
            (true,false,false,true,true,true),
            (false,true,false,true,false,false),
        ] {
            let mut v=view("me",StepKind::CombatBegin,4,0,false);
            if let CardView::Visible(c)=&mut v.zones[1].cards[0] {
                c.tapped=tapped;
                c.summoning_sick=sick;
                if vigilance {
                    // Both snapshot producers expose effective keywords here.
                    c.keywords.push("Vigilance".into());
                    if granted { c.granted_keywords.push("Vigilance".into()); }
                }
                if haste { c.keywords.push("Haste".into()); }
            }
            let mut ai=SimpleAi::new();ai.observe(v);
            assert_eq!(ai.heist_values("me").unwrap()[0]>0,expected,
                "tapped={tapped} vigilance={vigilance} granted={granted} sick={sick} haste={haste}");
            assert_eq!(cast(&ai,PlayCardMode::Normal),expected);
            assert_eq!(ai.heist_selection(&options(),1,3,&heist(),"me"),
                Some(if expected {vec![0]} else {vec![2]}));
        }
    }

    #[test]
    fn heist_combat_begin_counts_only_marginal_attack_power() {
        let mut v=view("me",StepKind::CombatBegin,4,0,false);
        let mut tapped=card("tapped","Tapped creature","me","Creature");
        tapped.tapped=true;tapped.power=Some("2".into());
        v.zones[1].cards.push(CardView::Visible(tapped));v.zones[1].count+=1;
        let mut ai=SimpleAi::new();ai.observe(v);
        assert_eq!(ai.heist_values("me"),Some([76,0,0]));
        assert!(cast(&ai,PlayCardMode::Normal));
    }

    #[test]
    fn heist_combines_printed_base_and_additional_cost_and_floating_red() {
        let mut ai=SimpleAi::new();
        ai.observe(view("me",StepKind::CombatDeclareAttackers,1,0,true));
        assert!(!ai.heist_visible_funding("me",2,2));
        assert_eq!(ai.heist_selection(&options(),1,3,&heist(),"me"),Some(vec![2]));
        ai.observe(view("me",StepKind::CombatDeclareAttackers,1,1,true));
        assert!(ai.heist_visible_funding("me",2,2));
        assert!(!ai.heist_visible_funding("me",4,2));
        assert!(cast(&ai,PlayCardMode::Normal));
        assert_eq!(ai.heist_selection(&options(),1,3,&heist(),"me"),Some(vec![2]));
        ai.observe(view("me",StepKind::CombatDeclareAttackers,4,0,true));
        assert!(ai.heist_visible_funding("me",4,2));
        assert!(!ai.heist_visible_funding("me",5,3));
        assert_eq!(ai.heist_selection(&options(),1,3,&heist(),"me"),Some(vec![0]));
        ai.observe(view("me",StepKind::CombatDeclareAttackers,6,0,true));
        let chosen=ai.heist_selection(&options(),1,3,&heist(),"me").unwrap();
        assert_eq!(chosen,vec![0,1]);
        assert!(ai.heist_visible_funding("me",6,2));
    }

    #[test]
    fn heist_keeps_actual_defensive_combat_and_treasure_target() {
        let mut v=view("them",StepKind::CombatDeclareAttackers,4,0,false);
        if let CardView::Visible(c)=&mut v.zones[1].cards[0] { c.tapped=true; }
        let mut enemy=card("enemy","Enemy","them","Creature");
        enemy.is_attacking=true; enemy.attacking_player_id=Some("me".into());
        enemy.power=Some("5".into());
        v.zones[2].cards.push(CardView::Visible(enemy));v.zones[2].count=1;
        let mut ai=SimpleAi::new();ai.observe(v.clone());
        assert!(cast(&ai,PlayCardMode::Normal));
        assert_eq!(ai.heist_selection(&options(),1,3,&heist(),"me"),Some(vec![0]));
        v.step=StepKind::CombatDeclareBlockers;
        v.combat_assignments=vec![CombatAssignmentDto{attacker_id:"enemy".into(),blocker_id:"creature".into()}];
        ai.observe(v);
        assert!(cast(&ai,PlayCardMode::Normal));
        assert_eq!(ai.heist_selection(&options(),1,3,&heist(),"me"),Some(vec![1]));
        ai.observe(view("me",StepKind::CombatDeclareAttackers,2,0,true));
        assert_eq!(ai.heist_attackers("me").get("them"),Some(&3));
        assert!(!ai.heist_attackers("me").contains_key("other"));
    }

    #[test]
    fn heist_plain_board_defers_unfunded_extra_combat_without_rejecting_reduction() {
        let mut v=view("me",StepKind::CombatEnd,2,0,true);
        for c in v.zones[1].cards.iter_mut().skip(1) {
            if let CardView::Visible(c)=c {
                c.types=vec!["Land".into()];
                c.text="({T}: Add {R}.)".into();
                c.identity.name="Mountain".into();
            }
        }
        let mut ai=SimpleAi::new();
        ai.observe(v.clone());
        assert!(ai.heist_plain_funding_context(&heist(),"me"));
        assert!(!cast(&ai,PlayCardMode::Normal));
        v.players[0].mana_pool.insert(manabrew_protocol::game::ManaColor::Red,2);
        ai.observe(v.clone());
        assert!(cast(&ai,PlayCardMode::Normal));
        v.players[0].mana_pool.clear();
        let mut reducer=card("ruby","Ruby Medallion","me","Artifact");
        reducer.text="Red spells you cast cost {1} less to cast.".into();
        v.zones[1].cards.push(CardView::Visible(reducer));
        v.zones[1].count+=1;
        ai.observe(v);
        assert!(!ai.heist_plain_funding_context(&heist(),"me"));
        assert!(cast(&ai,PlayCardMode::Normal));
    }

    #[test]
    fn heist_emergency_shark_cast_is_not_a_blanket_cast_trigger_bonus() {
        let mut v=view("them",StepKind::CombatDeclareAttackers,2,0,false);
        v.players[0].life=1;
        let mut shark=card("shark","Shark Typhoon","me","Enchantment");
        shark.text="Whenever you cast a noncreature spell, create an X/X blue Shark creature token with flying, where X is that spell's mana value.".into();
        v.zones[1].cards.push(CardView::Visible(shark));v.zones[1].count+=1;
        let mut flyer=card("flyer","Flyer","them","Creature");
        flyer.power=Some("5".into());flyer.is_attacking=true;
        flyer.attacking_player_id=Some("me".into());flyer.keywords=vec!["Flying".into()];
        v.zones[2].cards.push(CardView::Visible(flyer));v.zones[2].count=1;
        let mut ai=SimpleAi::new();ai.observe(v.clone());
        assert!(ai.heist_emergency_cast("me"));
        assert!(cast(&ai,PlayCardMode::Normal));
        v.players[0].life=40;ai.observe(v.clone());
        assert!(!ai.heist_emergency_cast("me"));
        assert!(!cast(&ai,PlayCardMode::Normal));
        v.players[0].life=1;v.step=StepKind::Main1;ai.observe(v);
        assert!(!cast(&ai,PlayCardMode::Normal));
    }

    #[test]
    fn heist_unknown_costs_and_other_spree_cards_are_not_banned() {
        let mut ai=SimpleAi::new();
        let mut v=view("me",StepKind::CombatEnd,1,0,true);
        if let CardView::Visible(c)=&mut v.zones[0].cards[0] {
            c.effective_mana_cost=Some("{0}".into());
        }
        ai.observe(v);
        assert!(cast(&ai,PlayCardMode::Normal));
        // Still return the useful offered mandatory effect despite the
        // incomplete printed-cost estimate; payment stays engine-owned.
        assert_eq!(ai.heist_selection(&options(),1,3,&heist(),"me"),Some(vec![0]));
        let mut other=heist();other.identity.name="Different Spree".into();
        assert_eq!(ai.heist_selection(&options(),1,3,&other,"me"),None);
        let mut reversed=options();reversed.reverse();
        assert_eq!(ai.heist_selection(&reversed,1,3,&heist(),"me"),Some(vec![2]));
        reversed[0].weight=2;
        assert_eq!(ai.heist_selection(&reversed,1,3,&heist(),"me"),None);
    }
}
