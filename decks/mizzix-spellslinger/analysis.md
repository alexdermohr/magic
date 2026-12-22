# Mizzix of the Izmagnus — Spellslinger

**Stand:** 19.12.2026 · **Format:** Commander · **Ziel:** Bracket 3 / Clash · **Farben:** Blau/Rot (Izzet) · **Version:** B3 v2 (Manabasis 22.12.2026)

## Manabasis-Update (22. Dezember 2026)

Aktive Liste: [current.txt](current.txt) · Vorgänger: [2026-12-22-b3-v1](versions/2026-12-22-b3-v1.txt). Nur Länder wurden getauscht, die Landzahl bleibt gleich.

| Raus | Rein |
| --- | --- |
| Mountain | **Volcanic Island** |
| Mountain | **Mana Confluence** |
| Mountain | **City of Brass** |
| Mountain | **Misty Rainforest** |
| Mountain | **Flooded Strand** |
| Island | **Polluted Delta** |
| Island | **Bloodstained Mire** |
| Island | **Otawara, Soaring City** |

18 von 33 Ländern waren Standardländer mit nur einer Farbe, obwohl das Deck UU, UUUU und RR verlangt. Die Fetchländer finden Steam Vents, Volcanic Island oder Thundering Falls und füllen nebenbei den Friedhof für Treasure Cruise und Dig Through Time. Otawara kostet als Insel-Ersatz fast nichts.

| Farben stimmen, sobald genug Länder da sind | vorher | jetzt |
| --- | ---: | ---: |
| Commander im Zug seines Manawerts | 99,3 % | **99,8 %** |
| Durchschnitt aller Zaubersprüche | 95,9 % | **98,2 %** |
| Quellen Blau / Rot | 23 / 22 | 28 / 24 |

100.000 simulierte Starthände mit zwei bis fünf Ländern, ohne Manasteine und Manakreaturen. Ein Fetchland zählt für jede Farbe, die es finden kann. Getappte Länder bremsen im Modell nicht. Es ist eine Rechnung, keine Siegquote; Partien gibt es dazu nicht.

**Preis:** Etwas mehr Lebenspunktverlust durch neue Fetchländer oder Schmerzländer und mehr Anfälligkeit für Hass auf Nichtstandardländer. Mystic Sanctuary zählt auch Volcanic Island, Steam Vents und Thundering Falls als Insel.

Game Changer unverändert. Die neuen Länder stehen nicht auf der Game-Changer- oder Bannliste der Repo-Policy vom 14.12.2026.

## Warum dieses Deck

Nach Prosper (Rakdos, bleibende Schatz-Engine) und Sythis (Selesnya, Verzauberungen) spielt dieses Deck fast nur Spontanzauber und Hexereien. Mizzix sammelt Erfahrungsmarken, sobald du einen Spruch wirkst, dessen Manawert höher ist als deine Markenzahl, und jede Marke macht alle Spontanzauber und Hexereien um {1} billiger. Das Deck baut die Marken mit günstigen Sprüchen auf und endet mit einem langen Zug aus fast kostenlosen Sprüchen. Interaktion, Countern und Kartenziehen gehören fest dazu.

## Aufbau

`current.txt`: **100 Karten, 92 Namen** — 1 Commander, 13 weitere Kreaturen, 25 Spontanzauber, 19 Hexereien, 7 Artefakte, 2 Verzauberungen, **33 Länder** (23 Nichtstandard, 6 Island, 4 Mountain). Durchschnittlicher Manawert der 66 Nichtländer ohne Commander (X = 0): **2,87**. Die teuren Karten (Insurrection, Blasphemous Act, Treasure Cruise, Dig Through Time) kosten durch Mizzix, Delve oder ihren eigenen Rabatt deutlich weniger.

**Game Changers (genau 3):** Rhystic Study, Cyclonic Rift, Jeska's Will. Kein Permanent Fast Mana. Geprüft mit `scripts/audit_commander_brackets.py` gegen die Policy vom 14.12.2026: keine Konflikte, keine Bannkarte.

## Spielplan

