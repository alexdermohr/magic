# Riku of Many Paths — Upper Bracket 3, V2

Stand: 2026-12-13. Aktive Liste: `current.txt` (seit 22.12.2026 mit neuer Manabasis); unveränderlicher Snapshot vor dem Update: [V2](versions/2026-12-13-upper-b3-v2.txt). Ausgangspunkt: [V1](versions/2026-12-10-b3-v1.txt), SHA256 `f21510a79e0c5a413c3747325b60aa9b68ce421c8c32c023ae2dd702c8e52718`. V2 SHA256 `1b6e13600b88d92c6ddda1b24f540f14cf0e9b26c078152e2c06dbb99e1ecb30`.

## Manabasis-Update (22. Dezember 2026)

Aktive Liste: [current.txt](current.txt) · Vorgänger: [2026-12-13-upper-b3-v2](versions/2026-12-13-upper-b3-v2.txt). Nur Länder wurden getauscht, die Landzahl bleibt gleich.

| Raus | Rein |
| --- | --- |
| Rejuvenating Springs | **Tropical Island** |
| Training Center | **Volcanic Island** |
| Spire Garden | **Taiga** |
| Mountain | **City of Brass** |
| Island | **Mana Confluence** |

Die drei Original-Duals ersetzen Länder mit denselben Farben, haben aber Standardlandtypen: Fetchländer finden sie, und Tropical Island und Taiga gelten für Nature's Lore, Three Visits, Arbor Elf und Utopia Sprawl als Forest. City of Brass und Mana Confluence ersetzen je ein einfarbiges Standardland.

| Farben stimmen, sobald genug Länder da sind | vorher | jetzt |
| --- | ---: | ---: |
| Commander im Zug seines Manawerts | 93,9 % | **95,2 %** |
| Durchschnitt aller Zaubersprüche | 94,9 % | **96,0 %** |
| Quellen Blau / Rot / Grün | 24 / 23 / 25 | 25 / 24 / 27 |

100.000 simulierte Starthände mit zwei bis fünf Ländern, ohne Manasteine und Manakreaturen. Ein Fetchland zählt für jede Farbe, die es finden kann. Getappte Länder bremsen im Modell nicht. Es ist eine Rechnung, keine Siegquote; Partien gibt es dazu nicht.

**Preis:** Etwas mehr Lebenspunktverlust durch neue Fetchländer oder Schmerzländer und mehr Anfälligkeit für Hass auf Nichtstandardländer. Earthcraft enttappt nur Standardländer; davon bleiben 10 statt 12.

Game Changer unverändert. Die neuen Länder stehen nicht auf der Game-Changer- oder Bannliste der Repo-Policy vom 14.12.2026.

## Ziele und Änderungen

Schneller farbiger Ramp vor dem dreifarbigen Commander, Interaktion und modale Sprüche im gegnerischen Zug, Token als Mana- und Kartenressource. Kein beabsichtigtes Infinite, keine Extrazugkette, keine Massenlandverweigerung. Vierersitz-Midrange, nicht cEDH. Budget nicht begrenzt; maximal drei Game Changer. Die Modaldichte sinkt bewusst zugunsten effizienter Entwicklung und unabhängiger Payoffs; eine noch stärker ramporientierte Liste wäre ohne Spielbeleg nicht gerechtfertigt.

**21 Nichtland-Zugänge:** Birds of Paradise, Delighted Halfling, Utopia Sprawl, Wild Growth, Arbor Elf, Bloom Tender, Earthcraft, Enduring Vitality, Stormcatch Mentor, Seedborn Muse, Rhystic Study, Skullclamp, Vivi Ornitier, Purphoros, God of the Forge, Flame of Anor, Defend the Rider, Prismari Charm, Test of Priorities, Heritage Reclamation, Heroic Intervention, Swan Song.

