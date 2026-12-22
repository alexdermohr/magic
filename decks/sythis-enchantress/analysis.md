# Sythis, Harvest's Hand — Enchantress

**Stand:** 18.12.2026 · **Format:** Commander · **Ziel:** Bracket 3 / Clash · **Farben:** Grün/Weiß (Selesnya) · **Version:** B3 v2 (Manabasis 22.12.2026)

## Manabasis-Update (22. Dezember 2026)

Aktive Liste: [current.txt](current.txt) · Vorgänger: [2026-12-22-b3-v1](versions/2026-12-22-b3-v1.txt). Nur Länder wurden getauscht, die Landzahl bleibt gleich.

| Raus | Rein |
| --- | --- |
| Forest | **Savannah** |
| Scattered Groves | **Bountiful Promenade** |
| Plains | **Razorverge Thicket** |
| Forest | **Wooded Foothills** |
| Forest | **Verdant Catacombs** |
| Plains | **Flooded Strand** |
| Plains | **Marsh Flats** |
| Forest | **Mana Confluence** |
| Forest | **Boseiju, Who Endures** |
| Plains | **Eiganjo, Seat of the Empire** |
| Canopy Vista | **Hushwood Verge** |

22 von 36 Ländern waren Standardländer mit nur einer Farbe. Sythis braucht aber schon in Zug 2 Grün und Weiß. Scattered Groves kam immer getappt. Canopy Vista braucht zwei Standardländer, und davon gibt es jetzt weniger; Hushwood Verge kommt immer ungetappt.

| Farben stimmen, sobald genug Länder da sind | vorher | jetzt |
| --- | ---: | ---: |
| Commander im Zug seines Manawerts | 93,9 % | **97,3 %** |
| Durchschnitt aller Zaubersprüche | 97,1 % | **98,9 %** |
| Quellen Weiß / Grün | 24 / 24 | 28 / 27 |

100.000 simulierte Starthände mit zwei bis fünf Ländern, ohne Manasteine und Manakreaturen. Ein Fetchland zählt für jede Farbe, die es finden kann. Getappte Länder bremsen im Modell nicht. Es ist eine Rechnung, keine Siegquote; Partien gibt es dazu nicht.

**Preis:** Etwas mehr Lebenspunktverlust durch neue Fetchländer oder Schmerzländer und mehr Anfälligkeit für Hass auf Nichtstandardländer. Kodama's Reach, Font of Fertility und Myriad Landscape finden weiter genug Ziele (7 Plains, 6 Forest).

Game Changer unverändert. Die neuen Länder stehen nicht auf der Game-Changer- oder Bannliste der Repo-Policy vom 14.12.2026.

## Warum dieses Deck

Sythis kostet zwei Mana und zieht für jede gewirkte Verzauberung eine Karte. Das Deck ist damit das Gegenstück zu Prosper: kein Aggro-Drain, sondern ein ruhiger Motor, der Ramp, Removal und Schutz fast vollständig aus Verzauberungen baut. Jede Interaktion zieht dabei eine Karte nach. Gewonnen wird spät und breit über Engel, Pegasi und belebte Verzauberungen.

## Aufbau

`current.txt`: **100 Karten, 89 Namen**, davon **34 Verzauberungen einschließlich Sythis** und **36 Länder** (23 Nichtstandard, 6 Forest, 7 Plains). Durchschnittlicher Manawert der 64 Nichtländer: **2,8**.

**Game Changers (genau 3):** Enlightened Tutor, Worldly Tutor, Smothering Tithe. Kein Permanent Fast Mana. Geprüft mit `scripts/audit_commander_brackets.py` gegen die Policy vom 14.12.2026: keine Konflikte, keine Bannkarte.

## Spielplan

