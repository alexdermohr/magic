# Marchesa, the Black Rose — Bracket 3 v5

**Stand:** 2026-12-04 · Grixis · 100 Karten einschließlich Commander · 37 Länder

## Manabasis-Update (22. Dezember 2026)

Aktive Liste: [current.txt](current.txt) · Vorgänger: [2026-12-14-clash-v1](versions/2026-12-14-clash-v1.txt). Nur Länder wurden getauscht, die Landzahl bleibt gleich.

| Raus | Rein |
| --- | --- |
| Morphic Pool | **Underground Sea** |
| Luxury Suite | **Badlands** |
| Training Center | **Volcanic Island** |
| Shipwreck Marsh | **Misty Rainforest** |
| Island | **Arid Mesa** |

Underground Sea, Badlands und Volcanic Island machen dieselben Farben wie ihre Vorgänger, sind aber mit Fetchländern suchbar und auch bei nur einem verbliebenen Gegner ungetappt. Misty Rainforest und Arid Mesa finden jede der drei Farben. Rot war mit 20 Quellen am dünnsten.

| Farben stimmen, sobald genug Länder da sind | vorher | jetzt |
| --- | ---: | ---: |
| Commander im Zug seines Manawerts | 96,6 % | **97,7 %** |
| Durchschnitt aller Zaubersprüche | 97,6 % | **98,0 %** |
| Quellen Blau / Schwarz / Rot | 23 / 27 / 20 | 23 / 28 / 22 |

100.000 simulierte Starthände mit zwei bis fünf Ländern, ohne Manasteine und Manakreaturen. Ein Fetchland zählt für jede Farbe, die es finden kann. Getappte Länder bremsen im Modell nicht. Es ist eine Rechnung, keine Siegquote; Partien gibt es dazu nicht.

**Preis:** Etwas mehr Lebenspunktverlust durch neue Fetchländer oder Schmerzländer und mehr Anfälligkeit für Hass auf Nichtstandardländer.

Game Changer unverändert. Die neuen Länder stehen nicht auf der Game-Changer- oder Bannliste der Repo-Policy vom 14.12.2026.

## V5: gezielte Funktionsverbesserungen

| Raus | Rein | Nutzen und Preis |
|---|---|---|
| Inti, Seneschal of the Sun | Gev, Scaled Scorch | Andere Kreaturen erhalten beim Eintritt je eine zusätzliche +1/+1-Marke pro Gegner, der im laufenden Zug Leben verloren hat. Opfer-Payoffs können dies ohne Angriff aktivieren. Gev muss bereits im Spiel sein und markiert sich nicht selbst; Intis Impulskartenvorteil und Trample entfallen. |
| Vampiric Tutor | Cyclonic Rift | Tauscht redundante Suche gegen flexiblen Bounce und bei Overload asymmetrischen Reset. Demonic Tutor, Diabolic Intent, Imperial Recruiter und Spellseeker bleiben. Rift ist kein dauerhaftes Removal; Overload kostet sieben Mana. |
| Body Launderer | Slip Out the Back | Ein Mana für eine Marke und Phasing als Schutz gegen gezieltes Exil, Bounce und viele Wipes. Die Rekursionsfähigkeit von Marchesa fehlt, solange sie ausgephast ist; markierte Kreaturen möglichst vor dem Phasing opfern, wenn ein Wipe bevorsteht. Verlust einer rekursiven Kreatur und Connive. |

Die Game-Changer-Kombination ist Rhystic Study, Demonic Tutor, Cyclonic Rift (drei). 30 weitere Kreaturen, 12 Artefakte, vier Verzauberungen, neun Spontanzauber, sieben Hexereien, 37 Länder und ein Commander. Keine Landänderung: Opal Palace würde eine zusätzliche Manaausgabe für die erste Marke verlangen; Xander's Lounge bleibt als fetchbares Dreifarbenland.

## Spielplan

