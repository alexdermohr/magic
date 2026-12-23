# Chatterfang, Squirrel General — Eichhörnchen-Invasion

**Stand:** 14.10.2026 · **Aktuelle Fassung:** v4 · **Format:** Commander · **Ziel:** Bracket 3 / Upgraded · **Farbidentität:** Grün/Schwarz · **Budget:** nicht begrenzt.

## Update: dritter Game Changer (22. Dezember 2026)

Aktive Liste: [current.txt](current.txt) · Vorgänger: [2026-12-14-clash-v1](versions/2026-12-14-clash-v1.txt).

| Raus | Rein |
| --- | --- |
| Nadier's Nightblade | **Orcish Bowmasters** |

Seit Gaea's Cradle am 14.12. ging, war ein Game-Changer-Platz frei. Orcish Bowmasters kosten zwei Mana, schießen beim Eintritt und bringen einen Orc-Token; mit Chatterfang kommt dazu ein Eichhörnchen. Jede zusätzliche Karte, die ein Gegner zieht, löst sie erneut aus. Mit Orc-Armee im Spiel legt Amass nur noch Marken darauf und erzeugt keinen neuen Token.

Zuerst wich Champion of Lambholt. Alex hat das am 23.12.2026 anders entschieden: Champion bleibt, Bowmasters auch. Stattdessen geht Nadier's Nightblade, weil es drei Mana kostet und sich mit Zulaport Cutthroat, Marionette Apprentice und Mirkwood Bats überschneidet.

**Dagegen spricht:** Nadier's Nightblade reagierte auch, wenn Token ins Exil oder auf die Hand gehen, und gab dabei Leben. Das können die drei verbliebenen Karten so nicht. An Tischen, die wenig Extrakarten ziehen, sind Bowmasters nur ein kleiner Spruch.

**Game Changer jetzt:** Demonic Tutor, Natural Order, Orcish Bowmasters. Das ist das Maximum für Bracket 3. Es gibt keine Testpartien dazu.

## Verifizierter Zustand

100 Karten, davon **35 Kreaturen einschließlich Commander**, **36 Länder**, **4 Nichtkreatur-Artefakte**, **7 Verzauberungen**, **10 Spontanzauber** und **8 Hexereien**. Academy Manufactor zählt als Artefaktkreatur nur zur Kreaturen-Kategorie. **95 verschiedene Kartennamen**; nur Forest (5×) und Swamp (2×) sind mehrfach vorhanden. Vollständige Liste am 14.10.2026 frisch mit Scryfalls Cards-Collection-API überprüft: 95/95 erkannt, alle Commander-legal, sämtliche Farbidentitäten in {B,G}, genau drei Game Changer (Stand Oktober; aktuelle Liste siehe Update oben). Der Kartentitel für Growing Rites of Itlimoc ist als Vorderseite einer doppelseitigen Karte importierbar.

Die **drei Game Changer** im Oktober waren:
- **Gaea's Cradle:** mit vielen eigenen Eichhörnchen immense Mengen grünes Mana; allein auf leerem Spielfeld erzeugt es kein Mana.
- **Natural Order:** für vier Mana plus Opfer einer grünen Kreatur den Craterhoof Behemoth direkt ins Spiel holen, sofern genug Angreifer vorhanden sind.
- **Demonic Tutor:** flexibler Zugriff auf notwendige Token-Engine, Interaktion oder Finisher.

**Wichtige Regelkorrektur:** Chatterfang selbst kostet **{2}{G}**, **nicht** Schwarz/Grün. Das schwarze Mana wird für Chatterfangs **aktivierte Opferfähigkeit** ({B}, Sacrifice X Squirrels) benötigt. Für einen möglichst frühen Commander sind grüne Quellen entscheidend; für den laufenden Plan bleibt Schwarz sehr wichtig.

Bracket 3 ist ein regel- und spielphilosophisches **Deckbauziel**, keine in Partien nachgewiesene Stärke. Die vorliegenden Vierkartenkombos sind unten ausdrücklich offengelegt. Die übrigen Nichtlandkarten liegen unterhalb der festgelegten Game-Changer-Grenze; das garantiert wegen hoher Tutordichte und Kombo-Interaktionen allein noch keine typische B3-Spielerfahrung.

Referenzen: https://magic.wizards.com/en/formats/commander · https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-february-9-2026 · https://scryfall.com

## Änderungen: v3 → v4