**21 Nichtland-Abgänge:** Talisman of Curiosity, Talisman of Impulse, Rampant Growth, Murmuring Mystic, Docent of Perfection // Final Iteration, Shark Typhoon, Eternal Witness, You Find Some Prisoners, You Come to a River, Titania's Command, Cryptic Command, Verdant Confluence, Collective Defiance, Temur Charm, Inscription of Abundance, You See a Guard Approach, Hull Breach, Confounding Riddle, Mishra's Command, Decisive Denial, Pongify.

**Manabasis:** Flooded Strand, Polluted Delta, Bloodstained Mire, Windswept Heath, Verdant Catacombs, Arid Mesa ersetzen Flooded Grove, Kessig Wolf Run, Dreamroot Cascade, Stormcarved Coast, Rockfall Vale, Hinterland Harbor. Ein Island wird ein Forest. 37 Länder plus Bala Ged Recovery als optionales getapptes Land, neun Fetchlands, zwölf Basics (5 Forest, 4 Island, 3 Mountain), drei Shocklands, Ketria Triome. Kein rein farbloses Utility-Land. Das entfernt konditionale Taplands und das farblose Kessig Wolf Run; Fetchlands sind flexibel, aber kosten Leben, können angegriffen werden und sind ohne verfügbare Ziele keine Manaquellen. Utopia Sprawl nur an Forest; Arbor Elf braucht Forest. Triome früh nur bei vertretbarem Tempo.

## Ramp und Ressourcen

Primäre Ramp-/Kostenreduktionskarten unter derselben Zählkonvention: 10 -> 16. Sechs nominelle Ein-Mana-Rampkarten (Sol Ring, Birds, Halfling, Sprawl, Wild Growth, Arbor Elf) statt einer. Sol Ring allein bezahlt keinen Bestandteil von Rikus GUR-Kosten; Halfling erzeugt frei einsetzbar nur farbloses Mana, farbiges Mana für legendäre Sprüche. Bloom Tender erzeugt mit Riku GUR, nicht automatisch ohne ihn. Nature's Lore, Three Visits, Farseek bleiben als zuverlässiger Landramp; Farseek-Ziel kommt getappt. Zwei Talismane und Rampant Growth werden durch effizientere Entwicklung ersetzt; Arcane Signet und Talisman of Creativity erhalten die Sol-Ring-Startlinie.

Earthcraft: ungetappten Vogel als Aktivierungskosten tappen, auch mit Einsatzverzögerung; enttappt ausschließlich ein Standardland. Mit Wild Growth/Utopia Sprawl an einem Basic ergibt das zusätzliches Mana, nicht automatisch eine Endlosschleife. Enduring Vitality macht alle eigenen Kreaturen zu farbigen Manaquellen, benötigt für deren T-Fähigkeiten jedoch grundsätzlich Haste oder überwundene Einsatzverzögerung; Tod als Kreatur kann ihn als Enchantment zurückbringen, Exil nicht. Stormcatch Mentor und Goblin Anarchomancer reduzieren nur generische Kosten geeigneter Sprüche, auch bei zusätzlichen modalen Kosten. Storm-Kiln Artist, Vivi und Jeska's Will sind zusätzliche situative Manaengines, nicht in der 16er-Zahl doppelt gezählt. Vivi liefert nur einmal pro eigenem Zug UR-Mana und skaliert mit Noncreature-Spells. Seedborn Muse (GC) vervielfacht das verfügbare Mana über gegnerische Züge, nicht gespeichertes Mana über Phasengrenzen. Neben Jeska's Will und Rhystic Study belegt sie den dritten GC-Platz.

Modaler Ramp bleibt mit Atarka's Command (Land aus der Hand, nicht aus Bibliothek), Return from the Wilds, Dance of the Tumbleweeds, Prismari Command, Archdruid's Charm, Jeska's Will und situativ Great Train Heist erhalten. Kein Umdeuten von Land-Fixing in Ramp. Rhythmus: früh grüne Quelle und Ramp, GUR für Riku, Mana für Interaktion freihalten, Seedborn möglichst mit nutzbaren Instant-Zügen spielen. Rhystic Study und Skullclamp liefern unabhängigen Kartenvorteil; 1/1-Vögel können mit Clamp zwei Karten bringen, aber zusätzliche Toughness verhindert den sofortigen Tod. Rikus Exilkarten müssen bezahlt werden und haben ihr eigenes Zeitfenster.

