# Magar of the Magic Strings — V16: Traitor's Clutch heraus

**Version:** 21. Oktober 2026, Bracket 3. Ausgangspunkt: tatsächlich bestätigter GitHub-main-Commit dc5d56c27f80bcc1dcb7e113af26c1be714435df, aktuelle V15 [Git-Blob 9d149dc37d32cf6138e1eaceeb461f7b8bf889b5](versions/2026-10-21-b3-v15.txt). Die aktive Liste [current.txt](current.txt) ist identisch mit dem **neuen** [V16-Snapshot](versions/2026-10-21-b3-v16.txt). Historische V15 und ältere Dokumentation bleiben als vollständiger byteidentischer Anhang erhalten.

## Entscheidung und Gegenargument

**Genau ein 1:1-Tausch, 99 Slots unverändert: Traitor's Clutch → Prowler's Helm.** Magars kostenlose Zauberkopien erfordern tatsächlich zugefügten Kampfschaden durch seine verdeckten 3/3-Kreaturen. Shadow aus Clutch ist nur einmalig; aus der Hand kostet es 5 Mana, aus dem Friedhof via Flashback nur {1}{B}, wofür es zuvor im Friedhof sein muss. Der Effekt ist nicht vollständig unblockbar (Shadow-Kreaturen dürfen blocken). Danach ist der Flashback-Zauber exiliert. Clutch erhöht die Stärke von 3 auf 4 und kollidiert möglicherweise mit Thieves' Tools; Access Tunnel kann die Puppe bei Stärke 4 nicht mehr als legales Ziel wählen.

**Prowler's Helm:** Einmal {2} ausspielen und {2} im eigenen Hauptsegment ausrüsten, dann kann die ausgerüstete Puppe von nichts außer Kreaturen des Typs **Wall** geblockt werden. Nicht alle Kreaturen mit Defender sind Walls. Für den nächsten Angriff derselben Puppe muss man keine Manakosten erneut zahlen. Eine neue Puppe kostet erneut Equip {2}; der Helm verleiht keinen Schutz vor Removal, keine Eile und keinerlei Fähigkeit, einen gegnerischen Wall zu umgehen. Equipment-Timing ist langsamer als Clutch als Instant. Das sind konkrete Nachteile.

**Gegenprobe:** Clutch ist aus dem Friedhof im Angriffsfenster für {1}{B} schneller, besonders nach Faithless Looting oder Big Score. Helm verlangt vier Mana über frühe Züge, ist als Artefakt entfernbar und keine Instant-/Sorcery-Puppe. Deshalb ist der Tausch nicht in jeder denkbaren Hand schneller. Im wiederholten typischen Magar-Spiel macht die dauerhafte Evasion ohne weitere farbige Aktivierungsgebühr oder Friedhofssetup jedoch den ersten und weitere Treffer konsistenter.

| Kandidat | Gesamtkosten vor erstem Nutzen | Befund |
|---|---|---|
| **Prowler's Helm – gewählt** | {2} + Equip {2} = 4, danach 0 solange angelegt | Funktioniert unabhängig von gegnerischen Nonbasic-Ländern, verliert nur gegen Walls |
| Trailblazer's Boots | {2} + Equip {2} = 4 | Nonbasic-Landwalk scheitert gegen Spieler nur mit Basic-Ländern |
| Brotherhood Regalia | {2} + Equip {3} = 5 für die **nichtlegendäre** Magar-Puppe | Ward 2, aber ein Mana teurer; My Precious/Silver Shroud Costume schützen bereits |
| Dauthi Embrace | {2}{B} + {B}{B} je Puppe und Angriff | Kostet wiederholt Schwarz statt Magars nächsten {1}{B}{R} zu finanzieren |
| War Cadence | {2}{R} + {X}{R} pro Angriffsfenster | Gegner dürfen für Blocker bezahlen, keine garantierte Unblockbarkeit |
| Dauthi Trapper | {2}{B}, dann {T} | Verletzliche 1/1, Wartezeit ohne Haste, nur Shadow |
| Thrill of Possibility / Electric Revelation | {1}{R} plus Discard | Verbessert Friedhofsaufbau, ersetzt aber keine Evasion; bestehende Looting-/Big-Score-Engine bleibt |

**Historische Entscheidung ausdrücklich berücksichtigt:** Prowler's Helm wurde in V13 **für Burning Inquiry** gestrichen. Burning Inquiry bleibt hier ebenso wie alle anderen Wheel-/Discard-Payoffs erhalten; stattdessen geht die vom Nutzer gestrichene Clutch. Das ist ein neuer Slot und kein rückwirkendes Verwerfen der Wheel-Entscheidung.

## V16-Deckmatrix und formale Auswirkungen

| Slot | Heraus (historische V15-Matrix) | Hinein (V16) | Rolle / Magar-Synergie | Unverzichtbarkeit | Schwäche und Vergleich |
|---:|---|---|---|---:|---|
| 42 | Traitor's Clutch, MV 5, Flashback {1}{B} | **Prowler's Helm, MV 2, Cast {2}, Equip {2}** | Wiederholbare Nichtblockbarkeit einer Puppe außer durch Walls, ohne deren Stärke 3 zu verändern | 4/5 | 4 Mana vor erstem Treffer, Sorcery-Equip, kein Hexproof, Walls und Artefakt-Removal; nächster Ersatz Trailblazer's Boots |

Die historische vollständige V15-Bewertung aller 100 Slots bleibt unten wortwörtlich erhalten. In V16 ersetzt obige Matrix genau Slot 42; die übrigen **99 Slots** bleiben unverändert. Eine neue vollständige 100-Zeilen-Matrix wäre inhaltlich redundant und würde die historische Begründung unnötig duplizieren.

**Deckstruktur:** 1 Commander, 7 weitere Kreaturen, **18 Artefakte**, 9 Verzauberungen, **29 Instants/Hexereien**, 36 feste Länder = 100. Die 64 Nichtländer inklusive Commander haben Manawertsumme **181** statt V15 **184**, Durchschnitt **181/64 = 2,828125**. Die sieben Manaartefakte, roten/schwarzen Quellen, Tutoren, Schutzkarten und übrigen Evasionstücke bleiben unverändert. Der Helm ist kein Manaartefakt für Ramp.

