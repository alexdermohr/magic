# Prosper, Tome-Bound — Schatzkammer aus dem Exil

**Stand:** 18.12.2026 · **Format:** Commander · **Ziel:** Bracket 3 / Clash · **Farben:** Schwarz/Rot (Rakdos) · **Version:** B3 v2 (Manabasis 22.12.2026)

## Manabasis-Update (22. Dezember 2026)

Aktive Liste: [current.txt](current.txt) · Vorgänger: [2026-12-22-b3-v1](versions/2026-12-22-b3-v1.txt). Nur Länder wurden getauscht, die Landzahl bleibt gleich.

| Raus | Rein |
| --- | --- |
| Swamp | **Badlands** |
| Mountain | **Mana Confluence** |
| Swamp | **City of Brass** |
| Restless Vents | **Blackcleave Cliffs** |
| Swamp | **Verdant Catacombs** |
| Swamp | **Marsh Flats** |
| Mountain | **Scalding Tarn** |
| Mountain | **Arid Mesa** |
| Smoldering Marsh | **Blazemire Verge** |

18 von 33 Ländern waren Standardländer mit nur einer Farbe. Restless Vents kam immer getappt. Smoldering Marsh braucht zwei Standardländer, und davon gibt es jetzt weniger; Blazemire Verge kommt immer ungetappt.

| Farben stimmen, sobald genug Länder da sind | vorher | jetzt |
| --- | ---: | ---: |
| Commander im Zug seines Manawerts | 99,2 % | **99,9 %** |
| Durchschnitt aller Zaubersprüche | 97,2 % | **98,9 %** |
| Quellen Schwarz / Rot | 22 / 22 | 25 / 26 |

100.000 simulierte Starthände mit zwei bis fünf Ländern, ohne Manasteine und Manakreaturen. Ein Fetchland zählt für jede Farbe, die es finden kann. Getappte Länder bremsen im Modell nicht. Es ist eine Rechnung, keine Siegquote; Partien gibt es dazu nicht.

**Preis:** Etwas mehr Lebenspunktverlust durch neue Fetchländer oder Schmerzländer und mehr Anfälligkeit für Hass auf Nichtstandardländer.

Game Changer unverändert. Die neuen Länder stehen nicht auf der Game-Changer- oder Bannliste der Repo-Policy vom 14.12.2026.

## Warum dieses Deck

Prosper spielt jede Runde eine zusätzliche Karte aus dem Exil und macht aus jeder so gespielten Karte einen Schatz. Das Deck zieht dadurch faktisch eine Karte mehr pro Runde, rampt nebenbei und hat einen klaren, interaktiven Plan ohne Zwei-Karten-Combo. Es spielt sich an jedem Tisch anders, weil die Reihenfolge der exilierten Karten jede Partie neu mischt. Kein anderes Deck im Repository spielt Rakdos mit Exil-Kartenvorteil und Schätzen als Hauptmotor.

## Aufbau

`current.txt`: **100 Karten, 91 Namen** — 1 Commander, 24 weitere Kreaturen, 14 Hexereien, 13 Spontanzauber, 8 Verzauberungen, 7 Artefakte, 1 Planeswalker, **33 Länder** (22 Nichtstandard, 5 Swamp, 6 Mountain). Durchschnittlicher Manawert der 66 Nichtländer ohne Commander: **3,18** (MV1: 5, MV2: 19, MV3: 21, MV4: 13, MV5: 4, MV6: 2, MV7: 2, MV9: 1 — Blasphemous Act wird praktisch deutlich billiger).

Nur 33 Länder sind bewusst: sechs Manasteine plus über zwanzig Schatzquellen. Theater of Horrors ist eine Verzauberung, kein Land, und zählt nicht dazu.

**Game Changers (genau 3):** Jeska's Will, Demonic Tutor, Orcish Bowmasters. Keine Permanent-Fast-Mana-Karte. Geprüft mit `scripts/audit_commander_brackets.py` gegen die Policy vom 14.12.2026: `b3_gc_conflicts: []`, keine Bannkarte.

## Spielplan