## Schutz, Interaktion und Gewinnplanung

Defend the Rider ist ein modaler Ein-Mana-Schutz (eigenes Permanent erhält Hexproof und Indestructible) oder Token. Test of Priorities ist modales Cantrip oder verzögertes Blink für eine Kreatur; bei Commander-Exil den Rückkehrpfad bewusst erhalten, kein Schutz gegen ungezielten Exil-Wipe. Heroic Intervention schützt vor Zerstörung und Zielwahl, nicht Opfer/Exil. Swan Song ist effiziente nichtmodale Interaktion mit begrenzten Zielen und gegnerischem Vogel als Kosten. Prismari Charm: Surveil/Draw, kleine Schadensoption oder Bounce. Flame of Anor kann bei Riku als Wizard zwei Modi wählen; auch Harmonic Prodigy kann den Wizard-Bedingungswert liefern. Heritage Reclamation ergänzt Graveyard-Interaktion und Karte, alternativ Artifact-/Enchantment-Removal. Rikus Trigger zählen die gewählten Modi; normale Spell-Kopien sind nicht gewirkt.

Siege: Balmor und Season of Gathering verstärken fliegende Token, Great Train Heist ermöglicht einen zusätzlichen Kampf, Fiery Confluence und Guttersnipe liefern Multiplayer-Schaden, Vivi wachsenden Druck und Purphoros, God of the Forge, zwei Schaden je neu eintretender anderer eigener Kreatur an jeden Gegner. Letzterer bietet eine nichtkampfabängige Linie auch gegen Blocker; braucht tatsächlich Tokenproduktion. Harmonic Prodigy/Veyran erhöhen geeignete Trigger. Mehrere unabhängige Payoffs sind wichtig, aber Murmuring Mystic, Docent und Shark Typhoon sind zu langsam für ihre Redundanz; teure Confluences/Commands mit niedrigerem situativem Nutzen weichen billiger Interaktion und Ramp. Keine feste Combo-Suchlinie. Sublime Epiphany, Mystic/Fiery Confluence und Seasons bleiben wertvolle Mana-Sinks. Gegen Wipes nur so viel Board aufbauen wie nötig; Clamp, Rhystic und Riku liefern Wiederaufbau. Keine Garantie gegen schnelleres Bracket 4.

## Geprüfte Alternativen (2026-12-13)

Aktuelle Scryfall-Suchen wurden vollständig paginiert: 623 günstige Kandidaten (mv<=2, nicht Land, Ramp-Tags oder Mana-/Kosten-/Landsuchtexte), 40 potentiell rampende modale Instant/Sorcery-Kandidaten, 1701 breite Engine-Kandidaten (mv>=3, darunter viele irrelevante Treffer), zusätzlich 184 günstige modale Instants/Sorceries. Suchheuristiken sind keine beweisbar vollständige semantische Klassifikation jedes legalen Oracle-Texts. Die Namen der Shortlist und Texte wurden direkt per Collection geprüft.

