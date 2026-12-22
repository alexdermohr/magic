# commonThing – Die Allmende · Spielanleitung und Optimierung v3

**Stand:** 2026-10-12 · **Commander:** Kynaios and Tiro of Meletis · **Ziel:** starkes, politisches Bracket 3, kein Bracket 4.

## Manabasis-Update (22. Dezember 2026)

Aktive Liste: [current.txt](current.txt) · Vorgänger: [2026-10-12-b3-v3](versions/2026-10-12-b3-v3.txt). Nur Länder wurden getauscht, die Landzahl bleibt gleich.

| Raus | Rein |
| --- | --- |
| Sea of Clouds | **Tundra** |
| Bountiful Promenade | **Savannah** |
| Rejuvenating Springs | **Tropical Island** |
| Training Center | **Volcanic Island** |
| Spectator Seating | **Plateau** |
| Spire Garden | **Taiga** |
| Forest | **Verdant Catacombs** |

Sechs Tausche ohne Farbverlust: gleiche Farben, aber mit Standardlandtypen und auch bei nur einem verbliebenen Gegner ungetappt. Dadurch gibt es drei neue Forest-Duals für Nature's Lore, Three Visits und Skyshroud Claim, mehr Ziele für alle Fetchländer und mehr Domain für Collective Restraint. Verdant Catacombs statt des zweiten Forest bringt einen weiteren Landfall-Auslöser und einen eigenen Namen für Field of the Dead.

| Farben stimmen, sobald genug Länder da sind | vorher | jetzt |
| --- | ---: | ---: |
| Commander im Zug seines Manawerts | 90,0 % | **91,2 %** |
| Durchschnitt aller Zaubersprüche | 96,4 % | **96,8 %** |
| Quellen Weiß / Blau / Rot / Grün | 22 / 23 / 21 / 24 | 23 / 24 / 22 / 24 |

100.000 simulierte Starthände mit zwei bis fünf Ländern, ohne Manasteine und Manakreaturen. Ein Fetchland zählt für jede Farbe, die es finden kann. Getappte Länder bremsen im Modell nicht. Es ist eine Rechnung, keine Siegquote; Partien gibt es dazu nicht.

**Preis:** Etwas mehr Lebenspunktverlust durch neue Fetchländer oder Schmerzländer und mehr Anfälligkeit für Hass auf Nichtstandardländer. Cultivate hat nur noch vier Standardländer als Ziel, eines pro Farbe.

Game Changer unverändert. Die neuen Länder stehen nicht auf der Game-Changer- oder Bannliste der Repo-Policy vom 14.12.2026.

## 1. Idee und Prioritäten

Die Geschichte des Commanders steht für Befreiung von tyrannischer Macht und Aufbau einer neuen Gesellschaft in Meletis. Die Magic-Mechanik spiegelt Teile von Elinor Ostroms Commons-Theorie metaphorisch: offene Ressourcen, Gruppenentscheidungen, freiwillige Kooperation und wirksame eigene Regeln. „Mehr schenken“ ist nicht dasselbe wie „Commons besser verwalten“. Die Weiterentwicklung soll deshalb **Landfall, Farbstabilität und eigene Wertschöpfung** verbessern und zugleich Kernkarten für Politik und Wahrhaftigkeit behalten.

Die tatsächliche Funktion von commonthing.net wird hier nicht behauptet oder bewertet.

## 2. Sechs gezielte Veränderungen gegenüber v2