- Früh Mana, Opferausgang und Markenquelle aufbauen. Marchesa vor Removal markieren; bei eigenem Tod gegebenenfalls im Friedhof lassen, damit der verzögerte Trigger sie zurückholt.
- Gev mit einem bereits aktiven Schadens-/Lebensverlust-Payoff verbinden. Gev und gleichzeitig zurückkehrende Kreaturen erhalten durch Gev keine zusätzlichen Marken. Uncivil Unrest liefert eine unabhängige Markenquelle; Fain und Andúril bleiben für ihre anderen Funktionen.
- Markierte Kreaturen vor Beginn eines Endsegments opfern. Ein Opfer erst während Braids' Endsegment-Trigger führt normalerweise zur Rückkehr im nächsten Endsegment eines anderen Spielers.
- Gegen Friedhofshass vor der Rekursion interagieren: Rift kann gegnerische Nichtland-Permanents auf die Hand schicken; Withering Torment und Chaos Warp ergänzen die Antworten. Bereits exilierte Kreaturen bleiben verloren.
- Kokusho, Gray Merchant und die vorhandenen Aristocrats-Payoffs bleiben die primären Finisher; Rift ermöglicht auch einen entscheidenden Angriff.

## Gegenprüfung und Grenzen

Die Alternative, Vampiric Tutor zu behalten, ist besonders sinnvoll, wenn die Engine ohne zusätzliche Suche zu selten zustande kommt. V5 priorisiert dagegen Handlungsfähigkeit bei gegnerischer Boardüberlegenheit. Gev ist kein universeller Ersatz für Markenquellen und wird nicht zusammen mit Persist-Kreaturen ergänzt. Vorhandene Opfer-/Rekursionssynergien bleiben stark; kein vollständiger externer Combo-Audit und keine vergleichenden Spieltests. Bracket 3 ist ein begründetes Ziel, nicht ein empirischer Nachweis.

Testkriterien für Vergleich mit v4.2: erste gesicherte Marchesa, erste wiederkehrende Kreatur, tote Karten auf der Hand, Wiederaufbau nach Wipe/Friedhofshass und Auswirkung des entfallenen Tutors. Keine Siegquotensteigerung behaupten, bis vergleichbare Partien vorliegen.

## Quellen