- Llanowar Elves/Elvish Mystic/Fyndhorn Elves: zusätzliche gute G-Dorks, aber Birds, Halfling und Forest-Auren/Arbor liefern mehr farbige Flexibilität bzw. Synergie. Gene Pollinator/Springleaf Drum benötigen zweite ungetappte Ressource, Badgermole Cub kann mit Dorks/Vitality gut skalieren, bleibt jedoch stärker boardabhängig. Carpet of Flowers abhängig von Islands der Gegner. Exploration/Burgeoning ohne ausreichenden Landnachschub nicht zuverlässig. Lotus Petal/Chrome Mox verlieren Karten; Chrome Mox wäre zusätzlicher GC. Mana Vault/Ancient Tomb primär farblos und GC. Keine vierte GC-Karte.
- Cryptolith Rite kostet weniger als Enduring Vitality, jedoch ohne dessen Kreaturenkörper/Wiederkehr; Earthcraft nutzt neue Tokens sofort. Sorcerer Class braucht zwei Investitionen bis zum Mana-Modus, nur UR für Instants/Sorceries, attraktiver Reservekandidat. Elven Chorus teuer und nur begrenzter Zugriff auf Kreaturen. Goblin Electromancer wäre dritter Reducer; Stormcatch Mentor bringt Prowess/Haste. Kinnan verdoppelt Nichtlandmana, ist hier ohne genügend entsprechende Quellen kein Muss. Vivi ist eigener Mana-/Damage-Payoff.
- Glimpse the Core ist legal und modal, aber zweiter Modus ohne Cave tot und nur Basic Forest als Suchziel; bisheriger Landramp ist farblich besser. Bushwhack/Go Forth/Thirsting Roots suchen in die Hand, kein Ramp. You Find a Cursed Idol ist situative Treasure-/Removal-Option, Konstrari Charm nur kurzfristig farbloses Mana, Wreck and Rebuild erfordert Land im Friedhof. Open the Way ist guter skalierender nichtmodaler Ramp, aber im Moment kein zusätzlicher Ramp-Slot. Ashling's Command/Season of the Bold teuer; beide als Reserve. Wilderness Reclamation enttappt nur am eigenen End Step, Unstoppable Plan nur eigene Nichtländer; Seedborn ist über drei Gegnerzüge die passendere GC-Investition. Gaea's Cradle (GC) ist mit wenig Board schwach; Rhystic Study verbessert auch schlechten Start, also kein Cradle.
- Alternative stärker modal: Go Forth, Test of Courage, Fantastic Elasticity, Amazing Acrobatics, Decisive Denial oder Confounding Riddle zurücknehmen, falls Triggerdichte oder Counterzahl in Partien zu niedrig sind. Bei Removal-Meta Pongify oder Eternal Witness zurück. Kein weiterer Tausch ohne Testnutzen.

## Validierung und Grenzen

Scryfall Collection live am 2026-12-13: 100 Karten, 91 unterschiedliche Oracle-Namen, alle Commander-legal, Farbidentität Teilmenge GUR, Singleton außer Basics. 37 echte Länder. Histogramm der 62 Nichtländer ohne Commander nach gedrucktem MV: 1=13, 2=26, 3=14, 4=4, 5=2, 6=3; Mittel 2,4355 (V1 2,7419); zusätzliche Spree-Kosten, X, alternative und optionale Kosten nicht modelliert. 29 modale Sprüche einschließlich Spree/Seasons (V1 37); die Oracle-Suche mit bloßen Aufzählungspunkten ergibt 21 und unterschlägt acht Spree/Season-Karten. Scryfall is:gamechanger: 53 Treffer, Schnittmenge Jeska's Will, Rhystic Study, Seedborn Muse. Commander Spellbook POST find-my-combos/ für exakte V2: results.included=[] und results.includedByChangingCommanders=[]. Das schließt unbekannte Kombos nicht aus; keine bewusst eingebauten Endlosschleifen. Bracket-Konformität ist Spielabsprache und hängt auch vom tatsächlichen Tempo ab.

Exakte hypergeometrische Stichprobe: acht Karten aus 99 ohne Zurücklegen (Start 7 plus erster Draw im Multiplayer, kein Mulligan), mindestens eine nominelle Ein-Mana-Rampkarte: V1 8.08%, V2 40.51%. Fünf neue farbunterstützende Ein-Mana-Rampkarten: 34.98%. Das misst Ziehen, nicht bezahlbare Hand oder garantierten T2-Commander; Sol Ring kann mit einem geeigneten Zweimana-Rock beschleunigen, die Farben müssen trotzdem stimmen. Keine Spielstärken- oder Winrate-Schätzung. Isolierter Forge-/ManaBot-Pilot siehe unten; keine Produktions- oder iPad-Abnahme.