1. **Züge 1–3: Mana und Motor.** Sol Ring, Signets, Talisman, Fellwar Stone, Mind Stone. Ragavan, Captain Lannery Storm, Professional Face-Breaker und Fable of the Mirror-Breaker bringen früh Schätze. Prosper idealerweise in Zug 3–4.
2. **Exil als Kartenquelle.** Prosper exiliert jede eigene Endphase eine Karte. Dazu Light Up the Stage, Reckless Impulse, Wrenn's Resolve, Ignite the Future, Jeska's Will, Valakut Exploration, Outpost Siege (Khans), Theater of Horrors, Laelia, Chandra und Face-Breakers Schatz-Opfer. Fremde Karten über Gonti, Ragavan, Dire Fleet Daredevil und Stolen Strategy. Auch Cascade (Bituminous Blast, Wild-Magic Sorcerer), Discover (Geological Appraiser, Hit the Mother Lode) und das Abenteuer von Bonecrusher Giant zählen als „aus dem Exil gespielt" und lösen Pact Boon aus.
3. **Schätze verdoppeln.** Xorn (+1 Schatz je Erzeugung), Academy Manufactor (Schatz plus Clue plus Food), Goldspan Dragon (Schätze geben zwei Mana), Storm-Kiln Artist, Pitiless Plunderer, Mahadi, Grim Hireling, Ancient Copper Dragon, Brass's Bounty.
4. **Gewinnen.** Jeder geopferte Schatz wird zur Waffe: Disciple of the Vault (1 Leben), Mayhem Devil (1 Schaden), Marionette Master (Lebensverlust in Höhe seiner Stärke; Grundwert 1/3, mit drei Marken also 4 je Artefakt), Reckless Fireweaver beim Eintritt jedes Schatzes. Alternativ Revel in Riches (10 Schätze im Upkeep) oder ein großes Torment of Hailfire. Kampf über Goldspan, Ancient Copper Dragon, Laelia und Rogue's Passage bleibt die dritte Route.

## Interaktion und Schutz

- **Einzelziel:** Terminate, Infernal Grasp, Go for the Throat, Bloodchief's Thirst, Feed the Swarm, Bedevil, Chaos Warp, Deadly Rollick, Kolaghan's Command, Rakdos Charm, Vandalblast, Bituminous Blast, Stomp, Grim Hireling, Chandra −3, Orcish Bowmasters.
- **Boardwipes:** Toxic Deluge, Blasphemous Act. Prosper ist 1/4 und überlebt kleine Effekte; Mahadi und Pitiless Plunderer machen aus eigenen Verlusten Schätze.
- **Schutz:** Lightning Greaves, Deflecting Swat (gratis mit Commander), Takenuma als Rückholung.

## Bracket-3-Prüfung

- **Zwei-Karten-Combos:** bewusst keine. Ausgeschlossen wurden Exquisite Blood + Sanguine Bond und alle Untapper für Reflection of Kiki-Jiki (Zealous Conscripts, Pestermite, Felidar Guardian usw.). Die Schatz-Drains (Disciple, Mayhem Devil, Marionette Master) sind endlich und skalieren nur mit tatsächlich erzeugten Schätzen. **Commander Spellbook war aus dieser Umgebung nicht erreichbar**; die Combo-Prüfung ist manuell und kein Datenbanknachweis.
- **Extrazüge:** keine. **Massen-Landzerstörung:** keine; Chaos Warp und Bedevil sind Einzelziel.
- **Tempo:** Ohne Fast Mana und Tutoren außer Demonic Tutor ist ein Aufbau vor Zug 7 nicht die Regel; Marionette Master oder Revel in Riches gewinnen eher im späten Mittelspiel.

## Verifikation und Grenzen

Scryfall und EDHREC waren aus dieser Session gesperrt. Name, Manakosten, Typ und Oracle-Text aller 81 Nichtstandard-Karten wurden deshalb gegen die Kartendateien von [Forge](https://github.com/Card-Forge/forge/tree/master/forge-gui/res/cardsfolder) abgeglichen; die Farbidentität (einschließlich Mana-Symbolen im Regeltext) per Skript ausschließlich Schwarz/Rot/farblos. Dabei fielen zwei Fehlgriffe auf und flogen raus: **Etali, Primal Conqueror** (das {G/P} in der Transformationskosten macht ihn grün) und **The Lost and the Damned** (blau-rot). Bannliste und Game Changers stammen aus `scripts/commander-policy-2026-12-14.json`. Der strukturelle Validator ist grün. **Keine Partien gespielt.**

**Erste Tests sollten erfassen:** Zug, in dem Prosper landet; Schätze pro Partie bis Zug 8; ob 33 Länder reichen (bei Mana-Hängern zuerst Rogue's Passage gegen ein farbiges Land und Phyrexian Arena gegen ein Land tauschen); wie oft Stolen Strategy und Brass's Bounty tot in der Hand liegen.

**Primärreferenzen:** [Commander-Regeln und Brackets](https://magic.wizards.com/en/formats/commander) · [Game Changers bei Scryfall](https://scryfall.com/search?q=is%3Agamechanger).
