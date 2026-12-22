# Shadowfax, Lord of Horses – Die unaufhaltsame Kavallerie (Bracket 3)

Stand: 2026-12-22. Aktive Importliste: [current.txt](current.txt). Erster Entwurf; **noch keine echten Vier-Spieler-Partien oder Manabrew-End-to-End-Tests**. Budget: unbegrenzt.

## Update (22. Dezember 2026)

Aktive Liste: [current.txt](current.txt) · Vorgänger: [2026-12-22-b3-v1](versions/2026-12-22-b3-v1.txt).

| Raus | Rein |
| --- | --- |
| Caretaker's Talent | **Skullclamp** |
| Anointed Procession | **Professional Face-Breaker** |

Nur sechs Karten im Deck erzeugen nennenswert Token (Crested Sunmare, Calamity, Gilded Ghoda, Bill the Pony, Irregular Cohort, Maskwood Nexus), und zwei davon erst nach einem gesattelten Angriff. Damit sind Caretaker's Talent und Anointed Procession oft tote Karten.

- **Skullclamp** zieht zwei Karten, wenn die ausgerüstete Kreatur stirbt. Sieben Kreaturen haben Widerstand 1 und sterben ohne Bonus schon beim Ausrüsten. Auf Shadowfax gibt es +1 Stärke; mit 5 Stärke bringt der Angriff auch Calamity oder Roaming Throne ins Spiel.
- **Professional Face-Breaker** macht aus Kampfschaden Treasures und aus Treasures Karten. Mit 2 Stärke kann Shadowfax sie hereinlegen, und Delney verdoppelt ihren Trigger, solange die Stärke nicht über 2 steigt.

**Dagegen spricht:** Beide sind keine Pferde. Mit Crested Sunmare im Spiel wären Anointed Procession und Caretaker's Talent stärker. Face-Breaker braucht durchkommenden Kampfschaden, und Skullclamp opfert auf Kreaturen mit Widerstand 1 jeweils einen Körper.

Die Farben bleiben im Modell praktisch gleich. Game Changer unverändert.

## Identitaet und Verteilung

**Boros-Kavallerie statt generischer Goodstuff-Aggro**: Shadowfax beschleunigt das Ausspielen guenstiger Pferde und anderer Kreaturen durch Angreifen. Thurid verdoppelt regulär gewirkte Pferde-, Pegasus- und Einhorn-Kreaturenzauber. Crested Sunmare erzeugt bei Lebensgewinn in jedem Zug 5/5-Pferde. Die Mannschaft endet Spiele über breite Angriffe, Doppelschlag und zusätzliche Kampfphasen.

**100 Karten**: 1 Commander, 31 weitere Kreaturen (Artefaktkreaturen mitgezaehlt), 12 sonstige Artefakte, 6 Verzauberungen, 14 Spontanzauber/Hexereien und 36 Laender. Unter den 31 Kreaturen sind **12 gedruckte Pferde, vier Gestaltwandler mit Changeling und fünf Pegasi/Einhoerner**. Roaming Throne kann beim Eintritt zusaetzlich Horse waehlen. Es gibt bewusst einige starke Nicht-Pferde als Schutz, Kartenvorteil und Kampffinish. Dieses Verhaeltnis ist ein Kompromiss zwischen klar erkennbarem Pferdethema und oberem Bracket 3.

## Warum die Engine funktioniert