Quellen: https://api.scryfall.com/cards/search ; https://api.scryfall.com/cards/collection ; https://api.scryfall.com/cards/search?q=is%3Agamechanger ; https://backend.commanderspellbook.com/find-my-combos/ ; https://magic.wizards.com/en/formats/commander ; https://edhrec.com/commanders/riku-of-many-paths/ramp .

---

## Gepaarter V1/V2-Pilot im bestehenden Commander-Labor (2026-12-13)

Task `0d08bee51c2540478ed69aa7`, terminal completed, Lifecycle-Receipt `55aaf6506dcf8d77ad845a38dad33ad78becdcf2779ce8deb0f5f1c26b72bdb2`. Beide Eingabelisten, sieben bestehende Forge-/ManaBot-/Harness-/Gegnerlisten-Artefakte sowie die Ergebnis-/Log-Hashes geprüft. Reproduzierbarer Seed 205001, Riku Sitz 0 mit identischem ManaBot, Anowon, Helga und The Master, Multiplied auf Sitzen 1–3 mit Forge. Bestehende isolierte Forge-WebImage-Version b52355f9… und ManaBot-WASM ba8ec481…; kein neuer Build, keine produktive Partie oder Infrastrukturänderung. Zwei getrennte Prozesse, kein Performancebenchmark.

| Revision | Ausgang | Globaler Zug | Riku-Cast-Entscheidungen | Zahlungsabbrüche Riku | Ergebnis-SHA256 |
|---|---|---:|---:|---:|---|
| V1 | natürliche Niederlage, Sieger player-3 | 22 | 1 | 0 | 1c36951709d908dbf395270e7a76f03748a06609131dfa2e5a0791111713e025 |
| V2 | natürliche Niederlage, Sieger player-3 | 25 | 1 | 1 | 0772eee1059a3106f86721be204b8ec94165a1766806ae27e27c5687507843b4 |

V1: 5 automatische Zahlungsversuche, 5 Bestätigungsentscheidungen, 0 Cancels; V2: 7 Versuche, 6 Bestätigungsentscheidungen, 1 Cancel. V2 meldet einen Cast-Versuch von Trash the Town, bereits in V1 enthalten, mit einem Zahlungsabbruch und einer Moduswahl. Der Harness zählt actionLabels/casts vor der Zahlung und enthält hier keinen vollständigen kausalen Payment-/Auflösungsnachweis. Ein zusätzlicher erfolgreicher Trash-the-Town-Cast ist nicht belegt; ein Zahlungsabbruch allein beweist weder einen Regel- noch einen Deckfehler. Übergabe an die bestehende ManaBot-Bahn 4: https://github.com/alexdermohr/magic/pull/303#issuecomment-7666451648. V2 protokolliert Rikus Vogelmodus, Flame of Anor (Artefaktzerstörung), Wild Growth sowie Three Visits. Beide Läufe enthalten bekannte Engine-Startmeldungen zu einem zukünftigen Set und ID-Reset; keine natürliche Niederlage als Engine-Abbruch umklassifiziert. Nur ein gepaarter Seed, keine Überlegenheit oder belastbare Winrate belegt. V2 aufgrund der plausiblen Ramp-/Kurvenstruktur beibehalten, nicht aus diesem Spielausgang; keine weitere Deckänderung ohne diskriminierenden Test. Der Zahlungsabbruch ist bei der bestehenden KI-/Engine-Arbeitsbahn zu berücksichtigen, nicht durch eine konkurrierende Infrastrukturänderung.

Private Rohdaten: `~/.local/state/manabrew-benchmarks/riku-v1-v2-pilot-20261213.pjnqrpa4`. Manifest SHA256 `04f767d5a5c84b18569c4411232bbfaa3792720de160101df67f5bd7a680c35c`; Summary SHA256 `90812474b1858e880524fdc8cbac3e7f0b84a00001de81db6ab4b9fe2f2a75e2`.

---

## Historische V1-Analyse (unverändert, nicht aktuelle Deckbeschreibung)

# Riku of Many Paths — Die Kunst der Entscheidung