| Heraus | Hinein | Grund |
|---|---|---|
| Rashmi, Eternities Crafter | **Ancient Greenwarden** | Landfall-Auslöser verdoppeln, Länder aus dem Friedhof spielen. Der Verlust der allgemeinen Rashmi-Zaubervorteile ist ein bewusster Themenfokus. |
| Azusa, Lost but Seeking | **Courser of Kruphix** | Verlässlichere Landzufuhr von der offenen Bibliotheksoberseite, Transparenz und Lebenspunkte statt zusätzlicher Landplays bei oft leerer Hand. |
| Chromatic Lantern | **Lotus Cobra** | Zwei statt drei Mana, flexible Farben bei jedem Landfall; mit Fetchlands und Commander besonders effizient. Weniger dauerhaftes Farbfixing ist der Trade-off. |
| Propaganda | **Spelunking** | Sichert Landfall-Tempo: Karte ziehen, zusätzliches Land direkt ins Spiel, eigene Länder kommen ungetappt. Ghostly Prison und Collective Restraint bleiben als Verteidigung. |
| Selvala's Stampede | **Valakut Exploration** | Sechs-Mana-Vote-Swing ohne sichere Landfall-Synergie durch wiederholbare Kartenauswahl und potentiellen Schaden ersetzen. Círdan/Council's Judgment behalten das Abstimmungsthema. |
| Overwhelming Stampede | **Oboro, Palace in the Clouds** | **37. Land** statt eines redundanten dritten Angriffs-Finishers. Oboro liefert blaues Mana und eine wiederholbare Landfall-Schleife *ohne* Endloskombo. Craterhoof, Beastmaster Ascension und Akroma's Will bleiben. |

**Ergebnis:** 100 Karten einschließlich Commander, 37 Länder; günstigere durchschnittliche Nichtland-Manakurve (trotz Ancient Greenwarden); stärkeres Landfall-Gerüst. Keine Preisobergrenze oder Pilotenvereinfachung unterstellt.

## 3. Exakte Commander-Fähigkeit

Kynaios and Tiro of Meletis ist eine 2/8-Kreatur für **{R}{G}{W}{U}**. Zu Beginn **deines** Endsegments:
1. Du ziehst eine Karte.
2. Jeder Spieler, **auch du**, *darf* eine Landkarte **aus seiner Hand** direkt ins Spiel bringen (nicht *spielen*; dein normales Landspiel wird nicht verbraucht).
3. **Nur Gegner**, die auf diese Weise kein Land ins Spiel gebracht haben, ziehen noch eine Karte; für dich gibt es keine alternative Karte.

Wenn du ein Land direkt ins Spiel bringst, lösen *Field of the Dead*, *Tatyova*, *Lotus Cobra*, *Felidar Retreat*, *Scute Swarm* etc. aus. Du solltest nicht reflexartig zusätzliche symmetrische Kartenzieher spielen, solange ein Gegner mehr Nutzen daraus zieht als du.

## 4. Neue Schlüsselinteraktionen

### Oboro + Kynaios und Tiro: erneuerbarer Landfall
- Oboro ist ein ungetapptes Land, das blaues Mana erzeugt.
- Für **{1}** kannst du Oboro auf die Hand zurücknehmen. Wichtig: Aktiviere das während deines Endsegments **in Reaktion auf** die schon auf den Stapel gelegte Kynaios-und-Tiro-Fähigkeit, bevor diese verrechnet wird.
- Bei der Verrechnung ziehst du deine Karte und kannst anschließend Oboro aus der Hand wieder ins Spiel bringen.
- Das gibt **einen wiederholbaren Landfall-Auslöser pro eigenem Endsegment**, solange beide Permanents im Spiel bleiben und du das Mana bezahlst. **Keine Endlosschleife.**
- Wenn du für diesen Zug lieber ein *neues* Land aus der Hand legen möchtest, ist das meist stärker, solange du zusätzliche Landdrops gebrauchen kannst.

### Ancient Greenwarden: Recycling und doppelte Infrastrukturleistung
- Du darfst Länder **aus deinem Friedhof spielen**, soweit du noch einen normalen bzw. durch andere Effekte zugelassenen Landplay verfügbar hast.
- Ein Land, das unter deiner Kontrolle ins Spiel kommt, löst passende **ausgelöste Fähigkeiten deiner Permanents ein zusätzliches Mal** aus (z. B. Field of the Dead, Tatyova, Lotus Cobra, Omnath, Scute Swarm, Valakut Exploration). Die Commander-Fähigkeit selbst ist **kein Landfall-Trigger** und wird dadurch **nicht** verdoppelt.
- Du kannst ein Fetchland vom Friedhof erneut spielen und opfern, um mehrere Landfall-Auslöser zu generieren, solange Landplays und legale Suchziele vorhanden sind.

