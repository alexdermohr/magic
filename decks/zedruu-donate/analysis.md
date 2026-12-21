# Zedruu the Greathearted — Geschenke

**Stand:** 21.12.2026 · **Format:** Commander · **Ziel:** Bracket 3 · **Farben:** Weiß/Blau/Rot (Jeskai) · **Version:** v1 (Liste von Alex, unverändert übernommen)

## Worum es geht

Zedruu verschenkt eigene bleibende Karten an Gegner ({U}{R}{W}) und zieht in jedem eigenen Versorgungsschritt so viele Karten und gewinnt so viel Leben, wie Gegner bleibende Karten kontrollieren, die dir gehören. Das Deck füllt diese Zahl mit Karten, die sich selbst verschenken (Humble Defector, Pendant of Prosperity, Akroan Horse, Rainbow Vale, Coveted Jewel), mit Tauschkarten (Role Reversal, Shifting Grift, Puca's Mischief, Wrong Turn) und mit Geschenken, die dem Empfänger schaden (Illusions of Grandeur, Delusions of Mediocrity, Akroan Horse). Daneben läuft eine zweite Achse aus Tokens und Kartenziehen über Nichtkreaturzauber.

## Aufbau

`current.txt`: **100 Karten, 97 Zeilen** — 1 Commander, 12 weitere Kreaturen, 18 Spontanzauber, 10 Hexereien, 15 Artefakte, 7 Verzauberungen, **37 Länder** (31 Nichtstandard einschließlich Rainbow Vale, 3 Island, 2 Plains, 1 Mountain). Durchschnittlicher Manawert der 62 Nichtländer ohne Commander (X = 0): **3,0**.

**Game Changers laut Repo-Policy vom 14.12.2026: 2** — Smothering Tithe, Teferi's Protection. Kein Permanent Fast Mana, keine Bannkarte, keine B3-Konflikte. Geprüft mit `scripts/audit_commander_brackets.py` (`assess_names`). Esper Sentinel und Coveted Jewel stehen in dieser Policy **nicht** auf der Game-Changer-Liste.

## Spielplan

1. **Mana und frühe Geschenke.** Sol Ring, Arcane Signet, drei Signets, drei Talismane und Fellwar Stone bringen Zedruu in Zug 3. Humble Defector, Rainbow Vale und Pendant of Prosperity wandern früh von selbst zu Gegnern und zählen danach für Zedruu.
2. **Zedruu-Motor.** Jede verschenkte Karte heißt eine Karte und 1 Leben pro eigenem Zug. Harmless Offering, Donate, Bazaar Trader und Zedruu selbst geben gezielt ab. Role Reversal, Shifting Grift und Puca's Mischief tauschen eine schlechte eigene Karte gegen eine gute fremde.
3. **Vergiftete Geschenke.** Illusions of Grandeur und Delusions of Mediocrity bringen dir 20 bzw. 10 Leben. Verschenkt, verliert der Empfänger das Leben, wenn sie das Spielfeld verlassen (bei Illusions spätestens, wenn er die kumulative Versorgung nicht mehr zahlen will). Akroan Horse gibt allen anderen Gegnern jede Runde einen Soldaten.
4. **Tokens und Ziehen.** Third Path Iconoclast, Monastery Mentor, Kykar, Shark Typhoon und Court of Grace machen Tokens. Welcoming Vampire, Enduring Innocence, Bennie Bracks, Idol of Oblivion und Skullclamp wandeln sie in Karten um. Esper Sentinel, Faerie Mastermind, Smothering Tithe und Wedding Ring bestrafen das Ziehen der Gegner. Wedding Ring zählt dabei nicht für Zedruu: Der Token gehört dem Gegner, dein Ring bleibt bei dir. Erst wenn du den Original-Ring zusätzlich verschenkst, erhöht er Zedruus Zahl.
5. **Kampfdruck auf die Gegner.** Bident of Thassa und The Akroan War zwingen fremde Kreaturen zum Angriff, Kazuul macht dabei Oger, wenn sie dich angreifen. Coveted Jewel wechselt beim ungeblockten Angriff den Besitzer und zählt dann wieder für Zedruu.
6. **Sieg.** Approach of the Second Sun (zweimal wirken, dank Zedruu-Kartenfluss realistisch), breites Token-Feld mit Akroma's Will, Haie, Engel, Idol-10/10 oder Kampfschaden über Bident.
7. **Interaktion.** Swords to Plowshares, Path to Exile, Generous Gift, Chaos Warp, Resculpt, Wear // Tear, March of Otherworldly Light, Boros Charm. Counter: Counterspell, Arcane Denial, Dovin's Veto, Swan Song, An Offer You Can't Refuse. Brettlöschen: Supreme Verdict, Blasphemous Act, Austere Command. Schutz: Teferi's Protection, Clever Concealment, Otawara.

## Bracket-3-Prüfung

- **Game Changers:** 2 (s. o.). Damit über Bracket 2, klar innerhalb Bracket 3.
- **Zwei-Karten-Combos:** keine unendliche Combo gefunden. **Illusions of Grandeur + Donate** ist die bekannte Zwei-Karten-Kombination, kostet den Empfänger aber nur 20 von 40 Lebenspunkten und ist im Commander daher kein Sieg aus dem Nichts. Kykar, Skullclamp, Mentor und Iconoclast erzeugen viel Wert, aber keine Schleife. **Commander Spellbook war nicht erreichbar**; die Prüfung ist manuell.
- **Extrazüge, Massen-Landzerstörung, harte Tutoren:** keine.
- **Tempo:** eher langsam bis mittel. Der Sieg kommt über Kartenvorteil und Approach oder Tokens, nicht über einen explosiven Zug.

## Kritik, ehrlich

- **Sehr viel Mana.** 37 Länder plus 9 Manasteine plus Coveted Jewel sind 47 Manaquellen bei einem Schnitt von 3,0. Das ist für ein Deck, das über Zedruu Karten zieht, eher zu viel. Wenn du nachschärfen willst, sind 2–3 Länder oder ein Signet die ersten Kandidaten.
- **Geschenke, die dem Gegner nützen.** Coveted Jewel (3 Mana pro Runde und 3 Karten für den Angreifer), Pendant of Prosperity, Wedding Ring und Windfall helfen dem Empfänger mit. Das ist Absicht des Archetyps, aber es macht Zedruu-Decks am Tisch zu Königsmachern. Pendant und Jewel am besten an den Spieler geben, der gerade am wenigsten bedroht.
- **Court of Grace** ist das schlechteste Verschenkziel: Beim Empfänger macht er dann Engel. Nicht über Zedruu abgeben.
- **Approach of the Second Sun** braucht 7 Mana zweimal; Teferi's Protection und Counter schützen ihn, aber ein Gegner-Counter beim zweiten Wirken kostet viel.
- **Zwei Achsen.** Geschenke und Tokens ziehen beide Karten, teilen sich aber wenig. In schwachen Händen fehlt manchmal die eine oder andere Hälfte.

## Hinweis zu Forge/Bots

Forge markiert Zedruu, Donate, Harmless Offering, Bazaar Trader, Illusions of Grandeur, Puca's Mischief und weitere Karten mit `AI:RemoveDeck`, d. h. die Forge-KI kann sie schlecht spielen. Für dich als Spieler ist das egal; als Bot-Deck taugt die Liste nicht.

## Verifikation und Grenzen

Scryfall war gesperrt. Namen, Kosten, Typen und Oracle-Text aller 94 Nichtstandard-Karten wurden gegen die [Forge-Kartendateien](https://github.com/Card-Forge/forge/tree/master/forge-gui/res/cardsfolder) geprüft, Farbidentität per Skript (nur Weiß/Blau/Rot/farblos, einschließlich Fähigkeitskosten und Split-Karten). `scripts/validate_decks.py` grün. **Keine Partien gespielt.**

**Primärreferenzen:** [Commander-Regeln und Brackets](https://magic.wizards.com/en/formats/commander) · [Game Changers bei Scryfall](https://scryfall.com/search?q=is%3Agamechanger).
