# The Master, Multiplied — Rakdos-Myriad, dauerhafte Tokens, Kampfmathematik

**Stand:** 2. Dezember 2026 · **aktives Deck:** Bracket 3 (Upgraded), V7 · **Commander:** The Master, Multiplied (Rakdos).

| Datei | Zweck |
|---|---|
| [current.txt](current.txt) | Aktuelle 100 Karten inklusive Commander; importierbar als `1 CARD NAME`. |
| [analysis.md](analysis.md) | Aktueller Einzeltausch, geordnete 100-Slot-Analyse und historische Entscheidungen V1–V6. |
| [versions/](versions/) | Historische Fassungen V1–V6; V6 ist der bytegenaue Stand vor V7. |
| [validate.py](validate.py) | Struktur-, Historien- und optionaler Live-Oracle-Validator. |

**Mana:** 36 Landkarten plus Malakir Rebirth als optionales getapptes Land, neun echte Mana-Artefakte plus Ruby Medallion als Kostenreduzierer, Ancient Tomb und Treasure-Engines. **Game Changer (drei):** Ancient Tomb, Demonic Tutor, Jeska's Will. Bracket 3 ist ein Spielziel, keine empirisch belegte Winrate.

## V7: Synergie statt Zufalls-Gegenzauber

Tibalt's Trickery wird auf ausdrücklichen Wunsch durch Return the Favor ersetzt. Spree: {1}{R}{R} für einen Modus, {2}{R}{R} für beide (mit Ruby Medallion jeweils {1} weniger). Kopiert etwa einen Myriad-Trigger für zwei zusätzliche Master-Tokens im Viererspiel oder leitet einen Zauber bzw. eine Fähigkeit mit genau einem Ziel um, sofern ein anderes legales Ziel existiert. Kein genereller Schutz vor nicht zielenden Boardwipes; ein Counterspell kann unter passenden Zielbedingungen auf Return the Favor umgeleitet werden. [Kartentext und Rulings](https://mtg.wtf/card/otj/142/Return-the-Favor).

## Historisch V6: Tempo und Schutz statt weiterer Eskalation

| Raus | Rein |
|---|---|
| Hall of Echoes | Talon Gates of Madara |
| Command Beacon | Plaza of Heroes |
| Splinter Twin | Ruby Medallion |
| Electroduplicate | Relic of Legends |
| Aggravated Assault | Tibalt's Trickery |

Talon Gates kann für {4} aus der Hand ins Spiel kommen und eine Kreatur ausphasen; Plaza schützt einmalig eine Legende mit Hexproof und Indestructible. Beide schützen nicht die gesamte Armee; Plaza verhindert kein globales Exil. Wenn der einzige Master ausgephast ist, sind seine statischen Fähigkeiten bis zur Rückkehr unwirksam. Relic of Legends produziert auch über ungetappte, frisch ins Spiel gekommene Legenden Mana; bereits getappte Angreifer sind keine Manaquellen. Ruby Medallion verbilligt rote Zauber einschließlich des Masters, produziert aber selbst kein Mana. Die inzwischen entfernte Tibalt's Trickery konnte einen Wipe oder Combozauber neutralisieren, gab dessen Beherrscher jedoch potenziell einen anderen kostenlosen Zauber. Der Verzicht auf Aggravated Assault nimmt selbstfinanzierende Extrakämpfe aus der Liste; Karlach und Great Train Heist bleiben. Kopien sind weiterhin reichlich vorhanden. The Fire Crystal wird wegen höherer Kosten und seines Opfertriggers nicht aufgenommen.

## Spielplan

The Master kostet {4}{B}{R}, besitzt Myriad und hebt die Legendenregel für eigene Kreaturentokens auf. Eigene ausgelöste Fähigkeiten können eigene Kreaturentokens nicht zum Opfer oder Exil zwingen. Die Master-Kopien besitzen selbst diese statischen Fähigkeiten.

