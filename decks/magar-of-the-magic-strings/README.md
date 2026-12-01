# Magar of the Magic Strings — V18 · gezielter Puppenschutz

**Stand: 01.12.2026 · Commander Bracket 3.** [current.txt](current.txt) entspricht [V18](versions/2026-12-01-b3-v18.txt). Gegenüber der zuletzt auf main integrierten V16 genau ein Kartentausch: **Kaya's Ghostform → Dark Dabbling**. Auf ausdrücklichen Nutzerwunsch bleiben **Bedlam und Grim Tutor** erhalten. Die im noch offenen PR #169 vorgeschlagenen V17-Tausche gegen Glaring Spotlight und Hit the Mother Lode werden zurückgenommen; V17 bleibt als historischer, nicht auf main integrierter Vorschlag erhalten.

Dark Dabbling schützt bei Spell Mastery auch Magars verdeckte Kreaturen gegen geeignete Zerstörungseffekte und zieht eine Karte. Kein Schutz gegen Exil, Opfer oder -X/-X; drei statt ein Mana. Bedlam bleibt als dauerhafte symmetrische Evasion, Grim Tutor als präziser Universaltutor. 99 Karten gegenüber V16 unverändert, 100 Karten, 36 feste Länder, bisherige drei Game Changers unverändert. Kein neuer vollständiger Legalitätscheck oder Multiplayer-Test.

---

# Historischer V17-Vorschlag (nicht auf main integriert)

# Magar of the Magic Strings — V17 · Schutz und Ressourcenmotor

**Aktiver Stand: 01.12.2026 · Commander Bracket 3.** [current.txt](current.txt) entspricht [V17](versions/2026-12-01-b3-v17.txt); [V16](versions/2026-10-21-b3-v16.txt) bleibt unverändert.

| Heraus | Hinein | Nutzen / Trade-off |
|---|---|---|
| Kaya's Ghostform | Dark Dabbling | Regeneration einer Zielkreatur, Karte ziehen, bei zwei Instants/Sorceries im Friedhof alle übrigen eigenen Kreaturen regenerieren. Ziel muss legal bleiben; kein Schutz gegen Exil, Opfer, -X/-X oder „can't be regenerated“. Drei statt ein Mana. |
| Bedlam | Glaring Spotlight | Ein Mana Aufbau, drei Mana und Opfer für gruppenweite Unblockbarkeit und Hexproof in diesem Zug. Vor Blockerdeklaration aktivieren. Kein symmetrisches Blockverbot; dafür nur einmal nutzbar statt dauerhaft. |
| Grim Tutor | Hit the Mother Lode | Discover 10 plus getappte Schätze in Höhe der Differenz zum Manawert der entdeckten Karte. Magar-Kopien können wiederholt weiteres Setup finanzieren. Sieben Mana aus der Hand, Verlust eines präzisen Universaltutors. |