| Heraus | Hinein | Verbesserungsannahme und verlorener Nutzen |
| --- | --- | --- |
| **Tendershoot Dryad** | **Vinereap Mentor** | Statt einer verletzlichen, fünf Mana teuren 2/2-Kreatur mit wiederkehrenden Saprolingen ein **BG-Zweimana-Eichhörnchen**, das **bei Eintritt und Tod je ein Food** erzeugt. Jedes Food-Ereignis erzeugt bei liegendem Chatterfang noch ein Eichhörnchen; ideal mit Peregrin, Camellia und Academy Manufactor. Verloren geht die sehr hohe Tokenproduktion der Dryad über mehrere gegnerische Upkeeps. |
| **Honored Dreyleader** | **Saw in Half** | Die eigene Kreatur kann zu zwei **Token-Kopien** werden, sofern sie tatsächlich durch Saw in Half stirbt. Besonders stark auf **Deep Forest Hermit** (zweimal dessen vier Eichhörnchen beim Eintritt), **Eternal Witness**, **Vinereap Mentor**, **Tireless Provisioner** oder **Valley Rotcaller**; Chatterfang erzeugt zusätzliche Eichhörnchen bei der Kopienerstellung. Dafür entfällt ein großer trampelnder Eichhörnchen-Angreifer. |
| **Doubling Season** | **Growing Rites of Itlimoc** | Für drei statt fünf Mana auf den obersten vier Bibliothekskarten nach einer Kreatur suchen; ab vier eigenen Kreaturen im Endsegment in **Itlimoc, Cradle of the Sun** transformieren, ein stark mit dem Board skalierendes grünes Mana-Land. **Parallel Lives** bleibt als einzelner permanenter Token-Verdoppler. Verloren gehen Doubling Seasons zusätzliche Tokenverdopplung und ihre Zählermultiplikation. |
| **Beast Within** | **Tear Asunder** | Für **{1}{G}** ein Artefakt oder eine Verzauberung ins Exil schicken (auch unzerstörbare Ziele). Mit Kicker **{1}{B}** insgesamt **{2}{B}{G}**, um stattdessen irgendein Nichtland-Permanent zu exilieren. Ohne Kicker kann diese Karte **keine Kreaturen ohne Artefakt-/Verzauberungstyp** treffen; Länder auch mit Kicker nicht. Assassin's Trophy und Boseiju bleiben als Landinteraktion. |
| **Exotic Orchard** | **The Shire** | Garantierte grüne Quelle (anfangs gegebenenfalls getappt), bei einem eigenen legendären Wesen ungetappt. **{1}{G}, Tappen und eine eigene ungetappte Kreatur tappen** erzeugt ein Food und mit Chatterfang ein zusätzliches Eichhörnchen. Auch eine gerade erzeugte Kreatur darf als Kosten für die Fähigkeit des *Landes* getappt werden. Verloren geht Orchards potenzielles schwarzes oder beliebiges Mana abhängig von Gegnerländern. |

**Ausdrücklich behalten:** **Swarmyard** regeneriert wichtige Eichhörnchen einschließlich Chatterfangs und rettet sie vor einigen Zerstörungseffekten; **Ravenous Squirrel** ist ein günstiger, wachsender Squirrel und eine zusätzliche Opfer-/Kartenziehquelle. Ein Ersatz dieser beiden durch bloß generisch starke Karten wäre kein ausreichend belegtes Upgrade.

## Spielen

**Züge 1–3: Commander plus Mana.** Birds of Paradise, Delighted Halfling, Llanowar Elves, Fyndhorn Elves, Elvish Mystic, Elves of Deep Shadow, Gilded Goose und Utopia Sprawl beschleunigen. Sol Ring, Arcane Signet, Nature's Lore und Three Visits ergänzen das. Eine starke Starthand hat zwei bis drei nutzbare Länder (mindestens eine frühe **grüne** Quelle), eine Beschleunigung und einen Tokenerzeuger oder eine Zieh-/Suchkarte. Chatterfang kommt bei einem passenden Einmana-Beschleuniger regelmäßig schon in Zug 2, aber nicht garantiert.

**Züge 3–6: Token-Engines und Kartenvorteil.** Bitterblossom, Ophiomancer, Scute Swarm, Tireless Provisioner, Tireless Tracker, Deep Forest Hermit, Scurry of Squirrels, The Unbeatable Squirrel Girl, Vinereap Mentor und The Shire produzieren Token. **Chatterfang ist ein Ersatzeffekt:** Für jeden erzeugten Token kommt gleichzeitig ein zusätzliches 1/1-Eichhörnchen hinzu. Academy Manufactor verwandelt Food/Clue/Treasure-Erzeugung in alle drei Artefakt-Tokentypen; Peregrin Took fügt bei jeder Token-Erzeugung ein Food hinzu; Parallel Lives verdoppelt die resultierende Tokenmenge. Ersatzeffekte werden regelgemäß in der gewählten Reihenfolge angewendet.