1. **Züge 1–3: Ramp als Verzauberung.** Utopia Sprawl, Wild Growth, Fertile Ground, Wolfwillow Haven, Overgrowth und Font of Fertility beschleunigen und lösen später jeden Enchantress-Trigger aus. Dazu Birds, Sanctum Weaver, Sol Ring, Arcane Signet, Nature's Lore, Three Visits und Kodama's Reach. Sythis kommt idealerweise in Zug 2.
2. **Ziehmotor stapeln.** Argothian, Mesa, Verduran und Satyr Enchanter, Enchantress's Presence, Eidolon of Blossoms, Setessan Champion, Femeref Enchantress und Sylvan Library. Herald of the Pantheon und Jukai Naturalist verbilligen Verzauberungen. Sanctum Weaver und Nyx Lotus machen aus vielen Verzauberungen viel Mana.
3. **Interaktion, die zieht.** Oblivion Ring, Banishing Light, Journey to Nowhere, Cast Out, Grasp of Fate, Song of the Dryads, Darksteel Mutation, Kenrith's Transformation und Elspeth Conquers Death sind alle Verzauberungen. Dazu Swords, Path, Generous Gift, Beast Within, Return to Dust, Wrath of God und Austere Command.
4. **Gewinnen.** Sigil of the Empty Throne (4/4-Engel je Verzauberung), Archon of Sun's Grace (Pegasus je Verzauberung), Ajani's Chosen, Hallowed Haunting, Felidar Retreat und Doubling Season bauen ein fliegendes Board. Starfield of Nyx macht ab fünf Verzauberungen alle Nicht-Aura-Verzauberungen zu Kreaturen. Mirari's Wake, Heliod und Destiny Spinner schließen ab.
5. **Schutz.** Sterling Grove (Shroud für alle anderen Verzauberungen, dazu Tutor), Heroic Intervention, Tamiyo's Safekeeping, Shalai, Swiftfoot Boots, Destiny Spinner gegen Counter. Ghostly Prison und Sphere of Safety halten frühe Angriffe fern.

## Bracket-3-Prüfung

- **Zwei-Karten-Combos:** keine bekannten in dieser Liste. Bewusst draußen: Earthcraft + Squirrel Nest, Heliod, Sun-Crowned (mit Lifelink-Ping-Kreaturen) und Serra's Sanctum (Permanent Fast Mana, in B3 nicht erlaubt). Heliods Kleriker-Tokens werden erzeugt, nicht gewirkt, lösen Sythis also nicht aus. Doubling Season mit Calix bringt Calix auf 6 Loyalität, ist aber keine Schleife. **Commander Spellbook war nicht erreichbar**; die Prüfung ist manuell.
- **Extrazüge:** keine. **Massen-Landzerstörung:** keine. Song of the Dryads macht nur eine bleibende Karte zum Wald.
- **Tempo:** Das Deck zieht viel, gewinnt aber über Kreaturen und braucht dafür meist bis Zug 7 oder länger.

## Bekannte Spannungen

- **Starfield of Nyx gegen eigene Wipes:** Mit Starfield sind die eigenen Verzauberungen Kreaturen, Wrath of God und Austere Command treffen sie dann mit. Wrath vor Starfield spielen oder Starfield vorher entfernen.
- **Ghostly Prison und Sphere of Safety** sind Pillow-Fort-Karten. In manchen Runden unbeliebt; vor dem Spiel ansprechen oder gegen Kreaturen tauschen.
- **36 Länder plus viel Ramp** sind bewusst großzügig, weil Ramp-Auren ohne Länder nichts tun. Flutet das Deck, zuerst ein Basic gegen eine weitere Verzauberung tauschen.

## Verifikation und Grenzen

Scryfall war gesperrt. Namen, Kosten, Typen und Oracle-Text aller 78 Nichtstandard-Karten wurden gegen die [Forge-Kartendateien](https://github.com/Card-Forge/forge/tree/master/forge-gui/res/cardsfolder) geprüft, Farbidentität per Skript (nur Grün/Weiß/farblos). Dabei flog **Propaganda** raus, die blau ist; Grasp of Fate ersetzt sie. Validator grün. **Keine Partien gespielt.**

**Primärreferenzen:** [Commander-Regeln und Brackets](https://magic.wizards.com/en/formats/commander) · [Game Changers bei Scryfall](https://scryfall.com/search?q=is%3Agamechanger).
