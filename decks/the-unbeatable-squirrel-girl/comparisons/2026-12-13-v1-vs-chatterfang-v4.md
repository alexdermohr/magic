# Commander-Labor – Squirrel Girl v1 gegen Chatterfang v4

**Datum:** 13.12.2026 · **Fassung dieses Vergleichs:** 1 · **Status:** terminal ausgewertet, sieben natürliche Spielabschlüsse, ein zensierter Lauf. Keine Kartenänderung.

## Reproduktionsbindung

Task `6c8fa3a97dc34dc397a7c133` ist completed, systemd Exit 0, Lifecycle `1891a9b41f3bd7a85ba2a3ef53da7c49dbbceb9de2dbd1d06fd49ce84c66c3f4`, Terminalization `af2e01d64f2beb346ac87d0040545f5dd3b3f27a1e2fec51290d81aa4ccddd35`. Task-Erfolg bedeutet nicht acht natürliche Spielabschlüsse. Am 13.12.2026 alle 11 Input-Pins, acht Ergebnisdateien, acht Traces, acht Logs sowie die Einzelrecords und aggregierten Records lesend gegen die Originalhashes verifiziert. Keine erneute Partie, kein Build, keine Produktivmutation.

| Bindung | SHA / Identität |
| --- | --- |
| Integrierter Deckstand | `27d0a511bdce81686852fbf5e6557d21aef5b888` ([PR #317](https://github.com/alexdermohr/magic/pull/317)) |
| Squirrel Girl v1 Git-Blob | `489db76927d176dbe64407788e28c3a1d3415d5b` |
| Chatterfang v4 Git-Blob | `c14b26c090759081f30cf26e8e1e72cdacd81960` |
| Forge-WASM | `b52355f986daebd8a5d2d787d449e6db34bbe0d7143b2b6517ca9b3790ec6fa2` |
| ManaBot-WASM (historischer Kandidat, nicht aktueller 8f05bae5) | `ba8ec481c0e64faa2ab778246cb8adda83ac9452e8a0c6d3222604e735335ee0` |
| ManaBot-JS | `e7324f8c349c7724f230852f9889590f8df49570d22baf465893930af9be804e` |
| Gegnerdeckexport | `375ef64222f6bf1e0c57cec9689b79ed48494e5141238348b22a12dbea4ed1df` |
| manabot-game.mjs | `8c2257bc012119339b512c82ac3d3fc26c41f83fc6fdbf677e1e25a0a5aff11b` |
| Manifest | `b8a09ecfd593624974269956de6edea9353ae8f5b05584f31edaf1785cc564b5` |
| Records | `f6919f528f83b00ee057485f7bf95ddb84226a8a47b1ceb06142554d0a052794` |
| Summary | `d374acf03f5f266826c3f9acec512485822ad584293fccb66e05c0be3dc18a0f` |

Originale privat in `~/.local/state/manabrew-benchmarks/squirrel-girl-v1-chatterfang-v4-20261213/`. Das Manifest bindet zusätzlich Source-/Konvertierungshashes beider Decklisten und Forge-Glue. Gleicher externer ManaBot für den jeweiligen Testsitz, drei identische Forge-Gegner Anowon, Helga, The Master, Multiplied; gleiches Seed/Sitz-Paar je Variante, gesamter Pod rotiert zyklisch. Seeds 317001–317004 und Sitzindizes 0–3 sind gekoppelt, nicht voll faktoriell. Zwei Prozesse pro Paar, Timeout 240 s, keine selektiven Retries. Gleiche Artefakte wie im Riku-Vergleich; keine Behauptung identischer Zufallsverläufe nach veränderter Deckliste.

## Ergebnisse

Zug bezeichnet den **globalen Engine-Zug**, nicht eigene Züge. Boardmaxima sind Maxima in protokollierten Sichtzuständen des Testsitzes, keine vollständigen Engine-Zeitreihen. Squirrels schließen Commander und Changeling-Kreaturen ein. Commander-Casts aus dem Spielerzustand, nicht bloß Aktionsauswahl.

| Seed / Sitz (1-basiert) | Deck | Ergebnis | Gewinner (0-basiert) | Endzug | Squirrels max. | Kreaturen max. | Länder max. | Erster beob. Commander im Spiel | Commander-Casts | Payment-Cancels |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 317001 / 1 | SG | Niederlage | player-1 | 34 | 7 | 17 | 12 | 9 | 2 | 3 |
| 317001 / 1 | CF | Niederlage | player-3 | 33 | 1 | 3 | 8 | 21 | 2 | 0 |
| 317002 / 2 | SG | Niederlage | player-0 | 28 | 11 | 14 | 7 | 12 | 1 | 0 |
| 317002 / 2 | CF | Sieg | player-1 | 40 | 35 | 37 | 6 | 16 | 1 | 2 |
| 317003 / 3 | SG | Niederlage | player-1 | 41 | 5 | 6 | 6 | 12 | 2 | 0 |
| 317003 / 3 | CF | Timeout, zensiert | — | 33 | 3 | 6 | 9 | 12 | 3 | 0 |
| 317004 / 4 | SG | Niederlage | player-1 | 39 | 59 | 62 | 5 | 20 | 2 | 0 |
| 317004 / 4 | CF | Niederlage | player-1 | 41 | 3 | 4 | 11 | 12 | 1 | 0 |

SG 0/4 natürliche Siege, CF 1/3, ein CF-Timeout. In den **drei vollständig beendeten Paaren**: SG 0/3, CF 1/3; zwei gemeinsame Niederlagen, ein diskordantes Paar zugunsten CF. 317003 ist kein vollständiges Paar. Timeout nach 243004 ms bei globalem Zug 33; alle vier Spieler noch aktiv (8/33/32/35 im letzten lifeByTurn, terminal player-0 1, übrige 33/32/34); CF 32 Leben. 14 protokollierte Engine-Stalls, maximal 16732 ms, bot=0 in diesen Fenstern. Kein Nachweis einer Endlosschleife oder dauerhaften Blockade; kein Wiederholungslauf und kein Performancevergleich zwischen ungleichen Spielverläufen.

CF liegt in dieser kleinen Stichprobe vorne. Kein statistisch belastbarer allgemeiner Siegquoten-/Deckstärkenachweis; nur ein diskordantes vollständiges Paar, ein zensierter Arm und bekannte Pilotfehler. SG hat höhere beobachtete Squirrel-Maxima in zwei der drei vollständigen Paare. Median beobachteter Maxima aller vier Läufe: SG 9, CF 3 (CF enthält den zensierten Lauf). Kein Deck darf allein an Tokenzahl bewertet werden.

## Konkrete Spielzeugen

- CF-Sieg 317002: Squirrel Girl tatsächlich aus der Bibliothek gespielt. Prompt 258: 8 Squirrels, Pool G=5, Vermehrungsaktivierung; 259 bestätigbare Direktzahlung; späterer Zustand 263/266 mit 25 Squirrels, Maximum 35. Wachstum enthält mögliche weitere Trigger; keine isolierte Multiplikatormessung. Die Synergie ist real, nicht nur theoretisch.
- SG 317004: Vermehrung 234→236 bestätigt aus G=3/W=1, beobachtet 14→29 Squirrels bei 238. 239→241 bestätigt, später 243 mit 59 Squirrels. Deck- und Token-Mana-Engine funktionieren im beobachteten Spiel. Kein Beweis, dass jede einzelne beobachtete zusätzliche Kreatur ausschließlich von derselben Aktivierung stammt.
- Luftabwehr: 317001, Prompt 223, Leben 4, ungeblockte The Goose Mother (7 Flying), keine eigene fliegende/Reach-Kreatur im beobachteten Fenster, leere Hand. Endurance war zuvor auf dem Spielfeld. 317003, Prompt 175, Leben 2, ungeblockte Merfolk Windrobber (2 Flying), Faerie Mastermind (3 Flying) und The Destined Thief (3 am Boden); keine eigene fliegende/Reach-Kreatur, nur eine angebotene nutzbare Manaquelle Elvish Mystic. 317004, Prompts 247/249, Leben 15, Kwia Vigorbloom (8 Flying/Lifelink) und Nulldrifter (7 Flying) greifen den Testsitz an; sieben Bodenangreifer sind geblockt, beide Flieger ungeblockt. Letzte eigene Beobachtung im Kampffenster, terminal Spieler-3 0 Leben. In drei von vier SG-Läufen beobachteter ungeblockter Flugangriff bereits für sich tödlich; bei 317003 zusätzlich ungeblockter Bodenschaden. Kein lückenloser Damage-Event-Trace und keine rein kausale Zuordnung jeder Niederlage zu Deckbau.
- **Bereits vorhandene Alternative in 317004:** Verdant Command in der Hand und bei 247/249 als Cast angeboten. Sechs unterschiedliche ungetappte, nicht einsatzverzögerte Token besitzen durch Springleaf Parade eine G-Manaoption; Pool leer. Zwei Quellen genügen für {1}{G}. Nach den Blockzuordnungen entfernt das Tappen für Mana einen Blocker nicht aus dem Kampf; +3 Leben plus anderer legaler Modus (z.B. zwei getappte Squirrels für sich selbst) wäre eine konkret bezahlbare Alternative gegen exakt 15 erwarteten Flugschaden. ManaBot passt. Diese Alternative wurde nicht ausgeführt; gegnerische Reaktion, Auflösung und späterer Sieg bleiben hypothetisch.

## Zahlung / Bahn 4

Fünf echte Cancels in acht Läufen, keine bloßen Fehlcast-Labels. Harness-Zähler AutoAttempts / Confirms / Cancels insgesamt SG 47/45/3, CF 51/54/2; Confirms umfasst auch direkte Poolzahlungen, also **keine** Quotienten als Erfolgsquote aus AutoAttempts berechnen.

- SG 317001: 188→189→190, 201→202→203, 215→216→217. {1}{G}{G}{G}, Startpool 0, einmal nur Dryad Arbor und zweimal Forest + Dryad Arbor; nach Autozahlung G=1/2, ausschließlich Undo, canConfirm=false → cancel. Frische Forest-Dryad-Kreaturen waren einsatzverzögert. Kein nutzbarer erfolgreicher Zahlungspfad im beobachteten Fenster.
- CF 317002: Camellia {2}, Forage, 105→106→108 und 135→136→138. Eine einzige manaaktive Quelle Thornvault Forager mit alternativem gewöhnlichem G-Tap oder bedingtem Forage-Tap für zwei Mana; Friedhof 3/4, kein Food, Pool zunächst 0/G=1. Nach Autozahlung Pool 0/G=1, kein weiteres Manaangebot, canConfirm=false → cancel. Im zweiten Fall erscheint G=1 plus gewöhnlicher G-Tap ausreichend; nicht alle Zwischenprompts im Trace, daher keine abschließende Root-Cause-Behauptung. Gemeinsame Ressourcen nicht mehrfach rechnen und tatsächlich erschließbare alternative Kosten nicht verbieten.
- **Positivkontrollen:** zehn ausgewählte SG-Vermehrungsaktivierungen, sieben mit anschließendem bestätigbarem Zahlungspool (317001 71→73; 317002 76→78, 117→119; 317004 124→126, 216→218, 234→236, 239→241). Dazu eine mit Squirrel Girl im CF-Deck 317002 258→259 aus G=5. Keine pauschale Blacklist; Auswahl, Zahlung und Auflösung getrennt halten.
- Bestehende Arbeitsbahn 4: [ursprünglicher Zahlungsbefund](https://github.com/alexdermohr/magic/pull/303#issuecomment-7666801382), [terminale Ergänzung mit Camellia, Positivkontrollen und Verdant Command](https://github.com/alexdermohr/magic/pull/303#issuecomment-7667003867). Noch kein Beleg derselben Defekte auf dem später qualifizierten 8f05bae5; gegebenenfalls exakt diese sichtbaren Realprompts auf dem regulär verfügbaren aktuellen Kandidaten prüfen, nicht acht Partien wiederholen. Keine parallele Implementierungs-/Auslieferungsbahn.

## Entscheidung

**Keine Kartenänderung.** Luftabwehr und zeitgerechte Konvertierung des Schwarms in Sieg oder Überleben sind empirische Schwächesignale in diesen Pods. Die stärkste Alternative wäre bereits jetzt ein defensiver Slot, etwa Arachnogenesis aus dem vorhandenen Kandidatenpool statt eines redundanten Hermit; damit würde man reale Flugprobleme adressieren. Gegenbeleg: die konkrete größte Schwarm-Niederlage enthält bereits eine ungenutzte, bezahlbare Lebensrettungsoption. Im zweiten Flugfall war nur eine Quelle für {G} verfügbar, im ersten war die Hand leer. Weder ein bestimmter herauszunehmender Slot noch die Wirkung eines Ersatzes ist hinreichend belegt. Kartenbau und Pilotfehler nicht vermischen; Decklisten v1 und v4 einschließlich aller bisherigen Bracket-/Legalitätsnachweise unverändert. Kein behaupteter absoluter Optimalitätsnachweis. Kandidaten erst bei nachgewiesenem Zusatznutzen an einem nutzbaren Gegenfall oder weiteren unabhängig qualifizierten Partien prüfen.

## Ergebnis- und Trace-Identitäten

| Seed / Deck | Resultat SHA256 | Trace SHA256 |
| --- | --- | --- |
| 317001 SG | `1c363e386303ed249213efa8d07ee69e818d2e016813e295d3cf21eff6ef7d2d` | `8c3ae772ffadc25882e57107629435a5aaa220a876e2b0fc978c28a8fd84ae10` |
| 317001 CF | `85342cb6401992f8b6cd969f70a2a50b01ab2b69b438e1016e087d9a4973b00b` | `15892cc41ec81bf8209db14ea115af8021cc851d5e351aa4c1005bd554099447` |
| 317002 SG | `cf27a48db8c5405c76be62b35882c5cf2047953b2018b18a45cdf5b0f47ccb2c` | `55735e37a3dbeecdde2bf2c3b90c4897e4aff856395d3a6cb5aabd9010dd8c58` |
| 317002 CF | `8fb0f915b7338b72e571aece3f77ef19c8f5099169fc9966cd94421811f264c8` | `823aac78d33ba4623829e3af3234d258d70f0977609147286141060b28d0d544` |
| 317003 SG | `ef648c873fb47232d89700582bc625c90c50e3f21c154daf10c3ab2d0e8706c9` | `b87c9314bf36763932fe776ed8b1fe033bdea2f91287089bc6813a60804ea98c` |
| 317003 CF | `d697228090bf6d60245a9e629d2db10cb70259670755efe1b931f844ec6b87ac` | `907f43ec5aea2a85e2c8b37695ce730c3b346bb03d505ba08bfb7c9e284efeb7` |
| 317004 SG | `42341b1920a6ea07b69024d69cde0ce28f23dabc1c1b9e638690ec8ef89e3d2e` | `f8e92afe7b34c9ede3f39d201b8b7df7915454379f4b235823bc8b9169139fe6` |
| 317004 CF | `60eb571428bea551b507ab02ab8ad60b6be99cd71a9dddebccf1ea97f44c9c70` | `8063d1ae82dc9e38d17556640c0af3a53b8e2101b9af3fa223be9222fcf510d7` |