- **Shadowfax** (4/4, 3RW) gibt eigenen Pferden Eile. Beim Angriff darf eine Kreaturenkarte mit **geringerer Staerke in der Hand als Shadowfax auf dem Feld** getappt und angreifend ins Spiel kommen. Die Kreatur wird **nicht gewirkt** und hat **nicht selbst angegriffen**: Ihre eigenen „Whenever ... attacks“-Faehigkeiten loesen dabei nicht aus. Eintrittsfaehigkeiten funktionieren. Shadowfax kann beliebige Kreaturentypen reinschummeln, nicht nur Pferde.
- **Grenze nach Staerke beachten:** Calamity und Roaming Throne mit jeweils 4 Staerke brauchen Shadowfax mindestens 5 Staerke; Crested Sunmare, Guardian Sunmare und Thundermare mit 5 Staerke brauchen mindestens 6. Flowering of the White Tree (+2/+1 fuer legendaere Kreaturen) schaltet diese Faelle frei. Patchwork Banner (+1/+1 auf Horse) reicht fuer Kreaturen mit Staerke 4. Keleths Marke oder ein rechtzeitig verrechneter Shared-Animosity-Angriffstrigger koennen die Schwelle ebenfalls verschieben.
- **Thurid** (2/4 Pegasus) kopiert *gecastete* Pegasus-, Einhorn- oder Pferde-Kreaturenzauber. Sie kopiert nichts, was Shadowfax direkt ins Spiel bringt. Die Kopie eines bleibenden Zaubers wird beim Verrechnen zwar ein Token, wird dabei aber nicht im regeltechnischen Sinn **erzeugt**. Die Tokenkopie von Crested Sunmare und die originale Crested Sunmare machen **einander**, nicht sich selbst, unzerstoerbar. Maskwood Nexus erweitert Thurid auf alle eigenen Kreaturenzauber. Bei legendaeren kopierten Kreaturen gilt weiterhin die Legendenregel.
- **Roaming Throne** auf Horse verdoppelt Shadowfax' Angriffstrigger sowie Crested Sunmares Endsegmenttrigger. Fuer einen zusätzlichen Thurid-Kopiertrigger kann es stattdessen Pegasus waehlen; mit Maskwood Nexus wird Thurid auch Horse. Roaming Throne und Thurid sind nicht dasselbe wie ein beliebiger ETB-Kopierer.
- **Crested Sunmare** prueft zu **Beginn jedes Endsegments**, ob in diesem Zug zuvor Leben gewonnen wurde. Authority of the Consuls, Soul Warden und Soul's Attendant koennen das auch in gegnerischen Zuegen ermoeglichen. Life-Gain erst im bereits begonnenen Endsegment ist fuer das Ausloesen in diesem Endsegment zu spaet. Jeder 5/5-Pferdetoken hat Manawert null und triggert deshalb Tocasia's Welcome (einmal pro Zug).
- **Reiten/Saddle:** Gilded Ghoda, Brightfield Mustang, Guardian Sunmare und Calamity muessen *vor* der Angreiferdeklaration in einer Hauptphase gesattelt sein, damit ihre „attacks while saddled“-Trigger ausloesen. Das direkte Hereinlegen als angreifende Kreatur durch Shadowfax reicht nicht. Calamity kopiert nur eine **nichtlegendaere** Kreatur, die sie in diesem Zug gesattelt hat, und tut dies zweimal. Guardian Sunmare sucht beim korrekten Angriff eine Nichtland-Permanentkarte mit Manawert höchstens 3 direkt ins Spiel.

## Spielplan

1. **Zuege 1–3:** 36 Laender und fuenf fruehe Manasteine machen Shadowfax stabil verfuegbar; Troop of Ponies besorgt beim Opfern ein getapptes Standardland und ein weiteres auf die Hand, Sword of the Animist liefert Angriffs-Ramp. Kleine Pferde/Changeling, Soul Warden und Authority of the Consuls etablieren den Kern. Tome of Legends, Esper Sentinel und Archivist of Oghma liefern Karten.
2. **Ab Zug 4–5:** Shadowfax ausspielen, nach Moeglichkeit mit Lightning Greaves, Boros Charm oder Flawless Maneuver schuetzen. Beim folgenden Angriff Thurid, Silverblade Paladin, Blade Historian oder kleinere Pferde hereinschummeln. Silverblade kann beim Eintritt Soulbond mit Shadowfax bilden; Blade Historian gibt angreifenden Kreaturen Doppelschlag.
3. **Ab Zug 5–7:** Crested Sunmare plus Lebensgewinn/Kopien vermehrt die Herde. Patchwork Banner, Warleader's Call, Flowering of the White Tree und Shared Animosity machen sie kampffaehig. Akroma's Will gibt bei kontrolliertem Commander die entscheidende Ausweich- und Doppelschlag-Offensive. Aurelia, Relentless Assault und Seize the Day erzeugen weitere Kampfphasen; Shadowfax kann dabei mehrfach ausloesen. Aurelias eigener Angriffstrigger entsteht **nicht**, wenn sie durch Shadowfax bereits angreifend ins Spiel kommt.
4. **Langes Spiel:** Roaming Throne, Skullclamp, Professional Face-Breaker und Tocasia's Welcome erlauben nach Removal erneuten Aufbau. Three Tree City (Horse) und Mirror Entity koennen hohe Pferdeanzahl in einen grossen Schlussangriff umsetzen.