**Mana nutzen.** Jaheira verleiht **allen eigenen Tokens** die Fähigkeit {T}: {G}. **Nichtkreaturige** Food/Clue/Treasure-Token können bereits im Erzeugungszug getappt werden; für Eichhörnchen und andere Kreaturen gilt normalerweise Einsatzverzögerung. Cryptolith Rite erlaubt deinen Kreaturen Mana beliebiger Farbe. Three Tree City, Gaea's Cradle und transformiertes Itlimoc belohnen das bereits breite Board. **Awaken the Woods** macht X Forest-Dryad-Landkreaturen: Das löst Landfall aus und Chatterfang liefert X Eichhörnchen zusätzlich, allerdings können neue Dryad-Landkreaturen ohne Eile normalerweise noch nicht tappen.

**Opfern und ziehen.** Skullclamp zieht beim Tod einer ausgerüsteten Kreatur zwei Karten. Auf **unverstärkten** 1/1-Eichhörnchen töten die +1/-1 des Equipments sie direkt; +1/+1-Effekte (Deep Forest Hermit, Beastmaster Ascension) können das verhindern. Viscera Seer opfert gratis für Scry; Yawgmoth, Thran Physician, Evolutionary Leap und Ravenous Squirrel verwandeln Token gegen zusätzliche Kosten in Karten oder Kartenauswahl. Species Specialist mit gewähltem Typ **Squirrel** zieht, wenn Eichhörnchen sterben; Toski liefert Angriffskartenvorteil; Tireless Tracker Hinweise. Deadly Dispute und Plumb the Forbidden füllen situativ die Hand.

**Ziele beantworten und überleben.** Assassin's Trophy kann jede gegnerische bleibende Karte zerstören, einschließlich eines Landes. Tear Asunder exiliert störende Artefakte/Verzauberungen und mit Kicker andere Nichtländer; Deadly Rollick entfernt Kreaturen, Force of Vigor Artefakte/Verzauberungen, Pest Infestation entfernt mehrere Artefakte/Verzauberungen und erzeugt Token. Heroic Intervention schützt gegen Zerstörung und gezieltes Entfernen, aber nicht gegen Exil-Boardwipes oder allgemeine -X/-X-Effekte. Swarmyard hilft spezifisch bei zerstörbaren Eichhörnchen. Saw in Half verdoppelt nützliche ETB-Kreaturen; eine **unzerstörbare** eigene Kreatur (etwa durch Eldrazi Monument) wird durch Saw in Half **nicht** zerstört und erzeugt folglich keine Kopien.

**Enden.** Natural Order oder Finale of Devastation finden Craterhoof Behemoth und beenden auf ausreichend breitem Board das Spiel mittels +X/+X und Trampelschaden. Beastmaster Ascension, Eldrazi Monument und Champion of Lambholt eröffnen weitere Angriffe. Valley Rotcaller entzieht allen Gegnern beim eigenen Angriff Leben abhängig von **anderen** passenden Tierkreaturen. Mirkwood Bats verursacht **keinen Schaden**, sondern lässt alle Gegner bei **Erzeugen oder Opfern** eigener Tokens Leben verlieren. Zulaport Cutthroat und Marionette Apprentice bestrafen Tote beziehungsweise geopferte Kreaturen/Artefakte.

## Komborisiken und Bracket 3

Das Deck enthält **keine absichtlich eingebaute frühe Zwei-Karten-Endloskombination**. Deshalb bewusst **nicht im Deck**: Pitiless Plunderer neben Chatterfang, Earthcraft + Squirrel Nest, Scurry Oak + Ivy Lane Denizen sowie Ashnod's Altar im Camellia/Peregrin-Kern.

Mindestens **drei Vierkarten-Endlosschleifen** sind weiterhin vorhanden und werden ausdrücklich offengelegt. Camellias Oracle-Aktivierung kostet **{2} generisches Mana plus Forage**, nicht {1}{B}. Ihr eigenes Zauberkosten-Mana {1}{B}{G} darf nicht mit den Aktivierungskosten verwechselt werden. (Wizards, Bloomburrow Release Notes.)

1. **Camellia + Peregrin Took + Academy Manufactor + Parallel Lives:** Mit einem Food und **{2} beliebigem Mana** zum Start Camellias Forage nutzen. Das Food-Opfer erzeugt durch Camellia einen Squirrel; Took ergänzt Food und Academy erzeugt Food/Clue/Treasure, Parallel Lives vervielfacht die Tokens. Mindestens zwei frische Schätze können geopfert werden, um die nächsten **{2}** zu bezahlen, während genügend Food für das nächste Forage vorhanden bleibt. Wiederholung erzeugt beliebig viele Tokens und Trigger.
2. **Camellia + Peregrin Took + Academy Manufactor + Jaheira:** Durch das Food-Opfer entstehen wieder Food-/Clue-/Treasure-Tokens. Jaheira, Friend of the Forest verleiht diesen **nichtkreaturigen** Tokens sofort {T}: {G}; zwei frische Token liefern die nächsten **{2}** in Grün. Ein übrig gebliebenes neues Food kann getappt und anschließend fürs nächste Forage geopfert werden. Schwarz ist nur für das Wirken von Camellia selbst nötig, nicht für die Aktivierung.