- [Commander/Brackets](https://magic.wizards.com/en/formats/commander)
- [Game-Changer-Liste, Stand 3. Dezember 2026](https://commandernexus.com/game-changers)
- [Gev](https://mtg.wtf/card/blb/214/Gev-Scaled-Scorch)
- [Slip Out the Back](https://mtg.wtf/card/clu/99/Slip-Out-the-Back)
- [V4.2-Snapshot](versions/2026-10-12-bracket3-v4-2.txt)
- [V5-Snapshot](versions/2026-12-04-bracket3-v5.txt)

## Historische Analyse v4.2 (unverändert als Historie)


**Stand:** 2026-10-12 · **Grixis** (Blau/Schwarz/Rot) · **100 Karten inklusive Commander** · **37 Länder**

## Ziel

Starkes, interaktives **Bracket 3 / Upgraded**. Der Schwerpunkt liegt auf Zuverlässigkeit statt möglichst explosiver Einzelzüge: Marken auf Kreaturen legen, sie für Kartenvorteil/Mana/Removal opfern und unter Marchesa zum nächsten Endsegment zurückholen. Keine bewusst integrierte frühe Endloskombo, kein Mass Land Denial und keine Extra-Turn-Kette.

**Regel:** Marchesa muss beim Tod einer Kreatur unter deiner Kontrolle sein. Die Kreatur muss zu diesem Zeitpunkt mindestens eine +1/+1-Marke haben. Marchesa kann sich bei eigenem Tod ebenfalls zurückbringen, wenn sie selbst eine solche Marke trägt. Der verzögerte Trigger bringt die betroffenen *Karten* erst am Beginn des nächsten Endsegments zurück; Spielsteine kehren nicht zurück.

## Änderungen von v3 zu v4

| Raus | Rein | Begründung und Einschränkung |
|---|---|---|
| Thran Vigil | Braids, Arisen Nightmare | Anstatt Marken nur dann zu verteilen, wenn Karten **während des eigenen Zugs** den Friedhof verlassen, erzeugt Braids im eigenen Endsegment wiederholbare Opfer- und Zieheffekte. Gegner können alternativ passende Permanents opfern. |
| Drana, Liberator of Malakir | Fain, the Broker | Marken und Opferfähigkeit ohne erfolgreichen Kampfschaden; Fain kann Token oder bereits markierte Kreaturen opfern und zwei Marken auf eine **andere bereits im Spiel befindliche** Kreatur geben. Kostet Tap und Kreatur, weniger Gruppendruck als Drana. |
| Reality Shift | Deadly Rollick | Exiliert ohne Manifest-Nachteil, bei kontrolliertem Commander kostenlos; ohne Commander kostet es vier Mana statt zwei. |
| Animate Dead | Reanimate | Ein Mana statt zwei, ohne verwundbare Aura; verursacht Lebensverlust entsprechend dem Manawert. Auch gegnerische Friedhöfe sind legale Ziele. |
| Ravenous Chupacabra | Accursed Marauder | Zwei statt vier Mana, jede Person opfert eine **Nichtspielstein-Kreatur**; umgeht Unzerstörbarkeit/Hexproof. Kein gezieltes Removal: Gegner wählen selbst, und du musst ebenfalls opfern. |
| Sneak Attack | Swiftfoot Boots | Dauerhafter Schutz durch Hexproof und Haste für Marchesa statt situativer, explosiver ETB-Abkürzungen. Mit Equip {1} nicht sofort kostenlos verfügbar; die Sneak-Attack-Explosivität entfällt. |
| Juri, Master of the Revue | Plumb the Forbidden | Instantgeschwindigkeit: Bei N als Zusatzkosten geopferten Kreaturen werden N+1 Karten gezogen und N+1 Leben verloren. Ermöglicht Kartennachschub und Ausweichen vor Wraths, verliert aber Juris Schadens-Finisher. |

**Kritischer Gegencheck:** Drana und Sneak Attack waren situativ sehr stark. Die Wechsel sind keine bewiesenen Siegquotensteigerungen: Sie ersetzen hohe Spitzenleistung durch besser nutzbare Karten bei wechselnden Spielsituationen. Chupacabra trifft gezielte Einzelbedrohungen zuverlässiger als der Marauder. Diese Alternativen bleiben über die v3-Datei vollständig nachvollziehbar.

## Historischer Game-Changer-Wechsel: v4 zu v4.1

| Entfernt (Game Changer) | Neu (Game Changer) | Motivation |
|---|---|---|
| Fierce Guardianship | **Demonic Tutor** | Sucht für {1}{B} exakt die fehlende Karte für Marken-, Opfer-, Schutz- oder Gewinnengine. Spellseeker kann Demonic Tutor suchen. Der Verlust kostenloser Nichtkreaturen-Gegenzauber schwächt den Schutz. |
| Cyclonic Rift | **Orcish Bowmasters** | Früher Flash-Kreaturen-Payoff, ein Schadenspunkt und *amass Orcs 1* beim Eintritt; zusätzliche gegnerische Kartenziehereignisse wiederholen beides. Imperial Recruiter findet Bowmasters. Der einseitige 7-Mana-Reset geht verloren. |

**Starke konkrete Synergien:** Marchesa bringt markierte Bowmasters nach dem Sterben beim nächsten Endsegment zurück. Die Ork-Armee liefert Opfermaterial an Goblin Bombardment, Braids, Altäre und Yawgmoth, kehrt als Spielstein aber nicht über Marchesa zurück. *Amass* legt Marken auf die **Armee**, nicht auf Bowmasters; Bowmasters benötigt eine eigene +1/+1-Marke. Mit *Uncivil Unrest* erhält eine zurückkehrende Bowmasters-Kreatur dank Riot eine Marke und ihr Schaden wird bei vorhandener Marke verdoppelt. *Ertai Resurrected* kann Gegner Karten ziehen lassen und dadurch Bowmasters auslösen.

**Gegenargument:** Diese Konfiguration ist **nicht nachweislich stärker** als Rhystic Study + Demonic Tutor + Cyclonic Rift. Insbesondere gegen problematische Artefakte, Verzauberungen und breite gegnerische Spielfelder fehlt der flexible asymmetrische Reset. Orcish Bowmasters erzeugt gegen zusätzliche gegnerische Kartenzieheffekte und mit Marchesas ETB-Rekursion den größeren direkten Engine-Nutzen. Rhystic Study zieht Karten für **dich** und löst deshalb deine eigenen Orcish Bowmasters nicht aus. Die tatsächliche Siegquote hängt vom Pod ab und wurde nicht gemessen.

## Aktuelle Game-Changer-Entscheidung: v4.1 zu v4.2

**Raus: Orcish Bowmasters. Rein: Vampiric Tutor.** Rhystic Study und Demonic Tutor bleiben unverändert.

Vampiric Tutor ist ein Instant für {B}, sucht eine beliebige Karte und legt sie nach dem Mischen oben auf die Bibliothek. Er kostet zwei Lebenspunkte und **zieht nicht selbst** die gefundene Karte. Idealerweise wird er am Ende des gegnerischen Zuges gespielt, damit die gesuchte Karte im eigenen nächsten Ziehsegment verfügbar ist. Mit Skullclamp, Yawgmoth, Satoru oder Rhystic Study kann unter passenden Bedingungen früher gezogen werden, dies ist nicht garantiert.

Marchesa braucht zugleich Markenquellen, Opfermöglichkeiten und wiederkehrende ETB-/Death-Effekte. Der Tutor findet die situativ fehlende Komponente (Unspeakable Symbol, Uncivil Unrest, Phyrexian Altar, Goblin Bombardment, Kokusho) oder eine Interaktionskarte. Anders als Bowmasters benötigt er dafür keine aktive Marchesa, keine +1/+1-Marke und keinen Opferausgang.

**Abwägung:** Demonic Tutor und Diabolic Intent sind bereits im Deck, deshalb erhöht Vampiric Tutor die Suchredundanz statt eine neue Achse einzuführen. Er kostet einen Kartenslot und Lebenspunkte; mit Unspeakable Symbol, Reanimate und Plumb the Forbidden ist der Lebenspunktehaushalt relevant. Bowmasters war ein früher Flash-/ETB-Payoff und Interaktion gegen gegnerische zusätzliche Zieheffekte; diese Funktionen gehen verloren. Cyclonic Rift bleibt die stärkere allgemeine Antwort auf problematische Boards, wird aber hier zugunsten eines konsistenten Engine-Aufbaus nicht wieder eingeführt.

**Alternativen geprüft:** The One Ring generiert langfristig Karten, überschneidet sich aber mit Rhystic Study und verursacht zunehmend Lebenspunkteverlust. Tergrid, God of Fright kann Accursed Marauder und Braids belohnen, benötigt bei fünf Mana jedoch mehr Edict-Unterstützung und ein entwickeltes Board. Bolas's Citadel ist explosiv, aber sechs Mana mit drei schwarzen Symbolen und zusätzliche Lebenspunktezahlungen sind anspruchsvoll. Diese Einordnung ist eine strategische Ableitung; empirische Spieltests fehlen.

## Was ausdrücklich bleibt

- **Scorn-Blade Berserker:** Backup 1 verteilt schon für ein schwarzes Mana eine Marke, unabhängig von Marchesa. Seine zweite Fähigkeit opfert die Kreatur *selbst*, nicht irgendeine andere Kreatur, und zieht gegen {1} eine Karte.
- **Agatha's Soul Cauldron:** Entsorgt Friedhofskarten und legt per Tap bei Exil einer Kreaturenkarte eine +1/+1-Marke auf eine eigene Kreatur. Kreaturen mit Marken können darüber hinaus die aktivierten Fähigkeiten exilierter Kreaturen erhalten. Das ist keine austauschbare Füllkarte.
- **Unspeakable Symbol / Uncivil Unrest / Andúril / Inti / Voldaren Thrillseeker / Iron Apprentice:** Redundante Wege, Marken bereitzustellen.
- **Ophiomancer, Yawgmoth, Warren Soultrader, Goblin Bombardment, Phyrexian Altar, Ashnod's Altar:** Opfer- und Ressourcenmotoren.
- **Kokusho, Gray Merchant, Syr Konrad, Zulaport Cutthroat, Marionette Apprentice, Mayhem Devil:** Mehrere Wege zum Sieg ohne Endloskombo.
- **Rhystic Study, Demonic Tutor, Vampiric Tutor:** Die genau drei aktuellen Game Changers. Die frühere Bowmasters-Kombination bleibt im v4.1-Snapshot erhalten.

## Spielplan

1. **Mulligan:** Bevorzuge drei Länder beziehungsweise zwei Länder plus günstige Manaquelle, dazu eine frühe Kreatur/Markenquelle. Ein einzelner teurer Payoff ersetzt keine funktionierende Manabasis.
2. **Züge 1–3:** Mana über Sol Ring, Arcane Signet, Fellwar Stone und Talismane entwickeln. Opferbasis mit Carrion Feeder oder Viscera Seer und Marken über Scorn-Blade Berserker, Iron Apprentice oder Agatha's Soul Cauldron vorbereiten.
3. **Marchesa sichern:** Swiftfoot Boots verleiht Hexproof und Eile; Dethrone legt beim Angriff gegen den Spieler mit den meisten Lebenspunkten eine Marke auf die angreifende Kreatur. Unspeakable Symbol kann Marchesa auch ohne Angriff gezielt markieren.
4. **Value-Schleifen:** Mit markierten Kreaturen vor Beginn eines Endsegments opfern; Baleful Strix, Mulldrifter, Aether Channeler, Ertai Resurrected und Accursed Marauder liefern wiederholte ETB-/Opferwirkungen. Satoru und Grim Haruspex sorgen für Kartennachschub.
5. **Widerstandsfähigkeit:** Plumb the Forbidden als Reaktion auf Removal/Wipes opfert markierte Kreaturen schon als Zusatzkosten. Marchesas verzögerte Trigger können diese später zurückbringen, wenn Marchesa zum Todeszeitpunkt kontrolliert wurde. Deadly Rollick ist mit kontrolliertem Commander kostenlos.
6. **Sieg:** Kokusho und Gray Merchant mehrfach auslösen, über Syr Konrad, Zulaport, Marionette Apprentice und Mayhem Devil Lebenspunkte reduzieren oder über wiederkehrende ETB-Effekte und Opfermotoren die Partie beenden.

**Wichtige Triggerdetails:** Wenn Braids eine Kreatur *bei der Verrechnung ihres Endsegment-Triggers* opfert, ist der Beginn dieses Endsegments bereits vorbei; eine dadurch ausgelöste Marchesa-Fähigkeit führt normalerweise erst im Endsegment des nächsten Spielers zur Rückkehr. Fains Opferfähigkeit hat ein Ziel; die geopferte Kreatur wird nicht schon während der Verrechnung der Fähigkeit für die Zielwahl von einem späteren Marchesa-Trigger zurückgebracht.

## Manakurve, Ressourcen und Bracket

| Typ | Karten |
|---|---:|
| Commander | 1 |
| Weitere Kreaturen | 31 |
| Artefakte | 12 |
| Verzauberungen | 4 |
| Spontanzauber | 8 |
| Hexereien | 7 |
| Länder | 37 |
| **Gesamt** | **100** |

- **Manabasis unverändert:** 37 Länder, darunter 8 Standardländer; sechs klassische Mana-Artefakte und zwei Altäre für Opfer-Mana. Die Farben wurden nicht ohne Grund neu gemischt.
- **Game Changers:** genau Rhystic Study, Demonic Tutor und Vampiric Tutor (drei von maximal drei in Bracket 3). **Braids, Arisen Nightmare** ist nicht die als Game Changer gelistete **Braids, Cabal Minion**.
- **Komborisiko:** Bereits vorhandene Synergien mit Uncivil Unrest und Opferausgängen bleiben hoch. Die Version enthält bewusst keine Persist-/Murderous-Redcap-Schleife. Ein vollständiger externer Combo-Audit und empirische Spieltests sind nicht erbracht; daher ist Bracket 3 ein begründetes Deckbauziel, keine gemessene Spielstärke.
- **Verbleibende Schwächen:** Marchesa kann vor ihrer ersten Marke entfernt werden; Friedhofsexil unterbricht die Rückkehr, und Reanimate, Plumb sowie Unspeakable Symbol beanspruchen Lebenspunkte. Kokusho kann Lebenspunkte zurückgewinnen.

## Versionen und Quellen

- [Aktuelle Liste](current.txt) · [v4.2-Snapshot](versions/2026-10-12-bracket3-v4-2.txt) · [v4.1-Snapshot](versions/2026-10-12-bracket3-v4-1.txt) · [v4-Snapshot](versions/2026-10-12-bracket3-v4.txt) · [v3-Snapshot](versions/2026-10-09-bracket3-v3.txt) · [v2-Snapshot](versions/2026-10-08-bracket3-v2.txt)
- Format, Brackets, Bannliste: https://magic.wizards.com/en/formats/commander
- Game Changers: https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-october-21-2025
- Kartenregeln: https://mtg.wtf



## Commander-Update 2026-12-14 (Clash)

- Mana Drain → Counterspell: Günstige Interaktion; Tutor, Rhystic und Rift bleiben.

100 Karten, Singleton und Game-Changer-Kartengrenzen nach datierter Regelbasis geprüft; die alte Liste bleibt byteidentisch erhalten. Scryfall hat alle neuen Karten am 14.12.2026 als Commander-legal gemeldet, einschließlich Griselbrand und Sylvan Primordial. Vollständige Oracle-/Kombinationsprüfung und Spielabnahme getrennt dokumentieren; kein behaupteter Winrate-Nachweis.