36 feste Länder, sieben Manaartefakte, 100 Karten, Singleton außer Basics; drei bisherige Game Changers (Demonic Tutor, Gamble, Jeska's Will) unverändert. Alle verbindlichen Wheel-/Discard-/Goad-/Payload-Karten einschließlich Big Score bleiben erhalten. Keine absichtliche frühe Infinite-Combo ergänzt. Magars Puppen sind Karten, keine Tokens, und werden bei Verlassen des Spielfelds exiliert. Dark Dabbling verhindert geeignete Zerstörung, holt jedoch keine exilierten Karten zurück. Spotlight vor Blockern aktivieren, Hexproof schützt nicht vor nichtzielenden Wipes. Die Schätze von Hit the Mother Lode kommen getappt; kein sofortiger Ramp durch diese Schätze ohne Enttapp-Effekt.

Quellen: [Magar](https://mtg.wtf/card/unf/514/Magar-of-the-Magic-Strings), [Dark Dabbling](https://mtg.wtf/card/uma/91/Dark-Dabbling), [Glaring Spotlight](https://mtg.wtf/card/gtc/229/Glaring-Spotlight), [Hit the Mother Lode](https://mtg.wtf/card/lci/375/Hit-the-Mother-Lode), [Commander-Brackets](https://magic.wizards.com/en/formats/commander). Gezielter Kartentext- und Strukturcheck, keine neue vollständige Oracle-/Bannlistenprüfung und keine gemessenen Playtests. Die frühere ausführliche Analyse in analysis.md bleibt historische V16-Dokumentation.

---

# Historische README bis V16

# Magar of the Magic Strings — V16 · wiederholbare Puppen-Evasion

**Aktuelle Commander-Bracket-3-Liste, 21.10.2026:** [current.txt](current.txt) ist byteidentisch zu [V16](versions/2026-10-21-b3-v16.txt). Die bereits gemergte [V15](versions/2026-10-21-b3-v15.txt) und alle älteren historischen Versionen bleiben unverändert.

## V15 → V16: genau ein Kartentausch

| Heraus | Hinein | Vorteil | Verlust |
|---|---|---|---|
| **Traitor's Clutch** — {4}{B}, Flashback {1}{B}, nur ein Shadow-Angriffsfenster | **Prowler's Helm** — {2}, Ausrüsten {2} | Dauerhafte Evasion für beliebige Magar-Puppen: Nur Kreaturen mit dem Typ **Wall** können blocken. Nach dem Anlegen fallen für spätere Angriffe derselben Puppe keine neuen Aktivierungskosten an. | 4 Gesamtmana vor dem ersten Treffer; Equip nur zu Hexerei-Zeiten; kein Sofortzauber für {1}{B} aus dem Friedhof und kein Schutz gegen Removal. Walls dürfen weiterhin blocken. |

**Warum der Helm trotz früherer Streichung?** Der historische Tausch Prowler's Helm → Burning Inquiry schuf den nötigen frühen Wheel-/Discard-Platz. Jetzt wird stattdessen ausdrücklich **Traitor's Clutch** entfernt; **Burning Inquiry bleibt**. Damit erhalten wir einen unabhängig vom Friedhof funktionierenden, wiederholbaren Trefferweg. Die vorherige Clutch gibt außerdem +1/+0 und kann dadurch mit Stärke-3-Bedingungen von Thieves' Tools und Access Tunnel kollidieren; Helm verändert die Stärke nicht.

Im eigenen Hauptsegment eine durch Magar im vorherigen gegnerischen Endsegment geschaffene 3/3-Puppe ausrüsten, dann ungeblockt außer von Walls angreifen. Der Helm kostet pro neu auszurüstender Puppe erneut {2}, aber nicht für jeden Folgeangriff derselben Puppe. Helm ist kein Magar-Friedhofsziel und gibt weder Hexproof noch Haste; dafür bleiben Lightning Greaves, My Precious, Anger und die weiteren Schutz-/Evasionstücke erhalten.

**Gegenkandidaten:** Trailblazer's Boots kostet ebenfalls 2+2, scheitert aber gegen Gegner ohne Nichtstandardland. War Cadence verlangt zusätzliche {X}{R}-Zahlungen und Gegner dürfen Blockkosten bezahlen. Dauthi Embrace verlangt {B}{B} je Benutzung; Dauthi Trapper ist eine verletzliche tappende Kreatur. Bei keinem ist der erste und jeder weitere Treffer ohne weitere Voraussetzungen verlässlicher.

**Unverändert:** Big Score, Disrupt Decorum, Anger, In Garruk's Wake, Twinferno, sämtliche Wheel-/Waste-Not-/Bloodchief-Karten, 36 Länder und sieben Manaartefakte. Die 100 Karten enthalten nun **18 Artefakte und 29 Instants/Hexereien**. Von den 64 Nichtländern inklusive Commander sinkt die Summe der Manawerte von V15 184 auf **V16 181**. Drei Game Changers bleiben Demonic Tutor, Gamble und Jeska's Will; Prowler's Helm ist kein Game Changer. Keine bewusste frühe Infinite-Combo.

[Oracle: Helm](https://mtg.wtf/card/ths/219/Prowlers-Helm) · [Oracle: Clutch](https://mtg.wtf/card/tsp/137/Traitors-Clutch) · [Magar-Rulings](https://www.mtg.wtf/card/unf/171/Magar-of-the-Magic-Strings) · [Commander-Brackets](https://magic.wizards.com/en/formats/commander). Die Bewertung ist keine gemessene Multiplayer-Winrate und keine vollständige Live-Oracle-Prüfung aller Karten.

---

# Historische V15-README unverändert

Alle historischen Versions- und Git-Status-Angaben ab hier gelten nur für ihren damaligen Stand; aktive Version ist V16 oben.

# Magar of the Magic Strings — V15 · früher zum geschützten Puppentreffer

**Aktueller Stand: 21. Oktober 2026 · V15 · Rakdos · Ziel oberer Bracket-3-Rand.** [Aktive 100 Karten](current.txt) = [byteidentischer V15-Snapshot](versions/2026-10-21-b3-v15.txt). [V14](versions/2026-10-20-b3-v14.txt) bleibt unverändert. Die [vollständige V15-Analyse](analysis.md) enthält den V14/V15-Kostenvergleich, 42 konkrete Kandidaten und eine neue Matrix mit **100 einzeln bewerteten Slots einschließlich aller Basics**.

**Genau vier Änderungen am bestehenden V14-Deck; 96 Slots unverändert:**

| Heraus | Hinein | Zweck und Preis |
|---|---|---|
| Oriq Loremage | Dragon's Rage Channeler | Frühes Surveil für R statt vier Mana und Tap-Wartezeit; verliert genaue wiederholbare GY-Suche. |
| Liquimetal Torque | Coldsteel Heart | Weiterhin sieben frühe Manaartefakte, eine gewählte echte Farbe statt C; kommt getappt. |
| Increasing Ambition | Shred Memory | Transmute für 1BB findet 24 andere MV-2-Karten; alternativ GY-Exil. Enger als ein Universaltutor. |
| Whispersilk Cloak | [My Precious](https://mtg.wtf/card/hob/271a/My-Precious) | Gleiche {3}+Equip {2} = 5 Mana, **2 Leben je Equip**. Hexproof statt Shroud erlaubt eigene Zielzauber; optional Adventure und legendäres Opfer für Mount Doom. |

36 feste Länder und 17 Artefakte bleiben; die MV-Summe sinkt 190 → 184: 64 Nichtländer inklusive Commander, Ø MV 184/64 = 2,875; ohne Commander 181/63 = 2,87301587. Alle verbindlichen Karten bleiben: **Disrupt Decorum, Anger, In Garruk's Wake, Twinferno sowie Wheel of Fortune, Dark Deal, Incendiary Command, Burning Inquiry, Liliana's Caress, Waste Not und Bloodchief Ascension**. Mindcrank und Mirkwood Bats bleiben draußen. Bedlam und Final Parting bleiben nach Kosten-/Funktionsvergleich bewusst erhalten. My Precious verbessert bei gleicher Evasion-/Schutzdichte die eigene Zielbarkeit; 2 Leben bei jedem Equip/Umrüsten belasten das Budget neben Black Market Connections und Painlands zusätzlich.

**Big Score bleibt verbindlich erhalten.** Für {3}{R} plus eine Karte abwerfen als zusätzliche Kosten legt es gezielt einen großen Instant/Sorcery oder Anger in den Friedhof, zieht zwei neue Karten und erzeugt zwei Schätze, die jeweils B oder R liefern können. Auch jede kostenlose Magar-Copy verlangt weiterhin eine Abwurfkarte; vier Mana aus der Hand bleiben ein realer Preis. Der recherchierte Kandidat **Dark Ritual wird abgelehnt und ist nicht enthalten**: B → BBB bringt +2 Nettomana als Einmaltempo, aber kein Rot. Dafür gingen wiederholbares Looting, Schatz-Fixing und die tiefe Setup-Synergie von Big Score verloren. Die Version bleibt V15; es entsteht keine V16.

**Playplan:** Frühe B/R-Quellen und Schutz bereitlegen, mit Entomb/Unmarked Grave, Looting oder anderem Discard eine große Instant/Sorcery in den Friedhof bringen. Magar kostet **1BR**, jede Aktivierung nochmals **1BR**, ohne Tap und zu Instant-Speed. Im letzten gegnerischen Endsegment eine Puppe bauen und im eigenen Zug Evasion vor der Blockerdeklaration einsetzen. Alternativ erlauben **Anger im GY + eigener Mountain** oder andere Eile auch frisch im eigenen Zug erzeugten Puppen den Angriff. Der erste Spielerhit ermöglicht eine kostenlose **gewirkte** Zauberkopie; Wheels, Schätze und Waste Not finanzieren danach weitere endliche Puppen. Das ist ein Setupplan, keine belegte Turn-X-Siegrate.

**Regelrelevante Grenzen:**

- Puppen sind farblose, namenlose, nichtlegendäre **3/3-Karten ohne Kreaturentyp**, keine Tokens. Ihr Exilersatz greift beim Verlassen des Felds, **nicht** automatisch nach dem Treffer. Double Strike kann zwei Spielerhits und zwei Magar-Trigger liefern. Neue Puppen werden nicht nachträglich Angreifer eines laufenden Kampfs.
- Kopien werden gewirkt und sind counterbar; Zusatzkosten wie Discard/Opfer bleiben fällig. Eine Shred-Copy transmutiert nicht. Increasing Ambitions GY-Bonus ist weiterhin nicht als gesichert angesetzt. Caverns Spezialmana finanziert passende Kreaturencasts, für Magars Aktivierung nur ihr C-Modus; Plaza liefert mit Magar auf dem Feld auch B/R für seine Fähigkeit.
- **My Precious: Hexproof + unblockbar** sperrt gegnerische Ziele auf die ausgerüstete Kreatur und erlaubt eigene Twinferno-, Traitor's-Clutch-, Malakir-Rebirth- und Equip-Ziele. Zusätzliches Greaves-/Costume-Shroud blockiert eigene Ziele weiterhin. Rebirth holt Puppen wegen ihres Exilersatzes dennoch nicht zurück. Hexproof/Shroud verhindern keine nichtzielenden Wipes; das Equipment selbst bleibt angreifbar. Tools/Tunnel benötigen die passende Stärke; Flail bevorzugt an Magar. Bedlam verhindert dauerhaft **auch unsere Blocks**; Goad ersetzt Evasion nicht und schützt im Duell nicht verlässlich.
- [Allure of Power](https://mtg.wtf/card/hob/271b/Allure-of-Power): optionaler Instant für **{1}{B} plus Kreaturopfer als zusätzliche Kosten**, Draw 2; bevorzugt entbehrlichen Körper statt Payload-Puppe opfern. Nach erfolgreichem Adventure Equipment später regulär aus dem Exil wirken; kein kostenloses Anlegen. Im GY ist My Precious Artefakt MV 3, **kein Magar-Ziel** ([offizielle Adventure-Regeln](https://magic.wizards.com/en/news/feature/the-hobbit-release-notes)).
- **Mount-Doom-Reserve:** {5}{B}{R}, {T}, Mount Doom und ein legendäres Artefakt opfern, **nur zu Hexerei-Zeiten**. My Precious erfüllt das Opfer, Cloak nicht. Bis zu zwei Kreaturen bei Auflösung **nichtzielend** auswählen, Rest zerstören; auch eigene übrige Puppen werden dadurch exiliert, Unzerstörbarkeit verhindert Zerstörung. Sieben Mana aus anderen Quellen plus Land und Equipment: teurer Backup-Wipe, kein Hauptplan ([offizielle LTR-Regelklärung](https://magic.wizards.com/en/news/feature/the-lord-of-the-rings-tales-of-middle-earth-release-notes), [Kartentext](https://mtg.wtf/card/ltr/343/Mount-Doom)).
- Rise reanimiert auch Anger und beendet dessen Friedhofs-Haste. Bereits angreifende Puppen bleiben im Kampf; neu reanimierte Kreaturen brauchen andere Eile, z. B. Bitter Reunion. Ghostform/Rebirth auf Magar verlangen, dass er für die Rückkehr in der betreffenden Zone bleibt; Wahl der Kommandozone verhindert die Rückkehr. Der Puppen-Exilersatz verhindert Todesschutz-Rückkehr.

**Echte Checks und Grenzen:** Struktur, Singleton, Snapshot-/Historien-Identität, Matrixabgleich, Repo-Tests, `git diff --check` und die exakte Vier-Dateien-Grenze sind lokal bestanden (**70 Repo-Tests**); Belege und Prüfgrenzen stehen in der Analyse. Manuelle Farb-/Combo-Prüfung: Rakdos, keine identifizierte frühe Zweikarten-Infinite, keine Extrazugschleife oder Landverweigerungsstrategie. Incendiary Commands Nonbasic-Modus ist eine Einzelantwort, kein wiederholter Mana-Lock.

Nach den erneut geöffneten offiziellen [GC-/Bracket-Belegen Oktober 2025](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-october-21-2025) und [Februar 2026](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-february-9-2026) bleiben im manuellen Abgleich **Demonic Tutor, Gamble und Jeska's Will (3)** die GC. Die [aktuelle Wizards-Seite](https://magic.wizards.com/en/formats/commander) bestätigt maximal drei GC in B3, ihre vollständige Accordion-Liste war im Textabruf nicht extrahierbar. Der gezielte [Big-Score-Kartentext](https://mtg.wtf/card/j22/498/Big-Score) wurde gelesen; Scryfall lieferte erneut 403. **Kein vollständiger Live-Oracle-, Bannlisten- oder Live-GC-Datenbankcheck wird behauptet**. Quellen, Prüfgrenzen und die beiden durchgerechneten Big-Score-Linien stehen in [analysis.md](analysis.md). Keine realen Playtests oder Winrates behauptet.

**Git-/PR-Nachweis:** Die Beibehaltung von **Big Score** anstelle von Dark Ritual ist in [Commit ed088f87](https://github.com/alexdermohr/magic/commit/ed088f87aec3b56627c1cb56c35e81f31c5f2794) eingecheckt und auf dem GitHub-Branch deck/magar-b3-v15-20261021 veröffentlicht. Sie ist Bestandteil von [PR #48](https://github.com/alexdermohr/magic/pull/48). Diese Angaben bestätigen den veröffentlichten Kartenstand, nicht einen bereits erfolgten Merge; der aktuelle PR-/main-Status muss gesondert live geprüft werden. Die historische Ritual-Fassung ist nicht die aktive V15-Liste.

---

# Historische README – vollständige bisherige Fassung unverändert

Ab hier gelten Versionsbezeichnungen, „aktuell“-Verweise und Prüfbehauptungen nur für die jeweiligen historischen Stände; aktive Liste und maßgebliche Zusammenfassung sind die V15-Angaben oben.

# Magar of the Magic Strings — Puppentheater der unmöglichen Zauber

**Aktueller Stand:** 20. Oktober 2026 · **V14** · Rakdos Commander · **Bracket 3 / Upgraded** · kein Budgetlimit.

- [current.txt](current.txt) — einzige aktuelle, direkt importierbare 100-Karten-Liste.
- [analysis.md](analysis.md) — V14: Auf Garruks Pfad statt Feuriges Abkommen; V13-Gesamtprüfung und historische V12–V9-Analysen.
- **Echte Snapshots:** [V1](versions/2026-10-19-b3-v1.txt), [V2](versions/2026-10-19-b3-v2.txt), [V3](versions/2026-10-19-b3-v3.txt), [V4](versions/2026-10-19-b3-v4.txt), [V5](versions/2026-10-19-b3-v5.txt), [V6](versions/2026-10-20-b3-v6.txt), [V7](versions/2026-10-20-b3-v7.txt), [V8](versions/2026-10-20-b3-v8.txt), [V9](versions/2026-10-20-b3-v9.txt), [V10](versions/2026-10-20-b3-v10.txt), [V11](versions/2026-10-20-b3-v11.txt), [V12](versions/2026-10-20-b3-v12.txt), [V13](versions/2026-10-20-b3-v13.txt), [V14](versions/2026-10-20-b3-v14.txt).


## V14 – Auf Garruks Pfad zurück ins Puppentheater

**Fire Covenant / Feuriges Abkommen raus; In Garruk's Wake / Auf Garruks Pfad rein.** Die Hexerei für `{7}{B}{B}` zerstört alle gegnerischen Kreaturen und Planeswalker, lässt unsere Puppen und Magar aber stehen. Als erfolgreich notierter Magar-Zauber lässt sie sich nach jedem Treffer **kostenlos als Kopie wirken**. Sterbende gegnerische Kreaturen können für **Rise of the Dark Realms** zurückgeholt werden und **Bloodchief Ascension** auslösen.

**Trade-off:** Statt frühzeitigem flexibel verteiltem Instant-Schaden durch Fire Covenant haben wir einen neunmana-teuren Zauber auf der Hand, wenn das Magar-Setup fehlt. Die beim Kampfschaden gewirkte Kopie entfernt erst **nach** dem Treffer das gegnerische Board; sie räumt nicht rückwirkend vorherige Blocker aus dem Weg. Bedlam erleichtert den Treffer, macht aber auch unsere Blocker unbrauchbar; Disrupt Decorum hält gegnerische Kreaturen beschäftigt, bis Wake sie beseitigt.

**Unverändert:** Anger, Oriq Loremage, Bedlam, Burning Inquiry, Kaya's Ghostform, Wooded Foothills, Twinferno, 36 feste Länder, sieben günstige Mana-Artefakte, die bestehenden Tutoren und alle drei vorhandenen Game Changers (Demonic Tutor, Gamble, Jeska's Will). Keine beabsichtigte frühe Infinite-Combo. Die [V13-Liste](versions/2026-10-20-b3-v13.txt) bleibt unverändert, [V14](versions/2026-10-20-b3-v14.txt) entspricht der aktiven [current.txt](current.txt). Details und Risiken in [analysis.md](analysis.md).

---
## Historische V13 – Friedhof, Evasion und Schutz gezielt verstärkt

**Fünf konkrete Tausche zur historischen V12:** Doom Whisperer → **Oriq Loremage** (wiederholbarer präziser Friedhofstutor für vier Mana); Dauthi Embrace → **Bedlam** (alle eigenen Puppen unblockbar, allerdings kann auch niemand für uns blocken); Prowler's Helm → **Burning Inquiry** (ein rotes Mana, Discard-Auslöser auch bei leeren Gegnerhänden); Stinkweed Imp → **Kaya's Ghostform** (ein schwarzes Mana, Magar-Rückkehr beim Sterben oder direkten Exil); Bojuka Bog → **Wooded Foothills** (Landtempo, rotes/schwarzes Fixing und Mountain-Zugang für Anger).

**Begründete Risiken:** Bedlam ist *symmetrisch*: Ohne Goad und bei nur einem Gegner ist es gefährlich. Es ersetzt zwei einzelne Evasionquellen nicht in jeder Partie. Oriq Loremage kann als Kreatur entfernt werden, bevor es mit {T} eine Karte in den Friedhof sucht; Doom Whisperer konnte ohne Tap wiederholt Surveil 2 leisten. Kaya's Ghostform ersetzt nicht den Dredge-5-Motor von Stinkweed Imp und schützt nicht vor Bounce. Wooded Foothills ersetzt eine eigenständige Friedhofsantwort; Rakdos Charm ist weiterhin vorhanden.

**Unverändert:** Twinferno statt Funkenspalter aus V12, Anger, Disrupt Decorum, sieben frühe Manaartefakte, Entomb/Unmarked Grave/Final Parting, Mask of Memory, Key to the City, Key to the Side-Door, Silver Shroud Costume, übrige Evasion, alle drei Wheels, Waste Not, Bloodchief Ascension, Liliana's Caress, Incendiary Command, Breach the Multiverse und Rise of the Dark Realms.

**Formale Prüfung:** 100 Karten, 36 feste Länder, Rakdos, Singleton außer Standardländern; drei unveränderte Game Changers (Demonic Tutor, Gamble, Jeska's Will). [V12-Snapshot](versions/2026-10-20-b3-v12.txt) bleibt unverändert; [V13-Snapshot](versions/2026-10-20-b3-v13.txt) ist die **historische** V13-Liste; nur der [V14-Snapshot](versions/2026-10-20-b3-v14.txt) entspricht [current.txt](current.txt). [Komplette Analyse, weitere Kandidaten und Rückwechselkriterien](analysis.md). Keine reale Winrate nachgewiesen.

---
## Historische V12 – Funkenspalter raus, Twinferno rein

**Genau ein Tausch zur V11:** Embercleave (Funkenspalter, {4}{R}{R}, Equip {3}) weicht **Twinferno** ({1}{R}, Instant). Twinferno gibt einer eigenen Puppe für diesen Zug Doppelschlag **oder** kopiert unseren nächsten gewirkten Instant-/Sorcery-Zauber des Zuges, insbesondere eine kostenlose Magar-Kopie nach erfolgreichem Kampfschaden. Dafür verlieren wir Embercleaves dauerhaften Doppelschlag und Trampelschaden. Den einmaligen Twinferno-Spruch rechtzeitig vor dem relevanten Kampfschaden spielen.

**Die weiteren Karten bleiben vorerst:** Big Score, Prowler's Helm, Bojuka Bog, Doom Whisperer und Dauthi Embrace sind die ersten Prüfslots; Increasing Ambition, Final Parting und Whispersilk Cloak sind teurer, haben aber deutlich einzigartigere Funktionen. Sämtliche Gegenargumente, Kosten, sinnvolle Alternativen und die Schutz-/Tutor-/Evasion-Abhängigkeiten sind in [analysis.md](analysis.md) dokumentiert.

**Unverändert:** Anger, Disrupt Decorum, Bloodchief Ascension, Liliana's Caress, Waste Not, Wheel of Fortune, Dark Deal, Incendiary Command, Breach the Multiverse, Rise of the Dark Realms, sieben frühe Manaartefakte und die übrige Evasion. **Genau 100 Karten**, 36 Länder, drei Game Changers. Die [V11](versions/2026-10-20-b3-v11.txt) bleibt als echte historische Liste erhalten; [V12](versions/2026-10-20-b3-v12.txt) ist die damalige historische V12-Liste; die aktive [current.txt](current.txt) ist seit V13 aktualisiert.

---
## Historische V11 – Früherer Puppentreffer und höhere Zuverlässigkeit

**Vier Tauschpaare zur V10:**
1. **Peer into the Abyss → Anger:** Anger im Friedhof + kontrollierter Mountain gibt allen eigenen Puppen **Haste**, sodass sie auch dann noch im selben Zug zuschlagen können, wenn Magar sie erst im eigenen Zug erzeugt.
2. **Call Forth the Tempest → Grim Tutor:** Universaltutor zum zuverlässigen Finden von Anger-Setup, Schutz, Evasion oder Discard statt eines weiteren teuer zu wirkenden Haymakers. Die zwei verlorenen Big-Spells sind im [erweiterten Kreis](analysis.md) vermerkt.
3. **Vandalblast → Untimely Malfunction:** {1}{R} für zielgenaue Umleitung, Artefaktentfernung oder bis zu zwei nichtblockende Kreaturen. **Vor der Blockerdeklaration** wirken; gegnerische Artefakt-Boards können jetzt nicht mehr für {4}{R} einseitig gewiped werden.
4. **Rogue's Passage → Mount Doom:** immer ungetapptes Land für {B}/{R} gegen 1 Leben, keine Artefaktvoraussetzung; verliert die teure, aber universelle Evasion-Aktivierung.

**Beste Magar-Linie:** Magar T3 mit fixiertem Schwarz-Rot; Anger über Unmarked Grave, Entomb oder Looting in den Friedhof; in unserem Zug {1}{B}{R} für eine große Sorcery-Puppe aus dem Friedhof bezahlen; dank Mountain sofort mit Key to the City/Key to the Side-Door/Silver Shroud Costume für den ersten kostenlosen Copy-Cast angreifen. Alternativ wie bisher im gegnerischen Endsegment aktivieren und im folgenden Zug regulär angreifen; in dieser Linie bringt Haste keine zusätzliche Runde.

**Schutz und Suche:** Greaves, Boots, Malakir Rebirth, Plaza of Heroes, Conqueror's Flail und Deflecting Swat bleiben; Untimely ergänzt flexible Reaktion und Evasion. Grim Tutor ergänzt Demonic Tutor/Gamble/Final Parting/Increasing Ambition. **Ransack the Lab bleibt**: Es kostet {1}{B}, nicht drei Mana, und bereitet den Friedhof mit zwei Karten für nur zwei Mana vor.

**Unberührt:** Disrupt Decorum (Goad), Bloodchief Ascension, Liliana's Caress, Waste Not, Wheel of Fortune, Dark Deal, Incendiary Command, Blood for the Blood God!, Breach the Multiverse, Rise of the Dark Realms, Mask of Memory und die gesamte übrige Evasion-Engine. Keine neue frühe Infinite-Combo, genau drei Game Changers. Exakt **100 Karten**, **36 Länder**. V10 bleibt als [byteidentischer Snapshot](versions/2026-10-20-b3-v10.txt) erhalten; [V11-Snapshot](versions/2026-10-20-b3-v11.txt) ist die damalige V11-Liste; die aktive current.txt bezeichnet seit V13 die neue Version.

**PR-Review-Korrektur:** Die ältere Analyse unterschätzte Undying Malice/Feign Death: Magar stirbt auch beim Opfern oder bei tödlicher Toughness-Reduktion und kommt nach Auslösen des Rückkehr-Triggers grundsätzlich zurück, sofern kein Exilersatz greift. Die neue Analyse behebt diese Fehlaussage. Details, Gegenargumente und Erweiterter Kreis in [analysis.md](analysis.md).

---

## Historische V10 – Waste Not und Rise of the Dark Realms

**Genau zwei Änderungen an V9:** **Brass's Bounty → Waste Not**, **In Garruk's Wake → Rise of the Dark Realms**. **Incendiary Command, Liliana's Caress, Bloodchief Ascension und Disrupt Decorum bleiben.** Das defensive Goad, alle Evasion- und aktuell verfügbaren Schutzmittel, die sieben Mana-Artefakte und 36 Länder bleiben erhalten.

**Waste Not** (2 Mana) erzeugt aus gegnerischen Discards bei unseren drei Wheels und wiederholten kostenlosen Wheel-Kopien je nach Kartentyp 2/2 Zombies, je Landkarte {B}{B} oder je Nichtland-/Nichtkreaturenkarte eine gezogene Karte. Ohne gegnerischen Discard tut es nichts. Nach einem Wheel im Kampfschadensschritt schwarzes Mana bei verfügbarem rotem Mana **noch im Schritt** in Magar-Aktivierungen investieren; ungenutztes Mana verfällt beim Schrittwechsel. Die neue Puppe kann erst später angreifen.

**Rise of the Dark Realms** (neun Mana normal) bringt **alle** Kreaturenkarten aller Friedhöfe unter unsere Kontrolle zurück und lässt sich als Magar-Puppe kostenlos wiederholt wirken. Das passt zu durch Disrupt Decorum gestorbenen Kreaturen und Breach the Multiverse. **In Garruk's Wake** war stattdessen ein einseitiger Kreaturen-/Planeswalker-Wipe; Verlust ist gegen große Boards relevant, aber Fire Covenant/Call Forth the Tempest/Deadly Rollick und die gesamte Evasion bleiben. Rise wird durch leere oder exilierte Friedhöfe stark geschwächt.

**Warum kein Mithril Coat?** Greaves, Boots, Deflecting Swat, Malakir Rebirth, Plaza of Heroes, Conqueror's Flail und Silver Shroud Costume sichern bereits mehrere Situationen ab. Coat gibt dauerhafte Unzerstörbarkeit an Magar, schützt aber weder vor Exil/Opfern/-X/-X noch über seinen ETB-Trigger die nichtlegendären Puppen. Ohne einen nachweislich schwächeren Slot werden weder zusätzliche Evasion noch Big Score oder Black Market Connections geopfert. **Mithril Coat und Imp's Mischief bleiben im erweiterten Kreis.**

**Bracket 3:** 100 Karten, 36 Länder, 29 Instants/Sorceries, genau drei bekannte Game Changers (Demonic Tutor, Gamble, Jeska's Will). Keine neue frühe 2-Karten-Infinite Combo. **Keine reale Multiplayer-Winrate verifiziert.** Details einschließlich aller zehn Kandidaten, Manaprüfung, Kosten/Regeln und Gegenargumente stehen in [analysis.md](analysis.md). V9 bleibt als [historischer Snapshot](versions/2026-10-20-b3-v9.txt) byteidentisch; [V10](versions/2026-10-20-b3-v10.txt) ist die unveränderte **historische V10-Liste**. Die historische V11-Liste liegt in [versions/2026-10-20-b3-v11.txt](versions/2026-10-20-b3-v11.txt); die einzige aktive Deckliste ist V14 in [current.txt](current.txt).

---

## Historische V7–V9-Entwicklung

## V7 – Zwei überprüfte Anpassungen

| V6 heraus | V7 hinein | Strategischer Grund |
|---|---|---|
| **Expedition Map** | **Key to the Side-Door** | Artefakt für {1}, dann **{2}, {T}: Eine beliebige Kreatur kann in diesem Zug nicht geblockt werden.** Wir benötigen keinen Landtutor und keine kostspielige Aktivierung von Rogue's Passage, um **einen** Magar-Treffer wiederholt zu erzwingen. |
| **Geier Reach Sanitarium** | **Cavern of Souls** | Benenne beim Eintritt **Minotaur**. Das daraus stammende Farb-Mana kann zum Wirken von Magar verwendet werden; dieser Kreaturenzauber kann dann nicht neutralisiert werden. Der neutrale Mana-Modus bezahlt auch das generische {1} seiner aktivierten Fähigkeit. Die tatsächliche Länderzahl bleibt 36. |

**Regelgrenzen:** Das Key muss **vor der Blockerdeklaration** aktiviert werden. Die zweite Fähigkeit (eine zusätzliche gleichnamige legendäre Karte abwerfen, um zwei zu ziehen) lässt sich mit nur einem Magar im Singleton-Deck normalerweise nicht nutzen; **das Key ist hier Evasion, keine Draw-Engine**. Cavern schützt **nur das Wirken eines Minotaur-Kreaturenzaubers**, für den sein Spezialmana ausgegeben wurde. Es schützt nicht Magars aktivierte Fähigkeit, die Puppen oder deren kostenlose Zauberkopien vor Counterspells; für die Aktivierung liefert Cavern nur {C}, kein rotes oder schwarzes Mana.

**Bewusste Kosten:** Expedition Map konnte außerdem besondere Länder suchen (z. B. Access Tunnel oder The Black Gate). Geier Reach Sanitarium bot wiederholbares gemeinsames Ziehen und Abwerfen ({2}, {T}); das entfällt. Das Deck hat jedoch schon zahlreiche billigere Discard-Möglichkeiten und priorisiert im Bracket-3-Spiel den **sicheren ersten Magar-Treffer** sowie den erfolgreichen Commander-Cast.

**Unverändert:** `Disrupt Decorum` bleibt als Goad-/Politik-Kern; `Mask of Memory`, `Traitor's Clutch`, `Conqueror's Flail`, alle weiteren Evasion-Ausrüstungen und alle übrigen Karten bleiben. `Mirkwood Bats` wird nicht wieder eingeführt.


## Historische V8-Änderung – Bloodchief Ascension

**Historischer V7→V8-Kartentausch (in V9 weiterhin enthalten):** `Thrill of Possibility` ({1}{R}, Instant) **raus**, `Bloodchief Ascension` ({B}, Enchantment) **rein**. `Demand Answers` ist ein weitgehend funktional überlegenes, ebenfalls enthaltenes Instant: gleicher Preis und Draw-2, aber zusätzlich die Option, anstelle von Discard ein Artefakt zu opfern. Faithless Looting, Cathartic Reunion, Ransack the Lab, Dark Deal, Fable, Anje und Mask of Memory liefern weiter ausreichend Friedhofsvorbereitung. Die günstige Ascension bringt erstmals einen eigenständigen, skalierbaren Lebensgewinn-Motor.

**Regeln:** Am Beginn **jedes** Endsegments gibt es **maximal eine** Quest-Marke, wenn in diesem Zug ein *einzelner* Gegner mindestens zwei Lebenspunkte verloren hat. Zwei Gegner mit je einem verlorenen Leben genügen nicht. Ab **drei Marken**: Jede echte Karte, die aus beliebiger Zone in den Friedhof **eines Gegners** gelangt, lässt diesen Gegner auf Wunsch zwei Leben verlieren und dich zwei Leben erhalten. Eigener Selbstmill, Tokensterben ohne echte Karten und das Exilieren fremder Karten liefern keine Ascension-Auslöser. Eine Verzauberung ist **kein** Magar-Puppenziel; wird sie selbst gemillt, fehlt im aktuellen Deck eine direkte Rückholung.

**Konkrete Abkürzungen:**
- **`Disrupt Decorum` bleibt:** gegnerische Kämpfe können für drei unterschiedliche gegnerische Endsegmente Quest-Marken liefern, sogar ohne dass wir selbst angreifen.
- **`Breach the Multiverse`:** Ein Treffer millt pro Gegner zehn Karten. Bei drei Gegnern mit je mindestens zehn Karten und aktivierter Ascension entsteht **20 Lebensverlust pro Gegner und 60 Lebensgewinn insgesamt** (30 echte Karten, 30 Trigger). Reanimation kommt zusätzlich hinzu.
- **`Wheel of Fortune` / `Dark Deal` / `Incendiary Command`:** Die gegnerischen Handkarten gelangen in die Friedhöfe. Eine Ascension mit drei Marken löst für **jede tatsächlich abgeworfene** gegnerische Karte separat aus; das Nachziehen selbst nicht.
- **`In Garruk's Wake`:** Zerstörte gegnerische Nichttoken-Kreaturen und Planeswalker geben Ascension-Auslöser, falls die Karten wirklich in die Friedhöfe gelangen. Eigene Puppen bleiben verschont. Wird Ascension selbst gleichzeitig zerstört, löst sie für dasselbe Ereignis nicht nachträglich aus.

**Bracket 3:** Ascension ist legal und **kein Game Changer**. Weiterhin exakt Demonic Tutor, Gamble und Jeska's Will als drei Game Changers. **Mindcrank** wird bewusst **nicht** hinzugefügt, denn zusammen mit aktiver Ascension bildet es eine frühe Zweikarten-Endlosschleife, die nicht dem Bracket-3-Auftrag entspricht.

Alle weiteren V8-Entscheidungen, insbesondere `Disrupt Decorum`, `Mask of Memory`, `Key to the Side-Door`, `Conqueror's Flail` und die Evasion-Länder, bleiben in V9 unverändert. `Mirkwood Bats` bleibt draußen.

**Vollständige historische Bewertung der 32 damaligen Instants und Sorceries:** [V8-Analyse](https://github.com/alexdermohr/magic/blob/cec24c621e1157cdd3ea33cb803ec34a82dab761/decks/magar-of-the-magic-strings/analysis.md). Die aktuelle V9-Bewertung steht in [analysis.md](analysis.md).


## V9 – Zwei neue Bloodchief-Synergien

**Exakt zwei Kartenwechsel:** `Cathartic Reunion` → **`Liliana's Caress`** ({1}{B}) und `Rise of the Dark Realms` → **`Incendiary Command`** ({3}{R}{R}). Beide Karten sind Rakdos-/Commander-legal und keine Game Changers.

- **Liliana's Caress:** Jede einzelne Karte, die **ein Gegner** abwirft, lässt genau diesen Gegner zwei Lebenspunkte verlieren. Mit drei Quest-Marken auf **Bloodchief Ascension** gibt derselbe Discard in den gegnerischen Friedhof zusätzlichen 2 Lebensverlust für den Gegner und **2 Lebensgewinn** für uns. `Wheel of Fortune`, `Dark Deal` und `Incendiary Command` sind die wichtigsten Auslöser.
- **Incendiary Command:** Ein Magar-Ziel ohne zusätzliche Wirk-Kosten. Meist werden die Modi **4 Schaden an einen Gegner** und **jeder Spieler wirft seine Hand ab und zieht dieselbe Anzahl Karten** gewählt. Der erste Modus bringt zuverlässig Quest-Fortschritt bei unserem nächsten Endsegment; der zweite füllt gegnerische Friedhöfe, löst beide Verzauberungen aus und bereitet neue Magar-Puppen vor.
- **Disrupt Decorum bleibt unverändert:** Gegnerische Kreaturen werden wiederholt goaded und beschäftigt gehalten. Bei gegenseitigen Kampfschäden erreichen die Gegner oft ohne unsere Hilfe die Bedingung für Bloodchief-Marken in mehreren Endsegmenten.
- **Mirkwood Bats bleibt ausgeschlossen.** Die gesamte Evasion-, Schutz- und Ausrüstungsengine bleibt erhalten.

**Trade-offs:** Cathartic Reunion konnte für {1}{R} gleich zwei teure Karten abwerfen und anschließend drei ziehen. Rise of the Dark Realms konnte alle Kreaturen aus allen Friedhöfen zurückbringen, oft ein Siegschlag. Die günstigeren V9-Karten erlauben dafür mehr aktive Synergien vor dem ersten kostenlosen Magar-Cast. `Breach the Multiverse` bleibt als große Reanimation im Deck.

**Kurzanleitung:** Ascension möglichst früh legen; anschließend mit `Disrupt Decorum`, normalen Kämpfen, `Blood for the Blood God!` oder Command ein Quest-Ziel erreichen. Währenddessen teure Spells in den Friedhof legen, Magar im gegnerischen Endsegment aktivieren, eine Puppe unblockbar machen und `Incendiary Command` wiederholt kostenlos wirken. **Caress** verstärkt den Handdruck schon vor der dritten Quest-Marke.

**Regelgrenze:** Liliana's Caress verleiht keinen Lifelink und erzeugt **keinen direkten Lebensgewinn**. Sie verursacht gegnerischen Lebensverlust. **Nur die separat aktive Bloodchief Ascension** gewinnt durch gegnerische Karten im Friedhof zwei Lebenspunkte pro Auslöser. Keiner der beiden neuen Zauber erzeugt eine Endlosschleife ohne weiteres Setup.

Details, genaue Regeln und bewusste Nichtänderungen: [V9-Analyse](analysis.md).


## Grundprinzip

Magars Fähigkeit kostet {1}{B}{R}, aber kein Tappen und ist nicht auf Hexerei-Geschwindigkeit beschränkt. **Aktiviere Magar möglichst im gegnerischen Endsegment unmittelbar vor deinem Zug.** Die so aus dem Friedhof verdeckt aufs Feld gebrachte Instant-/Sorcery-Karte ist eine echte **3/3-Kreatur**, kein Token. Sie darf im nächsten eigenen Zug ohne Eile angreifen.

Verursacht sie **Kampfschaden an einem Spieler**, kannst du eine Kopie der notierten Karte kostenlos **wirken** – auch eine Hexerei mitten im Kampf. **Zusätzliche Kosten** gelten weiterhin, und ein alternatives Wirken wie Overload lässt sich nicht gleichzeitig mit dem kostenlosen Wirken wählen. Eine Magar-Puppe ist farblos, namenlos, typelos und Manawert 0. Die notierte Information ist **nicht kopierbar**; die Reflection of Kiki-Jiki soll deshalb eher `Vile Entomber` als eine Magar-Puppe kopieren. Die Puppe geht beim Verlassen des Spielfelds ins Exil.

## Ablauf V9

1. **Mana und Friedhof:** 36 feste Länder, Sol Ring und sechs weitere frühe Mana-Artefakte. `Faithless Looting`, `Anje Falkenrath`, `Dark Deal`, `Ransack the Lab`, `Ripples of Undeath`, `Stinkweed Imp` und `Fable of the Mirror-Breaker` füllen den Friedhof. `Entomb`, `Unmarked Grave`, `Vile Entomber` und `Final Parting` legen gezielt den benötigten Spruch dort ab.
2. **Puppe aufbauen:** End-Step-Aktivierung {1}{B}{R} auf `Blood for the Blood God!`, `Brass's Bounty`, `Breach the Multiverse`, `Incendiary Command`, `In Garruk's Wake`, `Call Forth the Tempest`, `Peer into the Abyss`, `Increasing Ambition` oder `Disrupt Decorum`. `Bitter Reunion` und beide Boots ermöglichen bei Bedarf Angriffe mit einer erst im eigenen Zug entstandenen Puppe.
3. **Ersten Treffer absichern:** `Key to the City`, `Whispersilk Cloak`, `Prowler's Helm`, `Thieves' Tools`, `Silver Shroud Costume`, **`Key to the Side-Door`**, `Dauthi Embrace`, `Access Tunnel`, `Rogue's Passage` oder bedingt `The Black Gate`. **Neu:** `Traitor's Clutch` kann im Friedhof für nur **{1}{B} Flashback** erhalten und verleiht **Shadow** für diesen Zug – fast unblockbar gegen gewöhnliche Blocker. Aus der Hand kostet es dagegen {4}{B}; bevorzugt abwerfen oder millen. Flashback schickt die Karte anschließend ins Exil.
4. **Magar schützen:** `Lightning Greaves`, `Swiftfoot Boots`, `Deflecting Swat`, `Plaza of Heroes` und `Malakir Rebirth` auf den **echten Commander**. **Neu:** `Conqueror's Flail` für {2} + Equip {2} am besten an **Magar selbst**: Solange befestigt, können Gegner **während unseres eigenen Zuges keine Zauber wirken**. In gegnerischen Zügen und gegen gegnerische **aktivierte Fähigkeiten** schützt es nicht. Der +1/+1-Bonus je kontrollierter Farbe erhöht die Stärke der ausgerüsteten Puppe über 3 und würde damit `Thieves' Tools` und `Access Tunnel` sabotieren; deshalb besser nicht an die Puppe ausrüsten.
5. **Mehrfach-Treffer und Kartenwahl:** `Embercleave` verleiht mit Flash und direktem Anlegen Doppelschlag und Trampelschaden. Zwei erfolgreiche Kampfschaden-Segmente ermöglichen zwei Kopien desselben notierten Zaubers. **Neu: `Mask of Memory`** ({2}, Ausrüsten {1}) zieht bei Kampfschaden an einem Spieler zwei Karten und lässt eine Karte abwerfen; bei zwei erfolgreichen Kampfschadensschritten kann sie insgesamt vier ziehen und zwei abwerfen, wodurch neue große Magar-Zauber in den Friedhof gelangen. Nach dem Blocken angelegte Embercleave macht eine zuvor durch `Thieves' Tools` ungeblockte 3/3 nicht rückwirkend blockbar.
6. **Abschluss:** `Brass's Bounty` produziert weiterhin große Mengen Schätze als Mana für zusätzliche Magar-Aktivierungen, **ohne dass ein Token-Drain-Payoff nötig wäre**. Wiederholtes `Blood for the Blood God!` verursacht jeweils acht Schaden an allen Gegnern und zieht neue Karten. `Breach the Multiverse` und `In Garruk's Wake` dominieren Kreaturenpartien; `Incendiary Command` liefert statt der gestrichenen globalen Reanimation zusätzliche Quest-/Discard-Auslöser. Die **Mask of Memory** hält während erfolgreicher Angriffe die Hand voller Optionen, statt eine separate `Mirkwood Bats`-Engine zu benötigen.

## Disrupt Decorum: ausdrücklich behalten

`Disrupt Decorum` ist ein **Kernelement der defensiven Politik** und bleibt unverändert. Alle gegnerischen Kreaturen werden goaded und müssen soweit möglich andere Gegner angreifen. Als Magar-Puppe immer wieder ausgelöst hält der Zauber die Gegner beschäftigt, damit wir Ressourcen und sichere Angriffe vorbereiten können. Das ersetzt weder Unblockbarkeit für unseren unmittelbaren Angriff noch verhindert Goad bereits deklarierte Blocker.

## Increasing Ambition: Tutorkopie mit offener Herkunftsfrage

`Increasing Ambition` ist eine Hexerei für {4}{B}, die aus der Hand **eine** beliebige Karte sucht. **Wenn sie aus dem Friedhof gewirkt wurde**, sucht sie **zwei beliebige Karten**. Ob eine spezielle **Magar-Kopie** dabei als **aus dem Friedhof gewirkt** gilt, ist aus der ausdrücklich herangezogenen CR 707.14 allein nicht sicher: Die Regel legt ihre kopierten Eigenschaften anhand ihres letzten Zustands im Friedhof fest, bestimmt aber die Kopie-Entstehungszone nicht ausdrücklich. Den **zweifachen Tutor deshalb nicht als bestätigt einplanen**, bis ein regelkundiger Judge die Interaktion eindeutig geklärt hat. Ein sicherer einzelner Tutor pro Treffer bleibt dennoch stark. `Increasing Ambition` besitzt außerdem Flashback {7}{B}, falls sie normal im Friedhof liegt. Der Flashback-Fall beim tatsächlichen Wirken der Originalkarte aus dem Friedhof ist davon getrennt; eine konkrete digitale Plattform ist kein ausreichender Beleg für den Zwei-Karten-Bonus der Magar-Kopie.

## Risiken und Grenzen

- `Traitor's Clutch` mit Shadow ist **nicht vollständig unblockbar**: Kreaturen mit Shadow können blocken; aus der Hand sind fünf Mana teuer und nach Flashback wird es exiliert.
- `Conqueror's Flail` verhindert weder Interaktionen in fremden Zügen noch Fähigkeiten oder bereits auf dem Stapel liegende Sprüche. Der Effekt setzt eine ausgerüstete eigene Kreatur voraus und kann als Antwort auf Equip vor dem Anlegen unterbrochen werden.
- **Vier Karten aus V5 entfernt:** `Filth` (bedingtes globales Swampwalk), `Berserkers' Onslaught` (redundanter Fünf-Mana-Doppelschlag), `Sorin's Vengeance` (zehn Schaden an einem Ziel) und **`Mirkwood Bats`** (vier Mana teurer, vom Kampfschaden-Plan ablenkender Token-Drain). Die Bats wurden durch **`Mask of Memory`** ersetzt; alle anderen drei Änderungen aus V6 bleiben unverändert.
- Friedhofshass, ein früh entfernter Magar und nicht zugeteilte Kampftreffer bleiben zentrale Engpässe. Ohne echte Multiplayer-Partien ist eine höhere Winrate nicht belegt.

**Bracket 3:** Genau drei Game Changers: `Demonic Tutor`, `Gamble`, `Jeska's Will`. Keine beabsichtigten frühen Zwei-Karten-Infinite-Kombos, Extrazugketten oder Massenlandvernichtung.

**Quellen:** [Wizards Commander/Brackets](https://magic.wizards.com/en/formats/commander), [Magar und Rulings](https://mtg.wtf/card/unf/514/Magar-of-the-Magic-Strings), [Traitor's Clutch](https://mtg.wtf/card/tsp/137/Traitors-Clutch), [Conqueror's Flail](https://mtg.wtf/card/c16/53/Conquerors-Flail), [Increasing Ambition](https://mtg.wtf/card/dka/69/Increasing-Ambition), [Kartencopy-Regeldiskussion](https://www.reddit.com/r/mtgrules/comments/14sbe6w/).