**Bracket:** Magar Rakdos, keine neue andersfarbige Karte, 3 bestehende Game Changers (Demonic Tutor, Gamble, Jeska's Will), keine geplanten frühen Zweikarten-Endlosschleifen, Extrazugketten oder Massenlandzerstörung. Prowler's Helm ist nach Oracle Commander-legal und kein Game Changer. Keiner der früheren Ausschlüsse Mindcrank/Mirkwood Bats wird rückgängig gemacht. Disrupt Decorum, Anger, In Garruk's Wake, Twinferno, Big Score und die vollständige Wheel-Engine bleiben.

Quellen: [Prowler's Helm](https://mtg.wtf/card/ths/219/Prowlers-Helm), [Traitor's Clutch](https://mtg.wtf/card/tsp/137/Traitors-Clutch), [Magars face-down Regeltext](https://www.mtg.wtf/card/unf/171/Magar-of-the-Magic-Strings), [Wizards Commander Brackets](https://magic.wizards.com/en/formats/commander). Formale Deckprüfungen belegen keine reale Multiplayer-Winrate und keinen vollständigen Oracle-Scan aller 100 Karten.

---

# Historische vollständige V15-Analyse unverändert

Die frühere Kartenmatrix und Git-/Versionsangaben sind historische V15-Aussagen. Nur die V16-Differenz oben beschreibt die aktuelle Karte in Slot 42.

# Magar of the Magic Strings – V15 · früher ins geschützte Puppenspiel

**Stand: 21.10.2026.** Aktive Liste: [current.txt](current.txt), byteidentisch zum [V15-Snapshot](versions/2026-10-21-b3-v15.txt). Ausgangspunkt dieser Korrektur ist der zu Bearbeitungsbeginn saubere lokale Branch `deck/magar-b3-v15-20261021` an HEAD **4b74fc76a3d991432677fe846999f5ca84c810c4**. Der Kartenvergleich erfolgt gegen die V14; `b5e926ca40ed62444e6513dd6f77d4044da6064e` bezeichnet die frühere V14-Basis, nicht den aktuellen HEAD. Der [V14-Snapshot](versions/2026-10-20-b3-v14.txt) bleibt unverändert. Die gesamte bisherige Analyse steht unten als unveränderter historischer Anhang; ihre Aussagen über „current“, frühere Slots und damalige Prüfungen gelten jeweils für ihren damaligen Stand.

**Entscheidung:** Genau vier tatsächliche V14→V15-Kartenwechsel, 96 Slots unverändert. **Big Score bleibt verbindlich erhalten; Dark Ritual ist ausschließlich recherchierter, abgelehnter Kandidat und nicht in der aktiven Liste.** Die Version bleibt V15 gemäß Auftrag zum bestehenden PR #48; eine V16 wird nicht angelegt. Optimiert werden die Schritte **Mana → große Instant/Sorcery in den Friedhof → Magar mit Schutz → Evasion → erster Treffer → gewirkte kostenlose Copy → weitere Treffer**. Es kommt kein weiterer großer Finisher hinzu. Das Ziel ist der obere Bracket-3-Rand; die Einstufung ist eine begründete Deckbauentscheidung, kein durch Spiele belegtes Tempozertifikat.

## V14 → V15: tatsächliche Tauschpaare

| V14 heraus | V15 hinein | Gesamt-Manatempo und Gewinn | Tatsächlicher Verlust |
|---|---|---|---|
| Oriq Loremage, {2}{B}{B} | **Dragon's Rage Channeler**, {R} | Drei Mana weniger Vorabinvestition; schon der nächste Nichtkreatur-Cast löst Surveil aus. Kein Tap und keine eigene Einsatzverzögerung für den Trigger. Hilft vor dem ersten Treffer, später auch bei gewirkten Magar-Copys. | Keine exakte, wiederholbare Bibliothek-zu-GY-Suche. Ohne passende Topkarte kein garantierter Anger/Großspell. Delirium verpflichtet zum Angriff; 1/1 bleibt fragil. |
| Liquimetal Torque, {2}, {T}: C | **Coldsteel Heart**, {2}, getappt, gewählte Farbe | Gleicher Manawert und weiterhin sieben frühe Manaartefakte; ab dem nächsten Enttappen eine echte B- oder R-Quelle. Häufig Rot wählen, um Waste-Not-Schwarz nutzbar zu machen. | Im Eintrittszug kein Mana: zwei Mana bleiben vollständig gebunden. Torque war sofort tappbar und konnte Permanents für Artefaktremoval zu Artefakten machen. Heart wechselt die gewählte Farbe später nicht. |
| Increasing Ambition, {4}{B}, Flashback {7}{B} | **Shred Memory**, {1}{B}, Transmute {1}{B}{B} + Abwurf der Karte | Drei statt fünf Mana für gezielte Suche nach MV 2; keine zu opfernde Kreatur, kein Delirium. Findet 24 andere aktive Karten, etwa Unmarked Grave, Demonic Tutor, Key to the City, Greaves, Costume, Waste Not. Alternativ Instant-GY-Exil. | Kein beliebiger Direktfund von Entomb, Anger, Disrupt Decorum oder Großspells; keine wiederholte universelle Tutorpuppe/Flashback-Reserve. Transmute verlangt BB und geht nur zu Hexerei-Zeiten. Increasing-Ambition-Copy wurde auch zuvor nur als **ein** sicherer Tutor bewertet; der GY-Bonus ist keine gesicherte Grundlage. |
| Whispersilk Cloak, {3}, Equip {2} | **My Precious**, {3}, Equip—{2}, 2 Leben bezahlen | Gleiche 5 permanente Setupmana und volle Unblockbarkeit; Hexproof statt Shroud lässt eigene Twinferno-/Clutch-/Equip-Ziele zu. Optional Allure of Power für {1}{B} + Kreaturopfer: Draw 2; legendäres Artefakt für Mount Doom. | **2 Leben pro Equip**, auch beim Umrüsten, zusätzlich zu bestehenden Lebenskosten. Kein früherer Ersttreffer durch Manaersparnis; Adventure kostet einen Körper und separat Mana. Im GY Artefakt, kein Magar-Ziel. |

**Abwägung:** Ein billiger Surveil-Motor ersetzt einen langsamen Kreaturentutor, nicht Entomb oder Unmarked Grave. Heart erhält die Ramp-Dichte und verbessert deren Farbe. Shred ersetzt die redundanteste Fünfmana-Handsuche, während **Final Parting** wegen seiner einzigartigen Hand-plus-GY-Aufteilung bleibt. My Precious erhält die Schutz-/Evasion-Dichte und verbessert die Vereinbarkeit mit eigenen Zielzaubern; es spart gegenüber Cloak kein Mana. Auch nach diesen Wechseln sind schlecht passende Starthände und Removal echte Probleme.

**Eigenes Gegenargument zum Equipment-Tausch:** Die **2 Leben je Equip-Aktivierung**, einschließlich jedes Umrüstens und auch bei später scheiterndem Equip, sind reale Zusatzkosten. Black Market Connections, Painlands und weitere Lebenszahlungen verschärfen das; ohne aktive Ascension gibt es keinen verlässlichen Ausgleich. Der Gewinn ist die eigene Zielbarkeit bei weiter gesperrter gegnerischer Zielinteraktion auf die ausgerüstete Kreatur. Das rechtfertigt hier die Aufnahme; bei regelmäßig kritischem Lebensstand bleibt Cloak die konkrete Rückwechseloption.

**Big Score bewusst erhalten:** Sein Oracle-Manawert ist **4**, die Wirk-Kosten sind **{3}{R} plus eine Karte abwerfen als zusätzliche Kosten**. Der kontrollierte Abwurf legt einen großen Instant/Sorcery oder Anger direkt in den Friedhof; danach kommen zwei neue Karten und zwei Schätze für jeweils eine frei gewählte Farbe. Das verbindet Handfilter, Friedhofsaufbau und B/R-Fixing in einem Slot. Als Magar-Puppe kann Big Score nach weiteren erfolgreichen Treffern wiederholt diese Auswahl und Schätze liefern, **aber jede gewirkte Copy verlangt erneut Discard 1**. Ohne Abwurfkarte ist sie nicht wirkbar; ein Counter verhindert Draw und Schätze, ohne die gezahlte Abwurfkarte zurückzugeben. Die vier Startmana sind langsam, zwei spätere Schatzmana machen den ursprünglichen Cast nicht kostenlos. Nach Vergleich der verbleibenden Slots ist die Rücknahme **Dark Ritual raus, Big Score rein** der kleinste sichere Eingriff; kein anderer aktiver Slot wird dafür geopfert.

**Warum Dark Ritual abgelehnt wird:** {B} → {B}{B}{B} bedeutet +2 Nettomana und kein Rot. Das Einmaltempo könnte früheren Cast oder eine Aktivierung ermöglichen, doch es verliert Big Scores mehrfach nutzbares Looting, farbige Schätze und tiefe Setup-Synergie. Einmaliges Schwarz löst weder eine fehlende rote Magar-Quelle noch eine große tote Handkarte. Die 42er-Liste behält diesen Vergleich als **P3/abgelehnt**, ohne Ritual als Deckslot oder ausführbare V15-Linie zu zählen.

**Verbindlich erhalten:** Big Score, Disrupt Decorum, Anger, In Garruk's Wake, Twinferno, Wheel of Fortune, Dark Deal, Incendiary Command, Burning Inquiry, Liliana's Caress, Waste Not und Bloodchief Ascension. Mirkwood Bats und Mindcrank bleiben draußen. Filth, Prowler's Helm, Doom Whisperer und Sorin's Vengeance kehren nicht zurück.

## Quellen, überprüfter Stand und offene Grenzen

Für diese Big-Score-Korrektur am 21.10.2026 erneut geöffnet: die [Wizards-Commander-Seite](https://magic.wizards.com/en/formats/commander), das [Bracket-/GC-Update vom 21.10.2025](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-october-21-2025) mit ausgeschriebener Liste sowie das [Update vom 09.02.2026](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-february-9-2026), das Farewell und Biorhythm ergänzt. Die live gelesene Formatseite bestätigt maximal drei GC in B3, stellt ihre einzelnen Accordion-Karten im Textabruf aber nicht vollständig dar. In den abgerufenen offiziellen Updates und der Suche wurde kein späterer Änderungsstand nachgewiesen. **Die GC-Prüfung ist deshalb an diese abrufbaren offiziellen Belege gebunden; keine vollständig extrahierte Live-GC-Datenbank wird behauptet.**

Der Abgleich dieser Belegliste mit V14 und V15 ergibt jeweils **Demonic Tutor, Gamble, Jeska's Will = 3**. Keine Aufnahme ist darin ein GC. Deflecting Swat wurde im Oktober-Update ausdrücklich von der Liste entfernt; Wheel of Fortune, Entomb und Sol Ring sind dort keine GC. Die Zahl ersetzt keine Tempobeurteilung. Nach Wizards' B3-Orientierung sollen üblicherweise sechs eigene Züge Spielraum vor dem Spielende möglich sein; T3/T4-Puppentreffer sind nicht gleichbedeutend mit einem belegten frühen Gesamtsieg. Wiederholte schnelle Siege bzw. faktisch spielentscheidende frühe Dominanz wären ein Anlass, die Liste als B4 zu behandeln, statt nur auf die GC-Zahl zu verweisen.

**Scryfall/Oracle-Prüfgrenze:** Bei dieser Korrektur lieferte die gezielte Scryfall-Seite zu Big Score erneut **403**; der [Ersatz-Kartentext](https://mtg.wtf/card/j22/498/Big-Score) bestätigt {3}{R}, Discard 1 als zusätzliche Kosten, Draw 2 und zwei Schätze. Auch der [abgelehnte Dark-Ritual-Kandidat](https://mtg.wtf/card/sta/26/Dark-Ritual) wurde gezielt gelesen. Die [offiziellen Unfinity-Release-Notes zu Magar](https://magic.wizards.com/en/news/feature/unfinity-release-notes-2022-10-07) wurden erneut abgerufen. Frühere Fehlversuche für Magar/Brotherhood Regalia und Shell-DNS sind bereits in der V15-Recherche dokumentiert; sie werden nicht als neue Abrufe ausgegeben. **Kein vollständiger Live-Oracle-/Bannlisten-/Legalitätslauf über 100 Karten** wurde durchgeführt. Beim damaligen lokalen Bearbeitungsschritt scheiterte der PR-Abruf an der Verbindung zu api.github.com; der spätere GitHub-Commit und PR wurden gesondert live bestätigt. Der Prüfstand der Veröffentlichungsnotiz ist unter „Durchgeführte lokale Endkontrollen“ dokumentiert.

Weitere bereits dokumentierte V15-Kartenbelege; soweit oben nicht genannt bei dieser Korrektur nicht erneut abgerufen und keine erfolgreichen Scryfall-Abfragen: [Magar mit Rulings](https://mtg.wtf/card/unf/263/Magar-of-the-Magic-Strings), [Dark Ritual](https://mtg.wtf/card?q=%21Dark+Ritual), [Coldsteel Heart](https://mtg.wtf/card/j22/94/Coldsteel-Heart), [Shred Memory](https://mtg.wtf/card?q=%21Shred+Memory), [DRC im offiziellen MH2-Release-Dokument](https://magic.wizards.com/en/news/feature/modern-horizons-2-release-notes-2021-06-04). DRC, Coldsteel Heart und Shred Memory sind nach der bisherigen Recherche B/R-kompatibel bzw. farblos und als Commander-legal dokumentiert; Dark Ritual ist nur Vergleichskandidat. Die gesamte bestehende Liste wurde manuell auf Rakdos-Symbole einschließlich MDFC-Rückseiten geprüft; das ist kein maschineller Live-Oracle-Abgleich.

**Equipment-Aufnahme in der bisherigen V15-Recherche gesondert nachgeprüft:** [My Precious, HOB 271a](https://mtg.wtf/card/hob/271a/My-Precious) und [Allure of Power, HOB 271b](https://mtg.wtf/card/hob/271b/Allure-of-Power) wurden direkt gelesen: reale Karte aus The Hobbit, erschienen am **14.08.2026**; Vorderseite {3}, legendäres Equipment, Hexproof und Unblockbarkeit, Equip {2} plus 2 Leben. Die schwarze Adventure ergibt insgesamt Farbidentität **B**, damit Rakdos-legal. Die [offiziellen Hobbit-Release-Notes](https://magic.wizards.com/en/news/feature/the-hobbit-release-notes) bestätigen Commander-Legalität des HOB-Sets und die permanenten Eigenschaften im Friedhof; sie enthalten keinen eigenen My-Precious-Eintrag. My Precious fehlt in der oben benannten offiziellen GC-Belegliste, die drei vorhandenen GC bleiben unverändert. Dies ist eine gezielte Karten-/Regelprüfung, kein nachträglich behaupteter vollständiger Live-Oracle-Lauf.

Zusätzliche bereits dokumentierte Regel-/Kostenbelege der bisherigen V15-Recherche; Costume für die neuen Sequenzen erneut gelesen, die übrigen hier nicht erneut abgerufen: [Plaza](https://mtg.wtf/card?q=%21Plaza+of+Heroes), [Black Gate](https://mtg.wtf/card/ltc/80/The-Black-Gate), [Blazemire Verge](https://mtg.wtf/card/dsk/256/Blazemire-Verge), [Ripples](https://mtg.wtf/card/mh3/107/Ripples-of-Undeath), [Key to the Side-Door](https://mtg.wtf/card/hob/175/Key-to-the-Side-Door), [Costume](https://mtg.wtf/card/pip/142/Silver-Shroud-Costume), [Regalia](https://mtg.wtf/card/acr/255/Brotherhood-Regalia), [War Cadence](https://mtg.wtf/card/c13/128/War-Cadence), [Heartstone](https://mtg.wtf/card/h09/26/Heartstone), [Demonic Counsel](https://mtg.wtf/card/dsk/92/Demonic-Counsel), [Dauthi Trapper](https://mtg.wtf/card/sth/56/Dauthi-Trapper), [Trailblazer's Boots](https://www.mtg.wtf/card/otc/269/Trailblazers-Boots), [Blood Celebrant](https://mtg.wtf/card/lgn/61/Blood-Celebrant). Nicht jede verworfene Karte wurde unabhängig neu abgerufen; die Kandidatenmatrix ist eine taktische Kostenanalyse, keine Oracle-Zertifizierung aller Vorschläge.

## Struktur, Kurve und Gesamt-Manatempo

V14 und V15 haben jeweils **100 Karten: 1 Commander + 7 weitere Kreaturen + 17 Artefakte + 9 Verzauberungen + 30 Instants/Sorceries + 36 feste Länder**. Fable und Birgi werden nach der Vorderseite kategorisiert. Malakir Rebirth ist einer der 30 Spells und nur alternativ ein zusätzliches getapptes Land; es ist keine 37. garantierte Landquelle. Beim Wechsel Increasing Ambition → Shred Memory wandert ein Sorcery-Slot zu Instant: V15 16 Sorceries/14 Instants. Die Zahl großer Payoffs steigt nicht.

| Manawert, Vorderseite | V14, inklusive Commander | V15, inklusive Commander |
|---:|---:|---:|
| 1 | 9 | 10 |
| 2 | 24 | 25 |
| 3 | 15 | 15 |
| 4 | 8 | 7 |
| 5 | 4 | 3 |
| 6 | 0 | 0 |
| 7 | 1 | 1 |
| 8 | 0 | 0 |
| 9 | 2 | 2 |
| 10 | 0 | 0 |
| 11 | 1 | 1 |
| Nichtländer insgesamt | 64 | 64 |
| MV-Summe | 190 | 184 |
| Ø MV ohne Länder, mit Commander | 2,969 | 2,875 |
| Ø MV ohne Länder und Commander | 2,968 | 2,87301587 |

Diese Werte wurden aus einer lokalen, manuell erfassten Kostenmatrix nachgezählt. **Blood for the Blood God! hat MV 11**, auch wenn gestorbene Kreaturen seinen Hand-Cast verbilligen; Swat/Rollick behalten MV 3/4 bei kostenlosem Cast. Magar kostet selbst **3** und jede Puppe weitere **3**, jeweils BR. V15 inklusive Commander: **184/64 = 2,875**; ohne Commander: **181/63 = 2,87301587**. Die 2,875 sind deshalb keine tatsächlichen Kosten des Spielplans. Commander + erste Aktivierung sind zusammen **6 Mana, darunter zweimal B und zweimal R**; Commander-Steuer, Entomb, Schutz und Evasion kommen hinzu.

**Konkrete Pakete ohne schon vorhandene Kostenreduktion:**

- Entomb + Magar + eine Aktivierung = **7 Mana**, darunter BBB und RR; kein Schutz/Evasion enthalten. Bei einer bereits im Friedhof liegenden Zielkarte sind es 6. Ein früher Magar-Cast alleine erfüllt den Auftrag noch nicht.
- Mit einem frisch gewirkten Silver Shroud Costume werden daraus **9 Mana insgesamt**, verteilt über mehrere Züge; erster Anschluss kostet 2, späteres Umrüsten 3. Key to the City kostet 2 Setup, dann {T}+Discard ohne weiteres Aktivierungsmana; dessen optionaler Draw beim Enttappen kostet separat 2.
- Key to the Side-Door: **1 + 2 = 3** bis erster unblockbarer Puppe, danach 2 je Tap. Thieves' Tools: **2 + 2 = 4 brutto**, ein ETB-Schatz kann davon 1 refinanzieren; die Puppe muss Stärke höchstens 3 haben. My Precious ersetzt Cloak mit denselben **3 + 2 = 5 Mana**, aber **2 Leben je Equip**, für wiederholbare Unblockbarkeit plus Hexproof ohne weitere Angriffsgebühr. Wer vorher das optionale Adventure nutzt, zahlt zusätzlich {1}{B} und opfert eine Kreatur: insgesamt 7 Mana plus Opfer und erste 2 Leben bis zum ausgerüsteten Equipment.
- Access Tunnel bindet **3 fremde Mana plus den Landtap**, also vier nutzbare Quellen, bevor Magars drei Mana gerechnet werden. Black Gate kostet **{1}{B}+Tap**, also drei Quellen, ist aber an den Spieler mit dem höchsten bzw. gleichhöchsten Leben gebunden.
- Big Score bindet zunächst **vier Mana plus Discard 1**, zieht zwei Karten und liefert erst bei Auflösung zwei Schätze. Diese bleiben als Permanents über Schritt- und Zuggrenzen verfügbar und können B oder R ergänzen; sie sind keine vier frei verfügbaren Startmana. Für Magar + Aktivierung bleiben 6 Mana einschließlich BB/RR fällig. **Nur Kandidatenvergleich, kein V15-Deckslot:** Dark Ritual kostete B für BBB (+2 netto); selbst damit wären für Cast + Aktivierung vier sonstige Mana einschließlich RR nötig.
- Heartstone würde **3 + 2n statt 3n** für n Aktivierungen kosten: Gleichstand erst bei drei Puppen, Vorteil ab vier; Magars Cast unverändert. Für den ersten Treffer ist dies eine zusätzliche Investition von zwei Mana und keine Lösung für BR.

**Warum keine weitere farblose Beschleunigung?** V14 hatte Sol Ring, Mind Stone und Torque als drei rein farblose Rocks. V15 hat Sol Ring und Mind Stone; Heart liefert eine gewählte Farbe. Die sieben Rocks bleiben Sol Ring, Arcane Signet, Rakdos Signet, Talisman, Fellwar Stone, Mind Stone und Heart. Arcane/Talisman liefern beide Farben nach Bedarf; Rakdos Signet benötigt Inputmana; Fellwar bleibt gegnerabhängig. Heart als T2-Play beschleunigt grundsätzlich wie Torque erst den nächsten vollen Zug, verliert aber ausdrücklich die mögliche Sofortnutzung im Eintrittszug. Mind Stone bleibt als ungetappter Zweimana-Rock mit späterer Draw-Option; nicht beide C-Rocks durch bedingtes Mana ersetzen.

**Ressourcen nach dem Treffer:** Waste Not produziert bei gegnerischen Land-Discards BB, nicht Rot. Birgi erzeugt je Cast R und hält Mana über Schritte/Phasen desselben Zugs; ohne Birgi verfällt ungenutztes Mana beim Schritt-/Phasenwechsel. Storm-Kiln gibt je Cast oder Spellcopy einen Schatz. Face-Breaker liefert beim Kampfschaden höchstens einen Schatz je getroffenem Spieler pro Schadensereignis, nicht je Puppe. Diese Quellen sind keine automatisch verfügbaren Starthand-Manaquellen. Big Score bleibt zusätzlich als gezielter Discard mit Draw und farbigen Schätzen erhalten; auch die übrigen gezielten Discardquellen werden bewahrt.

## Länder und tatsächliche Farbquellen: V14 und V15 gleich

**36 feste Länder, davon 31 Nichtstandardländer, 3 Swamp und 2 Mountain; sechs Fetchländer.** Die unveränderte Basis wird nicht als verbesserte Landwahrscheinlichkeit ausgegeben. Für frühes Magar-Spiel zählen verfügbare Farben und untapped Timing mehr als „36“ allein.

| Disjunkte Gruppe | Anzahl | B/R-Bedeutung und Bedingung |
|---|---:|---|
| Command Tower, Badlands, Blood Crypt, Luxury Suite, Sulfurous Springs, Haunted Ridge, Blackcleave Cliffs, Dragonskull Summit, Smoldering Marsh, Raucous Theater, City of Brass, Mana Confluence, Mount Doom | 13 | Nach Enttappen jeweils B **oder** R; ETB-/Lebenskosten je Land beachten. |
| Blightstep Pathway | 1 | Beide Farben als Ausspieloption, anschließend nur die gewählte Seite. Nicht gleichzeitig zwei Quellen. |
| Blazemire Verge | 1 | B bedingungslos, R nur mit Swamp/Mountain. Verge selbst besitzt keinen dieser Typen. |
| Graven Cairns, Reflecting Pool, Exotic Orchard | 3 | Filterinput, eigenes weiteres Land bzw. gegnerische Landfarbe nötig. Keine garantierten isolierten BR-Startquellen. |
| Bloodstained Mire, Polluted Delta, Marsh Flats, Scalding Tarn, Wooded Foothills, Prismatic Vista | 6 | Mit verfügbarem passendem Ziel B oder R zugänglich; Ziel und ETB bestimmen Tempo. |
| Urborg, The Black Gate, Takenuma, 3× Swamp | 6 | Direkt B. Urborg macht zusätzlich **alle** Länder aller Spieler zu Swamps. |
| Sokenzan, 2× Mountain | 3 | Direkt R. Sokenzan ist selbst kein Mountain. |
| Plaza of Heroes | 1 | B/R zum legendären Magar-Cast; mit Magar auf dem Feld über separaten Modus auch **unbeschränktes** B/R für seine Aktivierung. |
| Cavern of Souls, Access Tunnel | 2 | Für Magars Aktivierung zunächst nur C. Cavern-Farbmana ist auf passende Kreaturencasts beschränkt. |

Ohne die drei stark bedingten Filter-/Pool-/Orchard-Slots, Pathway, Fetches und Plaza sind das **20 direkte B- und 16 direkte R-Landoptionen nach Enttappen** (13 Duals + Verge/6 B-Länder bzw. 13 + 3 R-Länder). Pathway und sechs Fetches erhöhen die potenziellen Zugänge auf **27 B / 23 R**; mit Graven/Pool/Orchard, aktivem roten Verge-Modus und Plaza bei liegendem Magar sind **31 B / 28 R** möglich. Das sind überlappende Zugangs-Zählungen unter genannten Bedingungen, keine Anzahl gleichzeitig verfügbarer Mana und keine statistische Farbsicherheitsquote. Urborg kann B anschließend auf alle 36 Landslots ausweiten; Rot bleibt eigenständig nötig. Heart ergänzt genau eine vorher gewählte Farbe; Big Scores zwei Schätze können nach Auflösung jeweils die gerade fehlende Farbe liefern. Abgelehntes Ritual würde nur einmalig Schwarz liefern.

**Anger-Mountain-Zugang:** Sechs echte Mountain-Karten: Badlands, Blood Crypt, Smoldering Marsh, Raucous Theater und die beiden Basics. Fünf Fetches erreichen typisierte Mountain-Duals; auch Polluted Delta/Marsh Flats über deren Swamp-Typ. Vista findet Basic Mountain. Damit zwölf Landslots mit direkter Mountain- oder Suchzugangsfunktion, nicht zwölf Mountains. Mount Doom, Sokenzan und rotes Pathway sind keine Mountains; Urborg erzeugt nur Swamp. Kein Fetch findet Urborg. Die reale Chance auf einen ungetappten Mountain hängt von Hand, gezogenen Zielen und Lebenszahlung ab; keine Simulation behauptet.

**Tapland-Last:** Raucous Theater immer; Smoldering Marsh früh meist; Haunted Ridge in den ersten zwei Landslots; Cliffs spät; Summit ohne typisiertes Land; Luxury Suite im Duell; Black Gate ohne 3 Leben; Crypt ohne 2 Leben. Malakir Mire zusätzlich nur als getappte Notfalloption. Heart ist jetzt ein weiterer getappt eintretender Mana-Permanent, aber kein neues Tapland. Ein Mountain statt Smoldering Marsh/Sokenzan wäre ein konkreter späterer Tempohebel; ohne neue Farbfehlerdaten wird die bewährte Basis hier nicht parallel umgebaut.

## Schutz, Evasion und Suche im Vergleich

**Evasion bleibt quantitativ intakt:** Key to the City, Side-Door, My Precious statt Cloak, Tools, Costume, Bedlam, Traitor's Clutch, Tunnel, Black Gate sowie Untimelys situatives Blockverbot bleiben. Nur Bedlam deckt ohne wiederkehrende Zahlung die ganze Puppenarmee ab. Das globale Nichtblocken ist auch für Gegner aktiv: Bedlam erst legen, wenn Treffer, Goad, Wake oder ein belastbarer Abschluss den offenen Rückweg rechtfertigen. Disrupt Decorum gibt keine Unblockbarkeit, trifft nur die bei seiner Auflösung vorhandenen gegnerischen Kreaturen und schützt im Duell nicht verlässlich. Neue gegnerische Haste-Kreaturen sind ein besonderes Bedlam-Risiko.

**Bedlam gegen War Cadence und Embrace:** Bedlam kostet einmal 4, dann 0 je Angriff unabhängig von Körperzahl, verbietet aber dauerhaft auch unsere Blocks. Cadence kostet 3, dann X+R vor den Blocks; X=1 bedeutet schon 5 Gesamtmana und ist bei offenem Gegnermana keine Garantie. Die Tax gilt in diesem Zug für alle Blocker, nicht dauerhaft einseitig nur für Gegner. Embrace kostet 3 plus **BB je einzelner Kreatur/Angriff**; Shadow kann von Shadow geblockt werden. Cadence ist die erste defensive Austauschoption bei realen Gegenangriffsproblemen; für ein nachgewiesen engeres Ersttreffer-Manabudget ist es hier kein klarer Upgrade.

**Schutzdichte erhalten, Zielbarkeit verbessert:** Greaves, Boots, Ghostform, Rebirth, Swat, Untimely, Costume, Flail und Plaza decken unterschiedliche Fenster ab. My Precious schützt die jeweilige ausgerüstete Puppe wie Cloak vor gegnerischer Zielinteraktion; fünf Setupmana machen es weiterhin zu keinem billigen Schutz für den frühen Magar-Cast. Cavern schützt den damit bezahlten passenden Commander-Cast, nicht Aktivierung oder Copy. Für Flail müssen erst 2+2 investiert und die Ausrüstung erfolgreich angelegt sein; an Magar statt an eine 3/3-Puppe legen. Ein sofortiger zusätzlicher Einmana-Todesschutz wäre nützlich, doch kein bestehender Schutz-/Evasion-Slot wird für diese schmalere Redundanz geopfert. V15 behauptet **keine erhöhte Anzahl** an Schutzkarten.

**Hexproof statt Shroud:** Eigene Twinferno-Doppelschlag-, Traitor's-Clutch-, Malakir-Rebirth- und Equip-Ziele bleiben unter My Precious legal; [Wizards erklärt diese eigene Zielbarkeit bei Hexproof](https://magic.wizards.com/en/news/feature/magic-2012-mechanics). Cloaks Shroud sperrte auch eigene Ziele. Greaves oder Costumes temporäres Shroud sperren diese weiterhin, wenn sie zusätzlich gelten; Hexproof hebt Shroud nicht auf. Rebirth auf eine Puppe ist zwar legal, ihr Exilersatz verhindert aber weiterhin Sterben und Rückkehr. Weder Hexproof noch Shroud schützen vor nichtzielenden Wipes, Opferzwang oder nichtzielendem -X/-X; das Equipment selbst erhält kein Hexproof und kann entfernt werden. Auch das noch nicht aufgelöste Equip schützt die Zielkreatur nicht.

**Optionales Adventure:** Allure of Power ist ein Instant für **{1}{B} plus eine Kreatur opfern als zusätzliche Kosten**, danach Draw 2. Entbehrliche Zombies/Goblins sind besser als eine wertvolle Puppe, deren Opfer die echte Payload ins Exil schickt. Bei erfolgreicher Auflösung geht die Adventure-Karte ins Exil und das Equipment darf später regulär für {3} gewirkt werden; weder Equipment noch Equip werden dadurch kostenlos. Auf dem Feld lässt es sich nicht einfach als Adventure wirken. Im Friedhof bleibt My Precious ein legendäres Artefakt mit MV 3, **keine Instant-/Sorcery-Karte und damit kein legales Magar-Ziel**; die 30 Puppen-Payload-Slots bleiben 30.

**Mount Doom als ungewöhnliche Reserve:** [Kartentext](https://mtg.wtf/card/ltr/343/Mount-Doom) und [offizielle LTR-Release-Notes](https://magic.wizards.com/en/news/feature/the-lord-of-the-rings-tales-of-middle-earth-release-notes) bestätigen **{5}{B}{R}, {T}, Mount Doom und ein legendäres Artefakt opfern**, nur zu Hexerei-Zeiten. My Precious erfüllt das Artefaktopfer, Cloak nicht. Sieben Mana aus anderen Quellen plus Land und Equipment sind teuer: **Backup-Boardwipe, kein Hauptplan**. Bei Auflösung bis zu zwei Kreaturen auswählen und den Rest zerstören; die Auswahl **zielt nicht**, sodass auch Hexproof-/Shroud-Kreaturen gewählt werden dürfen. Das Auswählen gewährt keine eigene Schutzfähigkeit. Nicht ausgewählte eigene Puppen werden ebenfalls zerstört und durch ihren Ersatz exiliert; Unzerstörbarkeit kann Zerstörung verhindern. Das Equipment ist schon als Aktivierungskosten geopfert und sein Schutz endet vor Auflösung; Gegeninteraktion bleibt möglich.

**Tutorbilanz:** Demonic Tutor und Grim Tutor bleiben bedingungslos universell, Gamble universell mit zufälligem Discard, Final Parting universell auf Hand+GY. Entomb, Unmarked Grave und Vile Entomber bleiben exakte GY-Tutoren. Oriqs wiederholbare exakte Suche entfällt zugunsten DRC; Increasing Ambitions weiterer Universaltutor zugunsten der festen MV-2-Suche. Shred kann für drei Mana Demonic Tutor finden, dessen Cast weitere zwei kostet: **5 Gesamtmana** für beliebige Handsuche, also gegenüber Ambition keine Manaverbilligung dieser indirekten Universallinie. Der Gewinn liegt beim **direkten** Fund der 24 MV-2-Ziele für 3 sowie beim Interaktionsmodus. Unmarked Grave danach noch wirken und die Magar-Aktivierung separat bezahlen. Transmute ist eine aktivierte Fähigkeit mit Discard-Kosten, kein Zaubercast: kein DRC-/Birgi-Casttrigger, normale Spellcounter greifen nicht; Stifle-artige Antworten und Suchverbote schon. Eine Magar-Shred-Copy kann GY-Karten exilieren, aber nicht „kostenlos transmutiert“ werden.

**Warum Final Parting bleibt:** Es sucht Großspell direkt in GY und z. B. Ghostform/Costume auf Hand. Der anschließende Magar-Cast/Aktivierung plus Handkartennutzung bleibt teuer. Es ist ein langsamer, bewusst behaltener Übergang ins Midgame und ein hochwertiges späteres Puppenziel. Demonic Counsel ohne vier **verschiedene GY-Kartentypen** wäre kein allgemeiner Tutor; diese Liste enthält kein verlässlich suchbares Demon-Paket. Viele Karten, drei Spells oder viele Kreaturentypen erfüllen Delirium nicht. Magar entnimmt zudem Instant/Sorcery-Karten aus dem Friedhof und kann die Bedingung wieder ausschalten.

## Kandidatenvergleich: konkrete V14-Slots, vollständige Kosten und Urteil

Die folgenden **42 Alternativen** wurden gegeneinander und gegen die **vorhandene V14** bewertet; die Zeilen sind keine gleichzeitig ausführbare Einkaufsliste. Die Pfeile bedeuten **Kandidat → geprüfter V14-Austauschslot**, nicht die tatsächliche Tauschrichtung der aktiven Liste. Big Score ist verbindlich erhalten; die gegen ihn verglichenen Alternativen sind keine Freigabe für seine Entfernung. **P1** = jetzt aufnehmen; **P2** = erste gezielte Rücktestoption bei genanntem Problem; **P3** = derzeit nachrangig; **X** = passt nicht zum Auftrag. **B3/0*** bedeutet: kein zusätzlicher GC in den oben konkret benannten offiziellen Belegen, grundsätzlich zum B3-Plan passend; keine separate Live-Oracle-/GC-Zertifizierung jedes Vorschlags. Es bezeichnet keine garantierte Bracket-Zulassung einer beliebig beschleunigten Gesamtliste. Bei Kostenvergleichen werden Schutz, Magar-Cast und seine jeweilige 3-Mana-Aktivierung immer noch zusätzlich fällig.

| # | Kandidat → konkret geprüfter Austauschslot | Gesamt-Manatempo | Gewinn | Verlust / Bedingung | Bracket | Priorität und Urteil |
|---:|---|---|---|---|---|---|
| 1 | Mox Amber → Liquimetal Torque | 0 statt 2; Mana erst mit Magar/Anje/Birgi | Nach Magar kostenlose permanente B/R-Quelle | Ohne farbige legendäre Kreatur/Planeswalker kein Mana; legendäre Länder genügen nicht. Hilft dem ersten Magar-Cast normalerweise nicht | B3/0*, schneller Ressourcenschub | P2: Heart bevorzugt, weil es vor dem ersten Commander garantiert arbeitet |
| 2 | Lotus Petal → Big Score | 0 → einmal ein B/R, +1 netto; statt 4+Discard | Beide Farben ohne Körperbedingung; Aktivierungs-/Schutzfenster | Kein Draw/Discard und keine dauerhafte Quelle; nur ein zusätzliches Mana | B3/0*, Fast-Mana-Absprache | P2: nur hypothetischer Farbtempo-Vergleich; Big Score bleibt wegen Discard/Draw/Schätzen erhalten |
| 3 | **Dark Ritual → Big Score (nur Vergleich)** | B → BBB, +2 netto statt 4+Discard | Einmaliges Cast-/Aktivierungstempo; billiger Cast-Trigger | Kein Rot; verliert gezielten Abwurf von Anger/Großspell, Draw 2 und zwei farbige Schätze, auch für spätere Treffer | B3/0*, explosive Ausnahmehände beobachten | **P3: abgelehnt; Big Score bleibt verbindlich erhalten** |
| 4 | Mana Geyser → Increasing Ambition | 3RR = 5; bei N getappten Gegnerländern N R, netto N−5 | Im Viererpod sehr große Rotmenge; auch gute Copy | Fünf Startmana, kein B, fremde Tapzustände; keine Suche | B3/0*, kein Combo-Untap-Paket | P3: verbessert Ertrag statt frühen Aufbau |
| 5 | Seething Song → Big Score | 2R = 3 → RRRRR, +2 netto | Günstiger als Geyser, sofortiges Rot | Kein B, kein Discard/Draw; ein Mana später als Ritual-Schwelle | B3/0* | P2: nur hypothetischer Rottempo-Vergleich; Big Score bleibt erhalten, kein freigegebener Tausch |
| 6 | Springleaf Drum → Liquimetal Torque | 1 + ungetappte Kreatur tappen, dann ein B/R je Tap | Mit Magar kann bereits im Eintrittszug getappt werden; Einsatzverzögerung ist keine Hürde für Drums Fremdtapkosten | Vor Kreatur tot; getappte Puppe greift nicht an; Körper und Artefakt angreifbar | B3/0* | P3: die Starthand soll Magar finanzieren können |
| 7 | Heartstone → Increasing Ambition | 3 + BR je Puppe, ab vier Aktivierungen Nettovorteil | Wiederholte Aktivierungen um generisches 1 billiger | Cast nicht billiger; hilft auch gegnerischen Kreaturfähigkeiten; BR bleibt | B3/0*, symmetrischer Enabler | P3: zu spätes Amortisieren für Ersttreffer |
| 8 | Beseech the Mirror → Final Parting | 1BBB = 4 + Bargain-Opfer; Fund MV≤4 dann kostenlos wirkbar | Mit Opfermaterial direkt Enabler wirken; echte Zusatzkosten beim Copy-Cast wählbar | BBB blockiert frühe Farben; Artefakt/Enchantment/Token opfern; ohne Bargain kein gratis Fund; Final Parting nicht gratis suchbar, da MV 5 | B3/0* | P2: erst mit belastbar überschüssigem Opfermaterial; kein klarer Zwei-Zonen-Ersatz |
| 9 | Diabolic Intent → Grim Tutor | 1B = 2 + **Kreatur opfern**, danach Zielkosten | Universell, ein Mana billiger | Frühe Liste hat wenige entbehrliche Körper; Puppenopfer exiliert echte Payload; Kosten auch beim kostenlosen Copy-Cast | B3/0* | P2: mit regelmäßigem überschüssigem Zombie-/Goblin-Material besser; derzeit Grim verlässlicher |
| 10 | Demonic Counsel → Increasing Ambition | 1B = 2; allgemein nur mit 4 GY-Kartentypen | Bei aktivem Delirium sehr effizient | Sonst nur Demon, hier kein verlässliches Ziel; vier Karten sind nicht vier Typen; Aktivierungen entfernen GY-Spells | B3/0* | P3: kein bedingungsloser Entomb-Ersatz |
| 11 | **Dragon's Rage Channeler → Oriq Loremage** | R = 1, nächster Nichtkreatur-Cast triggert; statt 4 und Tap-Wartezeit | Frühe Auswahl und echter Selbstmill; auch auf Magar-Casts | Keine genaue Zielsuche; Delirium-Angriffspflicht; fragil | B3/0* | **P1: aufnehmen** |
| 12 | Mithril Coat → Conqueror's Flail | 3 Flash mit ETB-Anlegen an legendäre Kreatur; reguläres Equip 3 | Sofortiger Schutz vor Zerstörung, dauerhafte Unzerstörbarkeit an Magar | Puppen nicht legendär: kein kostenloses ETB-Anlegen dort. Kein Exil/Bounce/Opfer/-X-Schutz, kein Copy-Counter-Schutz | B3/0* | P2: bei zerstörenden Wraths; Flail sperrt andere relevante Interaktion |
| 13 | Imp's Mischief → Monument to Endurance | 1B = 2 reaktiv + Leben in Höhe des Zielspell-MV | Zusätzliche Umlenkung von Einzielzaubern, auch passenden Countern | Keine Fähigkeiten oder nichtzielenden Sweeper; verliert Discard-Engine. Swat/Untimely können geeignete Counter ebenfalls umlenken | B3/0* | P2: bei belegtem Target-/Counter-Übergewicht |
| 14 | Undying Malice → Monument to Endurance | B = 1, Mana offen halten | Magar-Rückkehr bei echtem Tod, auch Opfer/0 Widerstand | Kein direktes Exil/Bounce; Rückkehr getappt, fortdauerndes -X/-X kann erneut töten; kein dauerhafter Value | B3/0* | P2: erster zusätzlicher Einmana-Todesschutz, kein blindes Verdoppeln |
| 15 | Feign Death → Kaya's Ghostform | B = 1 reaktiv statt Aura vorab | Flexibler bis Zugende, ähnliches Todesschutzprofil wie Malice | Ghostform deckt auch direktes Exil; Puppen-Exilersatz verhindert Tod beider Instant-Lösungen | B3/0* | P2: im Exil-Meta kein Upgrade, deshalb Ghostform halten |
| 16 | War Cadence → Bedlam | 2R = 3 + XR je Angriffsfenster; mit X=1 insgesamt 5 | Selbst Blocken in späteren Zügen wieder möglich; dosierbar | Offenes Gegnermana kann Tax zahlen; laufende Konkurrenz zu BR-Aktivierungen; im aktiven Zug global | B3/0* | P2: erster Bedlam-Revert bei Gegenangriffsproblemen; heute behalten |
| 17 | Trailblazer's Boots → Whispersilk Cloak | 2 + Equip 2 = 4 statt 5 | Ein Mana früher, keine Shroud-Selbstsperre, kein Stärkebonus | Benötigt beim gewählten Verteidiger Nonbasic; kein Schutz; keine beobachteten Meta-Daten | B3/0* | P2: gegen sicher passende Manabasen; nicht pauschal zuverlässiger |
| 18 | Dauthi Embrace → Bedlam | 2B = 3 + **BB pro Körper**; erster 5, zweiter insgesamt 7 | Fast-Unblockbarkeit ohne dauerndes Nichtblocken | Shadow kann Shadow blocken; zwei B je Puppe statt Mehrkörper-Flatrate | B3/0* | P3: schlechtere Farbkonkurrenz als Cadence |
| 19 | Dauthi Trapper → Whispersilk Cloak | 2B = 3 + Tap; erster Effekt meist erst nächste eigene Runde | Danach kein Aktivierungsmana, jedes Ziel möglich | 1/1 stirbt vor erster Nutzung; Anger hilft nur mit GY+Mountain; kein Schutz | B3/0* | P3: reproduziert Oriqs Tap-Verzögerungsproblem |
| 20 | Filth + vorhandenes Urborg → Bedlam | Filth 3B = 4 **oder** Tutor/Discard in GY; Urborg zusätzlich nötig, falls kein gegnerischer Swamp | Alle eigenen Kreaturen Swampwalk ohne laufende Kosten | Urborg nicht durch Fetches suchbar; zwei GY-Haste/Evasion-Incarnations anfällig gegen denselben Hass; kein substanziell neuer Zugang zu Urborg | B3/0* | P3: bleibt draußen; keine neue Begründung für Rückkehr |
| 21 | Lizard Blades → Twinferno (nur Vergleich) | 1R + Reconfigure 2 = 4 bis erste Puppe | Doppelschlag wiederholbar, kein Powerboost | Erst doppelte Setupkosten, Sorcery-Reconfigure, kein Copy-Modus | B3/0* | X als Tausch: Twinferno verbindlich; zusätzlich statt Monument derzeit nachrangig |
| 22 | Reforge the Soul → Increasing Ambition | 3RR = 5, Miracle 1R nur bei erstem Draw des Zuges | Vollständiges weiteres Draw-7-Wheel | Topdeck-/Timingbedingung macht Miracle nicht planbar; Gegner refill; kein frühes Tutor-/Mana-Setup | B3/0* | P3: bestehender Wheel-Kern genügt als Bauannahme; keine Winrate behauptet |
| 23 | Kederekt Parasite → Monument to Endurance | B = 1; rotes Permanent nötig | Gegnerisches Draw beim Wheel in Schaden verwandeln; kann Ascension laden | Fragile 1/1; Puppen sind farblos und erfüllen Rot nicht; macht ersten Magar-Treffer nicht wahrscheinlicher | B3/0* | P3: zusätzliches Payoff statt Enabler |
| 24 | Syphon Mind → Big Score | 3B = 4; bis 3 Karten Draw bei 3 tatsächlichen Discards | Asymmetrische Kartenbilanz, Copy ohne Discard-Zusatzkosten | Ohne gegnerische Handkarten weniger Draw; kein eigener Discard, keine Schätze | B3/0* | P3: besserer Value in manchen Pods, kein schnellerer Setupslot |
| 25 | Delirium Skeins → Increasing Ambition | 2B = 3; alle Discard 3, kein Draw | Billiger Massen-Discard und eigene Payload-Ablage | Eigene Schutzhand fällt; leere Hände entwerten Folgehits; wiederholte Handlähmung kann Spielabsprache sprengen | B3/0*, Intent kritisch | P3: Inquiry/Wheels liefern neue Karten und bleiben |
| 26 | Grenzo, Havoc Raiser → Monument to Endurance | RR = 2; Nutzen erst nach Spielerhit | Zusätzlicher Goad oder fremde Impulskarten | RR früh, keinerlei Schutz/GY-Setup; Disrupt Decorum ersetzt er nicht | B3/0* | P3: belohnt den bereits funktionierenden Plan |
| 27 | Brotherhood Regalia → Whispersilk Cloak | 2 + **Equip 3 auf Puppe = 5**; nur auf Magar Equip 1 | Ward 2, eigene Twinferno-/Evasionziele bleiben erlaubt | Puppen sind nicht legendär; kein 1-Mana-Equip-Rabatt. Ward zahlbar statt Shroud, kein früherer Puppenhit | B3/0* | P2: beste bekannte Regalia-Rolle ist Magar, aber der Slot soll Puppen absichern |
| 28 | **Coldsteel Heart → Liquimetal Torque** | 2, getappt; ab Folgezug ein gewähltes B/R | Unabhängiger Farb-Rock ohne Kreaturenbedingung | Kein sofortiger Tap, kein späterer Farbwechsel, kein Torque-Utility | B3/0* | **P1: aufnehmen**, für T2-Vorbereitung besser passend |
| 29 | **Shred Memory → Increasing Ambition** | MV 2; Transmute **3+eigener Abwurf**, statt 5 | 24 direkte MV-2-Funde und präziser GY-Hass als anderer Modus | BB; keine allgemeine Handsuche für 3, kein Transmute als kostenlose Spellcopy | B3/0* | **P1: aufnehmen**, engere, frühere Funktion |
| 30 | Blood Celebrant → Monument to Endurance | B = 1; je B + 1 Leben → gewählte Farbe | Wandelt Waste-Not-B in R; ohne Tap auch sofort | **Filter, kein Ramp**; zusätzlicher fragiler Körper; vor Waste Not oft überflüssig | B3/0* | P2: ungewöhnlicher echter Hebel für nachgewiesenen Schwarzüberhang |
| 31 | Overeager Apprentice → Oriq Loremage | 2B = 3; Discard 1 + sich opfern → BBB | Aktivierung ohne Tap, gezielter Discard plus Manarückfluss | Insgesamt kein Nettomana über den eigenen 3-Mana-Cast; eine weitere Karte nötig, Körper weg | B3/0* | P3: originell, aber DRC wirkt früh und dauerhaft |
| 32 | Pentad Prism → Liquimetal Torque | 2; mit zwei ausgegebenen Farben 2 Ladungen, je eine für ein B/R | Sofortige flexible Farben, auch zweimal im selben Zug | Ohne beide Farben weniger Sunburst; nach 2 Mana leer, kein dauerhafter Rock | B3/0*, Burst-Ramp | P2: bei Bedarf an einmaligem Doppelzug, Heart stabiler |
| 33 | Stitcher's Supplier → Oriq Loremage | B = 1; Mill 3 sofort und bei Tod nochmals 3 | Sehr früher GY-Aufbau, billiger Opferkörper | Keine Auswahl, kann Schutz/Enchantment verlieren; Tod nicht frei herstellbar | B3/0* | P2: hinter DRC, weil Surveil wichtige Hand-Topdecks bewahren kann |
| 34 | Profane Tutor → Increasing Ambition | Suspend 2 für 1B; Auflösung erst nach zwei eigenen Upkeeps | Universell, spätere Auflösung kostet kein weiteres Mana | Jetzt fehlendes Land/Entomb/Schutz nicht sofort verfügbar; sichtbarer Countdown | B3/0* | P3: billiger MV-Eindruck verschleiert zeitlichen Preis |
| 35 | Buried Alive → Oriq Loremage | 2B = 3; bis 3 **Kreaturenkarten** in GY | Anger gezielt plus Reanimationsvorrat | Keine Instant/Sorcery direkt suchbar; Kreaturen im GY brauchen weitere teure Reanimation | B3/0* | P3: verfehlt den eigentlichen Payload-Engpass |
| 36 | Defense Grid → Conqueror's Flail | 2 statt 2+Equip 2 | Gegnersprüche außerhalb eigener Züge kosten 3 mehr | Kein vollständiges Verbot; verteuert auch unsere Antworten in fremden Zügen; keine Fähigkeitssperre | B3/0* | P2: eigenes Angriffsfenster günstiger absichern, aber Endstep-Spielplan leidet |
| 37 | **My Precious // Allure of Power → Whispersilk Cloak** | {3} + Equip {2} **und 2 Leben je Aktivierung** = gleiche 5 Mana; optional Adventure {1}{B} + Kreaturopfer separat | Unblockbar + Hexproof erlaubt eigene Twinferno-/Clutch-/Equip-Ziele; legendäres Artefakt ermöglicht Mount-Doom-Backup; Adventure Draw 2 | Leben bei jedem Equip/Umrüsten; kein Manatempogewinn. Adventure braucht entbehrliche Kreatur; Puppenopfer exiliert Payload. Im GY Artefakt MV 3, **kein Magar-Ziel** | B3/0* nach offizieller Belegliste; Karte und Regeln gezielt verifiziert | **P1: aufnehmen**; gleicher Schutz gegen gegnerische Ziele bei besserer eigener Zielbarkeit, Lebenskosten bewusst akzeptiert |
| 38 | Prowler's Helm → Whispersilk Cloak | 2 + Equip 2 = 4 | Fast immer Evasion, solange keine Walls | Kein Shroud; bekannte Viermana-Investition, kein substanziell neuer Grund seit früherem Aussortieren | B3/0* | P3: bleibt draußen |
| 39 | Doom Whisperer → Oriq Loremage | 3BB = 5; Surveil 2 je 2 Leben, ohne Tap | Sofort wiederholte GY-Auswahl | Teurer Körper; Leben und kein garantierter Fund; kein neuer Vorteil zum frühen Setup | B3/0* | P3: DRC spart weitere vier Mana; keine Rückkehr |
| 40 | Sorin's Vengeance → Blood for the Blood God! | 4BBB = 7; Copy kostenlos, nur ein Ziel | 10 Schaden + 10 eigenes Leben | Statt 8 an **jedem** Gegner und Draw 8 nur ein Spieler; neues Topend löst keinen Enabler-Engpass | B3/0* | P3: bleibt draußen |
| 41 | Mirkwood Bats → Monument to Endurance | 3B = 4 statt 3 | Drain bei Token-Erzeugung/-Opfern | Zusätzlicher Payoff-Körper, kein Mana/GY/Evasion/Schutz | B3/0* | X: ausdrücklich weiter ausgeschlossen |
| 42 | Mindcrank → Monument to Endurance | 2; mit aktiver Ascension Kreislauf | Würde aus Lebensverlust+Mill eine automatische Siegschleife machen | Verletzt die ausdrückliche Begrenzung früher Zweikarten-Infinite-Loops | **Nicht für diesen B3-Auftrag** | X: nicht aufnehmen |

**Neue ungewöhnliche Optionen sind keine erfundenen Slots:** [Blood Celebrant](https://mtg.wtf/card/lgn/61/Blood-Celebrant) ist ein echter Manafilter; Overeager Apprentice verbindet Abwurf und Einmalmana; Shred nutzt Transmute statt eines weiteren Fünfmana-Tutors. **My Precious ist nach der oben dokumentierten direkten Karten-/Regelprüfung eine der genau vier P1-Aufnahmen**, weiterhin innerhalb derselben 42 Kandidaten. Entscheidend ist Hexproof ohne eigene Zielsperre; Adventure und Mount Doom sind Zusatznutzen. Gleiche fünf permanente Setupmana plus Lebenskosten sind kein gesparter Ersttreffer-Zug.

## Praktische Sequenzen: Kosten offenlegen statt Goldfisch-Winrate

Die folgenden Linien sind **konkrete Beispielhände ohne gegnerische Interaktion**, keine behaupteten Durchschnittsabläufe. Jede benötigt die genannten Karten, passende ungetappte Länder, zulässige Ziele und keine störenden Effekte. Mulligan auf Länder/Farben, frühen Enabler und Schutz; mehrere Neunmana-Spells ohne Abwurf sind kein guter Keep. Kein Mulligan-Simulator und keine Multiplayer-Partie wurden durchgeführt.

**Solide Endstep-Linie ohne Anger:** T1 Badlands, Entomb auf Incendiary Command (B). T2 Swamp, Coldsteel Heart für 2, Rot wählen; es bleibt getappt. T3 Mountain: drei Länder plus Heart = vier Mana. Magar für {1}{B}{R} und Ghostform für B, mit passend verteilter Zahlung. T4 viertes ungetapptes Land: Key to the City für 2 legen, drei Quellen für gegnerischen Endstep offen halten. Erst im letzten gegnerischen Endsegment Magar für 1BR aktivieren. T5 ist die Puppe seit Beginn unseres Zuges da und braucht keine Eile. Key tappen, überschüssige Karte abwerfen, vor Blocks unblockbar machen, treffen, Command-Copy wirken. Es blieb bei drei verfügbaren Mana vor der Puppe; ohne zusätzliches freies Schutzmittel ist die Aktivierung verwundbar. Der optionale Key-Draw wird nicht kostenlos dazugerechnet.

**Big Score aus der Hand: gezielter Großspell-Abwurf, Fixing und geschützter Treffer bis T5.** T1 Badlands, Entomb für B auf Anger. T2 Swamp, beide Länder für Coldsteel Heart ({2}), Rot wählen; Heart kommt getappt. T3 Mountain: vier Quellen. Magar ({1}{B}{R}) mit Heart für generisch, Badlands für B, Mountain für R; Swamp bezahlt Ghostform ({B}) auf Magar. T4 Command Tower: fünf permanente Quellen. Big Score ({3}{R}) mit den drei ersten Ländern plus Heart bezahlen, In Garruk's Wake als zusätzliche Kosten abwerfen, zwei Karten ziehen und zwei Schätze erzeugen. Tower bleibt ungetappt. Im letzten gegnerischen Endsegment Tower für generisch und je einen Schatz für B/R opfern: Magar-Aktivierung auf Wake ({1}{B}{R}), danach keine Schätze übrig. T5 fünftes ungetapptes Land, z. B. Sulfurous Springs: sechs Quellen. My Precious für {3} legen, für {2} **plus 2 Leben** an die Wake-Puppe anlegen; fünf Mana verbraucht, eine Quelle bleibt. Vor Blocks angreifen, unblockbarer Treffer und Wake-Copy ohne Manakosten. Anger + Mountain wäre ebenfalls aktiv, die Endstep-Puppe braucht aber keine Eile. Ghostform/Hexproof decken nur ihre beschriebenen Schutzarten ab; Interaktion kann die Linie unterbrechen.

**Big Score als wiederholbare Puppe: Anger-Linie mit bezahltem Discard, T1–T5.** T1 Mountain, Faithless Looting ({R}): zwei ziehen, Anger und Big Score gezielt abwerfen. T2 Swamp, Arcane Signet ({2}). T3 Badlands: vier Quellen. Magar ({1}{B}{R}) mit Signet für generisch, Badlands für B und Mountain für R; Swamp für Ghostform ({B}) auf Magar. T4 Command Tower: fünf Quellen. Magar mit Swamp für B, Mountain für R und Signet für generisch aktivieren, Big Score als Puppe holen. Badlands und Tower bezahlen Silver Shroud Costume ({2}), dessen ETB sie an die Puppe anlegt. Dank Anger im GY + eigenem Mountain kann sie sofort angreifen; Costumes ETB gibt Shroud bis Zugende; solange ausgerüstet kann die Puppe nicht geblockt werden. Beim Treffer die Big-Score-Copy ohne Manakosten wirken, **Wake aus der Hand als zusätzliche Kosten abwerfen**, dann zwei Karten ziehen und zwei Schätze erhalten. Alle fünf permanenten Quellen sind getappt; zwei Schätze allein bezahlen keine weitere 1BR-Aktivierung. T5 fünftes ungetapptes Land, z. B. Sulfurous Springs: sechs permanente Quellen plus die zwei aufbewahrten Schätze. Drei permanente Mana einschließlich B/R für Wake-Puppe, die anderen drei für Costumes reguläres Equip ({3}) an diese neue Puppe; das alte Shroud endete T4, reguläres Umrüsten gibt kein neues Shroud. Anger + Mountain ermöglichen sofortigen unblockbaren Wake-Treffer, die zwei Schätze bleiben als Reserve. Die Big-Score-Puppe bleibt für spätere Treffer; jede weitere Copy benötigt wieder eine Abwurfkarte und ein neues Trefferfenster. Kein automatischer Extraangriff und kein garantierter Sieg.

**DRC konkret:** T1 DRC, T2 einen Nichtkreatur-Rock wirken: vor dessen Auflösung Surveil 1, bei geeignetem Topdeck Anger/Großspell in GY. Ein späteres Faithless Looting löst erneut Surveil vor seinem Draw aus. Ein Commander-Cast ist ein Kreatur-Cast und triggert DRC nicht; eine durch Magar gewirkte Sorcery-Copy schon. Keine Anzahl dieser Surveils garantiert Entomb-Präzision. Das ist der zentrale Verlust gegenüber Oriq.

**Transmute konkret:** Mit BB und einem weiteren Mana Shred aus der Hand abwerfen und Key to the City finden. Key zusätzlich für 2 legen, anschließend Tap+Discard für den Angriff; insgesamt **5 Mana vor dem ersten Key-Effekt**, verteilt über Züge. Unmarked Grave statt Key kostet ebenso nochmals 2 und legt erst dann einen nichtlegendären Großspell/Anger ab. Demonic Tutor kostet nach Transmute nochmals 2 und sucht erst dann beliebig; nicht als Drei-Mana-Universaltutor zählen.

**Mehrfachtreffer:** Eine unblockbare Puppe vor dem ersten Schadensschritt mit Twinferno Doppelschlag geben: erster Spielerhit → erste Copy, danach normaler Spielerhit → zweite Copy, sofern die Puppe und der Gegner noch da sind und Schaden möglich bleibt. Alternativ Twinfernos Copy-Modus **vor** dem Treffer aktivieren und keinen anderen Instant/Sorcery dazwischen wirken. Die Magar-Copy ist dann der nächste gewirkte Spell; Twinfernos zusätzliche Stack-Copy wird nicht selbst gewirkt. Pro Treffer hat eine Puppe nur einen Magar-Trigger, unabhängig davon, ob sie 3 oder 6 Schaden macht.

**Neue Ressourcen noch im Kampf nutzen:** Nach Wheel-Copy Waste-Not-BB zusammen mit freien roten Quellen/Schätzen in weitere Magar-Aktivierungen investieren, bevor das Mana verfällt (Birgi-Ausnahme beachten). Neue Puppen können nicht nachträglich zu Angreifern dieses bereits begonnenen Kampfs erklärt werden, auch nicht mit Anger oder zwischen Erst- und Normalschaden. Im nächsten Angriff/Runde liefern sie Mehrkörpertreffer. Das begrenzt mögliche Schatz-/Wheel-Ketten auf natürliche Weise; es gibt keinen automatischen zusätzlichen Kampf.

**Wheel-Payoff ist endlich und nicht garantiert tödlich:** Bei drei Gegnern mit je drei tatsächlichen Inquiry-Discards entstehen neun Caress-Trigger (18 Lebensverlust verteilt). Ist Ascension bereits mit drei Marken aktiv und kommen alle neun Karten in gegnerischen Friedhöfen an, kommen weitere 18 Lebensverlust und 18 eigener Lebensgewinn hinzu: insgesamt 12 Lebensverlust je Gegner. Waste Not liefert zusätzlich je Kartentyp BB, einen Zombie oder einen Draw, nicht pauschal neun Draws. Caress gibt selbst kein Leben. Ascension erhält höchstens eine Quest-Marke je Endsegment, wenn ein einzelner Gegner in diesem Zug mindestens zwei Leben verlor. Goad-Kämpfe in verschiedenen gegnerischen Zügen können mehrere Endsegmente erfüllen. Friedhofs-Exilersatz verhindert Ascensions betreffenden GY-Trigger, aber nicht automatisch den Discard-Trigger von Caress/Waste Not.

## Removal, Friedhofshass und Wiederaufbau

| Reale Situation | Verfügbare Linie / Regel | Was nicht funktioniert |
|---|---|---|
| Swords-/Bounce-Effekt auf Magar vor seinem Setup | Swat/Untimely auf passende legale Ziele; Boots/Greaves vorbeugend; Ghostform kann direkten Exilfall auffangen | Rebirth/Malice/Feign schützen nur bei tatsächlichem Tod; Ghostform hilft nicht gegen Bounce |
| Magar wird nach Aktivierung entfernt | Fähigkeit bleibt unabhängig von Magar auf dem Stapel; legales GY-Ziel wird noch Puppe. Vorhandene Puppen behalten ihre eigenen Trigger | Magar-Removal neutralisiert nicht automatisch bereits aktivierte Fähigkeiten oder Puppen-Casts |
| Soul-Guide Lantern/Bog/Einzel-Exil bedroht GY | Falls Magar aktivierbar und 1BR offen: wichtiges Ziel als Antwort in Puppe umsetzen. Gegen Einzelziel-Exil kann das dessen Ziel entziehen | Ohne offenes BR oder vor Magar keine Rettung. Ein frisch getappter Heart hilft in diesem Zug nicht |
| Gegner exiliert Ziel als Antwort auf Magar | Andere Ziele später aufbauen, Removal austimen; gegen passende **zielende** Fähigkeit ggf. Umlenkung | Die nun ziellose Magar-Fähigkeit schafft keine Puppe; gezahltes Mana bleibt weg |
| Rest in Peace / Leyline of the Void | Withering Torment oder Chaos Warp vor erneutem GY-Aufbau; alternativ aus der Hand Wheels/Value spielen | Noch vorhandene Puppen verschwinden dadurch nicht automatisch, aber neue Karten gelangen nicht in GY. Anger-Haste entfällt bei GY-Exil |
| Grafdigger's Cage | Rakdos Charm/Untimely/Chaos Warp räumen es für Rise/Breach und sonstige relevante Linien | **Cage stoppt Magars Aktivierung auf Instant/Sorcery nicht:** Im GY sind dies keine Kreaturenkarten. Kein Cast aus dem GY beim bloßen Ins-Spiel-Legen; Increasing-Bonus bleibt davon unabhängig ungeklärt |
| Ein Rule-of-Law-/Eidolon-Effekt | Erst begrenzenden Permanent beseitigen; schon gewirkte Spells mitzählen | Kostenlose Magar-Copys werden gewirkt und unterliegen Cast-Limits. Shred-Transmute ist selbst kein Cast |
| Drannith Magistrate oder Dauthi Voidwalker beim Gegner | Rollick, Torment, Warp bzw. passende Antworten vor dem ersten Copy-/GY-Setup | Magistrate verhindert Casts aus Nicht-Hand-Zonen; Voidwalker ersetzt unseren GY-Zugang. Nicht mit bloß mehr Selbstmill lösen |
| Destroy-Wrath | Magar über Rebirth oder Plaza retten, wenn passend; Flail schützt nur vor Spells im eigenen Zug | Gewöhnliche Puppen gehen durch ihren Ersatz direkt ins Exil statt zu sterben. Rebirth/Malice/Feign holen sie nicht zurück |
| Exil-Wrath/-X/-X/Opfer | Je nach Profil Magar-Ghostform oder echter Todesschutz; bei -X/-X Wiederholung nach Rückkehr beachten; Handressourcen bewahren | Hexproof/Shroud verhindern nichtzielende Effekte nicht. Unzerstörbarkeit hilft weder gegen Exil noch Opfer oder Widerstand 0 |
| Gegnerischer Graveyard-Komboansatz | Shred für 1B bis zu vier gezielte Karten aus **einem** GY exilieren oder Charm ganzen gegnerischen GY | Transmute und Exilmodus sind unterschiedliche Nutzungen derselben Karte; nicht gleichzeitig beide Effekte erhalten |
| Gegnerischer Spellcounter | Flail bereits an Magar, Cavern beim passenden Commander-Cast; passende Umlenkung prüfen | Cavern schützt weder Aktivierung noch Copy. Shroud schützt keinen Spell auf dem Stapel. Flail stoppt keine Fähigkeiten |

**Ghostform und Command Zone:** Magar darf bei Tod/Exil zunächst dort ankommen; danach besteht gemäß Commander-Regeln die zustandsbasierte Option zur Kommandozone. Soll Ghostform/Rebirth ihn zurückbringen, muss er in der passenden Zone bleiben. Bei Wahl der Kommandozone findet der Rückkehrtrigger ihn dort nicht wieder. Beim Bounce kann stattdessen die Kommandozonen-Regel greifen, Ghostform wird aber nicht durch bloßes Auf-die-Hand-Gehen ausgelöst. Der [offizielle Ghostform-Text und seine Zonenklärung](https://magic.wizards.com/en/news/feature/war-spark-release-notes-2019-04-19) sind gelesen; keine veraltete Annahme eines generellen Tod-Ersatzeffekts zur Kommandozone verwenden.

**Puppen sind Karten, keine Tokens:** farblose, namenlose, nichtlegendäre 3/3 ohne Kreaturentyp, MV 0, mit den zwei von Magar gegebenen Fähigkeiten. Man darf sie nicht als Minotaurs, Demons oder Legendarys behandeln. Bei Verlassen des Felds ersetzt Exil das andere Ziel; das umfasst Bounce, Opfer und Zerstörung. Bloßes Verursachen von Kampfschaden exiliert sie nicht. Eine Reflection-Kopie einer Puppe kennt den notierten Kartennamen nicht und erzeugt deshalb keine funktionierende Payload-Copy. Kopierbare Eigenschaften und die separat notierte Information unterscheiden.

**Stärkeabhängige Evasion:** Tools und Tunnel sind nicht pauschal mit sämtlichen Buffs kombinierbar. Flail kann eine Puppe über Stärke 3 heben; Traitor's Clutch gibt +1/+0 und damit 4 Stärke. Tunnel prüft die Zielbedingung bei Aktivierung und Auflösung. Erst nach erfolgreichem Tunnel-Effekt darf die Stärke steigen, ohne dessen schon erzeugtes Blockverbot zu verlieren. Tools gilt dagegen als dauernde Bedingung; vor Blocks auf Stärke achten. Flail darum bevorzugt an Magar, Twinferno ändert die Stärke nicht.

**Kostenlose Copys:** Sie werden tatsächlich gewirkt, auch als Sorcery im Kampfschadensschritt, und sind counterbar. Zusätzliche Opfer-/Discardkosten bleiben zu bezahlen: Demand Answers und Big Score im aktiven Deck sowie Intent/Bargain als Kandidaten behalten ihre Zusatzkosten. Alternative Kosten wie Flashback/Overload sind nicht zusätzlich zum kostenlosen Wirken wählbar; echte Kostenerhöhungen bleiben anwendbar. Das entfernt nicht die Original-Puppe. Increasing Ambitions „cast from graveyard“-Bonus wird weiterhin **nicht garantiert**; seine Streichung ist unabhängig von einer noch offenen Herkunftsfrage sinnvoll.

**Anger/Rise und defensive Grenzen:** Rise holt Anger aus unserem GY aufs Feld, womit seine globale Haste endet. Eine bereits legal angreifende Doppelschlag-Puppe wird durch den Verlust von Haste **nicht** aus dem Kampf entfernt und kann weiter normalen Kampfschaden zufügen. Betroffen sind neu reanimierte oder erst für einen späteren Angriff vorgesehene Kreaturen; für deren Angriff im selben Zug ggf. Bitter Reunion verwenden. Rise-reanimierte Kreaturen dürfen ohne andere Haste nicht sofort angreifen. Endstep-Puppen sind im nächsten eigenen Zug auch ohne Anger einsatzbereit. Wake räumt Blocker erst **nach** dem ersten Treffer, kann Goad-Ziele und mögliche Blocks entfernen, beseitigt keine unzerstörbaren Kreaturen und schützt Magar nicht gegen den nächsten gezielten Spell.

## Bracket-/Combo-Selbstreview und praktische Rücktestkriterien

Keine Extrazugkarte, kein zusätzliches Kampfphasen-/Untap-Schleifenpaket, keine globale Landzerstörung. **Incendiary Commands einzelner Nonbasic-Landmodus bleibt situative Antwort auf ein problematisches Land, nicht wiederholter Landverweigerungsplan.** Das wiederholte Ausschalten derselben Manabasis wäre trotz fehlender Armageddon-Karte mit diesem Auftrag unvereinbar.

Bloodchief Ascension ohne Mindcrank hat hier keinen automatischen Mill-Lebensverlust-Rückkopplungspartner. Big Score/Birgi/Storm-Kiln/Waste Not erzeugen Ressourcen nur bei neuen endlichen Cast-/Discard-/Copy-Ereignissen. Keine Karte enttappt Magar für eine Schleife (Magar tappt ohnehin nicht); der limitierende Schritt ist ein neuer erfolgreicher Spieler-Kampfschaden. Neue Puppen im Kampf greifen nicht nachträglich an, Twinferno gibt höchstens zwei Schadensschritte. Reflection-Kopien liefern keine notierten Puppen-Copys. Der manuelle Synergie-Review hat **keine frühe Zweikarten-Infinite-Linie in den 100 eigenen Karten identifiziert**; kein formaler Combo-Solver wurde ausgeführt. Fremde durch Breach/Rise übernommene Kreaturen können unvorhersehbare Kombinationen ermöglichen und sind kein eingebauter garantierter Deckpfad.

Für die nächsten echten Partien erfassen: Zeitpunkt des ersten geschützten **Spielerhits**, offenes B/R im Aktivierungsfenster, verpasste Landdrops, tote Großspells ohne Discard, DRC-Surveils gegenüber fehlender exakter Suche, benötigte Schutzart und Bedlam-Gegenangriffe. Keine Zahlen vorwegnehmen. Big Score bleibt verbindlich: bei zu wenig Discard zunächst die Nutzung der vorhandenen Loot-/Abwurfquellen prüfen; bei ständig fehlender exakter GY-Karte **DRC ↔ Oriq**. Bei vielen Verlusten an sofortigem Rock-Mana **Heart ↔ Torque**, bei nur drei Mana für universellen Fund eben **nicht** Shred schönrechnen. Bei tödlicher Bedlam-Symmetrie zuerst **War Cadence ↔ Bedlam**. Bei kritischem Lebensverbrauch durch wiederholtes Equip **My Precious ↔ Whispersilk Cloak** prüfen und dabei gewonnene eigene Zielbarkeit gegen verlorene Lebenspunkte abwägen. Erst bei belegter Sicherheit im Mana- und Ersttrefferplan weitere Payoffs wie Parasite/Grenzo diskutieren. Manuelle Untersuchung und Beispieldurchrechnung begründen den erwarteten Mehrwert; reale Winrates, Turn-X-Häufigkeiten und Spieltests sind offen.

## Neue 100-Einträge-Slotmatrix für V15

**U = Unverzichtbarkeit 1–5 im vorgegebenen Plan**, keine absolute Kartenstärke. 5 markiert Kern/Verbindlichkeit oder entscheidende Infrastruktur; 3 einen plausiblen späteren Prüfslot. Jede der drei Swamp- und zwei Mountain-Kopien hat eine eigene Zeile. Kosten nennen den regulären Cast und wichtige aktivierte/alternative Kosten, nicht einen angeblich kostenlosen Gesamt-Spielplan. MV nach Vorderseite; die Matrix ist manuell erfasst und strukturell mit der aktiven Liste abgeglichen.

| # | Kartenname | MV; Wirk-/Aktivierungskosten | Aufgabe | Synergie | U (1–5) | Schwäche | Bester Ersatz / Urteil |
|---:|---|---|---|---|---:|---|---|
| 1 | Magar of the Magic Strings | 3; {1}{B}{R}; Fähigkeit {1}{B}{R} | Commander, Puppen erzeugen | Instant-Speed, ohne Tap; jeder Spielerhit wirkt Copy | 5 | Commander-Steuer, Friedhofs- und Zielhass | Kein Ersatz: bestimmt den gesamten Plan |
| 2 | Anger | 4; {3}{R}; statisch im GY + Mountain | Globale Eile | Eigener Zug: neue Puppen sofort angreifen | 5 | GY-Exil; Rise holt Anger aus dem GY | Kein klar besserer: verbindlich; Reunion nur temporär |
| 3 | Anje Falkenrath | 3; {1}{B}{R}; {T}, Discard 1 | Wiederholbares Looting | Haste; Anger/Großspell gezielt abwerfen | 4 | Körper fragil; keine verlässliche Madness-Enttappung | Cathartic Reunion: billiger, aber nur einmal und zwei Pflichtdiscards |
| 4 | Vile Entomber | 4; {2}{B}{B}; ETB | Exakter Friedhofstutor | Entomb-Effekt ohne Tap-Wartezeit; Reflection-Ziel | 4 | Vier Mana, Doppel-B | Oriq Loremage: wiederholbar, aber erst nach Tap-Wartezeit |
| 5 | Storm-Kiln Artist | 4; {3}{R}; Magecraft | Schätze bei Cast/Copy | Magar-Casts und Twinferno-Kopien liefern Farben | 4 | Vier Mana vor Ertrag; removal-anfällig | Mana Geyser: sofortiges Rot, aber kein dauerhaftes Farbfixing |
| 6 | Professional Face-Breaker | 3; {2}{R}; Schatz opfern | Kampfmana, Impulskarten | Je getroffenem Spieler ein Schatz; mehrere Puppen | 4 | Erster Treffer nötig; nur je Spieler, nicht je Kreatur | Grenzo, Havoc Raiser: Goad/Value, aber kein frühes Mana |
| 7 | Birgi, God of Storytelling | 3; {2}{R}; Rückseite {4}{R}, Discard | Cast-Mana oder Harnfel-Auswahl | Jede gewirkte Magar-Copy gibt R; im Zug bleibt Mana | 4 | Kein B; fünf Mana für Rückseite | Blood Celebrant: B zu R, aber erzeugt kein Nettomana |
| 8 | Dragon's Rage Channeler | 1; {R}; Cast-Trigger | Frühes Surveil | Nichtkreatur-Casts einschließlich Magar-Copys füllen GY | 4 | Keine gezielte Suche; Delirium zwingt Angriff | Oriq Loremage: präziser, aber drei Mana teurer und Tap-Verzögerung |
| 9 | Sol Ring | 1; {1}; {T}: {C}{C} | Generische Beschleunigung | Bezahlt Equip und generische Magar-Kosten | 5 | Kein B/R; allein kein T2-Magar | Kein klar besserer im GC-Budget und Commander-Regeln |
| 10 | Arcane Signet | 2; {2}; {T}: B oder R | Unbedingtes Fixing | Beide Magar-Farben frei nutzbar | 5 | Artefaktremoval | Kein klar besserer permanenter Zweimana-Fixer |
| 11 | Rakdos Signet | 2; {2}; {1}, {T}: BR | Fixing und +1 Netto-Mana | Wandelt Sol-Ring-Mana in BR | 5 | Braucht Inputmana; kein Mana ohne Startquelle | Coldsteel Heart wäre einfarbig; bereits zusätzlich enthalten |
| 12 | Talisman of Indulgence | 2; {2}; {T}: C oder B/R gegen 1 Leben | Sofortiges Farbmana | BR ohne Aktivierungsinput | 5 | Lebensverlust; Artefakthass | Kein klar besserer ungetappter Zweimana-Rock |
| 13 | Fellwar Stone | 2; {2}; {T}: gegnerische Landfarbe | Früher Rock | Oft BR im Viererpod, sofort tappbar | 4 | Benötigte Farbe gegnerabhängig | Prismatic Lens: garantiert Filter, kostet dafür 1 zusätzlich |
| 14 | Mind Stone | 2; {2}; {T}: C; {1}, {T}, Opfer: Draw | Ramp mit spätem Draw | Generisches {1}; bei Flood in Karte umwandeln | 3 | Kein B/R | Mox Amber: nach Magar besser, davor oft keine Quelle |
| 15 | Coldsteel Heart | 2; {2}; ETB getappt, Farbe wählen; {T} | Permanentes Farbfixing | Meist R für Waste-Not-Schwarz; fehlende Farbe wählen | 4 | Kein Mana im Eintrittszug, Farbe fix | Liquimetal Torque: sofort C und Warp-Trick, aber keine Farbe |
| 16 | Key to the City | 2; {2}; {T}, Discard; Enttappen optional {2} | Evasion und Abwerfen | Puppe unblockbar; Großspell/Anger abwerfen | 5 | Ein Körper je Tap; Draw kostet extra | Kein klar besserer: vereint zwei Engpässe ohne Aktivierungsmana |
| 17 | Mask of Memory | 2; {2}; Equip {1} | Karten nach Treffer | Draw 2, Discard 1; doppelte Hits doppelte Auswahl | 4 | Hilft erst nach Schaden | Ein weiterer Lootspell wirkt vorher, verliert wiederholbaren Netto-Draw |
| 18 | My Precious | 3; {3}; Equip {2} + **2 Leben je Aktivierung**; Adventure {1}{B} + Kreaturopfer | Dauerhafte Unblockbarkeit + Hexproof; optional Draw 2 | Eigene Twinferno-/Clutch-/Equip-Ziele bleiben legal; legendäres Artefakt für Mount-Doom-Backup | 4 | Fünf Setupmana, wiederholte Lebenskosten; Equipment angreifbar. Adventure verlangt Körper; im GY kein Magar-Ziel | Whispersilk Cloak spart Leben, sperrt eigene Ziele; Brotherhood Regalia nur Ward, auf Puppe ebenfalls 5 Mana |
| 19 | Thieves' Tools | 2; {1}{B}; ETB Schatz; Equip {2} | Stärke-3-Evasion | 3/3-Puppen unblockbar; Schatz refinanziert 1 Mana | 4 | Stärkebonus über 3 deaktiviert Evasion | Trailblazer's Boots: weniger Farbanforderung, dafür Nonbasic-Bedingung |
| 20 | Lightning Greaves | 2; {2}; Equip {0} | Eile und Shroud | Schützt Magar; neue Puppe mit Haste | 5 | Eigene Ziele/Equip nach Shroud blockiert | Kein klar besserer: null Equip; Reihenfolge sorgfältig planen |
| 21 | Swiftfoot Boots | 2; {2}; Equip {1} | Eile und Hexproof | Eigene Ziel-Evasion/Twinferno bleibt möglich | 5 | Insgesamt 3 bis Schutz | Undying Malice: nur 1, aber temporär und kein Exilschutz |
| 22 | Key to the Side-Door | 1; {1}; {2}, {T}; zweiter Modus {1}, {T}, gleichnamige legendäre Karte abwerfen | Wiederholte Unblockbarkeit | Jede Puppe unabhängig von Stärke | 4 | 2 je Angriff; zweiter Modus praktisch ungenutzt | Manifold Key: 3 je Evasion, deshalb langsamer |
| 23 | Monument to Endurance | 3; {3}; Discard-Trigger, Modi je Zug einmal | Discard-Payoff | Draw, Schatz oder Gegnerverlust; Anje in fremden Zügen | 3 | Kein Discard-Enabler; Wheel gibt nicht unbegrenzt Modi | Undying Malice: mehr Sofortschutz, verliert engineweiten Value |
| 24 | Silver Shroud Costume | 2; {2} Flash; ETB anlegen; Equip {3} | Evasion + temporärer Schutz | Erstes Anlegen gratis; vor Blocks als Antwort nutzbar | 5 | Shroud endet Zugende; Umrüsten 3 | Kein klar besserer: erstes Puppenpaket kostet nur 2 |
| 25 | Conqueror's Flail | 2; {2}; Equip {2} | Zaubersperre im eigenen Zug | An Magar schützt Angriff und Copy vor gegnerischen Spells | 4 | Keine Fähigkeiten; +2/+2 stört Puppen-Stärke-3-Evasion | Imp's Mischief: früher reaktiv, verhindert aber nur Einzielzauber |
| 26 | Bitter Reunion | 2; {1}{R}; ETB Discard 1 Draw 2; {1}, Opfer | Abwerfen und Haste-Reserve | Nach Rise trotz Anger-Rückkehr alle Kreaturen haste | 5 | Einmalig; kein permanenter Evasion-Effekt | Kein klar besserer für zwei Rollen bei zwei Mana |
| 27 | Bedlam | 4; {2}{R}{R}; statisch | Globales Nichtblocken | Beliebig viele Puppen, keine Folgezahlungen | 3 | Symmetrisch; öffnet tödliche Gegenangriffe | War Cadence bei Defensivproblemen, aber laufend X+R statt 0 |
| 28 | Kaya's Ghostform | 1; {B}; Aura | Magar bei Tod/direktem Exil zurück | Geringe Vorabkosten, schützt andere Achse als Umlenkung | 4 | Kein Bounce; Aura und Command-Zone-Wahl beachten | Undying Malice: flexibel, aber verliert direktes Exil |
| 29 | Ripples of Undeath | 2; {1}{B}; erste Hauptphase Mill 3; optional {1}+3 Leben | Laufender Selbstmill/Auswahl | Anger/Spells im GY; wichtige Karte auf Hand retten | 4 | Erster Mill meist nächste Runde; Leben/optional Mana | DRC: früher, aber Cast-abhängig und bereits vorhanden |
| 30 | Black Market Connections | 3; {2}{B}; erste Hauptphase, 1/2/3 Leben je Modus | Schatz/Draw/Körper | Farben und Ressourcen ohne erfolgreichen Puppenhit | 4 | Ertrag erst Folgerunde, hoher Lebensbedarf | Dark Confidant: billiger, aber Großspell-MV gefährlich |
| 31 | Fable of the Mirror-Breaker | 3; {2}{R}; Rückseite {1}, {T} | Schatz, Auswahl, Reflection | Kapitel II bis 2 Discards; Reflection kopiert Entomber | 4 | Kapitel brauchen Zeit; Puppenkopie kennt notierten Namen nicht | Cathartic Reunion: sofortiges Looting, verliert Board/Schätze |
| 32 | Bloodchief Ascension | 1; {B}; Endsegment-Bedingung, ab 3 Marken | Drain und Lifegain | Goad/Wheels/Breach laden und zahlen aus | 5 | Braucht Marken; GY-Exilersatz verhindert Drain-Trigger | Kein Ersatz: verbindlicher Kern; Mindcrank ausgeschlossen |
| 33 | Liliana's Caress | 2; {1}{B}; Discard-Trigger | Gegnerischer Lebensverlust | Jeder gegnerische Discard, kein eigener Lifegain | 5 | Ohne Discard leer | Kein Ersatz: verbindlich; Megrim kostet mehr |
| 34 | Waste Not | 2; {1}{B}; Discard-Trigger | Schwarz, Zombies oder Draw | Wheel/Inquiry: Material für weitere Magar-Aktivierungen | 5 | Typabhängig; schwarzes Mana braucht rote Ergänzung | Kein Ersatz: verbindlicher Wheel-Kern |
| 35 | In Garruk's Wake | 9; {7}{B}{B}; Magar-Copy ohne Mana | Einseitiger Kreaturen/PW-Wipe | Unsere Puppen bleiben, Rise erhält Kreaturenkarten | 5 | 9 auf Hand; zerstört erst nach Treffer; kein Exil | Kein Tausch: bewusster Fire-Covenant-Ersatz ist verbindlich |
| 36 | Breach the Multiverse | 7; {5}{B}{B}; Magar-Copy ohne Mana | Mill und Reanimation | Ascension-Trigger; aus jedem GY ein Kreatur/PW-Ziel | 4 | Füttert Gegner; zwingender Mill kann eigenes Deck leeren | Rise: mehr Körper, aber kein Mill und bereits vorhanden |
| 37 | Rise of the Dark Realms | 9; {7}{B}{B}; Magar-Copy ohne Mana | Globale Kreaturenübernahme | Goad/Wake/Breach schaffen Ziele | 4 | GY-Hass; holt Anger zurück und beendet dessen Haste | Living Death: günstiger, aber opfert unsere Puppen ins Exil |
| 38 | Blood for the Blood God! | 11; {8}{B}{B}{R}, -{1} je gestorbener Kreatur | 8 Schaden je Gegner + Draw 8 | Copy ohne Mana; Discard legt neue Puppenziele ab | 4 | 11 vor Reduktion; wirft eigene Schutzhand ab | Sorin's Vengeance: nur ein Gegner, daher kein klarer Gewinn |
| 39 | Incendiary Command | 5; {3}{R}{R}; zwei Modi | Wheel, Schaden, flexible Antwort | Caress/Waste/Ascension; keine Discard-Zusatzkosten | 5 | Symmetrisch; Landmodus darf keine Landverweigerungskette werden | Kein Tausch: verbindlicher Kern |
| 40 | Shred Memory | 2; {1}{B}; Transmute {1}{B}{B} + diese Karte abwerfen | MV-2-Tutor oder GY-Interaktion | Findet Unmarked Grave, Demonic Tutor, Key, Boots, Waste Not | 4 | Transmute nur Sorcery; kein universeller Tutor; BB | Increasing Ambition: universell, aber 5 Mana und ungesicherter Copy-Bonus |
| 41 | Disrupt Decorum | 4; {2}{R}{R}; Goad bis nächster Zug | Defensive Politik | Wiederholbare Puppen-Copy, lädt Ascension durch Kämpfe | 5 | Kein Blockverbot; im Duell keine verlässliche Angriffsabwehr | Kein Tausch: verbindlich; Grenzo benötigt vorherige Treffer |
| 42 | Traitor's Clutch | 5; {4}{B}; Flashback {1}{B} | Temporär Shadow, +1/+0 | Im GY für 2 spielbar, vor Blocks | 4 | Hand-Cast 5; Shadow blockbar durch Shadow; Stärke wird 4 | Dauthi Embrace: wiederholbar, aber 3 Setup + BB je Körper |
| 43 | Faithless Looting | 1; {R}; Flashback {2}{R} | Draw 2, Discard 2 | Frühe gezielte Anger-/Großspell-Ablage | 5 | Kartennachteil; Flashback exiliert | Kein klar besserer Einmana-Discard mit dieser Auswahl |
| 44 | Demand Answers | 2; {1}{R}; zusätzlich Discard 1 oder Artefakt opfern | Instant-Auswahl | Anger/Spell abwerfen oder übrigen Schatz opfern | 4 | Zusatzkosten auch beim kostenlosen Copy-Cast | Thrill of Possibility: keine Artefaktoption und deshalb schwächer |
| 45 | Big Score | 4; {3}{R} PLUS Discard 1 als zusätzliche Kosten, auch bei Magar-Copy | Gezielter Discard, Draw 2, zwei farbige Schätze | Anger/Großspell ablegen; wiederholte Magar-Treffer liefern Looting und B/R-Fixing | 4 | Vier Startmana; jede Copy braucht Abwurfkarte; Counter lässt Discard bezahlt und verhindert Ertrag | Dark Ritual – Tempo aber kein farbiges Treasure / Loot; abgelehnt, Big Score bleibt |
| 46 | Wheel of Fortune | 3; {2}{R}; alle Discard, Draw 7 | Hand auffüllen, GY aufbauen | Wheel-Kern; starke Puppen-Copy | 5 | Gibt Gegnern frische Karten | Kein Tausch: verbindlich und kein GC laut herangezogener Liste |
| 47 | Jeska's Will | 3; {2}{R}; beide Modi mit Commander | Rotschub und Impulsauswahl | Magar liegt; B anderweitig bereitstellen | 5 | Handgröße fremdbestimmt, kein B; GC | Mana Geyser: höheres Mana-Ceiling, aber 5 Mana und keine Auswahl |
| 48 | Entomb | 1; {B}; Instant | Exakter GY-Tutor | Anger oder beliebige Instant/Sorcery direkt bereit | 5 | Keine Handkarte; Friedhofshass kann Ziel entfernen | Kein klar besserer Einmana-Präzisionsaufbau |
| 49 | Unmarked Grave | 2; {1}{B}; Sorcery | Nichtlegendäre Karte in GY | Anger und alle aktiven Instant/Sorcery-Ziele legal | 5 | Nichtlegendär, Sorcery-Speed | Entomb: schneller, bereits vorhanden |
| 50 | Gamble | 1; {R}; Tutor + zufälliger Discard | Billiger Universaltutor | Abwurf eines gesuchten Spells kann erwünscht sein | 5 | Nicht kontrollierbarer Discard, GC | Kein klar besserer Einmana-Tutor im selben GC-Slot |
| 51 | Demonic Tutor | 2; {1}{B}; Sorcery | Universelle Suche | Jedes fehlende Mana-/Schutz-/Evasionteil | 5 | GC, zwei Mana und Zielkosten folgen | Kein klar besserer bedingungsloser Tutor für diese Kosten |
| 52 | Grim Tutor | 3; {1}{B}{B}; 3 Leben verlieren | Universelle Suche | Unabhängig von Opfer/Delirium; gutes Copy-Ziel | 4 | BB, 3 Mana, Leben auch bei Magar-Copy | Diabolic Intent: 1 Mana billiger, aber wertvollen Körper opfern |
| 53 | Final Parting | 5; {3}{B}{B}; zwei Karten, Hand/GY | Doppeltes Präzisionssetup | Großspell in GY plus Evasion/Schutz auf Hand | 4 | Fünf Mana; Handkarte kostet weiter Mana | Shred Memory: billiger und vorhanden, aber nicht dieselbe Zwei-Zonen-Funktion |
| 54 | Ransack the Lab | 2; {1}{B}; Top 3: 1 Hand, Rest GY | Frühe Auswahl/Selbstmill | Länder finden oder Anger/Spells ablegen | 4 | Nur drei Karten, keine exakte Suche | Stitcher's Supplier: 1 Mana, aber keine Handkarte und zufällig |
| 55 | Dark Deal | 3; {2}{B}; alle Discard, Draw Anzahl minus 1 | Wheel und Discard | Kernmotor für Waste/Caress/Ascension | 5 | Bei leerer Hand kein Draw; schrumpft eigene Hand | Kein Tausch: verbindlich; Reforge kostet regulär 5 |
| 56 | Burning Inquiry | 1; {R}; jeder Draw 3, Discard 3 zufällig | Günstiger Wheel-Kern | Auch aus leeren Händen meist 3 gegnerische Discards | 5 | Wirft eigenes Schutz-/Farbsetup zufällig ab | Kein Tausch: verbindlich; Skeins gibt keine neuen Karten |
| 57 | Chaos Warp | 3; {2}{R}; Instant | Antwort auf beliebiges Permanent | Kann Rest in Peace vor dem Setup entfernen | 4 | Zufälliges Ersatzpermanent; Besitzer mischt | Abrade: billiger, trifft keine Enchantments |
| 58 | Withering Torment | 3; {2}{B}; Instant, 2 Leben verlieren | Kreatur/Enchantment entfernen | Direkte Antwort auf Rest in Peace/Leyline | 4 | 3 Mana; kein Artefaktziel | Feed the Swarm: billiger, aber Sorcery und variabler Lebensverlust |
| 59 | Rakdos Charm | 2; {B}{R}; drei Modi | GY-Exil, Artefaktantwort, Tokenstrafe | Hate oder Cage entfernen; Shred ergänzt Präzision | 4 | Nur einen Modus; kein Schutz des eigenen GY | Soul-Guide Lantern: billig, aber keine übrigen Modi |
| 60 | Untimely Malfunction | 2; {1}{R}; drei Modi | Umlenkung/Artefakt/Evasion | Einzielzauber oder Fähigkeit; bis 2 Blocker ausschließen | 4 | Kein Wrath-Counter; Evasion vor Blocks | Imp's Mischief: kann Counter umlenken, verliert Artefakt/Block-Modi |
| 61 | Twinferno | 2; {1}{R}; Doppelschlag oder nächster I/S-Cast kopieren | Mehrfachtreffer oder Zusatzcopy | Zwei Schadenstrigger; My-Precious-Hexproof erlaubt eigenes Ziel, zusätzliches Shroud nicht | 5 | Einmalig; geblockt ohne Trample kein Spielerhit | Kein Tausch: verbindlicher Embercleave-Ersatz; Blades kostet 4 bis Anlegen |
| 62 | Deflecting Swat | 3; {2}{R}; ohne Mana mit Commander | Zieländerung eines Spells/einer Fähigkeit | Magar auf Board hält Mana für Aktivierung offen | 5 | Kein Schutz vor nichtzielenden Effekten | Imp's Mischief: zwei Mana und keine Fähigkeiten; kein klarer Gewinn |
| 63 | Deadly Rollick | 4; {3}{B}; ohne Mana mit Commander | Kreatur exilieren | Blocker/Hatebär ohne Setup-Mana beseitigen | 4 | Kein Enchantment; teuer ohne Commander | Snuff Out: Leben statt Mana, aber schwarz/indestructible-anfällig |
| 64 | Malakir Rebirth | 1; {B}, 2 Leben; Rückseite getapptes B-Land | Todesschutz oder Landdrop | Magar nach tatsächlichem Sterben getappt zurück | 5 | Kein direktes Exil/Bounce; Puppen sterben nicht | Undying Malice: spart Leben, verliert Landoption |
| 65 | Command Tower | 0; {T}: B/R | Ungetapptes Fixing | Beide Magar-Farben | 5 | Kein Basic-Landtyp | Kein klar besserer bedingungsloser Zweifarbland-Slot |
| 66 | Badlands | 0; {T}: B/R; Swamp Mountain | Fixing + Anger | Fetchbar, ungetappt, beide Typen | 5 | Nichtstandardland-Hass | Kein klar besserer farbiger Fetch-Zielslot |
| 67 | Blood Crypt | 0; {T}: B/R; ETB 2 Leben oder getappt | Fetchbares Fixing | Swamp/Mountain für Anger und Checks | 5 | Schock-Leben oder Tempoverlust | Kein besseres zusätzliches Badlands wegen Singleton |
| 68 | Luxury Suite | 0; {T}: B/R; ungetappt bei 2+ Gegnern | Frühes Fixing | Normaler Viererpod startet ungetappt | 4 | Im Duell meist getappt | Spire of Industry: braucht Artefakt und Leben |
| 69 | Sulfurous Springs | 0; {T}: C oder B/R gegen 1 Leben | Ungetapptes Fixing | Magar und Aktivierung planbar | 5 | Wiederholter Lebensverlust | Kein klar besseres zusätzliches Tower im Singleton |
| 70 | Haunted Ridge | 0; {T}: B/R; ungetappt mit 2+ anderen Ländern | Midgame-Fixing | Ab Land 3 meist ohne Tempokosten | 4 | T1/T2 getappt | Blightstep Pathway: früher, aber Farbe einmal fest |
| 71 | Blackcleave Cliffs | 0; {T}: B/R; ungetappt bei höchstens 2 anderen Ländern | Frühe Farben | T1-Setup und T3-Magar | 4 | Ab Land 4 meist getappt | Haunted Ridge ergänzt statt ersetzt dieses Zeitfenster |
| 72 | Blightstep Pathway | 0; Eine Seite wählen: {T}: B oder R | Ungetappter Landdrop | Fehlende Farbe ohne Lebensverlust | 4 | Nach Ausspielen keine flexible Zweifarbquelle | Sulfurous Springs: flexibler, bereits enthalten |
| 73 | Graven Cairns | 0; {T}: C; {B/R}, {T}: BB/BR/RR | Farbfilter | Sol-/Mind-Mana ergänzen; BB für Transmute | 4 | Allein kein initiales Farbmana | Mountain: sicher R, verliert BB/BR-Filter |
| 74 | Dragonskull Summit | 0; {T}: B/R; Swamp oder Mountain für untap | Fixing | Fetch-Duals schalten es frei | 4 | Ohne typisiertes Land getappt | Mehr Basics: weniger bedingtes Tempo, dafür einfarbig |
| 75 | Smoldering Marsh | 0; {T}: B/R; untap erst mit 2+ Basics | Fetchbares Dual | Mountain für Anger; Swamp-Check | 3 | Meist getappt bei nur 5 Basics | Mountain bei Tempoproblemen; verliert fetchbares Schwarz |
| 76 | Raucous Theater | 0; {T}: B/R; ETB getappt, Surveil 1 | Fixing + Selbstmill | Fetchbar, Mountain für Anger | 4 | Garantierter Tapland-Tempoverlust | Mountain: früher nutzbar, verliert B und Surveil |
| 77 | Reflecting Pool | 0; {T}: Farbe/Typ einer eigenen Landquelle | Flexibles Fixing | Mit Tower/Dual beide Farben | 4 | Allein keine Startquelle | Mountain: verlässlich, aber weniger Flexibilität |
| 78 | City of Brass | 0; {T}: beliebige Farbe; beim Tappen 1 Schaden | Ungetapptes Fixing | Auch B/R für Fähigkeit ohne Restriktion | 4 | Leben auch bei fremdem Tap-Effekt | Kein klar besseres zusätzliches Command Tower |
| 79 | Mana Confluence | 0; {T}, 1 Leben: beliebige Farbe | Ungetapptes Fixing | BR nach Bedarf | 4 | Lebensverbrauch | Kein klar besserer weiterer unbedingter Dual-Slot |
| 80 | Exotic Orchard | 0; {T}: Farbe eines gegnerischen Landes | Pod-Fixing | Im Viererpod oft beide Farben | 3 | BR nicht garantiert, besonders im Duell | Mountain wenn Meta wenig Rot bietet |
| 81 | Bloodstained Mire | 0; {T}, 1 Leben, Opfer: Swamp/Mountain suchen | Farben und Shuffle | Jedes unserer typisierten Duals; Anger sichern | 5 | Leben, Suche, begrenzte Ziele | Kein klar besserer Fetchslot für Rakdos |
| 82 | Polluted Delta | 0; {T}, 1 Leben, Opfer: Island/Swamp suchen | Fetch-Fixing | Badlands/Crypt/Marsh/Theater sind auch Mountain | 5 | Kein Basic-Mountain; bei verbrauchten Duals schwächer | Basic Mountain: kein Shuffle/Fixing, dafür sicherer bei Nonbasic-Hate |
| 83 | Marsh Flats | 0; {T}, 1 Leben, Opfer: Plains/Swamp suchen | Fetch-Fixing | Swamp-Duals sichern trotzdem Anger-Mountain | 5 | Kann keinen Basis-Mountain finden | Kein klar besserer verfügbarer weiterer On-Color-Fetch |
| 84 | Scalding Tarn | 0; {T}, 1 Leben, Opfer: Island/Mountain suchen | Rotes Fetch-Fixing | Mountain-Dual für B/R oder Basic R | 5 | Kein Basic-Swamp | Mehr Basics für Hate-Meta, sonst kein klarer Gewinn |
| 85 | Wooded Foothills | 0; {T}, 1 Leben, Opfer: Mountain/Forest suchen | Frühes Mountain-Fixing | Anger + B/R-Dual ohne Bog-Tapzwang | 5 | Kein GY-Hass wie früher Bojuka Bog | Bojuka Bog nur wenn zusätzlicher GY-Hass wichtiger als Tempo |
| 86 | Prismatic Vista | 0; {T}, 1 Leben, Opfer: Basic suchen | Basic-Fixing | 2 Mountains / 3 Swamps, ungetappt | 4 | Kein Dual; eine Farbe je Fund | Arid Mesa/Verdant Catacombs finden Duals; Vista erhält Zugriff auf beide Basics gegen Nonbasic-Hate |
| 87 | Urborg, Tomb of Yawgmoth | 0; Alle Länder zusätzlich Swamp; {T}: B | Schwarzes Fixing | Cavern/Access werden B; Filter einfacher | 4 | Auch Gegner profitieren; kein Mountain für Anger | Swamp: weniger anfällig, verliert netzweites Fixing |
| 88 | Access Tunnel | 0; {T}: C; {3}, {T}: Stärke höchstens 3 unblockbar | Evasion im Landslot | Natürliche 3/3-Puppe | 4 | 4 Quellen gebunden; Prüfung auch bei Auflösung | Mountain: bessere Farbe; Evasion bewusst behalten |
| 89 | Mount Doom | 0; {T}, 1 Leben: B/R; {1}{B}{R}, {T}: je Gegner 1 Schaden; {5}{B}{R}, {T}, sich + legendäres Artefakt opfern; nur Sorcery | Farben und Lebensdruck; teurer Backup-Wipe | Hauptnutzen BR; My Precious ermöglicht Opfer: bis 2 Kreaturen nichtzielend wählen, Rest zerstören | 4 | Kein Mountain; 7 Mana aus anderen Quellen, Land + Equipment weg; auch übrige eigene Puppen betroffen | Mountain: Anger und kein Leben, verliert B und My-Precious-Reserve |
| 90 | The Black Gate | 0; ETB 3 Leben oder getappt; {T}: B; {1}{B}, {T}: bedingte Evasion | Schwarz + Gegnerwahl | Puppe am Spieler mit höchstem/gleichhöchstem Leben vorbei | 4 | Nach Drain evtl. wir selbst Höchstleben; nicht frei wählbar | Mountain: bessere R-Dichte, verliert Landslot-Evasion |
| 91 | Plaza of Heroes | 0; {T}: C; legendärer Cast beliebige Farbe; legendäre Boardfarben; {3}, {T}, Exil: Schutz | Commander-Fixing und Schutz | Mit Magar auf Board auch B/R für Aktivierungen | 5 | Schutz nur legendäre Kreatur, 4 Quellen inkl. Plaza | Mountain: Anger-Tempo, verliert sehr wertvollen Commander-Schutz |
| 92 | Cavern of Souls | 0; {T}: C; farbig nur Kreatur des gewählten Typs wirken | Magar-Cast absichern | Minotaur oder Performer; dieser Cast uncounterbar | 4 | Für Aktivierung nur C; Puppen ohne Kreaturentyp | Mountain bei Counter-armem Meta, sonst kein klar besserer Slot |
| 93 | Takenuma, Abandoned Mire | 0; {T}: B; Channel {3}{B}, Discard, -1 je eigene legendäre Kreatur | Schwarz + Recovery | Mill 3, Kreatur/PW zurück; mit Magar Channel 3 | 4 | Kein Spell-Rebuy; GY-Hass | Swamp: Landtypen, verliert Instant-Speed-Recovery |
| 94 | Sokenzan, Crucible of Defiance | 0; {T}: R; Channel {3}{R}, Discard, -1 je eigene legendäre Kreatur | Rot + Notfallkörper | Zwei haste Spirits, Wiederaufbau/Blocker | 3 | Kein Mountain; Channel kostet statt Mana zu liefern | Mountain bei fehlenden Anger-Ländern; kein zusätzlicher Austausch jetzt |
| 95 | Blazemire Verge | 0; {T}: B; {T}: R nur mit Swamp/Mountain | Ungetapptes Schwarz/bedingtes Rot | Fetch-Duals und Urborg schalten Rot frei | 4 | Allein kein R; selbst kein Mountain | Mountain: sicher R, verliert B |
| 96 | Swamp | 0; {T}: B | Basic-Schwarz, Exemplar 1 | Ghostform/Entomb/Transmute; Vista-Ziel | 5 | Kein R | Kein klar besserer: sichert schwarze Einmana-Starts |
| 97 | Swamp | 0; {T}: B | Basic-Schwarz, Exemplar 2 | BB für Grim/Final/Transmute; Marsh-Bedingung | 4 | Einfarbig | Mountain denkbar für Anger; aktuell BB-Bedarf erhalten |
| 98 | Swamp | 0; {T}: B | Basic-Schwarz, Exemplar 3 | Fetch-Ziel gegen Nonbasic-Hate | 4 | Zieht mit weiteren B-Quellen kein R nach | Mountain nur nach dokumentiertem R-Engpass; keine Daten dafür |
| 99 | Mountain | 0; {T}: R | Basic-Rot, Exemplar 1 | Anger-Haste, Looting, BR-Aktivierung | 5 | Kein B | Kein klar besserer: Basistyp und ungetappt sind zentral |
| 100 | Mountain | 0; {T}: R | Basic-Rot, Exemplar 2 | Zweites Vista/rotes Fetch-Ziel; Anger bleibt stabiler | 5 | Einfarbig | Kein klar besserer; Sokenzan bietet keinen Mountain-Typ |

## Durchgeführte lokale Endkontrollen

Prüfgrundlage dieser Big-Score-Korrektur: lokale V15-Dateifassung auf Basis von HEAD `4b74fc76a3d991432677fe846999f5ca84c810c4`, Branch `deck/magar-b3-v15-20261021`, bei Bearbeitungsbeginn sauber. Die nachstehenden Ergebnisse gelten für diese geprüfte Fassung; Git-/Remote-Status ist vor späteren Arbeitsschritten neu zu lesen.

- Repo-Validator `python3 scripts/validate_decks.py`: **PASS**, alle 31 aktiven Decklisten strukturell geprüft; kein Oracle-/Bracket-Test.
- Vorhandene Repo-Tests frisch ausgeführt: `PYTHONDONTWRITEBYTECODE=1 python3 -m unittest discover -s tests -p 'test_*.py'`: **70 Tests bestanden**.
- Aktive Liste und V15-Snapshot: jeweils 100 importierbare Zeilen, Commander zuerst, Singleton außer 3 Swamp/2 Mountain; Big Score genau einmal, Dark Ritual nicht enthalten. Beide Dateien byteidentisch; gegenüber HEAD nur die Ritual-Zeile an derselben Position ersetzt.
- V1–V14-Snapshots sowie vollständige historische Suffixe von README und Analyse byteidentisch gegen Git `4b74fc76a3d991432677fe846999f5ca84c810c4`. Keine historischen Dateien und keine Rootindizes geändert.
- Genau 100 einzeln nummerierte Matrixzeilen inklusive aller Basics; Namen, Mengen und Reihenfolge deckungsgleich mit der Liste. Slot 45 ist Big Score mit MV 4; Zahlen, Kosten und Kategorien aller anderen 99 Zeilen unverändert. In Swamp-Zeile 96 wurde nur die Synergie-Referenz vom abgelehnten Ritual auf Ghostform berichtigt.
- Kurve aus allen Matrixzeilen nachgerechnet: V14-Summe 190, V15-Summe **184**, 64 Nichtländer inklusive Commander, **184/64 = 2,875**, ohne Commander **181/63 = 2,87301587**. V15: MV1=10, MV2=25, MV3=15, MV4=7, MV5=3, MV7=1, MV9=2, MV11=1. 17 Artefakte, 36 feste Länder, sieben unveränderte Rock-Slots gegenüber dem bisherigen V15-Vorschlag. Genau vier Tauschpaare zur V14, 96 Slots unverändert.
- 42 Kandidaten vollständig; Dark Ritual auf P3/abgelehnt, genau vier P1-Aufnahmen. Alle V15-Abschnitte nach Ritual-/Big-Score-Widersprüchen durchsucht; zwei vollständige Big-Score-Sequenzen über T1–T5 manuell auf Mana, Farben, Discard und Timing geprüft.
- Manuelle Rakdos-/Kernkarten-/Combo-Prüfung und GC-Abgleich mit den oben genannten offiziellen Belegen: weiterhin Demonic Tutor, Gamble und Jeska's Will = **3 GC**. Keine vollständige Live-Oracle-, Bannlisten-, GC-Datenbank- oder Combo-Solver-Prüfung und keine Multiplayer-Tests/Winrate behauptet.
- `git diff --check`: **PASS**. Exakte Vier-Dateien-Whitelist für diesen lokalen Diff gegen `4b74fc7` sowie Scope-Funktion des Repo-Guards: **PASS**; fremde Decks und zentrale Indizes unverändert.
- **GitHub-Publikationsnachweis:** Die Big-Score-Korrektur ist seit [Commit ed088f87](https://github.com/alexdermohr/magic/commit/ed088f87aec3b56627c1cb56c35e81f31c5f2794) auf dem Branch deck/magar-b3-v15-20261021 veröffentlicht und gehört zu [PR #48](https://github.com/alexdermohr/magic/pull/48). Die ältere Revision d1319305004526a77564c95dd61fbc7e3259378b enthält noch Dark Ritual und ist nicht die korrigierte V15. Der aktuelle Merge-Status bleibt eine unabhängig auf GitHub zu prüfende Tatsache; aus diesem historischen Prüfprotokoll folgt kein bereits erfolgter Merge.

---

# Historischer Anhang – ab hier vollständige bisherige analysis.md unverändert

Die folgenden Abschnitte beschreiben ihre jeweiligen historischen Listen. Insbesondere sind dortige V14-„aktuell“-Verweise keine Aussage zur aktiven V15.

# Magar of the Magic Strings – Bracket 3, V14 · Auf Garruks Pfad

**Aktuelle Liste:** [current.txt](current.txt) = [V14-Snapshot](versions/2026-10-20-b3-v14.txt). Die früheren [V12](versions/2026-10-20-b3-v12.txt) und [V13](versions/2026-10-20-b3-v13.txt) sind unverändert archiviert. Die V14 setzt die gesamte V13 mit exakt einem neuen Kartentausch fort.

## Beschlossener Tausch: Feuriges Abkommen → Auf Garruks Pfad

| Heraus | Hinein | Verbesserungsgrund | Größter Nachteil |
|---|---|---|---|
| **Fire Covenant / Feuriges Abkommen** – `{1}{B}{R}`, Instant, zusätzlich X Leben bezahlen | **In Garruk's Wake / Auf Garruks Pfad** – `{7}{B}{B}`, Sorcery | Zerstört alle gegnerischen **Kreaturen und Planeswalker**, lässt Magar und alle eigenen Puppen intakt. Als Magar-Kopie nach einem Treffer ohne Manakosten wirkbar. Tote gegnerische echte Kreaturen füllen Friedhöfe für **Rise of the Dark Realms** und können bei aktiver Bloodchief Ascension auslösen. | Aus der Hand **neun Mana**, Hexerei statt Spontanzauber, keine flexible Entfernung im gegnerischen Zug. Die kostenlose Magar-Kopie entsteht **nach Kampfschaden** und hilft nicht gegen Blocker desselben Angriffs. |

**Regelgrenzen:** Magar erlaubt das tatsächliche Wirken der notierten Sorcery-Kopie während des Kampfs, auch außerhalb der üblichen Hexerei-Zeitpunkte. Die Puppe wird bei erfolgreichem Kampfschaden **nicht automatisch exiliert**; ihr Exilersatz gilt nur, wenn sie das Spielfeld verlassen würde. Wake hat weder zusätzliche Kosten noch X-Werte. Zerstörung statt Exil kann durch Unzerstörbarkeit oder Regeneration vereitelt werden. Der Verlust von Fire Covenant bedeutet weniger frühe flexible Interaktion.

**Spielplan:** Bedlam verhindert Blocken bei allen Spielern; auch unsere defensive Blockmöglichkeit entfällt. Wiederholte Magar-Wake-Kopien räumen gegnerische Boards, während **Disrupt Decorum** und Rise derweil davon abhängen, dass fremde Kreaturen vorhanden sind bzw. in Friedhöfe gelangen. Ein Wake kann also zugleich Goad-Ziele beseitigen. Ein erfolgreicher Wake ist kein Ersatz für Magars Schutz vor gezieltem Removal.

**Unberührt:** Anger, Oriq Loremage, Burning Inquiry, Bedlam, Kaya's Ghostform, Wooded Foothills, Twinferno, die sieben günstigen Manaartefakte, 36 Länder, Disrupt Decorum, Mask of Memory, übrige Evasion/Schutz-Ausrüstung, alle Tutoren, drei Wheels, Waste Not, Liliana's Caress, Bloodchief Ascension, Breach the Multiverse, Rise of the Dark Realms und Blood for the Blood God!. Keine Rückkehr von Mindcrank oder Mirkwood Bats.

**Formale Daten:** Exakt 100 Karten, 36 Länder, Rakdos-Farbidentität und weiterhin die drei Game Changers Demonic Tutor, Gamble und Jeska's Will. In Garruk's Wake ist Commander-legal und kein zusätzlicher Game Changer. Keine neue frühe Zweikarten-Infinite-Kombo, Massenlandzerstörung oder Extrarundenkette beabsichtigt. Kein Multiplayer-Playtest und keine Winrate behauptet.

**Kartenquellen:** [In Garruk's Wake und deutscher Kartenname](https://mtg.wtf/card/c19/121/In-Garruks-Wake), [Fire Covenant](https://mtg.wtf/card/ice/289/Fire-Covenant), [Commander-Format](https://magic.wizards.com/en/formats/commander).

---

## Historische V13-Gesamtanalyse (nicht mehr aktive Deckliste)
# Magar of the Magic Strings – Bracket 3, V13 · Gesamtprüfung am 20.10.2026

**Historische V13-Liste:** [versions/2026-10-20-b3-v13.txt](versions/2026-10-20-b3-v13.txt); [current.txt](current.txt) enthält seit V14 die neue Liste. [V12](versions/2026-10-20-b3-v12.txt) und alle älteren Stände bleiben historisch unverändert. Die neuen Änderungen folgen auf den V12-Austausch **Embercleave (Funkenspalter) → Twinferno**, der bereits im noch offenen PR #42 enthalten war.

## Bewertete Funktionsziele

- **Frühes Spiel:** 36 feste Länder, sieben günstige Manaartefakte und zusätzlich Jeska's Will, Birgi, Big Score, Storm-Kiln Artist, Professional Face-Breaker, Fable, Black Market Connections und Waste Not als temporäre bzw. wiederkehrende Manaquellen. Um Magar wiederholt zu aktivieren, werden **{1}{B}{R}** benötigt, nicht nur generisches oder schwarzes Mana. Darum bleiben die frühen Rocks und Big Score unangetastet.
- **Friedhofsaufbau und Suche:** Entomb, Unmarked Grave, Vile Entomber, Final Parting, Demonic Tutor, Gamble, Grim Tutor, Increasing Ambition, Ransack the Lab, Faithless Looting, Anje, Fable, Demand Answers, Mask of Memory, Bitter Reunion und Ripples of Undeath bleiben. **Oriq Loremage** wird zum wiederholbaren *exakten* Friedhofstutor, nachdem der fünf Mana teure Doom Whisperer weicht.
- **Schutz:** Lightning Greaves, Swiftfoot Boots, Deflecting Swat, Malakir Rebirth, Plaza of Heroes, Conqueror's Flail und Silver Shroud Costume bleiben. **Kaya's Ghostform** ergänzt für nur {B} einmalige Rückkehr beim Sterben oder direkten Exilieren des verzauberten Magar, sofern die Karte in der passenden Zone bleibt; Schutz gegen Bounce oder vorausgehendes Entfernen der Aura bietet es nicht.
- **Unblockbare Puppen:** Key to the City, Key to the Side-Door, Thieves' Tools, Whispersilk Cloak, Silver Shroud Costume, Access Tunnel, Traitor's Clutch und situativ The Black Gate / Untimely Malfunction bleiben. **Bedlam** ersetzt eine doppelschwarze, wiederholt kostenpflichtige Evasion-Karte durch **globales Nichtblocken** – hochwirksam, aber *symmetrisch und riskant*.
- **Verlässliche Wincons:** Disrupt Decorum bleibt verbindlich (Goad/Politik). Wheel of Fortune, Dark Deal, Incendiary Command, Waste Not, Liliana's Caress und Bloodchief Ascension bleiben als Discard-/Lifegain-Motor. Breach the Multiverse, Rise of the Dark Realms und Blood for the Blood God! bleiben unabhängige große Magar-Sprüche. Mindcrank + Bloodchief Ascension (frühe Infinite-Schleife) und Mirkwood Bats bleiben draußen.

## Exakte Tauschmatrix: V12 → V13

| V12 entfernt | V13 aufgenommen | Erwarteter Gewinn | Größtes Gegenargument / Risiko |
|---|---|---|---|
| **Doom Whisperer** ({3}{B}{B}) | **Oriq Loremage** ({2}{B}{B}) | 1 Mana früher; {T}: beliebige Zielkarte aus Bibliothek direkt in den Friedhof. Wiederholbare präzise Auswahl; mit Anger im Friedhof plus Mountain sofortige Aktivierung möglich. | Whisperer konnte wiederholt für nur 2 Leben Surveil 2 nutzen, auch sofort und ohne Tap. Loremage kann vor seiner ersten Aktivierung sterben. |
| **Dauthi Embrace** ({2}{B}; Aktivierung **{B}{B}**) | **Bedlam** ({2}{R}{R}) | Sämtliche Puppen unblocked, ohne doppelschwarze Aktivierung für jede; sehr stark in Viererrunden mit Disrupt Decorum. | **Auch unsere Kreaturen können nicht blocken**. Besonders riskant ohne Goad, bei neuen gegnerischen Kreaturen oder im 1v1. Es sterben außerdem weniger Kreaturen durch Blocks – schlechter für Rise. |
| **Prowler's Helm** ({2}, Equip {2}) | **Burning Inquiry** ({R}) | Selbst bei zuvor leerer gegnerischer Hand: jeder zieht 3 und wirft dann 3 zufällig ab. Bei drei Gegnern neun Discard-Events für Waste Not, Caress und aktive Ascension; als Magar-Zauberkopie wiederholbar. | Ein praktisch unblockbares Equipment weniger. Eigene zufällige Discards können Schutz und Tutors gefährden; gegnerische Hände/Friedhöfe werden ebenfalls gestärkt. |
| **Stinkweed Imp** ({2}{B}) | **Kaya's Ghostform** ({B}) | Commander-Schutz zwei Mana früher; nach Sterben oder Exil Rückkehr von Magar möglich. | Wiederholte Dredge-5-Friedhofsfüllung verloren; die übrige Setup-Engine muss diese Lücke einschließlich verlorener Doom-Whisperer-Surveillance tatsächlich kompensieren. |
| **Bojuka Bog** (getappt) | **Wooded Foothills** (Fetchland) | Besseres frühes Farbmana und Mountain für Anger: findet Badlands, Blood Crypt, Smoldering Marsh, Raucous Theater oder Basic Mountain. 36 feste Länder bleiben. | Eine gegnerische Friedhofsantwort geht verloren; Rakdos Charm bleibt, aber es ist nur ein weiteres Exilziel. Bei reanimationsstarkem Meta Bojuka Bog zurückholen. |

**Review-Pflege für PR #42:** Die ursprüngliche V12-Streichanalyse nannte Dauthi Embrace fälschlich mit {1}{B} Aktivierung. Das ist korrigiert auf **{B}{B}**. Der historische V10-Abschnitt in README muss ebenfalls auf den echten V11-Snapshot statt eines inzwischen aktualisierten current.txt verweisen.

## Durchgerechnete Funktionsbilanz

**V13 zählt:** 1 Commander, 7 weitere Kreaturen, 17 Artefakte, 9 Verzauberungen, 30 Spontanzauber/Hexereien und **36 feste Länder** (Malakir Rebirth bleibt als Instant-MDFC gezählt). Singleton außer drei Swamp und zwei Mountain. Rakdos-Farbidentität. Die **drei Game Changers bleiben Demonic Tutor, Gamble und Jeska's Will**. Die fünf neuen Karten sind keine weiteren Game Changers. Keine neue beabsichtigte frühe Zwei-Karten-Infinite-Kombo, keine Extrazugkette und keine Massenlandvernichtung.

**Spielzug:** Magar im eigenen Zug oder gegnerischen Endsegment aktivieren; Anger im Friedhof mit einem Mountain ermöglicht unmittelbar angreifende neu erzeugte Puppen. Mithilfe der vorhandenen Evasion oder Bedlam den Kampfschaden an einem Spieler sicherstellen. Ein Treffer mit einer Burning-Inquiry-Puppe löst bei genügend Karten im Deck zuverlässig eigene und gegnerische zufällige Discards aus. Liegen Caress und Ascension mit 3 Marken, verursachen neun gegnerische tatsächlich im Friedhof ankommende Discards insgesamt **36 gegnerischen Lebensverlust über beide Verzauberungen und 18 eigene Lebenspunkte Gewinn**; Waste Not liefert je nach Kartentyp zusätzlich Mana, Zombies oder Karten. Der Schaden ist auf die drei Gegner verteilt; er ist keine Infinite-Combo und kein garantierter Kill. Burning Inquiry kann dabei eigene Schlüsselressourcen abwerfen.

**Anger und Rise:** Wenn Rise of the Dark Realms auch Anger reanimiert, verliert die Armee wieder die Friedhofs-Haste von Anger. Bitter Reunion kann bei Bedarf Haste für den Zug liefern. **Bedlam und Goad** lenken gegnerische Angriffe nur solange zuverlässig von uns weg, wie jeweils alternative gegnerische Spieler vorhanden und die betreffenden Kreaturen tatsächlich goaded sind.

**Doppelschlag mit Magar – zwei gültige Trigger:** Die verdeckte Puppe hat eine ausgelöste Fähigkeit bei **jedem** Kampfschaden an einem Spieler und eine separate **Ersatzfähigkeit**: Nur wenn sie das Spielfeld *verlassen würde*, wird sie stattdessen exiliert. Das Wirken einer Magar-Kopie entfernt die Puppe **nicht**. Wenn sie mit Twinferno-Doppelschlag in beiden Schadensschritten einem Spieler Schaden zufügt und im Kampf bleibt, gibt es deshalb **zwei kostenlose Zauberkopien**. Der frühere Vorschlag, der erste Treffer exiliere die Puppe automatisch, ist mit dem Oracle-Text nicht vereinbar. [Magar-Oracle](https://mtg.wtf/card/unf/263/Magar-of-the-Magic-Strings).
**Oracle-/Regelreferenzen:** [Commander-Format und Game Changers](https://magic.wizards.com/en/formats/commander), [Wizards War-of-the-Spark-Notes: Kaya's Ghostform](https://magic.wizards.com/en/news/feature/war-spark-release-notes-2019-04-19), [Oriq Loremage](https://www.mtgsalvation.com/cards/strixhaven/41994-oriq-loremage), [Bedlam](https://mtg.wtf/card?q=%21Bedlam), [Burning Inquiry](https://mtg.wtf/card/m10/128/Burning-Inquiry), [Twinferno / Wizards Dominaria Release Notes](https://media.wizards.com/2022/downloads/DMU_Release_Notes/EN_MTGDMU_ReleaseNotes_20220825_Final.pdf).

**Wichtig:** Der automatisierte Repository-Validator bestätigt nur Anzahl, Singleton und Index-Referenzen. Eine höhere Multiplayer-Winrate oder vollständige Oracle-Prüfung aller 100 Karten wird nicht behauptet.

## Nächste Kandidaten – ermittelt, aber bewusst nicht eingesetzt

| Kandidat | Aufgabe | Potenzieller Tausch | Relevante Zurückhaltung |
|---|---|---|---|
| **Mox Amber** – {0} | Mana {B} oder {R}, sobald Magar/Anje/Birgi liegen | Liquimetal Torque | Ohne legendäres farbiges Permanent **keine** Manaquelle. Für den ersten Magar-Cast schlechter als ein Zweimana-Rock, für spätere Aktivierungen potenziell besser. |
| **Dragon's Rage Channeler** – {R} | Bei Nichtkreatur-Casts Surveil 1 | schwächerer Setup-Slot | Sehr früher Engine-Körper, aber nur 1 Surveil je Zaubercast; nach Verlust von Dredge 5 ein interessanter nächster Test. |
| **Dark Ritual** – {B} | {B}{B}{B}, Turn-2-Magar-Möglichkeit | bedingter Value-Slot | Einmalig; liefert kein Rot und keine GY-Ziele. |
| **Mithril Coat** – {3} Flash | dauerhafte Unzerstörbarkeit | zusätzlicher Value-Slot | Exil/Bounce/Opfern bleibt möglich, vorhandener Schutz und Ghostform machen weitere Redundanz nicht automatisch besser. |
| **Imp's Mischief** – {1}{B} | gegnerische Einzielzauber umlenken | Removal-/Value-Slot | Überschneidung mit Deflecting Swat und Untimely Malfunction, dazu Lebensverlust. |
| **War Cadence** – {2}{R}, {X}{R} | Blocker finanziell ausschalten, ohne uns selbst das Blocken zu verbieten | **Bedlam**, wenn Goad-/1v1-Risiko zu hoch | Zusätzliche X+R-Zahlung konkurriert jede Runde mit Magars {1}{B}{R}. |
| **Filth** + vorhandenes **Urborg** | All-Creature Swampwalk aus Friedhof | zusätzliche Evasion | Bereits früher wegen Urborg-/Friedhofs-Abhängigkeit verworfen; erst mit besserem Landtutor erneut attraktiv. |
| **Reforge the Soul** – {3}{R}{R} | Größeres viertes Wheel | bedingter Großzauber | Symmetrisch und teuer aus der Hand; Burning Inquiry löst drei Discards unabhängig von anfänglichen Handgrößen aus. |
| **Syphon Mind** – {3}{B} | Gegner discard1, wir ziehen je tatsächlichem Discard | langsamer Draw-Slot | Bei leeren Händen kaum Effekt; kein so zuverlässiger Magar-Kopierabschluss wie Inquiry. |
| **Mana Geyser** – {3}{R}{R} | viel rotes Mana in Viererrunde | ein langsamer Spell-Slot | Kein Schwarz für die Aktivierung, teurer Cast und von getappten gegnerischen Ländern abhängig. |
| **Crypt Ghast** – {3}{B} | mehr Schwarz aus Swamps mit Urborg | teures Value-Permanent | Ohne Urborg und angesichts vieler nicht-Swamp-Länder oft nur bedingt; fragile 4-Mana-Kreatur. |
| **Grenzo, Havoc Raiser** – {R}{R} | Zusatz-Goad und gegnerische Karten aus Bibliothek spielen | Kreaturen-Value | Verbessert nicht die Voraussetzungen, sondern die Ausbeute aus bereits erfolgreichen Treffern. |
| **Trailblazer's Boots** – {2}+Equip {2} | Nonbasic Landwalk | alte Helm-Funktion | Gegen Gegner ohne Nichtstandardländer schlechter als Prowler's Helm, kein klarer Evasion-Gewinn. |
| **Lizard Blades** – {1}{R}, Reconfigure {2} | wiederholbarer Doppelschlag | Twinferno | vier Mana bis zum ersten Anlegen, kein zweiter Kopiermodus. |
| **Delirium Skeins** – {2}{B} | Discard 3 aller Spieler | wheel-/discard-Slot | Schwacher Rückfall bei leeren Händen, eigener Handverlust, keine neuen Karten. |

**Strategische Revert-Kriterien:** Wenn Magar häufiger vor dem Treffer stirbt, erst Mithril Coat/Imp's Mischief testen. Wenn große Zauber nicht rechtzeitig im Friedhof landen, Stinkweed Imp oder Doom Whisperer gegen neue Engines rücktesten. Wenn Bedlam uns selbst tödlichen Angriffen aussetzt, Dauthi Embrace oder War Cadence statt globaler Evasion verwenden. Wenn Friedhofsdecks übermächtig sind, Bojuka Bog wieder vorziehen. Dies sind testbare Hypothesen, keine Behauptungen über unbekannte Partien.

---

## Historische V12, V11, V10 und V9 (nur Archiv)

# Magar of the Magic Strings – Commander Bracket 3, V12

**Historischer Stand V12: 20. Oktober 2026.** Maßgebliche historische Liste: [V12-Snapshot](versions/2026-10-20-b3-v12.txt), nicht mehr current.txt; die aktuelle [current.txt](current.txt) ist inzwischen **V14**. Historischer gemergter Ausgangspunkt: [V11](versions/2026-10-20-b3-v11.txt). **Exakt ein** tatsächlicher Kartentausch; alle übrigen 99 Karten sind gegenüber V11 unverändert.

## V11 → V12: Funkenspalter heraus

| Heraus | Hinein | Gewinn | Wichtigster Verlust |
|---|---|---|---|
| **Embercleave (Funkenspalter)** – {4}{R}{R}, Reduktion je Angreifer, Equip {3} | **Twinferno** – {1}{R}, Instant | Einmaliger Doppelschlag für eine eigene Puppe **oder** Kopie des nächsten in diesem Zug gewirkten Instant-/Sorcery-Zaubers. Damit kann die durch einen Treffer kostenlos **gewirkte** Magar-Kopie ebenfalls kopiert werden. Keine Erhöhung der 3/3-Stärke, also keine Spannung mit Access Tunnel und Thieves' Tools. | Funkenspalter verlieh dauerhaft Doppelschlag **und Trampelschaden** und konnte jede Runde umgerüstet werden. Twinferno ist nur ein einmaliger Effekt. |

**Wirkzeitpunkt:** Um zwei Magar-Schadenstrigger zu bekommen, Twinferno vor dem ersten Kampfschadensschritt und nur für eine Puppe mit tatsächlich möglichem Spieler-Kampfschaden einsetzen. Der Doppelschlag gewährt keine Unblockbarkeit. Für den Kopiermodus Twinferno vor dem Magar-Kampfschaden wirken und keinen anderen Instant-/Sorcery-Zauber dazwischenschalten; Magars kostenlos erzeugte Kopie wird tatsächlich **gewirkt** und ist damit der nächste Spruch. Die zusätzliche Kopie von Twinferno wird selbst nicht gewirkt und erzeugt keinen weiteren Cast-Trigger.

## Priorisierte weitere Streichkandidaten – alle derzeit bewusst noch enthalten

Bewertung 1–5: je höher, desto unverzichtbarer die Karte für Mana, Suche/Friedhof, Magar-Schutz und sichere Treffer. **Keine** der folgenden Karten wird in V12 entfernt; das sind überprüfbare Hypothesen, keine gemessenen Winrates.

| Rang | Karte | Unverzichtbarkeit | Grund für Streichprüfung | Gegenargument / Bedingung |
|---:|---|---:|---|---|
| 1 | **Big Score** | 3/5 | {3}{R} und eine zusätzliche Karte abwerfen: spät, gerade wenn Magar schon liegt; als kopierter Zauber bleibt die Abwurf-Zusatzkostenpflicht. | Liefert zwei **farbige Schätze**, zwei Karten und legt gezielt Anger oder einen Großzauber in den Friedhof. Erst gegen einen konkreten schnelleren Ramp-/Discard-Slot wie Burning Inquiry oder Dark Ritual tauschen. |
| 2 | **Prowler's Helm** | 3/5 | {2} + Equip {2} für Evasion, die von vielen vorhandenen Karten ebenfalls geliefert wird. | Gegen Nicht-Walls praktisch zuverlässige Unblockbarkeit. Seine Entfernung reduziert die Dichte garantierter Kampftreffer – nur mit Ersatz für diese Rolle riskieren. |
| 3 | **Bojuka Bog** | 3/5 | Kommt getappt; das Exilieren eines gegnerischen Friedhofs nimmt Rise of the Dark Realms mögliche Reanimationsziele. | Notfallantwort gegen Friedhofskombos. Rakdos Charm liefert eine zweite Friedhofsantwort. Zusätzlicher **Mountain** statt Bog würde Tempo und Anger-Mountain-Wahrscheinlichkeit verbessern. |
| 4 | **Doom Whisperer** | 3/5 | Fünf Mana, bevor seine wiederholbare Surveil-2-Engine zur Verfügung steht; viele billigere Selfmill-/Tutor-Effekte vorhanden. | Wiederholbares Surveil 2 gegen zwei Leben, jederzeit und ohne Tap, kann Magars Friedhof sehr gezielt vorbereiten. Nicht ohne Ersatz früh aussortieren. |
| 5 | **Dauthi Embrace** | 3/5 | {2}{B} + **{B}{B}** je Shadow-Nutzung kann in mehreren Zügen viel schwarzes Mana binden. | Wiederholbare, flexible Fast-Unblockbarkeit für beliebige Puppen; nur weg, wenn die übrige Evasion in echten Spielen genügt. |
| 6 | **Increasing Ambition** | 4/5 | Fünfmana-Universaltutor konkurriert mit Demonic Tutor, Gamble und Grim Tutor. | Als Magar-Puppe wiederholt kostenlos mindestens **eine** beliebige Karte; ein Zweifach-Tutorbonus der Spezialkopie ist nicht als gesichert angesetzt. |
| 7 | **Final Parting** | 4/5 | Fünf Mana sind für eine frühe Vorbereitung langsam. | Tutort **gleichzeitig** eine Karte zur Hand und eine in den Friedhof: besonders stark für Anger plus Schutz/Evasion. |
| 8 | **Whispersilk Cloak** | 4/5 | {3} + Equip {2}; Shroud verhindert danach auch unsere eigenen Zielzauber auf die Puppe. | Unblockbarkeit **und Shroud** in einem Slot schützt Puppen und treibt zuverlässig Treffer durch. Nicht ohne gleichwertigen Schutz streichen. |
| 9 | **Traitor's Clutch** | 4/5 | Aus der Hand fünf Mana; ein einmaliger Shadow-Effekt. | Aus dem Friedhof nur {1}{B} Flashback, ein wichtiges günstiges Angriffsfenster; mit Anger/Discard-Plänen kompatibel. |
| 10 | **Stinkweed Imp** | 4/5 | Drei Mana, und Dredge 5 ersetzt einen Draw, statt Karten auf die Hand zu bringen. | Wiederholtes Friedhofsfüllen für Anger und große Magar-Sprüche. Mit Doom Whisperer/Ripples nicht gleichzeitig die Setup-Engine ausdünnen. |
| 11 | **Liquimetal Torque** | 4/5 | Erzeugt nur farbloses Mana, während jede Magar-Aktivierung {B}{R} benötigt. | Bleibt einer der nur sieben günstigen Manaartefakte, beschleunigt immerhin das generische {1}. Nur gegen bessere permanente **farbige** Beschleunigung tauschen. |
| 12 | **Conqueror's Flail** | 4/5 | Setup {2}+Equip {2}, Schutz nur während des eigenen Zuges, und der Powerbonus kann Stärke-3-Evasion ausschalten. | An **Magar** ausgerüstet verbietet er gegnerische Zauber während unseres Angriffs einschließlich Counterspells gegen die kostenlosen Magar-Kopien. Deshalb trotz Kosten vorrangig behalten. |

## Erweiterter Kreis: mögliche Neuaufnahmen statt weiterer teurer Karten

| Karte | Kosten | Potenzieller Gewinn | Noch nicht eingebaut wegen |
|---|---|---|---|
| **Burning Inquiry** | {R} | Jeder zieht drei und wirft drei Karten **zufällig** ab. Bei drei Gegnern mit jeweils drei Discards entstehen neun gegnerische Auslöser für Liliana's Caress, Waste Not und bei drei Quest-Marken Bloodchief Ascension. Einmana-Hexerei ist auch gutes Magar-Ziel. | Eigene Schlüsselkarten werden ebenfalls zufällig abgeworfen; kann gegnerische Friedhöfe füllen. |
| **Kaya's Ghostform** | {B} | Schützt Magar bei **Tod oder Exil** nach vorherigem Verzaubern. | Shroud durch Lightning Greaves hindert Anlegen; bei Wahl der Kommandozone statt Friedhof/Exil kann Ghostform ihn nicht zurückholen. |
| **Dark Ritual** | {B} | {B}{B}{B}, bis zu zwei Mana Nettobeschleunigung; frühe Magar-Aktivierung/Cast mit passendem {R}. | Einmalig, nur schwarzes Mana, keine dauerhafte Manaquelle oder Friedhofsvorbereitung. |
| **Lizard Blades** | {1}{R}, Reconfigure {2} | Dauerhaft **wiederholbarer** Doppelschlag ohne Powerbonus, falls Twinferno als Einmal-Zauber zu wenig ist. | Bis zum ersten Anlegen insgesamt vier Mana; Reconfigure nur zu Hexerei-Zeiten, kein Kopiermodus. |
| **Imp's Mischief** | {1}{B} | Umlenkung eines gegnerischen Einzielzaubers, einschließlich mancher Counterspells. | Lebensverlust und Überschneidung mit Deflecting Swat sowie Untimely Malfunction. |
| **Mithril Coat** | {3} | Dauerhafte Unzerstörbarkeit für Magar gegen Zerstörung und passende Wraths. | Hilft nicht gegen Exil, Opfern, Bounce oder anhaltendes -X/-X. |
| **Reforge the Soul** | {3}{R}{R} | Zusätzlicher Wheel-Effekt mit Miracle {1}{R}, wiederholt als Magar-Puppe gut mit Waste Not und Caress. | Fünfmana-Hand-Cast und symmetrische Kartenausbeute. |

## Fixpunkte, Legalität und Verifikation

**Nicht streichen ohne neuen gewichtigen Grund:** Disrupt Decorum; Anger; Bloodchief Ascension; Liliana's Caress; Waste Not; Wheel of Fortune, Dark Deal und Incendiary Command; Breach the Multiverse; Rise of the Dark Realms; Blood for the Blood God!; Mask of Memory; Key to the City; Key to the Side-Door; Thieves' Tools; Silver Shroud Costume; Lightning Greaves; Swiftfoot Boots; Entomb; Unmarked Grave. Mirkwood Bats und Mindcrank bleiben ausgeschlossen.

**Deckstruktur V12:** genau 100 Karten, 1 Commander + 8 andere Kreaturen + **18 Artefakte** + 8 Verzauberungen + **29 Instants/Sorceries** + 36 feste Länder. Malakir Rebirth zählt als Instant-MDFC, nicht als festes Land. Singleton außer Swamp und Mountain. Rakdos-Farbidentität und **exakt drei** Game Changers: Demonic Tutor, Gamble, Jeska's Will. Twinferno ist kein Game Changer, keine neue frühe Zwei-Karten-Infinite-Combo. Der lokale GitHub-Validator prüft Kartenanzahl, Duplikate und Dokumentationslinks, nicht die komplette Oracle-Legalität oder reale Gewinnwahrscheinlichkeit.

**Regelquellen:** [Embercleave](https://mtg.wtf/card/eld/120/Embercleave), [Twinferno](https://mtg.wtf/card/dmu/149/Twinferno), [Burning Inquiry](https://mtg.wtf/card/m10/128/Burning-Inquiry), [Lizard Blades](https://mtg.wtf/card/neo/153/Lizard-Blades) und [Wizards Commander-Format](https://magic.wizards.com/en/formats/commander).

---

## Historische V11-Analyse (gemergter Ausgangspunkt)
# Magar of the Magic Strings – Commander Bracket 3, V11 (2026-10-20)

**Historische V11-Liste:** [versions/2026-10-20-b3-v11.txt](versions/2026-10-20-b3-v11.txt) · **Snapshot:** [versions/2026-10-20-b3-v11.txt](versions/2026-10-20-b3-v11.txt) · **V10 byteidentisch bewahrt:** [versions/2026-10-20-b3-v10.txt](versions/2026-10-20-b3-v10.txt). Grundlage: V10-Branch aus PR #41, nicht die noch unveränderte main-V9.

## Ziel und Entscheidung

Das Deck priorisiert **Manafarbverfügbarkeit, zielgenaue Suche, Schutz und garantierte Kampftreffer** vor weiterer großer Zauberspruch-Dichte. Magars Goad-/Wheel-/Bloodchief-Identität bleibt intakt; es handelt sich um **vier begründete Tauschpaare**, nicht einen Neuaufbau.

| V10 heraus | V11 hinein | Funktion und erwarteter Gewinn | Stärkstes Gegenargument |
|---|---|---|---|
| Peer into the Abyss | **Anger** | Anger im Friedhof + eigener Mountain gibt **allen** eigenen Kreaturen Eile, einschließlich **im eigenen Zug** erzeugter Magar-Puppen. Für den entscheidenden ersten Treffer entfällt dann oft ein kompletter Zug Wartezeit. **Unmarked Grave**, Entomb, Vile Entomber und Final Parting können Anger gezielt in den Friedhof legen. | Peer war ein starker einmaliger Mass-Draw- oder Halbierungs-Zauber als kostenlose Magar-Kopie; Anger ohne Mountain oder Friedhofszugang ist eine teure 2/2-Kreatur. |
| Call Forth the Tempest | **Grim Tutor** | Universaltutor für {1}{B}{B} sucht zuverlässig jede fehlende Karte – von Schutz oder Farbquelle bis Discard-/Evasion-Engine. Im Gegensatz zu zufälligen Topkarten verbessert er Konsistenz. Als Magar-Kopie wiederholbar; 3 Lebensverlust pro Cast bleiben. | Call Forth war ein einzigartiger **Cascade, cascade**-Haymaker und ein einseitiger Board-Sweeper. Wir verlieren eine spektakuläre, wiederholbare Siegoption. |
| Vandalblast | **Untimely Malfunction** | {1}{R}-Instant kombiniert Artefaktzerstörung, **Umleitung genau eines gezielten Zaubers/einer Fähigkeit**, oder verhindert, dass bis zu zwei Zielkreaturen blocken. Schützt Magar oder ebnet **vor Blockerdeklaration** den Puppen den Weg. | Vandalblast überladen für {4}{R} zerstört sämtliche gegnerischen Artefakte – ein in artefaktlastigen Runden bedeutender einmaliger Vorsprung. Diese Fähigkeit geht verloren. |
| Rogue's Passage | **Mount Doom** | Untappt und **zuverlässig {B} oder {R} gegen 1 Leben**; kein Artefakt als Voraussetzung. Ermöglicht regelmäßiger die {1}{B}{R}-Magar-Aktivierung als eine farblose Quelle mit vier Mana teurer Evasion. | Verlust einer absolut universellen, wenn auch teuren, Unblockbar-Landfähigkeit; Mount Doom ist **kein Mountain** und aktiviert Anger selbst nicht. |

## Anger-Timing – nicht pauschal ein ganzer Zug schneller

- Magar darf für {1}{B}{R} auch im gegnerischen Endsegment aktiviert werden. Eine dort entstandene Puppe darf im nächsten eigenen Zug bereits **ohne Anger** angreifen.
- **Anger verbessert das andere Zeitfenster entscheidend:** Werden durch Magar erst **während des eigenen Zugs** eine oder mehrere Puppen erzeugt, können sie mit Anger + Mountain **noch in diesem Zug** angreifen. Ohne Haste müssten sie bis zum nächsten eigenen Zug warten.
- Die aktuelle Manabasis enthält **sechs echte Mountain-Karten**: Badlands, Blood Crypt, Smoldering Marsh, Raucous Theater und 2× Mountain. Vier Fetchlands können gezielt Mountain-Duals finden (Bloodstained Mire, Polluted Delta, Marsh Flats, Scalding Tarn); Prismatic Vista kann einen Basis-Mountain suchen. Mount Doom besitzt keinen Mountain-Subtyp.
- Anger ist **Kreatur**, kein Magar-Puppenziel. Sie muss über Anger selbst, Faithless Looting, Anje, Mask of Memory, Bitter Reunion, Fable, Big Score, Demand Answers, Wheels, Dredge oder Friedhofstutoren im Friedhof liegen. Wenn Gegner den eigenen Friedhof exilieren, endet ihre Haste-Wirkung.
- **Wechselwirkung mit Rise of the Dark Realms:** Rise bringt **auch Anger** aus unserem Friedhof aufs Spielfeld zurück. Damit endet der globale Haste-Effekt von Anger sofort; die gemeinsam reanimierten Kreaturen können deshalb nicht allein dank Anger sofort angreifen. Für einen Massenangriff im selben Zug ist z. B. die bereits enthaltene **Bitter Reunion** erforderlich, deren Opferfähigkeit allen eigenen Kreaturen für den Zug Haste gibt.
- **Ransack the Lab bleibt bewusst:** Es kostet richtig **{1}{B} (zwei Mana)**, schaut drei Karten an, nimmt eine auf die Hand und legt zwei in den Friedhof. Die frühe Fremdbehauptung, es koste drei Mana, war falsch. Gerade mit Anger und mehreren Spells als Friedhofszielen wäre sein Verlust schlecht. Grim Tutor ersetzt ausdrücklich **nicht** Ransack.

## Prioritäten und bewusst erhaltene Pakete

**Mana:** 36 feste Länder, sieben frühe Mana-Artefakte, Jet/Mox-Beschleuniger mit möglichen Game-Changer- oder Farbproblemen nicht blind aufnehmen. Mount Doom erhöht die Verfügbarkeit der beiden Farben ohne Reduktion der Länderanzahl; Jeska's Will, Birgi, Storm-Kiln Artist, Big Score, Waste Not, Face-Breaker und Black Market Connections bleiben als Beschleunigungs-Engines.

**Suchen/Setup:** Demonic Tutor, Gamble, Grim Tutor (universell); Entomb, Unmarked Grave, Vile Entomber, Final Parting (Friedhof); Increasing Ambition (als Magar-Kopie mindestens ein Tutor); Faithless Looting, Ransack the Lab, Doom Whisperer, Ripples of Undeath, Stinkweed Imp, Anje und Mask of Memory als Kartenauswahl/Friedhofsvorbereitung.

**Schutz:** Lightning Greaves, Swiftfoot Boots, Deflecting Swat, Malakir Rebirth, Plaza of Heroes, Silver Shroud Costume und ausgerüstetes Conqueror's Flail bleiben. Untimely Malfunction erweitert den Schutz gegen **einzelne zielende gegnerische Zauber oder Fähigkeiten**, nicht gegen nichtzielendes Removal/Wraths. Cavern of Souls schützt das farbentsprechend bezahlte Wirken des Minotaur-Kommandeurs, nicht die aktivierte Fähigkeit. Kaya's Ghostform (Tod **und** Exil) und Mithril Coat (dauerhaft gegen Zerstörung) bleiben Kandidaten, aber es wird kein bewährter Evasion-Slot für redundanten Schutz geopfert.

**Evasion und Goad:** Key to the City, Key to the Side-Door, Thieves' Tools, Prowler's Helm, Whispersilk Cloak, Silver Shroud Costume, Dauthi Embrace, Traitor's Clutch, Access Tunnel, The Black Gate und Embercleave bleiben; Untimely kommt zusätzlich hinzu. **Disrupt Decorum ist unantastbar.** Magars verdeckte Puppen besitzen Stärke 3, und Verstärkungen darüber können Thieves' Tools und Access Tunnel unbrauchbar machen.

**Wincons:** Incendiary Command + Wheel of Fortune + Dark Deal + Waste Not + Liliana's Caress + Bloodchief Ascension; Blood for the Blood God!; Breach the Multiverse und Rise of the Dark Realms; Disrupt Decorum als stetige Goad-/Politik-Engine. Beide entfernten teuren Zauber werden als bewusst verlorene, bedingt wiederaufzunehmende Alternativen geführt. Mirkwood Bats und Mindcrank bleiben ausgeschlossen.

## Formale Daten und Bracket 3

**100 Karten**: Magar + 8 weitere Kreaturen + 19 Artefakte + 8 Verzauberungen + 28 Instant/Sorcery + 36 feste Länder; Malakir Rebirth ist als Instant/MDFC gezählt. Singleton außer 3 Swamp und 2 Mountain. **Game Changers unverändert: Demonic Tutor, Gamble, Jeska's Will (3/3).** Die vier Neuzugänge sind Rakdos-kompatibel, Commander-legal und nach der aktuellen offiziellen Einordnung keine Game Changers. Keine beabsichtigten frühen 2-Karten-Infinite-Combos, Massenlandzerstörung, Extra-Turn- oder Extra-Combat-Schleifen. Die strukturelle GitHub-CI prüft nicht vollautomatisch Oracle/Bracket/Partie-Winrate.

## Codex-Review #41: Sachfehler korrigiert

Das bereits vorhandene V10-Review wies korrekt darauf hin: **Undying Malice und Feign Death schützen Magar auch vor Opferung und tödlicher Widerstandsreduktion, wenn Magar dadurch tatsächlich stirbt** (er landet im Friedhof). Die Rückkehr ist gegebenenfalls gegen andauerndes -X/-X instabil. Sie retten ihn **nicht vor Exil** und nicht vor dem Exilersatz der Magar-Puppen. Die folgenden historischen V10-Absätze wurden an dieser Stelle inhaltlich korrigiert; es handelt sich ausdrücklich nicht um eine neue Deckkarte.

**Regelgrenzen:** Untimely Malfunction muss seinen „can't block“-Modus **vor der Blockerdeklaration** wirksam machen; als durch Kampfschaden erst nach dem Blocken ausgelöste Magar-Kopie verhindert es denselben Block nicht nachträglich. Die Umleitung funktioniert nur für einen Zauber/eine Fähigkeit mit **genau einem Ziel**. Anger gewährt Haste lediglich, solange es im Friedhof und ein Mountain unter eigener Kontrolle ist.

**Quellen:** [Anger](https://mtg.wtf/card/jud/77/Anger), [Grim Tutor](https://mtg.wtf/card/m21/103/Grim-Tutor), [Untimely Malfunction](https://mtg.wtf/card/dsk/161/Untimely-Malfunction), [Mount Doom](https://mtg.wtf/card/ltr/258/Mount-Doom), [Ransack the Lab](https://mtg.wtf/card/mh1/103/Ransack-the-Lab), [offizieller Commander-Bracket-Standard](https://magic.wizards.com/en/formats/commander).

## Erweiterter Kreis (derzeit nicht eingebaut)

1. **Kaya's Ghostform:** {B}, einmaliger Schutz vor Sterben oder Exil des Magar. Negativpunkt: Vorab-Aura, Shroud-Konflikt, kein Schutz vor Bounce; erst bei Removal-lastiger Meta zusätzlich.
2. **Mithril Coat:** {3} Flash, dauerhafte Unzerstörbarkeit gegen zerstörende Wipes. Kein Exil-/Opfer-/Toughness-Schutz; erst bei häufigen Wraths.
3. **Imp's Mischief / Undying Malice / Feign Death:** günstige andere Schutzprofile; nicht blind vervielfachen.
4. **Dark Ritual:** kurzfristiger {B}{B}{B}-Schub für einen Turn-2-Magar, aber kein dauerhafter Ramp, rotes Mana bleibt erforderlich und es erzeugt keine Friedhofsziele.
5. **Spire of Industry:** bessere Alternative zu Rogue's Passage als farblose Utility-Länder, aber farbiges Mana nur mit eigenem Artefakt; Mount Doom ist für unseren Plan zuverlässiger.
6. **Grenzo, Havoc Raiser:** 2-Mana-Goad und fremde Bibliothekskarten nach Treffern. Stark, wenn der Kernplan schon funktioniert, aber nicht als erster Ermöglicher.
7. **Vandalblast:** bei Artefakt-Metas wieder aufnehmen; Untimely ersetzt ausdrücklich nicht den Overload-Masseneffekt.
8. **Call Forth the Tempest:** bei Bedarf mehr Spektakel/höheres Ceiling statt früherer Suche; Cascade, cascade bleibt einzigartig.
9. **Peer into the Abyss:** optionales hochriskantes Riesenziehen; aufgrund des neuen Haste-Enablers entbehrlicher.
10. **Reforge the Soul, Syphon Mind, Delirium Skeins:** zusätzliche Wheel-/Discard-Dichte erst bei nachgewiesen zu wenigen Auslösern.
11. **Lizard Blades:** Doppelschlag ohne Powerboost, aber Embercleave liefert gleichzeitig Trample/Flash; erst nach Matchup-Daten.
12. **Mindcrank und Mirkwood Bats:** weiterhin ausgeschlossen.

---

## Historische, korrigierte V10-Analyse (unterhalb nur zur Nachvollziehbarkeit)


# Magar of the Magic Strings – Bracket 3, V10

**Historischer Stand V10:** 20. Oktober 2026 · **Zugehörige Liste:** [versions/2026-10-20-b3-v10.txt](versions/2026-10-20-b3-v10.txt) (**nicht** das inzwischen aktualisierte current.txt) · **Commander:** Magar of the Magic Strings · Rakdos · Ziel **Bracket 3**, ohne Budgetgrenze. **Herkunft:** main ca085ba77fe27988043743da3bd547d1d08e1b4b (V9).

## Entscheidung und exakt zwei Kartenwechsel

| V9 heraus | V10 hinein | Erwarteter Gewinn | Stärkstes Gegenargument |
|---|---|---|---|
| **Brass's Bounty** ({6}{R}) | **Waste Not** ({1}{B}) | Zwei-Mana-Payoff für alle drei vorhandenen gegnerischen Hand-Resets (Wheel of Fortune, Dark Deal, Incendiary Command); erzeugt je abgeworfener gegnerischer Karte Zombies, schwarzes Mana oder Nachziehen. Viel früher spielbar und beim wiederholten Wheel explosiv. | Brass's Bounty erzeugt **garantiert** Schätze nach Anzahl unserer Länder, sobald es aufgelöst wird, und ist selbst ein starkes Magar-Puppenziel. Waste Not ist außerhalb gegnerischen Abwerfens wirkungslos; Schwarz allein bezahlt Magars rote Kosten nicht. |
| **In Garruk's Wake** ({7}{B}{B}) | **Rise of the Dark Realms** ({7}{B}{B}) | Eigenständige globale Wiederbelebung nach Disrupt-Decorum-Kämpfen und Breach the Multiverse. Als Magar-Puppenziel ohne neun Mana wiederholbar; unterstützt Kreaturen-Endspiel statt unsere defensive Goad-Politik durch Zerstören aller gegnerischen Kreaturen zu beenden. | Wake beseitigt einseitig sämtliche gegnerischen Kreaturen **und Planeswalker**, öffnet Angriffswege und erzeugt mit aktiver Ascension Friedhofsauslöser. Rise wird durch leere/geexilte Friedhöfe, Grafdigger's Cage und Graveyard-Hate geschwächt. |

**Nicht geändert:** Liliana's Caress, Incendiary Command, Bloodchief Ascension, Disrupt Decorum, Black Market Connections, Big Score, Mask of Memory, sämtliche Evasion-Karten, sieben frühe Manasteine und die 36 festen Länder. **Mirkwood Bats bleibt draußen; Mindcrank bleibt ausgeschlossen.** Der Schwerpunkt ist eine echte Ressourcensynergie und eine zusätzliche Siegachse, nicht die Zahl der Änderungen.

**Begründung für die Streichkandidaten:** Brass's Bounty ist ein sieben-Mana-Setupspell, während Waste Not bereits Turn 2 liegen und durch wiederholtes Incendiary Command Mana sowie Karten erzeugen kann. Der Verlust des garantiert verfügbaren Treasureregens bleibt ein ernsthafter Risiko-/Playtestpunkt. In Garruk's Wake ist der nach neun Mana am ehesten entbehrliche einseitige Boardwipe: Fire Covenant, Deadly Rollick, Call Forth the Tempest und die Evasion-Engine bieten Alternativen. Im schlimmsten Matchup (massive gegnerische Boarddominanz ohne volle Friedhöfe) ist Wake hingegen klar besser. **Rise ersetzt ausdrücklich nicht Incendiary Command.**

## Bewertungsmatrix aller priorisierten Kandidaten

Relative Beurteilung ohne behauptete Partietests: **+++** sehr hoch; **++** hoch; **+** situativ; **0** gering. Kosten sind reguläre Mana-Kosten; kostenlose Magar-Kopien sind nicht als regulärer Cast gewertet. Sämtliche aufgeführten Kandidaten sind Commander-legal, Rakdos-kompatibel, nach geprüfter Game-Changer-Liste keine zusätzlichen Game Changers.

| Rang | Kandidat | Synergie | Tempo / Kosten | Redundanz | Schutz | B3 | V10 / denkbarer Slot |
|---|---|---|---|---|---|---|
| 1 | **Waste Not** | +++ | früh, 2; ohne Wheel zunächst 0 | andersartige Ressourcenauszahlung, überschneidet sich mit Treasure-Mana | 0 | zulässig, 0 GC | **Einbauen statt Brass's Bounty** |
| 2 | **Mithril Coat** | ++ | mittel, 3 mit Flash; später Equip 3 | Greaves, Boots, Malakir Rebirth, Plaza of Heroes | ++ gegen Zerstörung/Wipes; 0 gegen Exil | zulässig, 0 GC | **Beobachten**, aktuell kein klar überlegenes Opfer |
| 3 | **Rise of the Dark Realms** | +++ | hart 9, als Magar-Kopie 0 | Breach reanimiert nur begrenzt, Rise alle Kreaturen | + indirekt durch Board | zulässig, 0 GC | **Einbauen statt In Garruk's Wake** |
| 4 | **Undying Malice / Feign Death** | ++ | früh, 1 | Malakir Rebirth; ein Einmal-Schutz mehr | ++ bei tatsächlichem **Sterben** auch durch Opfern oder Widerstand 0; nicht gegen Exil oder Magar-Puppen-Exilersatz; anhaltendes -X/-X beachten | zulässig, 0 GC | Beobachten; möglicher Big-Score-Slot zu teuer im Engine-Verlust |
| 5 | **Imp's Mischief** | ++ | früh, 2 + Lebensverlust | Deflecting Swat, einzelne Boots/Schutzoptionen | ++ auf Einzelzielzauber, 0 auf Sweeper/Abilities | zulässig, 0 GC | Beobachten gegen Counter-/Target-Meta |
| 6 | **Delirium Skeins** | ++ | mittel, 3, eigener Discard 3 | Wheel-/Discard-Paket | 0 | zulässig, 0 GC | Erweiterter Kreis, mangels Nachziehen riskant |
| 7 | **Syphon Mind** | ++ | mittel, 4 | Kartenziehen/Discard-Slots | 0 | zulässig, 0 GC | Erweiterter Kreis; ohne mehrere Gegner begrenzt |
| 8 | **Shadowspear** | + | 1 + Equip 2 | Evasion + Lifegain; Lifelink sonst selten | + Lebensgewinn | zulässig, 0 GC | Ablehnen: +1/+1 macht 3/3-Puppen zu 4/4 und deaktiviert Access Tunnel/Thieves' Tools |
| 9 | **Exquisite Blood** | ++ | langsam, 5 | zusätzlicher Lifegain neben Ascension | + indirekt | zulässig, 0 GC | Erweiterter Kreis; kein eigenes Setup |
| 10 | **Sorin's Vengeance** | + | langsam, 7, Magar-Kopie 0 | Blood for the Blood God! und Wheel-Drain | + 10 Leben | zulässig, 0 GC | Ablehnen, einzelner Gegner statt Mehrspielerskalierung |

## Schutzbilanz

- **Gezieltes Removal:** Lightning Greaves (Shroud), Swiftfoot Boots (Hexproof), Deflecting Swat (Zielumlenkung), Malakir Rebirth (Sterben), Plaza of Heroes (Hexproof + Indestructible), Silver Shroud Costume (kurzer Shroud-ETB); Conqueror's Flail verbietet gegnerische Zauber ausschließlich **in unserem Zug**, wenn ausgerüstet. Cavern of Souls schützt ausschließlich entsprechend bezahltes Wirken Magars, nicht Puppen, seine Aktivierung oder Magar-Kopien.
- **Zerstörung/Boardwipes:** Plaza of Heroes opfert sich für Schutz **bis Zugende**; Malakir Rebirth gibt einmalig eine Rückkehr nach dem Sterben. Mithril Coat wäre eine langfristige Absicherung, ist aber ohne klaren Einschnitt in Evasion/Setup nicht automatisch besser. Alle anderen Schutzkarten lösen Exil-, Opfer-, Bounce- oder -X/-X-Effekte nicht generell.
- **Puppen:** Face-down 3/3 ist eine **Karte**, kein Token und keine legendäre Kreatur. Ihre eigene Exil-Ersatzfähigkeit greift auch bei Zerstörung/Opfern. Undying/Feign/Rebirth bringen so eine Puppe **nicht zurück**. Mithril Coat kann nicht durch seinen ETB-Trigger an eine nichtlegendäre Puppe angelegt werden, reguläres Equip geht, schützt nur vor Zerstörung.
- **Aktivierung:** Magar muss zum Aktivieren existieren; wenn er *danach* entfernt wird, bleibt die Fähigkeit auf dem Stapel und kann bei weiterhin legalem Friedhofsziel aufgelöst werden. Sie kostet {1}{B}{R}, kein Tappen: Aktivierung im Endsegment des Gegners vor dem eigenen Zug ermöglicht einer neuen Puppe den Angriff im nächsten eigenen Zug. Exil des Ziels als Antwort verhindert die Auflösung mit diesem Ziel.
- **Counter und Friedhofshass:** Kopien werden gewirkt und können deshalb neutralisiert werden. Conqueror's Flail deckt nur unsere eigenen Züge ab; Rakdos Charm kann einen gegnerischen Friedhof exilieren, schützt nicht unseren. Das Deck bleibt gegen gezieltes Exil des eigenen Friedhofs anfällig. Die beste Antwort ist Diversifikation aus Hand-/Board-Engines und schnelles Umsetzen einer Puppe.

## Konsistenz des Gesamtdecks

**100 Karten:** Magar + 7 Kreaturen + 19 Artefakte + 8 Verzauberungen + 29 Instants/Sorceries + 36 feste Länder (Malakir Rebirth zählt als Instant/MDFC, **nicht** als festes Land). Singleton ausgenommen 3 Swamp und 2 Mountain. Die sieben frühen Manasteine sind Sol Ring, Arcane Signet, Rakdos Signet, Talisman of Indulgence, Fellwar Stone, Mind Stone, Liquimetal Torque. Die Farbfixierung basiert auf Rakdos-Doppelländern, Fetchlands und Fixing; Cavern kann für die **Fähigkeitskosten** nur farbloses Mana beitragen, sofern Magar bereits nichtlegendäre Farbmanaquellen benötigt. Das Deck benötigt häufig aufeinanderfolgend {B} und {R}; zusätzliche reine farblose Manaquellen sind keine Priorität.

**Setup:** Faithless Looting, Anje Falkenrath, Demand Answers, Big Score, Bitter Reunion, Fable of the Mirror-Breaker, Mask of Memory, Stinkweed Imp (Dredge), Ripples of Undeath, Ransack the Lab und Tutor-zu-Friedhof (Entomb, Unmarked Grave, Vile Entomber, Final Parting) bleiben vollständig. Das erlaubt neunmana-teure Sprüche früh als Magar-Ziele statt auf den Hand-Cast zu warten.

**Evasion:** Key to the City, Key to the Side-Door, Whispersilk Cloak, Prowler's Helm, Thieves' Tools, Silver Shroud Costume, Dauthi Embrace, Traitor's Clutch, Access Tunnel, Rogue's Passage, The Black Gate bleiben ungekürzt. Ausrüstung, die die Puppen-Stärke auf mehr als 3 erhöht, kann Access Tunnel und Thieves' Tools ausschalten; Conqueror's Flail bevorzugt an Magar.

**Waste Not als echte Engine:** Jede gegnerisch abgeworfene Landkarte erzeugt {B}{B}; jede Kreaturenkarte erzeugt einen 2/2 Zombie, jede andere Nichtland-Nichtkreaturenkarte zieht eine Karte. Bei z. B. drei Gegnern mit je fünf abgeworfenen Karten ergeben sich **15 Discard-Ereignisse**, nicht pauschal 15 Karten Draw: die tatsächlichen Kartentypen entscheiden. **Schwarzes Mana läuft am Ende des jeweiligen Schritts/der Phase ab:** Bei einem Wheel während des Kampfschadensschritts Magar-Aktivierungen sofort bezahlen, sofern auch rotes Mana vorhanden ist. Ein neuer Körper kann im selben bereits begonnenen Kampf nicht nachträglich angreifen. Ohne Wheel, freiwilligen gegnerischen Discard oder passende Removal-Interaktion hat Waste Not keinen Effekt.

**Defensive Politik:** Disrupt Decorum goadet gegnerische Kreaturen, damit Gegner einander angreifen; es verhindert nicht deren Blocken. Dadurch sterbende Kreaturen speisen Rise, während der wechselseitige Lebensverlust Bloodchief-Quest-Marken in gegnerischen Endsegmenten ermöglicht. In einer Viererrunde bei je fünf tatsächlichen gegnerischen Discards und aktivierten Bloodchief (3 Marken) + Caress entstehen 30 Lebensverlust durch Caress plus weitere 30 durch Ascension (zusammen 60 verteilt), und wir gewinnen 30 Leben. Waste Not addiert **Ressourcen**, keinen weiteren direkten Lebensverlust.

**Siegachsen:** (1) wiederholter Incendiary-Command-/Wheel-Discard mit Caress und Ascension; (2) wiederholtes Blood for the Blood God! mit 8 Schadenspunkten pro Gegner und Draw; (3) Breach the Multiverse plus Rise of the Dark Realms mit Kreaturenübermacht; (4) erfolgreiche große Puppenattacken und Embercleave-Doppelschlag; (5) Peer into the Abyss als extreme Kartenauswahl. Ohne verfügbare Friedhöfe bleibt der Wheel-Schaden eigenständig.

## Geprüfte Regelgrenzen

- **Kostenlose Kartenkopien:** Magar erzeugt einen Kopier-Zauber, der wirklich **gewirkt** wird. Alternative Kosten wie Overload/Flashback können nicht zusätzlich zu „ohne Manakosten“ gewählt werden; echte zusätzliche Kosten müssen weiter bezahlt werden. Cascade auf Call Forth the Tempest löst beim Wirken der Kopie aus; Mana Value bleibt der gedruckte Wert.
- **Increasing Ambition:** Der einfache Tutor ist sicher. Der Bonus für „aus einem Friedhof gewirkt“ ist bei Magars Spezialkopie kompliziert: CR 707.14 legt Eigenschaften nach dem letzten Zustand im Friedhof fest, benennt die *Zone, in der die Kopie entsteht*, aber nicht ausdrücklich. Daher **Doppeltutor nicht als garantierte Interaktion behandeln**; gesonderte Judge-/Regelklärung nötig. Auch mit nur einem Tutor ist die Karte nutzbar.
- **Bloodchief Ascension:** Maximal **eine** Quest-Marke je ausgelöstem Endsegment, wenn ein einzelner Gegner im betreffenden Zug mindestens zwei Leben verlor. Nach drei Marken wird pro echter in einen gegnerischen Friedhof gelangter **Karte** ausgelöst, auch bei gleichzeitigem Discard; Tokens ohne Karte zählen nicht. Liliana's Caress und Waste Not lösen unabhängig vom Verlassen der Hand aus; Replacement-Exil kann Ascension verhindern.
- **Reanimation:** Rise holt **alle Kreaturenkarten** aus **allen Friedhöfen** zu uns, Breach milled und holt pro Spieler maximal einen Kreaturen-/Planeswalker-Körper. Bloodchief-Trigger der durch Breach gemillten Karten werden unabhängig von der anschließenden Reanimation beim echten Friedhofseintritt erzeugt. Ersatz-Exil und Friedhofsverbote verringern die Wirkung.
- **Embercleave und Blocks:** Doppelschlag kann zwei Magar-Trigger liefern, wenn die Puppe in beiden Schadensschritten einem Spieler Kampfschaden zufügt. Erst nach Blockerdeklaration verliehene Unblockbarkeit/Trampelschaden machen geblockte Kreaturen nicht rückwirkend ungeblockt; Trample kann allerdings Schaden dem Spieler zuweisen, wenn die sonstigen Voraussetzungen erfüllt sind.
- **Legalität:** Geprüfte neue Karten haben Rakdos-kompatible Farbidentität und sind commander-legal; B3 benutzt genau drei aktuelle bekannte Game Changers: Demonic Tutor, Gamble und Jeska's Will. Deflecting Swat ist nach der 2025er Liste kein zusätzlicher Game Changer. Keine beabsichtigte frühe 2-Karten-Infinite Combo; Mindcrank + Bloodchief Ascension bleibt ausgeschlossen. Keine Mass Land Destruction/Extra-Turn-/Extra-Combat-Loops.
- **Grenze der automatisierten Tests:** Das bestehende Skript prüft Anzahl, Duplikate und Dokumentations-Links, **nicht** Oracle/Bracket, Multiplayer-Winrate oder praktische Performance. Diese Aussagen werden nur soweit über Karten-/Primärquellen bestätigt; keine Spieltests behauptet.

**Primärregeln:** [Wizards Comprehensive Rules, gültig ab 25.09.2026](https://media.wizards.com/2026/downloads/MagicCompRules%2020260925.txt), besonders CR 707.12/707.14, 118.9, 601, 903; [offizielles Commander-/Bracket-Konzept](https://magic.wizards.com/en/formats/commander); [Game-Changer-Update vom 21.10.2025](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-october-21-2025); [Update 09.02.2026](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-february-9-2026). Karten: [Waste Not](https://mtg.wtf/card/m15/122/Waste-Not), [Rise of the Dark Realms](https://mtg.wtf/card/fdn/183/Rise-of-the-Dark-Realms), [Mithril Coat](https://mtg.wtf/card/ltr/245/Mithril-Coat), [Magar](https://mtg.wtf/card/unf/263/Magar-of-the-Magic-Strings).

## Erweiterter Kreis / Rückwechsel nur nach nachgewiesenem Bedarf

1. **Mithril Coat:** Bei häufiger Zerstörung/Wraths nach den vorhandenen Schutzkarten zusätzlich einsetzen; mögliche Streichkandidaten zuerst Big Score (Verlust Friedhofsfilter + zwei Schätze) oder Black Market Connections (Verlust konstanten Value) kritisch vergleichen. Derzeit keine Überlegenheit belegt.
2. **Imp's Mischief:** Bei häufigen Counter-/Target-Spells stark; deckt keine nichtzielenden Sweeper.
3. **Undying Malice / Feign Death:** einmana-proaktiver Magar-Todesschutz, aber nur ein weiterer Einmal-Effekt neben Malakir.
4. **Syphon Mind / Delirium Skeins:** mehr eigene vs gegnerische Discard-Triggers; erst nach echten Wheel-/Hand-Daten aus Partien.
5. **Exquisite Blood:** gute Life-Engine, aber fünf Mana und selbst kein Setup.
6. **Brass's Bounty:** Wiederaufnahme, falls schwarze Waste-Not-Manaüberschüsse in realen Partien zu selten verwertbar sind und garantierter Treasure-Regen gebraucht wird.
7. **In Garruk's Wake:** Wiederaufnahme bei Meta mit vielen problematischen gegnerischen Boards/Planeswalkern oder wenig Kreaturenkarten in Friedhöfen.
8. **Shadowspear / Sorin's Vengeance:** gegenwärtig zu viele Evasion-/Siegachsenüberschneidungen.
9. **Mirkwood Bats / Mindcrank:** ausdrücklich weiterhin ausgeschlossen.

---

## Archiv: vollständige unveränderte V9-Analyse

Die folgende historische Dokumentation beschreibt **V9**, nicht den neuen V11-Kartenstand. Die byteidentische V9-Liste steht unter [versions/2026-10-20-b3-v9.txt](versions/2026-10-20-b3-v9.txt).

# Magar of the Magic Strings – Bracket 3, V9

**Historischer Stand V9:** 20. Oktober 2026 · **Zugehörige Liste:** [versions/2026-10-20-b3-v9.txt](versions/2026-10-20-b3-v9.txt) (**nicht** das inzwischen aktualisierte current.txt) · **Commander:** Magar of the Magic Strings · **Rakdos** · **Bracket 3**, ohne Budgetgrenze.

Die historisch letzte gemergte V8-Liste wurde vor den Änderungen **byteidentisch** archiviert: [versions/2026-10-20-b3-v8.txt](versions/2026-10-20-b3-v8.txt). Die vollständige Einzelbewertung der **32 ursprünglichen Instants/Sorceries** ist in der [V8-Analyse auf GitHub](https://github.com/alexdermohr/magic/blob/cec24c621e1157cdd3ea33cb803ec34a82dab761/decks/magar-of-the-magic-strings/analysis.md) nachlesbar.

## Zwei nachgeprüfte Kartentausche

| Heraus (V8) | Hinein (V9) | Mehrwert | Wichtigster Verlust |
|---|---|---|---|
| **Cathartic Reunion** – {1}{R} Sorcery | **Liliana's Caress** – {1}{B} Enchantment | Gegner verlieren **für jede einzelne abgeworfene Karte zwei Leben**. Mit `Wheel of Fortune`, `Dark Deal` und neu `Incendiary Command` eine zweite, billige Lebensverlust-Engine; die Auslöser können die drei Bloodchief-Quest-Marken erleichtern. | `Cathartic Reunion` konnte **zwei** beliebige Großzauber aus der Hand auf einmal in den Friedhof befördern und drei Karten nachziehen. Die V9 besitzt immer noch Faithless Looting, Bitter Reunion, Demand Answers, Big Score, Fable, Anje, Ransack, Wheel und Dark Deal als Setup. |
| **Rise of the Dark Realms** – {7}{B}{B} Sorcery | **Incendiary Command** – {3}{R}{R} Sorcery | Wähle **zwei** Modi. Beste Magar-Linie: **4 Schaden an einem Spieler/Planeswalker** plus alle Hände abwerfen und jeweils gleich viele Karten nachziehen. Drei Vorteile: bis zum eigenen Endsegment den Quest-Trigger sicherstellen, Gegnerhände ausräumen und selbst neue Friedhofsziele abwerfen. Dank Magar **kostenlos und wiederholbar** nach erfolgreichen Treffern. | `Rise of the Dark Realms` war eine mächtige **globale** Kreaturen-Reanimation, die bei gefüllten Friedhöfen sofort Partien entscheiden kann. `Breach the Multiverse` bleibt als große Reanimationslinie erhalten, bringt aber nicht alle Kreaturen gleichzeitig zurück. |

**Nur Sortierkorrektur:** `Traitor's Clutch` wurde vom bisherigen, fälschlich zwischen Kreaturen geführten Slot in die Spell-Gruppe verschoben. Es bleibt **im Deck**, keine dritte Kartenänderung.

## So funktioniert das neue Paket

### Früh: Liliana's Caress lädt Bloodchief Ascension

`Liliana's Caress` kostet {1}{B} und lautet „Whenever an opponent discards a card, that player loses 2 life.“ Bei mehreren gleichzeitig abgeworfenen Karten löst sie **für jede** separat aus. Schon eine abgeworfene gegnerische Karte erzeugt also mindestens zwei Lebensverlust und genügt an einem späteren Endsegment als Voraussetzung für **eine** Bloodchief-Quest-Marke. Auch wiederholtes Goad über **Disrupt Decorum** sorgt dafür, dass gegnerische Kämpfe in verschiedenen Zügen Quest-Fortschritt liefern.

**Wichtig:** Liliana's Caress verursacht **Lebensverlust, keinen Schaden**. Das zählt für Ascension trotzdem. `Bloodchief Ascension` erhält **maximal eine Marke pro Endsegment** (ein einzelner Gegner muss im selben Zug wenigstens 2 Lebenspunkte verloren haben), keine Marke pro Discard.

### Nach drei Marken: Wheels werden zu Schadens- und Lebensgewinn-Zaubern

Wird eine gegnerische Karte **in den Friedhof** abgeworfen, während beide Verzauberungen liegen und Ascension drei Quest-Marken hat, lösen **beide** aus: Liliana's Caress lässt diesen Gegner 2 verlieren; Bloodchief Ascension lässt ihn **weitere 2** verlieren und uns **2 Leben gewinnen**, sofern wir die optionale Fähigkeit nutzen.

In einer Viererrunde mit drei Gegnern, die jeweils **fünf** Karten abwerfen, ergeben 15 tatsächliche Discard-Ereignisse bei beiden aktiven Verzauberungen **60 gegnerischen Lebensverlust in Summe** (20 je Gegner) und **30 Lebenspunkte Gewinn für uns**. Das ist **keine Infinite Combo**, sondern skaliert mit den real abgelegten Karten. Wenn Karten wegen eines Ersatzeffekts nicht in den gegnerischen Friedhof gelangen, kann Bloodchief für diese Karten nicht auslösen; Liliana's Caress triggert durch den Discard dennoch.

### Incendiary Command: Magars neuer Fünf-Mana-Megazauber

Vier mögliche Modi (man wählt bei jeder erfolgreichen Magar-Kopie zwei):

- 4 Schaden an Zielspieler oder Planeswalker – typischerweise **einen gegnerischen Spieler**, sodass er im aktuellen Zug mindestens 2 Leben verliert.
- 2 Schaden an **allen** Kreaturen – im Normalfall vermeiden, weil es beschädigte Magar-Puppen treffen kann.
- **Ein** Nichtstandardland zerstören – kein Massenlandzerstörungsplan; nur situative Antwort auf ein gefährliches Utility-Land.
- Jeder Spieler **wirft seine Hand ab** und zieht danach so viele Karten, wie er abgeworfen hat – bestes Zusammenspiel mit Ascension, Caress und Stinkweed Imp.

Mit `Stinkweed Imp` im Friedhof kann eines der tatsächlichen Kartenziehen durch **Dredge 5** ersetzt werden. Anders als `Cathartic Reunion` benötigt `Incendiary Command` **keine zusätzlichen Abwurfkosten beim Wirken**, eignet sich also viel besser für eine kostenlose Magar-Zauberkopie. Es kann regulär bereits für fünf Mana gespielt werden statt der neun von Rise.

**Timing:** Der Magar-Kampfschaden ist schon verteilt, wenn die Command-Kopie gewirkt wird. Deren 4 Schaden oder das Wheel helfen daher **nicht nachträglich gegen den Block**, wohl aber beim nächsten Angriff und bei Bloodchiefs Quest-Marken.

## Was ausdrücklich erhalten bleibt

- **`Disrupt Decorum`: unverhandelbar.** Goad hält fremde Kreaturen beschäftigt, verhindert viele Gegenangriffe und kann die Quest-Marken auch in gegnerischen Zügen aufbauen.
- **`Mirkwood Bats` ist weiterhin ausgeschlossen.** Keine neue teure Token-Drain-Nebenlinie.
- **`Mask of Memory`, `Key to the City`, `Key to the Side-Door`, `Prowler's Helm`, `Thieves' Tools`, `Whispersilk Cloak`, `Silver Shroud Costume`, `Dauthi Embrace`, `Traitor's Clutch`, `Embercleave`, `Conqueror's Flail`** und die Evasion-Länder bleiben.
- **`Breach the Multiverse`** millt in der Viererrunde zehn Karten pro Gegner und bringt je einen Kreaturen-/Planeswalker-Körper zurück. Mit aktiver Ascension und je zehn tatsächlich in gegnerischen Friedhöfen ankommenden Karten bis zu **60 Lebensgewinn** für uns.
- **`Blood for the Blood God!`, `Call Forth the Tempest`, `Brass's Bounty`, `In Garruk's Wake`, `Peer into the Abyss` und `Increasing Ambition`** bleiben erhalten.

## Alternative Kandidaten – bewusst nicht gleichzeitig geändert

| Karte | Grund | Zurückhaltung |
|---|---|---|
| [Waste Not](https://mtg.wtf/card/c16/117/Waste-Not) | {1}{B}: Verwandelt fremde Discards je nach Kartentyp in Zombies, Mana oder Kartenziehen. **Sehr starker nächster Value-Kandidat**, besonders mit nun drei Wheels. | Ohne Wheel oder gegnerischen Discard zunächst völlig wirkungslos; würde weitere Non-Engine-Slots beanspruchen. |
| [Syphon Mind](https://mtg.wtf/card/ons/172/Syphon-Mind) | Jeder Gegner wirft eine Karte ab, wir ziehen pro Discard eine Karte; mit beiden Verzauberungen zwei Lebensverlust-/Lifegain-Auslöser je echter gegnerischer Karte. | Vier Mana und nur **eine** gegnerische Karte pro Spieler; als Magar-Puppe eher moderater Effekt. |
| [Kederekt Parasite](https://mtg.wtf/card/con/48/Kederekt-Parasite) | {B} Kreatur, mit eigenem rotem Permanent verliert jeder Gegner bei jedem eigenen Kartenziehen 1 Leben; Wheels werden noch gefährlicher. | Verletzliche 1/1; nur zwei gesicherte Mass-Draw-Spells plus Command. |
| [Delirium Skeins](https://mtg.wtf/card/dis/41/Delirium-Skeins) | {2}{B}, jeder wirft 3 Karten ab; sehr großer Ascension-Caress-Effekt. | Ohne Bloodchief-/Caress-Engine auch eigener Kartennachteil und sehr oppressives Hand-Management. |
| [Syphon Soul](https://mtg.wtf/card/cns/127/Syphon-Soul) | {2}{B}: Zwei Schaden an jedem Gegner und Lebensgewinn entsprechend – direktes Quest-Setup, auch als Magar-Ziel. | Als Magar-Haymaker weniger wirkungsvoll als die neuen Engine-Zauber. |

## Formale Prüfung und Bracket

**100 Karten:** 1 Commander, 7 weitere Kreaturen, 19 Artefakte, **7 Verzauberungen**, **30 Spontanzauber/Hexereien**, 36 feste Länder. `Malakir Rebirth` ist als Instant gezählt, hat aber zusätzlich eine Landrückseite. `Traitor's Clutch` ist bei den Instants/Sorceries einsortiert.

**Drei unveränderte Game Changers:** `Demonic Tutor`, `Gamble`, `Jeska's Will`. `Liliana's Caress` und `Incendiary Command` sind Commander-legal und keine Game Changers. **Kein Mindcrank**: Mit aktivierter Ascension wäre das eine frühe Zweikarten-Infinite Combo, die nicht zum Bracket-3-Ziel passt. Keine beabsichtigten Extra-Combat-/Extra-Turn-Endlosschleifen oder Massenlandvernichtung.

**Offizielle Formatquelle:** [Commander und Game Changers](https://magic.wizards.com/en/formats/commander). **Kartentexte:** [Liliana's Caress](https://mtg.wtf/card/m11/103/Lilianas-Caress), [Incendiary Command](https://mtg.wtf/card/lrw/179/Incendiary-Command), [Bloodchief Ascension](https://mtg.wtf/card/zen/82/Bloodchief-Ascension).

Die GitHub-CI überprüft Struktur und Index-Links, **nicht** die komplette Oracle-Legalität aller 100 Karten oder reale Mehrspielersiege. Es werden keine Playtests/Winrates behauptet.


## Commander-Update 2026-12-14 (Clash)

- Demonic Tutor → Diabolic Tutor: Universelle Suche ohne GC; Entomb/Gamble als spezifischer Friedhofszugang, Jeska's Will als Motor.

100 Karten, Singleton und Game-Changer-Kartengrenzen nach datierter Regelbasis geprüft; die alte Liste bleibt byteidentisch erhalten. Scryfall hat alle neuen Karten am 14.12.2026 als Commander-legal gemeldet, einschließlich Griselbrand und Sylvan Primordial. Vollständige Oracle-/Kombinationsprüfung und Spielabnahme getrennt dokumentieren; kein behaupteter Winrate-Nachweis.