1. **Züge 1–4: filtern, Mana, Kostensenker.** Brainstorm, Ponder, Preordain, Opt, Faithless Looting, Expressive Iteration und Frantic Search glätten die Hand. Sol Ring, Arcane Signet, Izzet Signet, Talisman, Mind Stone und Fellwar Stone bringen Mizzix in Zug 4. Baral, Goblin Electromancer und Archmage of Runes senken die Kosten schon vorher.
2. **Marken aufbauen.** Mit Mizzix auf dem Feld in jedem Zug einen Spruch wirken, der einen höheren Manawert hat als deine aktuelle Markenzahl. Abfolge 1 → 2 → 3 → 4 ist ideal. Dank der Marken kosten Fact or Fiction, Big Score oder Pongify kaum noch etwas.
3. **Wert aus jedem Spruch.** Young Pyromancer, Talrand, Murmuring Mystic und Third Path Iconoclast machen Tokens, Archmage Emeritus und Archmage of Runes ziehen, Storm-Kiln Artist und Birgi geben Mana, Guttersnipe macht je Spruch 2 Schaden an jedem Gegner. Rhystic Study zieht nebenbei.
4. **Der große Zug.** Seething Song, Mana Geyser, Jeska's Will und Birgi liefern viel Mana in einem Zug. Mizzix's Mastery (überladen) wirkt alle Spontanzauber und Hexereien aus deinem Friedhof kostenlos noch einmal, Past in Flames gibt ihnen Rückblende. Thousand-Year Storm kopiert jeden weiteren Spruch. Abschluss über Grapeshot, Comet Storm, Crackle with Power, Expansion // Explosion, Mind's Desire, Epic Experiment oder Insurrection (alle Kreaturen übernehmen und mit ihnen angreifen), bei breitem Token-Board auch über einfachen Kampf.
5. **Interaktion.** Counterspell, Arcane Denial, Swan Song, An Offer You Can't Refuse und Flusterstorm. Removal: Lightning Bolt, Abrade, Chaos Warp, Rapid Hybridization, Pongify, Into the Roil, Mizzium Mortars, Vandalblast, Blasphemous Act und Cyclonic Rift. Schutz: Lightning Greaves und Deflecting Swat.

## Bracket-3-Prüfung

- **Zwei-Karten-Combos:** keine bekannten in dieser Liste. Bewusst draußen: Isochron Scepter + Dramatic Reversal, Dualcaster Mage + Twinflame/Heat Shimmer, Reiterate + Mana Geyser, Ghostly Flicker + Archaeomancer/Mnemonic Wall, Underworld Breach (GC, Combo-Teil). Mizzix's Mastery, Past in Flames, Mission Briefing, Snapcaster Mage und Mystic Sanctuary holen Sprüche jeweils einmal zurück, es gibt keine Schleife. **Commander Spellbook war nicht erreichbar**; die Prüfung ist manuell.
- **Extrazüge:** keine. **Massen-Landzerstörung:** keine.
- **Tempo, ehrlich eingeschätzt:** Das ist das schnellste der drei neuen Decks. Mit Ritualen, Birgi und Thousand-Year Storm ist ein Siegzug mit Grapeshot oder Comet Storm um Zug 6–7 möglich, wenn niemand interagiert. Das liegt noch im Rahmen von Bracket 3, aber an der Obergrenze. Wenn es am Tisch zu schnell wirkt, zuerst Seething Song und Mind's Desire gegen langsamere Karten tauschen.

## Bekannte Spannungen

- **Windfall** füllt auch die Hände der Gegner auf. Am besten spielen, wenn du Guttersnipe oder Archmage auf dem Feld hast, oder wenn die Gegner weniger Karten auf der Hand haben als du.
- **Blasphemous Act und Insurrection** vertragen sich nicht mit den eigenen Tokens. Erst übernehmen und angreifen, dann ggf. aufräumen.
- **Mystic Sanctuary** kommt erst mit drei anderen Inseln ungetappt ins Spiel. Mit 6 Island, Steam Vents, Volcanic Island, Thundering Falls und den Fetchländern ist das ab dem Mittelspiel realistisch.

## Verifikation und Grenzen

Scryfall war gesperrt. Namen, Kosten, Typen und Oracle-Text aller 82 Nichtstandard-Karten wurden gegen die [Forge-Kartendateien](https://github.com/Card-Forge/forge/tree/master/forge-gui/res/cardsfolder) geprüft, Farbidentität per Skript (nur Blau/Rot/farblos, einschließlich Hybridkosten und Rückseiten). Validator grün. **Keine Partien gespielt.**

**Primärreferenzen:** [Commander-Regeln und Brackets](https://magic.wizards.com/en/formats/commander) · [Game Changers bei Scryfall](https://scryfall.com/search?q=is%3Agamechanger).