### Spelunking + Scapeshift
- Spelunking zieht beim Eintritt eine Karte und darf zusätzlich ein Land aus deiner Hand direkt ins Spiel bringen.
- Solange Spelunking im Spiel ist, kommen deine Länder **ungetappt** ins Spiel, selbst wenn ein gesuchtes Land normalerweise getappt hereinkäme.
- Scapeshift kann so viele Länder zugleich ersetzen und neue Länder ungetappt ins Spiel bringen. Das bringt mehrere Landfall-Auslöser und – sofern deine Länder Mana machen – sofort nutzbares Mana. **Scapeshift opfert zuerst alte Länder**: Spiele es vorzugsweise mit bestehendem Payoff und gegen möglichst wenig offene Interaktion.
- Field of the Dead braucht sieben oder mehr Länder mit **verschiedenen Namen**. Mit mehreren gleichzeitig ins Spiel gebrachten verschiedenen Ländern ist die Bedingung bei den Eintrittsereignissen zu prüfen; nicht die Zahl der Länder allein reicht.

### Lotus Cobra + Fetchlands
Jeder Eintritt eines Lands erzeugt **ein Mana beliebiger Farbe**. Ein Fetchland liefert typischerweise einen Auslöser beim eigenen Eintritt und einen weiteren, wenn das gefundene Land eintritt. Bei Greenwarden jeweils doppelt. Das erleichtert den vierfarbigen Commander und macht große Landfall-Züge explosiver.

### Courser of Kruphix / Valakut Exploration
- Courser zeigt die oberste Bibliothekskarte offen; ist es ein Land, darfst du es **als regulären Landplay** von dort spielen, wenn du ein Land spielen darfst. Anders als Azusa gewährt Courser **keinen zusätzlichen Landplay**.
- Valakut Exploration schickt bei eigenen Landfall-Auslösern Karten vorübergehend ins Exil; du darfst sie **nach den normalen Timing- und Landplay-Regeln spielen**, solange sie dort verbleiben. Zu Beginn deines Endsegments gehen noch exilierte Karten in den Friedhof und das Enchantment schadet jedem Gegner entsprechend. Wenn eine Karte **erst während des Endsegments** durch die Commander-Fähigkeit exiliert wird, wird sie nicht rückwirkend von einem bereits verrechneten Endsegment-Trigger erfasst; häufig bleibt sie bis zu deinem nächsten Endsegment verfügbar.

## 5. Starthand und konkrete Zugfolge

**Mulligan:** 2–4 Länder, darunter grünes Mana, plus 1–2 günstige Beschleuniger/Fixer. Hände mit Field of the Dead und sonst nur farblosen oder falschen Quellen lieber zurückgeben. Vier Farben sind wichtiger als ein einzelner spektakulärer Payoff.

**Zug 1–3 (Aufbau):** Birds of Paradise, Sol Ring, Arcane Signet, Farseek, Nature's Lore, Three Visits, Lotus Cobra, Bloom Tender oder Courser. Achte auf möglichst früh verfügbares {R}{G}{W}{U}. Mit Fetch-/Triome-/Shock-Ländern kannst du fehlende Farben wählen. Politische Angebote nicht beginnen, wenn jemand dadurch sofort gewinnen könnte.

**Zug 4–5 (Gemeingut und Regeln):** Commander ausspielen; im Endsegment den Kartenzug und das Landangebot ansagen. Selvala, Explorer Returned / Círdan the Shipwright / Master of Ceremonies / Orzhov Advokist / Rocco liefern politische Entscheidungen. Ghostly Prison bzw. Collective Restraint bremsen Angriffe, ohne Ressourcen völlig zu sperren.

**Zug 5–7 (Eigene Infrastruktur):** Tatyova, Aesi, Tireless Tracker/Provisioner, Courser, Felidar Retreat, Scute Swarm und Field of the Dead ausbauen. Mit Oboro gewinnst du jedes eigene Endsegment auch bei Landmangel eine Landfall-Chance. Mit Ancient Greenwarden steigt der Nutzen eines einzelnen Landdrops stark. Spelunking macht getappte Länder, einschließlich der Scapeshift-Suchergebnisse, sofort nutzbar.

