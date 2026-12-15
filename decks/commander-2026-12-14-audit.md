# Commander Clash — migration and evidence, 2026-12-14

Scope: #336 / #337, original deck lane 1512d411209c93d049528342be5d7062. The dated policy in `scripts/commander-policy-2026-12-14.json` is the rule source; the machine-readable snapshot [commander-2026-12-14-evidence.json](commander-2026-12-14-evidence.json) binds all paths to exact list SHA-256, Oracle identity and collection-response hashes, printing proofs, dated Spellbook response hashes, included combo IDs, and review candidates. The historical findings are evaluated against the new policy, not a reconstruction of past rules.

## Results

- 57 current + 167 archived lists (224 paths, 179 distinct byte contents). All 179 have Commander Spellbook results. The original 2,306 card records and 180 combo responses remain cached. Only the lists index describes the current inventory.
- [Mishra](README.md) keeps only current.txt. The [previous list](https://github.com/alexdermohr/magic/blob/203d61d12b20e8694bcc0d0a0c48f4db5f992b03/decks/mishra/current.txt) remains in Git. Its cached result is excluded from archive counts.
- All 57 current lists: 100 cards, valid structure/singleton, legal paper Commander cards and color identity, at most three Game Changers, no Permanent Fast Mana Game Changer, no named format ban, no reported included two-card combo. Distribution: 41 with three, 15 with two, one with one Game Changer. No companion-only ban candidate in current lists.
- 34 additional print checks resolve cases in which the returned printing was digital or future-dated; matched Oracle identity and a released paper printing. Initial provider/search failures were resolved with narrower exact queries, including three HTTP 429 responses.
- Historical: 108 archived paths conflict with current GC policy; 37 have included two-card combo findings (Helga, Krark/Sakashima, Malcolm/Breeches, Obeka, Sauron, The Master, Tom Bombadil). One archived color-identity violation: `jon-irenicus/versions/2026-10-18-b3-v1.txt`, The Reaver Cleaver is red in a blue-black deck; Spellbook independently reports UBR. These lists are preserved, not repaired retroactively.
- Remaining reported combinations require three or more cards, including concrete and template requirements, in ten current decks: Baba Lysaga, Chatterfang, Helga, Ian Malcolm, Krark/Sakashima, Mishra, Pantlaza, Rendmaw, Trazyn, Urtet. They are not categorically prohibited by the new B3 rules; the expected setup around turn seven and the real game experience remain unverified. Template requirements and prerequisites are retained in the evidence. Database coverage is not proof of absence of all possible combos.

## Additional strategy corrections

After the 32 remaining GC conflicts were removed, the online audit identified four current decks with reported two-card wins/loops or near-infinite combinations. Removed Intruder Alarm (Helga), Mechanized Production (Obeka), Terror of the Peaks and Gray Merchant of Asphodel (The Master), and Clockspinning (Tom Bombadil). Replacements and reasons are in the individual analyses and new version files; the final list hashes were re-queried. All four final lists have no reported two-card combo.

Consecrated Sphinx is retained in Marvo and added to Anowon and Ian Malcolm. Griselbrand is retained in Marvo and replaces The One Ring in Henzie (blitz/reanimation synergy and lifelink). Sylvan Primordial replaces Terastodon in Gahiji, gaining ramp and distributed noncreature interaction. Scryfall now reports Sylvan Primordial legal as well; the dated official unban prevails over stale provider data. No automatic insertion into every eligible deck.

## Extra-turn review (all versions)

The Oracle candidate scan yields only Notorious Throng, Temporal Trespass and Trouble in Pairs. No list contains more than one extra-turn granting card. Notorious Throng (Anowon, Gonti) grants one conditional prowl turn; neither has a planned own-spell repeat package, and Gonti's Mnemonic Betrayal accesses opponents' graveyards. Temporal Trespass (Yuriko) grants a single turn and exiles itself; Mystic Sanctuary cannot recover it after successful resolution. Trouble in Pairs (Myrel) prevents opponents' extra turns, not grants them. Additional upkeep steps in Obeka are not turns. Same findings apply to the historical occurrences, mapped in the JSON. No planned repeated-extra-turn package identified; interactions with external cards and actual play cannot be excluded.

## Land-denial review (all versions)

Oracle text screening covers land interaction, broad permanent interaction and named denial candidates; every list records the matches. These flags are deliberately conservative, not automatic violations. Fetchlands, own land sacrifice/recursion/untap, ramp, landwalk, conditional tax on attacks and nonland removal do not inherently deny lands. Single-target effects (e.g. Trophy, Boseiju, Beast Within, Generous Gift, Venser, Cryptic Command) are situational interaction, not in themselves a mass-land-denial plan. Nature's Will (Gonti, Ruxa) taps the attacked player's lands during combat; normal subsequent untap remains possible, and it is used for own mana rather than a lock. Braids allows opponents to decline the sacrifice. Historical Greater Harvester is a repeatable, broad sacrifice risk, not proof of an intended lock; the old list is retained.

The highest-risk flexible effects deserve explicit play guidance:
- Gahiji: Sylvan Primordial (historical Terastodon) is noncreature interaction/ramp, not a plan to repeatedly destroy lands. Target nonlands as the normal line; do not loop ETBs against mana bases.
- Magar: retain Incendiary Command for wheel/damage; no repeated nonbasic-land destruction plan.
- Mishra: retain Spine of Ish Sah, including previously requested artifact synergy; use it for nonland threats, not recurring land destruction.
- Sliver Overlord: Necrotic Sliver is flexible threat removal; no land-denial lock.
- Treebeard/Doran: Woodfall Primus is broad noncreature removal; do not construct repeat land destruction.
- Sisay: Teferi, Hero of Dominaria's ultimate is broad permanent interaction, not a plan to exile all mana sources.

The reviewed candidate set does not establish a deliberate mass-land-denial package in the current lists. Repeated flexible effects, historical variants and novel gameplay combinations can violate the bracket depending on intent/use. These decisions preserve chosen synergies rather than claiming that a card name can guarantee the actual play pattern.

## Acceptance boundary

This is a card-list and provider-evidence audit, not a simulated win-rate, turn-speed or authenticated ManaBrew client test. The complete historical evidence is retained. No separate app build or release is authorized here. App integration, independent semantic review, and productive version-bound acceptance remain with the existing integration lane.