## Antwortdichte und Grenzen

Swords to Plowshares, Path to Exile, Generous Gift, Chaos Warp und Wear // Tear beantworten konkrete Probleme; Ronom Unicorn ist ein zusaetzlicher Enchantment-Notfallknopf. Blasphemous Act bleibt als Reset, gefaehrdet aber selbst eigene Kreaturen, wenn keine gegenseitige Unzerstoerbarkeit liegt. Teferi's Protection, Flawless Maneuver, Boros Charm, Reconnaissance und Lightning Greaves schützen jeweils unterschiedlich. Reconnaissance erlaubt es, angegriffene Kreaturen aus dem Kampf zu entfernen und zu enttappen; es ersetzt keine Antwort auf einen Exil-Massenzerstoerer.

**Schwachstellen:** Fuenf-Mana-Commander, Anfaelligkeit gegen Wiederholungs-Removal, viele Synergien mit gleichzeitig mehreren Teilen, begrenzte Stapelinteraktion und ein gemaessigter Karten-Nachschub. Mit 36 Laendern und typischen Boros-Rampkarten sollte die Starthand Laender/Ramp enthalten; endloses Mulligan auf Sonne/Stute ist kein Plan. Auf Grund der bewusst gewaehlten Pferdequote werden einzelne Pferde qualitativ schwaecher sein als freie Goodstuff-Slots.

## Bracket-3-Pruefung

**Genau drei Game Changer:** `Enlightened Tutor`, `Jeska's Will`, `Teferi's Protection` (Stand 10.11.2026). Enlightened Tutor sucht nur Artefakte/Verzauberungen, **nicht Crested Sunmare**. Weder Ancient Tomb, Mana Vault, The One Ring, Smothering Tithe noch weitere Game Changer sind im Hauptdeck.

Es sind **keine bewusst eingebauten Zweikarten-Endloskombinationen, keine Extrazug- und keine Massenlandzerstoerungs-Engine** enthalten. Zusätzliche **Kampfphasen** sind ein Kernelement und nicht mit Extrazuegen zu verwechseln. Insbesondere Helm of the Host wird neben Aurelia ausgeschlossen, ebenso das Aggravated-Assault/Sword-of-Feast-and-Famine-Paar. Bracket-Zuordnung ist Spielabsicht; ein tatsaechlich zu schnelles Spieltempo muss nach Partien ueberprueft werden.

**Pruefstand:** Die auf GitHub abgelegte Importliste wurde auf 100 Karten, Singleton und exakt die gewaehlten Game Changer gezaehlt. Zentrale Regelfaelle und die aktuelle Game-Changer-Liste wurden anhand WotC bzw. Kartendatenbank belegt; eine automatisierte Oracle-/Farben-/Banlisten-Pruefung saemtlicher 100 Karten und reale Testspiele stehen noch aus. CI im Repo validiert strukturell, nicht die Spielmechanik.

### Quellen

- Commander, Farbidentitaet, Brackets, Game Changers: https://magic.wizards.com/en/formats/commander
- Shadowfax-Regelhinweise (insbesondere Kartenstaerke in der Hand und kein Angriffstrigger der hereingelegten Kreatur): https://magic.wizards.com/en/news/feature/the-lord-of-the-rings-tales-of-middle-earth-release-notes
- Thurid: https://manavault.gg/cards/j25/33/en/thurid-mare-of-destiny
- Crested Sunmare: https://mtg.wtf/card/sld/1228/Crested-Sunmare
- Calamity: https://www.mtg.wtf/card/otj/330/Calamity-Galloping-Inferno
- Guardian Sunmare: https://mtg.wtf/card/dft/429/Guardian-Sunmare
- Troop of Ponies (The Hobbit, 2026): https://mtg.wtf/card/hob/199/Troop-of-Ponies
- Erweiterte Kartenbasis: [card-pool.md](card-pool.md)
- Deck-Konventionen: [../README.md](../README.md)