**Spätes Spiel (Gewinnen):** Avenger of Zendikar, Scute Swarm, Field of the Dead oder Felidar Retreat liefern viele Kreaturen. Craterhoof Behemoth bufft mit Trample; nur Craterhoof **selbst** hat Haste, neu erzeugte andere Kreaturen normalerweise nicht. Akroma's Will kann bei kontrolliertem Commander beide Modi gewähren, darunter Flying + Double Strike. Beastmaster Ascension verstärkt ab sieben Quest-Marken. Valakut Exploration bietet Kartenfluss und alternativen Gruppenschaden. Heroic Intervention und Teferi's Protection für entscheidende Antworten aufheben.

## 6. Was bleibt politisch?

**Bewusst behalten:** Selvala, Explorer Returned (Parley/Gemeinsamkeiten), Círdan (geheime Wahlen mit Risiken), Rocco (shared exile gegen eigene Food/+1/+1-Marken), Alquist Proft (Wahrheitssuche), Edric (Anreize, andere Gegner anzugreifen), Loran (Wissen und Artefaktantwort), The Council of Four, Master of Ceremonies (ausgehandelte Vorteile), Orzhov Advokist (regelgebundene Nichtangriffsanreize), Wedding Ring (Allianz), Pir's Whim (friend/foe), Council's Judgment (Abstimmung), Rites of Flourishing (gemeinsame Ressourcen). Das Thema wird **nicht** zu reinem Simic-Landfall ausgedünnt.

Rocco und Círdan können Gegner stark beschleunigen: Zustimmung, Einblicke und Vereinbarungen steuern reale Magic-Regeln nicht, und Absprachen sind außerhalb ausdrücklicher Kartentexte nicht bindend. Schütze dich und deine Ressourcen, bevor du besonders riskante Hilfen ermöglichst.

## 7. Schwächen und Abwägungen

- **Mehr Synergie, weniger Politik-„Show“:** Selvala's Stampede und Rashmi entfallen. Círdan, Council's Judgment, Master, Rocco und Selvala bleiben.
- **Lotus Cobra statt Chromatic Lantern:** explosiver mit Ländern, aber anfällig für Kreaturenentfernung; der Commander kann dadurch kurzfristig schwerer zu casten sein, wenn Fixing fehlt.
- **Eine Verteidigung weniger:** Propaganda entfällt; Ghostly Prison und Collective Restraint bleiben, außerdem Shalai, Heroic Intervention und Teferi's Protection.
- **Stärkere Landfall-Ketten:** Greenwarden + Scapeshift + Tokens können viele Trigger erzeugen. Das ist endlich und kein früher Zwei-Karten-Infiniteloop, kann aber in digitalem Gameplay oder Paper lange dauern.
- **Vier Farben:** die Landbasis bleibt anspruchsvoll; Oboro ist ein blaues Land, Field of the Dead weiterhin farblos. Größere Nichtbasic-Hasskarten sind ein Matchup-Risiko.
- **Nicht getestet:** Match-Winrate, tatsächliche Goldfish-Geschwindigkeit, Kosten und Manabrew-Simulatorverhalten. Die qualitative Stärkeverbesserung ist eine Deckbau-Einschätzung, kein Messwert.

## 8. Legalität und Bracket-Stand

- 100 Karten, einschließlich Commander; 37 Länder.
- Zur Veröffentlichung Scryfall-Abgleich für jeden Kartennamen: legal in Commander, Farbidentität ⊆ {G,R,U,W}, nur erlaubte Singleton-Doppelungen bei Standardländern.
- **Drei Game Changer:** Aura Shards, Field of the Dead, Teferi's Protection. **Keine weiteren als Game Changer markierten Karten** im Deck (zum Prüftermin 2026-10-12).
- Keine beabsichtigten frühen Zwei-Karten-Unendlichkombinationen, kein Massenlandzerstörungsplan und keine Extra-Turn-Ketten. Landfall-Züge können trotzdem sehr stark sein; Einstufung als Bracket 3 beruht auf Kartenprüfung und Deckabsicht, nicht auf einer Partiestatistik.

Quellen: https://magic.wizards.com/en/formats/commander · https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-october-21-2025 · https://scryfall.com/