Stand: 2026-12-10 · Bracket 3 / Upgraded · Temur Modal Spellslinger · V1

## Entwurfsziel

Ein interaktives Vierersitz-Deck, dessen Entscheidungen sich am tatsächlichen Spielzustand orientieren, statt stets dieselbe Tutor- oder Combo-Linie abzuspulen. Riku ({G}{U}{R}, 3/3) wandelt modale Sprüche in situativ gewählten Kartenzugriff, +1/+1-Marken samt vorübergehendem Trample oder 1/1-Flieger um. Ein Game Changer (Jeska's Will); kein Budgetlimit vorgegeben, daher gute dreifarbige Manabasis, aber keine Fast-Mana-Game-Changer. Keine absichtlichen Endlosschleifen, Extrazüge oder Massen-Landverweigerung. Ziel ist eine interaktive Midgame-/Late-Game-Partie, kein Frühkill.

100 Karten: 1 Commander, 37 echte Länder, 10 Ramp-/Kostenreduktionskarten, 12 unabhängige Engines/Payoffs, 40 Sprüche einschließlich Bala Ged Recovery als optionales 38. Land. 37 modale Sprüche; die übrigen drei erfüllen gezielt Removal/Recovery. Dance of the Tumbleweeds und Return from the Wilds können zusätzlich rampen. MV-Histogramm der 99 Karten (0..6): [37,8,27,14,5,2,6]; Mittel 2,742 ohne Länder, ohne Commander. Spree-, X- und Zusatzkosten sind darin nicht enthalten und erhöhen die tatsächlichen Kosten.

## Spielplan

- T1–3: drei Farben zuverlässig entwickeln, billige Ramp bevorzugen, Riku nicht blind in offenes Removal spielen. Rampant Growth statt Glimpse the Core (zweiter Modus ohne Cave unbrauchbar). Untimely Malfunction statt You Find the Villains' Lair (billiger und vielseitiger, dafür weniger harte Counter).
- Ab T3–6: Modi nach Bedarf wählen, mit Riku und den unabhängigen Trigger-Engines stetig Ressourcen aufbauen. Mana für Interaktion freihalten; mit leerem Mana oder absehbarem Wipe nicht gedankenlos weitere Token produzieren. Exilzugriff vor allem wählen, wenn die Karte im verfügbaren Zeitfenster wirklich gespielt werden kann.
- Einmodige Sprüche sind effizient: Pick Your Poison, You See a Guard Approach, Abrade oder Untimely Malfunction lösen Riku bereits aus. Viele Mehrmodussprüche erfordern mehr Mana; nicht aus Prinzip sämtliche Modi bezahlen.
- Ohne Riku erzeugen Storm-Kiln Artist, Archmage Emeritus, Third Path Iconoclast, Young Pyromancer, Guttersnipe, Murmuring Mystic, Docent of Perfection und Shark Typhoon Ressourcen bzw. Druck. Eternal Witness und Bala Ged Recovery holen verlorene Engines oder Antworten zurück.
- Siegpfade: Flieger/Token mit Balmor, Atarka's Command, Titania's Command, Season of Gathering oder Great Train Heist; wachsender Riku mit Trample, You Come to a River oder Kessig Wolf Run gegen einen gezielt gewählten Gegner; Guttersnipe und Fiery Confluence als nicht allein kampfabhängiger Multiplayer-Schaden. Shifting Grift tauscht einen entbehrlichen Token gegen gegnerische Ressourcen; keine feste Combo nötig.

## Regelpräzision

- Riku löst beim Wirken eines modalen Spruchs aus. X zählt gewählte Modi mit Wiederholungen, nicht bloß unterschiedliche Modi. Jeder Riku-Modus kann pro Trigger höchstens einmal gewählt werden. Spree, Escalate und die Seasons zählen; Kicker oder X allein nicht. Der Trigger liegt über dem ursprünglichen Spruch; dessen Neutralisierung entfernt den Trigger nicht. Gewöhnliche Spell-Kopien sind nicht gewirkt und lösen Riku nicht erneut aus.
- Exilzugriff bis Ende des nächsten eigenen Zuges ist kein Gratiscast; alle Kosten, Timing- und Landspielregeln bleiben. Bei einem gegnerischen Zug bleibt der nächste eigene Zug verfügbar.
- Harmonic Prodigy (Riku ist Wizard) und Veyran (Instant/Sorcery-Cast) führen unabhängig je einen zusätzlichen Riku-Trigger herbei: zusammen drei, nicht vier. Harmonic Prodigy verstärkt auch relevante andere Wizard-/Shaman-Trigger; Veyran kann Magecraft bei Kopien zusätzlich auslösen, auch wenn Riku nicht triggert. Reihenfolge von Mana-, Karten- und Token-Triggern beachten.
- Mystic, Fiery und Verdant Confluence erlauben wiederholte Modi; drei gewählte Modi ermöglichen alle drei Riku-Belohnungen. Die Seasons verwenden Pfotenbudgets; bei drei gewählten Modi ist Rikus Maximum erreicht, auch bei Wiederholungen. Bei Spree gelten die gewählten Zusatzkosten, nicht der gedruckte MV.
- Shifting Grift braucht legal gezielte Permanents für den jeweiligen Austausch und wird nur erfolgreich ausgeführt, wenn der Austausch vollständig möglich ist. Ein Vogel aus dem Riku-Trigger desselben Spruchs kann nicht nachträglich als Ziel bestimmt werden; einen bereits vorhandenen Token nutzen.
- Great Train Heist erzeugt nur während der Kampfphase einen zusätzlichen Kampf, wenn der entsprechende Modus gewählt ist; Kreaturen werden dabei enttappt. Season of Weaving kann nontoken, nonland Permanents auf die Hand zurückgeben, auch die eigenen; Token bleiben. Brotherhood's End kann das eigene kleine Board abräumen. Vor der Wahl prüfen, welche Seite vom Effekt profitiert.
- Archdruid's Charm verlangt GGG, Cryptic Command UUU. Ketria Triome und Fetch-/Shocklands helfen bei Fixing, aber Flooded Grove allein erzeugt kein farbiges Mana. Sol Ring beschleunigt Riku selbst nicht ohne Farbfixing. Priorität für Grün in den ersten Zügen, danach Zugriff auf alle drei Farben.
- Commander-Steuer, Exil-Removal, Counter, Wipes, gegnerischer schneller Aufbau und mehrere teure Modal-Spells auf der Hand sind Risiken. Kein Game Changer zusätzlich nur zur Ausnutzung des Limits aufgenommen. Erst reale Vierersitz-Partien sollen zeigen, ob mehr Schutz, Ramp oder ein weiterer Finisher nötig sind.

## Prüfung und Quellen

Exakter SHA256 von current.txt: f21510a79e0c5a413c3747325b60aa9b68ce421c8c32c023ae2dd702c8e52718.

Live-Abfrage am 2026-12-10: Scryfall collection mit Vorderseitennamen für DFCs und anschließendem Abgleich der vollständigen Oracle-Namen; 91 unterschiedliche Namen, alle Commander-legal, Farbidentität Teilmenge GRU, 100 Karten und Singleton außer Basics. is:gamechanger: 53 Treffer, Schnittmenge genau Jeska's Will. Commander Spellbook POST find-my-combos mit kompletter Liste: included=[], includedByChangingCommanders=[]. Das beweist nicht die Abwesenheit sämtlicher unbekannter Kombos. Bracket 3 ist ein Spielziel und keine aus Kartenzahl/GC-Zahl ableitbare Garantie. Keine gemessenen Winrates und noch keine ManaBrew-/Forge-Spielabnahme.

- https://magic.wizards.com/en/formats/commander
- https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-february-9-2026
- https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-october-21-2025
- https://mtg.wtf/card/otj/361/Riku-of-Many-Paths
- https://api.scryfall.com/cards/collection
- https://api.scryfall.com/cards/search?q=is%3Agamechanger
- https://backend.commanderspellbook.com/find-my-combos/