3. **Camellia + Peregrin Took + Jaheira + Parallel Lives (ohne Academy Manufactor):** Camellias Forage opfert ein Food, wodurch Camellia einen Squirrel erzeugt. Took ergänzt bei der Token-Erzeugung ein Food; werden Took und Parallel Lives passend angewendet, entstehen **zwei Squirrels und zwei Foods**. Beide neuen Foods können mit Jaheira für insgesamt {G}{G} getappt werden, eines davon danach für die nächste Forage-Aktivierung geopfert werden. Es bleibt ein weiteres Food übrig, wodurch der Ablauf unbegrenzt wiederholt werden kann.
Für alle drei Wege braucht es die jeweiligen vier genannten Karten sowie anfänglich ein Food und **{2} beliebiges Mana**; nicht jede Teilkombination reicht allein aus. Die starken Tutors und Token-Engines können das Deck spielstärker als übliches Bracket 3 machen. Wer in einer B3-Runde keine deterministischen Endlosschleifen will, muss mindestens einen Kernbaustein dieser Kombinationen ersetzen; nur Doubling Season zu streichen genügt nicht. Vor Spielbeginn alle drei Möglichkeiten offenlegen.

## Änderungen und zurückgestellte Alternativen

Die Entscheidungen aus v1→v3 bleiben, soweit nicht oben ausdrücklich geändert: günstige Mana-Dorks und Utopia Sprawl statt überteurer Tokenschübe, Viscera Seer/Yawgmoth/Evolutionary Leap statt ungenutzter Opfermöglichkeiten, Diabolic Intent/Chord statt situativer Tokenzauber. **Bastion of Remembrance**, **Second Harvest**, **Blood Artist**, **The Odd Acorn Gang** und **Rootcast Apprenticeship** sind bereits in früheren Iterationen begründet ausgeschieden; keine unreflektierte Wiedereinsetzung.

- **Nicht jetzt:** The Sackville-Bagginses (zweimanaiger Treasure-/Drain-Wert, aber weniger direkter Eichhörnchen-Aufbau), Braids, Arisen Nightmare (Kartenziehen abhängig von Gegnerentscheidungen), Trail of Crumbs (zusätzliche Food-Kosten und Suchaufwand), Gardenize (Verzögerung bis zur nächsten Hauptphase), Fountainport (noch ein farbloses Nutzland statt einer Farbquelle).
- **Geprüft und beibehalten:** Ravenous Squirrel (zusätzlicher Sac-/Draw-Outlet), Swarmyard (Schutz des Commanders), Gilded Goose (frühe Food-/Manaquelle), Parallel Lives (kosteneffizienterer der zwei vorherigen Tokenverdoppler), Craterhoof und Natural Order (klarer endlicher Siegweg).
- **Hauptschwächen:** Massentfernung einschließlich Exil, frühe Mana-/Kommanderstörung, tutorbare Token-Hate-Permanents, fehlendes Schwarz für Aktivierungen; ohne Board sind viele Payoff-Karten wenig wert.

**Teststand:** vollständige Kartenlegalität, Game-Changer-Zählung, Singleton und Mana-/Deckstruktur geprüft. **Keine** echten Multiplayer-Spiele, keine Manabrew-Partiesimulation, keine statistisch verifizierte Winrate oder formale Vollständigkeitsprüfung aller möglichen Kombos. v4 ist eine begründete Optimierung, kein behauptetes theoretisches Optimum.


## Commander-Update 2026-12-14 (Clash)

- Gaea's Cradle → Forest: Ungetapptes Grün für Dorks; Three Tree City/Itlimoc skalieren weiterhin.

100 Karten, Singleton und Game-Changer-Kartengrenzen nach datierter Regelbasis geprüft; die alte Liste bleibt byteidentisch erhalten. Scryfall hat alle neuen Karten am 14.12.2026 als Commander-legal gemeldet, einschließlich Griselbrand und Sylvan Primordial. Vollständige Oracle-/Kombinationsprüfung und Spielabnahme getrennt dokumentieren; kein behaupteter Winrate-Nachweis.

## Aktueller Clash-Review-Nachtrag (15.12.2026)

Camellia/Peregrin Took mit Academy Manufactor, Jaheira bzw. Parallel Lives: vierteilige gemeldete Linien; kein empirischer Geschwindigkeitsnachweis.

Fachreview e20b04fe50fa40a5baca3dc5 / PR #337, HEAD fbc911aa. Frühere Versionsabschnitte dokumentieren historische Listen. Keine neue Kartenänderung oder empirische Tempoabnahme in diesem Nachtrag.
