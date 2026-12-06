use serde::{Deserialize, Serialize};
use ts_rs::TS;

use crate::prompts::common::BlockAssignment;

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "prompts/chooseBlockers.ts")]
pub struct BlockableAttackerDto {
    pub attacker_id: String,
    pub valid_blocker_ids: Vec<String>,
    #[ts(type = "number")]
    pub min_blockers: u32,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "number")]
    pub max_blockers: Option<u32>,
    pub must_be_blocked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(rename_all = "camelCase")]
#[ts(export, export_to = "prompts/chooseBlockers.ts")]
pub struct ChooseBlockersInput {
    pub attackers: Vec<BlockableAttackerDto>,
    pub available_blocker_ids: Vec<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional, type = "number")]
    pub max_total_blockers: Option<u32>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    #[ts(optional)]
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, TS)]
#[serde(
    tag = "type",
    rename_all = "camelCase",
    rename_all_fields = "camelCase"
)]
#[ts(export, export_to = "prompts/chooseBlockers.ts")]
pub enum ChooseBlockersOutput {
    DeclareBlockers { assignments: Vec<BlockAssignment> },
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn total_blocker_limit_is_optional_and_preserves_zero() {
        let legacy = json!({"attackers": [], "availableBlockerIds": []});
        let input: ChooseBlockersInput = serde_json::from_value(legacy.clone()).unwrap();
        assert_eq!(input.max_total_blockers, None);
        assert_eq!(serde_json::to_value(input).unwrap(), legacy);
        for cap in [0, 1, 2] {
            let wire = json!({"attackers": [], "availableBlockerIds": [], "maxTotalBlockers": cap});
            let input: ChooseBlockersInput = serde_json::from_value(wire.clone()).unwrap();
            assert_eq!(input.max_total_blockers, Some(cap));
            assert_eq!(serde_json::to_value(input).unwrap(), wire);
        }
    }
}
