# Zedruu the Greathearted — Geschenke

**Stand:** 22.12.2026 · **Format:** Commander · **Ziel:** Bracket 3 · **Farben:** Weiß/Blau/Rot (Jeskai) · **Version:** v3 (Alex' Liste, optimiert mit drittem Game Changer; Manabasis vom 22.12.2026)

## Manabasis-Update (22. Dezember 2026)

Aktive Liste: [current.txt](current.txt) · Vorgänger: [2026-12-22-b3-v1](versions/2026-12-22-b3-v1.txt). Nur Länder wurden getauscht, die Landzahl bleibt gleich.

| Raus | Rein |
| --- | --- |
| Sea of Clouds | **Tundra** |
| Training Center | **Volcanic Island** |
| Spectator Seating | **Plateau** |
| Mystic Monastery | **Raugrin Triome** |
| Island | **Mana Confluence** |
| Plains | **City of Brass** |
| Island | **Polluted Delta** |

Zedruus Fähigkeit und Zauber wie Counterspell und Role Reversal brauchen mehrere Farben zugleich. Die drei Original-Duals machen dieselben Farben wie ihre Vorgänger, sind aber mit Fetchländern suchbar und auch bei nur einem verbliebenen Gegner ungetappt. Außerdem erfüllen sie die Bedingung von Glacial Fortress, Sulfur Falls und Clifftop Retreat. Raugrin Triome kommt getappt wie Mystic Monastery, ist aber suchbar und lässt sich später abwerfen, um eine Karte zu ziehen.

| Farben stimmen, sobald genug Länder da sind | vorher | jetzt |
| --- | ---: | ---: |
| Commander im Zug seines Manawerts | 97,9 % | **99,2 %** |
| Durchschnitt aller Zaubersprüche | 96,3 % | **97,4 %** |
| Quellen Weiß / Blau / Rot | 22 / 23 / 22 | 24 / 24 / 25 |

100.000 simulierte Starthände mit zwei bis fünf Ländern, ohne Manasteine und Manakreaturen. Getappte Länder bremsen im Modell nicht. Es ist eine Rechnung, keine Siegquote; Partien gibt es dazu nicht.

**Preis:** Nur noch drei Standardländer: je eines pro Farbe. City of Brass und Mana Confluence kosten bei jeder Nutzung Leben, Zedruu gleicht das teilweise aus. Hass auf Nichtstandardländer trifft das Deck härter.

Game Changer unverändert.

## Worum es geht

Zedruu verschenkt eigene bleibende Karten an Gegner ({U}{R}{W}) und zieht in jedem eigenen Versorgungsschritt so viele Karten und gewinnt so viel Leben, wie Gegner bleibende Karten kontrollieren, die dir gehören. Das Deck füllt diese Zahl mit Karten, die sich selbst verschenken (Humble Defector, Pendant of Prosperity, Akroan Horse, Rainbow Vale, Coveted Jewel, Jinxed Idol), mit Tauschkarten (Role Reversal, Shifting Grift, Puca's Mischief, Wrong Turn) und mit Geschenken, die dem Empfänger schaden (Illusions of Grandeur, Jinxed Idol, Steel Golem, Akroan Horse). Daneben läuft eine zweite Achse aus Tokens und Kartenziehen über Nichtkreaturzauber.

## Aufbau

`current.txt`: **100 Karten, 100 Zeilen** — 1 Commander, 12 weitere Kreaturen, 19 Spontanzauber, 9 Hexereien, 16 Artefakte, 8 Verzauberungen, **35 Länder** (32 Nichtstandard einschließlich Rainbow Vale, 1 Island, 1 Plains, 1 Mountain). Durchschnittlicher Manawert der 64 Nichtländer ohne Commander (X = 0): **2,88**.

**Game Changers laut Repo-Policy vom 14.12.2026: genau 3** — Smothering Tithe, Teferi's Protection, Rhystic Study. Kein Permanent Fast Mana, keine Bannkarte, keine B3-Konflikte. Geprüft mit `scripts/audit_commander_brackets.py` (`assess_names`). Esper Sentinel und Coveted Jewel stehen in dieser Policy **nicht** auf der Game-Changer-Liste.

## Änderungen gegenüber v1 (Alex' Originalliste)

| Raus | Rein | Grund |
| --- | --- | --- |
| Windfall | **Rhystic Study** (3. Game Changer) | Windfall füllt auch die Gegnerhände; Rhystic zieht dauerhaft und passt zu Esper Sentinel, Tithe und Mastermind. |
| Delusions of Mediocrity | Jinxed Idol | Delusions kostet den Empfänger nur einmal 10 Leben; Jinxed Idol macht ihm 2 Schaden pro Runde und zählt dauerhaft für Zedruu. |
| Kazuul, Tyrant of the Cliffs | Steel Golem | Kazuul kostet 5 und wirkt nur, wenn man dich angreift. Verschenkt hindert Steel Golem den Empfänger daran, Kreaturen zu wirken. |
| Wear // Tear | Swiftfoot Boots | Zu eng; Zedruu braucht Schutz vor gezieltem Removal. |
| Fellwar Stone | Deflecting Swat | Schwächster Manastein; Swat ist mit Zedruu kostenlos und schützt den Commander. |
| Raugrin Triome | Brainstorm | Landzahl 37 → 36; Brainstorm ist billig und löst Mentor, Kykar, Iconoclast und Shark Typhoon aus. |
| Adarkar Wastes | Mystic Remora | Landzahl 36 → 35. Remora zieht früh viele Karten. |

Damit sinken die Manaquellen von 47 auf 44 (35 Länder, 8 Manasteine, Coveted Jewel).

## Spielplan

1. **Mana und frühe Geschenke.** Sol Ring, Arcane Signet, drei Signets und drei Talismane bringen Zedruu in Zug 3. Humble Defector, Rainbow Vale, Pendant of Prosperity und Jinxed Idol wandern früh zu Gegnern und zählen danach für Zedruu.
2. **Zedruu-Motor.** Jede verschenkte Karte heißt eine Karte und 1 Leben pro eigenem Zug. Harmless Offering, Donate, Bazaar Trader und Zedruu selbst geben gezielt ab. Role Reversal, Shifting Grift und Puca's Mischief tauschen eine schlechte eigene Karte gegen eine gute fremde.
3. **Vergiftete Geschenke.** Illusions of Grandeur bringt dir 20 Leben; verschenkt, verliert der Empfänger 20, wenn sie das Spielfeld verlässt (spätestens, wenn er die kumulative Versorgung nicht mehr zahlen will). Hall of Heliod's Generosity legt sie danach wieder oben auf deine Bibliothek. Jinxed Idol macht seinem Beherrscher 2 Schaden pro Versorgung; er kann es per Kreaturenopfer an einen seiner Gegner weitergeben, also auch an dich zurück. Solange ein Gegner es hält, zählt es für Zedruu. Steel Golem sperrt die Kreaturenzauber des Empfängers. **Steel Golem erst wirken, wenn du ihn im selben Zug abgeben kannst** (Zedruu, Harmless Offering, Donate oder Bazaar Trader), sonst sperrt er dich selbst. Akroan Horse gibt allen anderen Gegnern jede Runde einen Soldaten.
4. **Tokens und Ziehen.** Third Path Iconoclast, Monastery Mentor, Kykar, Shark Typhoon und Court of Grace machen Tokens. Welcoming Vampire, Enduring Innocence, Bennie Bracks, Idol of Oblivion und Skullclamp wandeln sie in Karten um. Rhystic Study, Mystic Remora, Esper Sentinel, Faerie Mastermind, Smothering Tithe und Wedding Ring bestrafen die Gegner fürs Wirken und Ziehen. Rhystic Study und Mystic Remora nie verschenken, sonst zieht der Empfänger. Wedding Ring zählt dabei nicht für Zedruu: Der Token gehört dem Gegner, dein Ring bleibt bei dir. Erst wenn du den Original-Ring zusätzlich verschenkst, erhöht er Zedruus Zahl.
5. **Kampfdruck auf die Gegner.** Bident of Thassa und The Akroan War zwingen fremde Kreaturen zum Angriff. Coveted Jewel wechselt beim ungeblockten Angriff den Besitzer und zählt dann wieder für Zedruu.
6. **Sieg.** Approach of the Second Sun (zweimal wirken, dank Zedruu-Kartenfluss realistisch), breites Token-Feld mit Akroma's Will, Haie, Engel, Idol-10/10 oder Kampfschaden über Bident.
7. **Interaktion.** Swords to Plowshares, Path to Exile, Generous Gift, Chaos Warp, Resculpt, March of Otherworldly Light, Boros Charm. Counter: Counterspell, Arcane Denial, Dovin's Veto, Swan Song, An Offer You Can't Refuse. Brettlöschen: Supreme Verdict, Blasphemous Act, Austere Command. Schutz: Swiftfoot Boots, Deflecting Swat, Teferi's Protection, Clever Concealment, Otawara.

## Bracket-3-Prüfung

- **Game Changers:** genau 3 (s. o.), das Maximum für Bracket 3.
- **Zwei-Karten-Combos:** keine unendliche Combo gefunden. **Illusions of Grandeur + Donate** ist die bekannte Zwei-Karten-Kombination, kostet den Empfänger aber nur 20 von 40 Lebenspunkten und ist im Commander daher kein Sieg aus dem Nichts. Kykar, Skullclamp, Mentor und Iconoclast erzeugen viel Wert, aber keine Schleife. **Commander Spellbook war nicht erreichbar**; die Prüfung ist manuell.
- **Extrazüge, Massen-Landzerstörung, harte Tutoren:** keine.
- **Tempo:** eher langsam bis mittel. Der Sieg kommt über Kartenvorteil und Approach oder Tokens, nicht über einen explosiven Zug.

## Kritik, ehrlich

- **Mana.** v1 hatte 47 Manaquellen, v2 hat 44. Das ist immer noch großzügig, aber Approach (7 Mana, zweimal) und Zedruus {U}{R}{W} pro Geschenk brauchen viel Mana.
- **Steel Golem** ist das riskanteste neue Teil: Bleibt er bei dir hängen (Geschenk gecountert, Zedruu tot), kannst du keine Kreaturen mehr wirken.
- **Geschenke, die dem Gegner nützen.** Coveted Jewel (3 Mana pro Runde und 3 Karten für den Angreifer), Pendant of Prosperity und Wedding Ring helfen dem Empfänger mit. Das ist Absicht des Archetyps, aber es macht Zedruu-Decks am Tisch zu Königsmachern. Pendant und Jewel am besten an den Spieler geben, der gerade am wenigsten bedroht.
- **Court of Grace** ist das schlechteste Verschenkziel: Beim Empfänger macht er dann Engel. Nicht über Zedruu abgeben.
- **Approach of the Second Sun** braucht 7 Mana zweimal. Gegen einen Counter auf Approach helfen nur die eigenen Counter (Counterspell, Arcane Denial, Dovin's Veto, Swan Song, An Offer You Can't Refuse). Teferi's Protection schützt dich und deine bleibenden Karten, aber keinen Spruch auf dem Stapel. Ein Counter beim zweiten Wirken kostet viel.
- **Zwei Achsen.** Geschenke und Tokens ziehen beide Karten, teilen sich aber wenig. In schwachen Händen fehlt manchmal die eine oder andere Hälfte.

## Hinweis zu Forge/Bots

Forge markiert Zedruu, Donate, Harmless Offering, Bazaar Trader, Illusions of Grandeur, Puca's Mischief und weitere Karten mit `AI:RemoveDeck`, d. h. die Forge-KI kann sie schlecht spielen. Für dich als Spieler ist das egal; als Bot-Deck taugt die Liste nicht.

## Verifikation und Grenzen

Scryfall war gesperrt. Namen, Kosten, Typen und Oracle-Text aller 92 Nichtstandard-Karten wurden gegen die [Forge-Kartendateien](https://github.com/Card-Forge/forge/tree/master/forge-gui/res/cardsfolder) geprüft, Farbidentität per Skript (nur Weiß/Blau/Rot/farblos, einschließlich Fähigkeitskosten und Split-Karten). `scripts/validate_decks.py` grün. **Keine Partien gespielt.**

**Primärreferenzen:** [Commander-Regeln und Brackets](https://magic.wizards.com/en/formats/commander) · [Game Changers bei Scryfall](https://scryfall.com/search?q=is%3Agamechanger).