Im Viererspiel erzeugt der erste deklarierte Master-Angriff zwei Kopien; drei Masters im nächsten Kampf können sechs weitere erzeugen. Im Zweispielerspiel erzeugt Myriad keine Tokens. Redoubled Stormsinger kann die gerade entstandenen Myriad-Tokens kopieren, wenn die Trigger richtig gestapelt werden. Rionya erzeugt zum Kampfbeginn Eile-Kopien, auch eines frisch gelegten Masters. Goldlust Triad, Dalek Squadron, Elturel Survivors und Blade of Selves erzeugen weitere Myriad-Tokens. Jaxis, Orthion, Delina, Twinflame, Molten Duplication, Determined Iteration, Flameshadow Conjuring und Fable ergänzen den Kopierplan. Saw in Half liefert auch ohne Master zwei permanente Kopien, wenn das Ziel durch den Zauber stirbt.

Früh Mana und Haste aufbauen (Greaves, Boots, Samut, Bitter Reunion, Arena of Glory); Master möglichst direkt angreifen lassen oder kopieren. Mit mehreren Masters, Ingris Stingerquill, Impact Tremors, Purphoros, Mirkwood Bats, Agate Instigator und Mishra eskaliert der Gruppenschaden. Gray Merchant, Massacre Wurm und Terror of the Peaks sind alternative Payoffs. Shredder halbiert die verbleibenden Lebenspunkte bei Kampfschaden; Brotherhood Regalia hilft beim Durchkommen. Wheel of Fortune, Black Market Connections, Idol of Oblivion, Ob Nixilis und War Room sichern Kartennachschub. Nach einem Wipe können Reanimate, Takenuma und Plumb the Forbidden den Wiederaufbau unterstützen.

## Regelgrenzen

- Myriad-Tokens kommen angreifend ins Spiel, wurden nicht als Angreifer deklariert und lösen keine eigenen Angriffstrigger in diesem Combat aus. ETB und Kampfschaden funktionieren normal.
- Eigene Opferkosten und gegnerische Trigger sind nicht verhindert. Zerstören, Widerstandskraft 0 und Ersatz-/statische Effekte werden nicht abgefangen. Plumb the Forbidden und Goblin Bombardment können Tokens als Kosten opfern.
- Nur das echte Commander-Objekt zählt für Commander-Schaden und die Gratisoptionen von Deadly Rollick und Deflecting Swat.
- Verbleibende Master-Kopien schützen einander, auch wenn der Original-Master entfernt wird. Bereits ohne Wirkung verrechnete einmalige Cleanup-Trigger werden nicht nachgeholt.
- Purphoros ohne hinreichende rote Hingabe ist keine Kreatur; legendäre Nichtkreaturentokens sind nicht durch die Legendenregel-Ausnahme geschützt.
- Ingris sieht deklarierte Angreifer, nicht angreifend eintretende Myriad-Tokens; Ob Nixilis reagiert einmal auf ein gemeinsames 1-Schadensereignis an Gegnern. Mirkwood Bats reagiert auf Token-Erzeugung und Opferung, nicht beliebigen Tod.
- Great Train Heist kostet für den Extrakampf insgesamt {2}{R}{R}, muss dazu in der eigenen Kampfphase gewirkt werden und schafft keine Hauptphase. Karlach enttappt im ersten Combat und erzeugt einen weiteren.

## Prüfungen

```sh
python3 decks/the-master-multiplied/validate.py
python3 decks/the-master-multiplied/validate.py --oracle
```

Der zweite Test fragt live bei Scryfall exakte Namen, Farbidentität, Commander-Legalität, Landzahl und Game-Changer-Flags ab. Weder Struktur- noch Oracle-Check simulieren echte Multiplayer-Partien. Die tatsächliche Spielstärke und Wirksamkeit der Schutzoptionen müssen in Partien beurteilt werden.

**Primärquellen:** [Doctor-Who-Release-Notes](https://magic.wizards.com/en/news/feature/magic-the-gathering-doctor-who-release-notes) · [Commander und Brackets](https://magic.wizards.com/en/formats/commander) · [Scryfall](https://scryfall.com/).
