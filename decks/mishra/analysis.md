# Mishra, Eminent One — einzige gepflegte Bracket-3-Fassung

**Stand:** 2026-12-22

**Verbindliche B3-Liste:** [current.txt](current.txt)

**Ersetzbarkeitsmatrix (100 aktuelle Einzelurteile und dokumentierte historische Tauschhypothesen):** [replaceability.md](replaceability.md)
**Erweiterter Kreis (53 historische Cuts, 95 zurückgestellte Karten):** [erweiterter-kreis.md](erweiterter-kreis.md)


## Aktuelle Optimierung: Kartennachschub und Schutz (22.12.2026)

Alex hat um die Optimierung gebeten; die Kartenauswahl stammt von Claude.

| Raus | Rein | Gewinn | Preis |
|---|---|---|---|
| **Moonsnare Prototype** | **The Everflowing Well** | Billiges Kopierziel: jede Warform zieht zwei Karten. Die zwei gemillten Karten füttern Welder, Emry und Mishra, Tamer. | Eine Manaquelle und ein Suchziel für Urza's Saga weniger. Ab acht bleibenden Karten im Friedhof wird der Well im Versorgungssegment zum Land und ist kein Zieh-Ziel mehr. |
| **Strionic Resonator** | **Fateful Discovery** | Zieht bei jedem eigenen Artefakt, das ins Spiel kommt, auch bei Warforms, Maps, Treasures und Artefaktländern. | Fünf Mana mit {U}{U}, kein Artefakt. Der zusätzliche Mishra-Auslöser für {2} entfällt. |
| **An Offer You Can't Refuse** | **Fierce Guardianship** | Kostenloser Schutz, sobald ein Commander liegt, auch im Zug, in dem Mishra das ganze Mana kostet. Keine Treasures für den Gegner. | Ohne Commander drei Mana statt einem. Belegt den dritten Game-Changer-Platz. |
| **Drossforge Bridge** (B/R) | **Mistvault Bridge** (U/B) | Blau ist die meistgefragte Farbe des Decks. | Eine rote Quelle weniger. |
| **Vandalblast** | **Elsewhere Flask** | Günstiges Kopierziel, das beim Eintritt eine Karte zieht. Lässt sich ohne Mana opfern, etwa für Scrap Trawler, Oni-Cult Anvil und Esoteric Duplicator. | Keine einseitige Massenzerstörung von Artefakten mehr. |

### Ausgangslage

- Seit der Policy vom 14.12.2026 ist **Mana Drain** ein Game Changer. Mit Demonic Tutor waren damit zwei von drei Plätzen belegt. Fierce Guardianship war bisher nur wegen der Dreiergrenze ausgeschlossen.
- Mishra braucht ein lohnendes Kopierziel, wenn er liegt. In der Simulation fehlte es beim ersten Kampf in mehr als der Hälfte der Spiele.
- Mishra + Strionic Resonator + Ashnod's Altar ist eine Endlosschleife aus dem Commander und nur zwei Karten. Mit Fateful Discovery würde sie zusätzlich beliebig viele Karten ziehen. Ohne den Resonator entfällt sie.

### Warum Vandalblast geht

Alex hat den Cut angestoßen. Die übrigen Decks im Repo spielen im Median 11 Artefakte außer Ländern. Meist reicht dagegen eine gezielte Antwort, und dafür bleiben Chaos Warp, Spine of Ish Sah und Otawara. Gegen Urtet, Trazyn, Ardenn/Rograkh und Obeka (26 bis 43 Artefakte) fehlt Vandalblast spürbar. **Rückkehr:** wenn solche Decks häufig am Tisch sitzen.

### Zahlen

Simulation, je 400.000 Spiele über acht Züge. Farben sind geprüft, und Mishra stirbt pro Gegnerrunde mit 25 % Wahrscheinlichkeit, wenn ihn nichts schützt:

| | Liste vom 14.12. | Erste vier Tausche | Mit Elsewhere Flask |
|---|---:|---:|---:|
| Lohnendes Kopierziel im ersten Mishra-Kampf | 43 % | 48 % | **53 %** |
| Zusätzlich gezogene Karten | 6,8 | 9,2 | **9,9** |
| Mishra spätestens in Zug 5 | 82,5 % | 82,4 % | 83,0 % |
| Mishra zerstört pro Spiel | 0,78 | 0,73 | 0,73 |

Ein erstes, einfacheres Modell ohne Farben und Removal zeigte dieselbe Richtung (7,8 auf 10,7 Karten für die ersten vier Tausche). Die 25 % sind eine Annahme; der Vorteil der Flask bleibt auch bei 0 % und 50 %. Nicht abgebildet sind der Nutzen von Vandalblast, Scrap Trawler, Tezzeret, Mishra, Tamer, Mystic Forge und Machine God's Effigy sowie gegnerischer Druck. Das sind Modellzahlen, keine gemessene Siegquote.

### Geprüft und verworfen

- **Jhoira raus für Discovery:** bringt im einfachen Modell nur rund 0,8 statt 1,6 Karten, weil Jhoira selbst viel zieht.
- **Experimental Synthesizer oder Elsewhere Flask statt des Well:** ein Kopierziel mehr, aber deutlich weniger Karten.
- **Für Vandalblast geprüft:** Thoughtcast und Tribute Mage liegen bei den Karten gleichauf, verbessern das Kopierziel im ersten Kampf aber kaum (49 % und 50 % statt 53 %).
- **Machine God's Effigy raus für Golden Egg oder Thoughtcast:** im Modell ein weiterer Gewinn, aber der Nutzen der Effigy ist dort nicht abgebildet. Alex hat entschieden: Die Effigy bleibt.
- **Moonsnare Prototype zurück für Liquimetal Torque oder Mind Stone:** im Modell gleichwertig. Alex hat entschieden: Das Prototype bleibt draußen.
- **Thoughtcast für Scrap Trawler:** im Modell etwas besser, aber der Trawler ist dort nicht abgebildet. Er bleibt.
- **The Master, Multiplied:** hält Warforms dauerhaft, kostet aber sechs Mana und ist in Manabrew ungetestet. Weiter der nächste Testkandidat.
- **Rhystic Study als dritter Game Changer:** auf früheren Wunsch von Alex entfernt und deshalb nicht zurückgeholt.

### Grenzen

- Neue Drei-Karten-Schleife: Fateful Discovery + Sensei's Divining Top + Etherium Sculptor oder Enthusiastic Mechanaut zieht beliebig viele Karten. Sie steht neben der bekannten Schleife mit Mystic Forge und sollte vor dem Spiel genannt werden. Discovery zieht verpflichtend; bei kleiner Bibliothek ist das ein Risiko.
- 100 Karten, 35 Länder, 48 Artefaktkarten, 11 benannte Mana-Artefakte, drei Game Changer (Demonic Tutor, Mana Drain, Fierce Guardianship), kein Permanent Fast Mana, keine namentlich gebannte Karte laut Repo-Policy vom 14.12.2026.
- Kartentexte und Farben stammen aus den Forge-Kartendaten. Scryfall und Commander Spellbook waren nicht erreichbar, Testpartien gibt es nicht.
- Die Begleitdateien standen noch auf dem 20.11.2026. Sie sind jetzt auch auf den Clash-Stand vom 14.12.2026 nachgezogen (Mox Opal und Mishra's Workshop raus).

---

## Vorangegangene Optimierung: Mystic Forge und Whir of Invention (20.11.2026)

**Verbindlicher Nutzerwunsch:** **Mana Vault → Mystic Forge**, **Manifold Key → Whir of Invention**. Beide abgegebenen Artefakte sind aus [current.txt](current.txt) entfernt. Lightning Greaves, Sensei's Divining Top, Sculpting Steel, Brudiclad, Ashnod's Altar, Nautiloid Ship und Spine of Ish Sah bleiben.

**Warum Manifold Key geht:** Ohne Mana Vault entfällt seine stärkste Enttapp-Manaexplosion. **Key ist nicht funktionslos**: Er könnte weiterhin Sol Ring, Strionic Resonator oder Machine God's Effigy enttappen und eine Nautiloid-Warform für {3},{T} unblockbar machen. Diese verbleibenden situativen Anwendungen rechtfertigen den Slot gegenüber einem direkten Artefakttutor nicht.

**Neue Karten:** **Mystic Forge** ({4}, Nichtkreatur-Artefakt) erlaubt das Wirken von Artefakt- und farblosen Zaubern von der Bibliotheksoberseite. Mit Sensei's Divining Top, Fetchlands und Artefakt-Kostenreduktion gewinnt es langfristig Nachschub, stockt aber bei Ländern bzw. farbigen Nichtartefakten; {T} plus 1 Leben exiliert die oberste Karte. Als Mishra-Kopierziel bleibt es auch während des Kampfes nutzbar, besitzt aber keinen unmittelbaren ETB-Draw. **Whir of Invention** ({X}{U}{U}{U}, Improvise) legt ein beliebiges Artefakt mit Manawert höchstens X direkt aus der Bibliothek ins Feld (etwa Memory Jar oder Portal to Phyrexia). Improvise deckt nur generische Mana-Kosten, nicht das dreifache Blau.

**Kosten und Komborisiko:** Der frühe {1}→{C}{C}{C}-Impuls, Mishras Mana-Vault-Warforms und beide über Urza's Saga auffindbaren günstigen Artefakte entfallen. Die Starthände können langsamer sein; die neuen Karten stärken längere Partien. **Mystic Forge + Sensei's Divining Top + Etherium Sculptor** (alternativ Enthusiastic Mechanaut) kann Top durch Kostenreduktion auf null wiederholt vom Deck wirken und dabei Karten ziehen. Diese **Drei-Karten-Engine** sollte vor dem Spiel kommuniziert werden; eine verbesserte Siegquote oder korrekte Manabrew-Ausführung ist bislang nicht belegt.

**Struktur:** 100 Singleton-Karten mit Mishra, 35 Länder, **47 Artefaktkarten**, **12 benannte Mana-Artefakte**, **zwei Game Changer** (Demonic Tutor und Mishra's Workshop; B3 erlaubt höchstens drei). Im Erweiterten Kreis sind **46 historische Cuts + 98 andere Alternativen = 144 derzeit ausgeschlossene Karten** dokumentiert. Alle historischen B3-Snapshots bleiben unverändert.

---

## Vorangegangene Optimierung: Machine God's Effigy und Manifold Key (14.11.2026)

**Verbindliche B3-Änderung:** **Demonic Junker → Machine God's Effigy**, **Whir of Invention → Manifold Key**. Auf erneuten ausdrücklichen Nutzerwunsch bleiben **Lightning Greaves**, **Sensei's Divining Top** und **Sculpting Steel** vollständig erhalten. Die zwischenzeitlich im offenen PR vorgeschlagene Aufnahme von **Copy Artifact** ist vor dem Merge entfallen; die Karte wird unter den geprüften Alternativen (B) dokumentiert. Brudiclad, Ashnod's Altar, Scrap Trawler, Mishra, Tamer of Mak Fawa, Nautiloid Ship, Spine of Ish Sah und alle 35 Länder bleiben ebenfalls.

**Erwarteter Mehrwert:** Die nichtkreaturische **Machine God's Effigy** kann eine auf dem Spielfeld liegende Kreatur kopieren und {T}: {U} erhalten, etwa als zusätzliche Master-Transmuter-/Goblin-Welder-Fähigkeit oder Roaming-Throne-Synergie. **Manifold Key** kann sie oder Mana Vault bzw. Strionic Resonator enttappen und eine Nautiloid-Warform für Kampfschaden unblockbar machen. **Lightning Greaves** behalten ihre eigene Funktion: Eile und Shroud schützen Mishra und erleichtern frühe Einsätze der tatsächlichen Tap-Kreaturen. **Sensei's Divining Top** bleibt für Kartenauswahl und als über Urza's Saga suchbares günstiges Artefakt; Sculpting Steel bleibt als Artefaktkopieroption.

**Wichtigster Verlust:** **Demonic Junker** zerstörte als kopierbares Fahrzeug beim Eintritt bis zu eine Kreatur je Spieler; durch Affinity war es oft günstig. **Whir of Invention** war ein Spontanzauber, der praktisch jedes Artefakt direkt aus dem Deck ins Feld bringen konnte. Bei {U}{U}{U} und hohen X-Kosten war er unhandlich, aber dieser Sofort-Tutor wird nun vermisst. **Copy Artifact** würde für {1}{U} eine günstige zweite dauerhafte Artefaktkopie bereitstellen, war aber als Karte eine Verzauberung und hätte einen notwendigen anderen Slot gebraucht. Der aktuelle Beschluss priorisiert den Greaves-Schutz.

**Regel- und Einsatzgrenzen:** Machine God's Effigy ist als Kopie typischerweise keine Kreatur, erbt aber gegebenenfalls den Namen und die Legendeneigenschaft ihres Vorbilds. Kopiert sie den eigenen legendären Arcum Dagsson, greift die Legendenregel; als nichtkreaturisches Artefakt kann sie gleichwohl eine übernommene Tap-Fähigkeit unmittelbar benutzen. Manifold Key enttappt **ein anderes Artefakt**, nicht sich selbst. Lightning Greaves verleihen Shroud und blockieren damit auch eigene zielende Zauber und Fähigkeiten, bis man die Ausrüstung gegebenenfalls umlegt.

**Aktueller Strukturstand:** 100 Singleton einschließlich Mishra; **35 Länder, 48 Artefaktkarten und 13 definierte Mana-Artefakte**; genau drei Game Changer **Demonic Tutor, Mana Vault, Mishra's Workshop**. Im [Erweiterten Kreis](erweiterter-kreis.md) **45 historische Cuts und 99 weitere Kandidaten = 144 disjunkte derzeit ausgeschlossene Karten**. Die tatsächliche Ausführung der neuen Interaktionen in Manabrew und eine Siegquotensteigerung sind nicht durch Partien belegt.

---

## Vorangegangene Optimierung: Diabolic Intent statt Marionette Apprentice (13.10.2026)

**Freigegebene Änderung:** In der einzigen [aktuellen B3-Liste](current.txt) wird ausschließlich **Marionette Apprentice ({1}{B}, Kreatur)** durch **Diabolic Intent ({1}{B}, Hexerei)** ersetzt. **Determined Iteration bleibt**, ebenso Brudiclad, Ashnod's Altar, Demonic Junker, Whir of Invention, Mana Vault, Sensei's Divining Top, Memory Jar und alle 35 Länder.

**Warum dieser Tausch sinnvoll ist:** Das Deck kopiert mit Mishra regelmäßig Nichtkreatur-Artefakte in Warforms. Eine Warform kann zuerst angreifen und ihren kopierbaren ETB-/Kampfnutzen liefern. **Nach dem Kampf im zweiten Hauptsegment** kostet Diabolic Intent {1}{B} plus das Opfern einer noch vorhandenen eigenen Kreatur; dafür erhält man **jede beliebige Karte aus der Bibliothek** auf die Hand. Das kann ein fehlendes Token-Werkzeug, Interaktion, Manaquelle, Protection oder ein Artefakt-Cheat-Enabler sein. **Diabolic Intent ist selbst kein Game Changer** und zählt nicht als Artefakt oder weiteres permanentes Kopierziel.

**Der wichtigste Verlust:** Marionette Apprentice war nicht bloß ein beliebiger kleiner Körper. Sie erzeugte über **Fabricate 1** wahlweise einen zusätzlichen Servo oder eine +1/+1-Marke und ließ **bei jedem Tod einer anderen eigenen Kreatur oder eines Artefakts** jeden Gegner einen Lebenspunkt verlieren. In langen Ashnod-/Warform-Schleifen kann dieser wiederholbare Gruppendrain mehr wert sein als ein einmaliger Tutor. Der neue Tutor selbst verursacht **keinen** Schaden und ersetzt keinen eigenen permanenten Wincon. Die vorhandenen unabhängigen Abschlüsse (Knight Paladin, Tezzeret, Kappa Cannoneer, Simulacrum Synthesizer, Brudiclad) bleiben aber bestehen.

**Konkretes Timing/Risiko:** Als Hexerei muss Diabolic Intent grundsätzlich in einer eigenen Hauptphase bei leerem Stack gewirkt werden. **Mishras Kampfbeginn ist dafür zu spät**, um es während des Kampfes einzusetzen: Auf die Warform warten und danach in der zweiten Hauptphase opfern. Das Kreaturenopfer ist **zusätzliche Wirk-Kosten**, keine beim Verrechnen nachzuholende Fähigkeit. Ein Counter verhindert zwar den Tutor, **stellt die geopferte Kreatur aber nicht wieder her**. Ein und dieselbe Warform kann nicht gleichzeitig für Diabolic Intent und Ashnod's Altar geopfert werden. Auch eine Warform, die im Kampf stirbt, steht für die spätere Hexerei nicht mehr bereit.

**Synergien:** Determined Iteration erzeugt weiterhin bei korrekter Triggerreihenfolge eine zusätzliche Warform, sodass man eine für Angriff/ETB und eine andere für Intent oder Ashnod nutzen kann. Mit Esoteric Duplicator sind die Opferfolgen gesondert zu prüfen; das Zusatztutoring ist eigenständig, nicht unbegrenzt. Der Tutor kann auch eine Nichtartefaktkarte wie ein Land finden, die Arcum Dagsson und Whir of Invention nicht direkt suchen.

**Struktur/Evidenz:** Unverändert 100 Singleton-Karten, **35 Länder, 47 Artefakte, 13 Mana-Artefakte, drei Game Changer (Demonic Tutor, Mana Vault, Mishra's Workshop)**. Aktueller [Erweiterter Kreis](erweiterter-kreis.md): **43 historische + 99 andere Kandidaten = 142 disjunkte ausgeschlossene Karten**. **Keine realen Manabrew-Partien mit Diabolic Intent nachgewiesen**; Regel- und Strukturprüfung sind getrennt von tatsächlicher Engine-Funktion.

---

## Vorangegangene Entscheidung: Mishra's Workshop + Memory Jar (12.10.2026; historisch)

**Die veröffentlichte B3-Liste verwendet jetzt als einzigen neuen dritten Game Changer _Mishra's Workshop_ statt Bolas's Citadel; The One Ring wird ausdrücklich nicht aufgenommen.** Da Workshop ein **Land** und kein Artefakt ist, erfolgen dafür genau zwei Kartenwechsel:
- **Bolas's Citadel → Memory Jar** (Artefakt für Artefakt: regelkonform kein zusätzlicher Game Changer).
- **Buried Ruin → Mishra's Workshop** (farbloses Land für farbloses Land mit eingeschränkter, aber enormer Beschleunigung).

Die drei Game Changer heißen somit **Demonic Tutor, Mana Vault, Mishra's Workshop**. Brudiclad, Ashnod's Altar, Sensei's Divining Top, Arcum Dagsson, Demonic Junker, Whir of Invention, Kappa Cannoneer und The Mightstone and Weakstone bleiben. Ring, Aetherflux Reservoir, Krark-Clan Ironworks sowie früher entfernte Rhystic Study und Cyclonic Rift bleiben draußen.

### Wieso Workshop der passendste Game Changer ist

| Alternativer GC | Vorteil | Stärkster Gegenpunkt / Entscheidung |
|---|---|---|
| **Mishra's Workshop** | Land für {C}{C}{C}, **ausschließlich zum Wirken von Artefaktzaubern**; enttappt jeden Zug normal, verursacht keinen Schaden und beschleunigt Memory Jar, Portal, Synthesizer, Fahrzeuge, Signets und Kopierartefakte. | Kein Mana für **Mishra selbst**, Tamer, Tezzeret, Nichtartefakt-Sprüche, Aktivierungen oder Opfer-/Crew-Kosten; ersetzt einmalige Buried-Ruin-Recursion. Dank hoher Artefaktdichte trotzdem **gewählt**. |
| **Grim Monolith** | {2}-Nichtkreatur-Artefakt, für {T} drei farblose Mana, kopierbares Mishra-/Brudiclad-Warformziel ohne eigene Lebensschäden. | Original enttappt nicht regulär; {4} zum Enttappen. Doppelung zum vorhandenen **Mana Vault**, während Workshop als Land einen nichtartefaktischen Slot nutzt. Sehr guter **nächster** GC bei stärkerem Token-Mana-Fokus. |
| **Consecrated Sphinx** | Wiederkehrender Draw 2 pro gegnerischer Draw, keine eigenen Lebenszahlungen. | Sechs Mana, Nichtartefaktkreatur, nicht durch Arcum/Welder such- oder zurückholbar und kein Mishra-Kopierziel. |
| **Jeska's Will** | Drei Mana, mit Commander potenziell großer Roter-Mana-Schub plus drei temporär nutzbare Exilkarten. | Einmaliger Nichtartefaktzauber; kein Token-/Warform-Multiplikator. |
| **Rhystic Study** | Stetiger Multiplayer-Kartenvorteil für drei Mana, selbst ohne Commander. | Zuvor auf ausdrücklichen Nutzerwunsch aus dem Deck genommen; ohne neue Freigabe nicht wiedereingesetzt. |
| **The One Ring / Bolas's Citadel** | Schutz/Draw bzw. explosive Life-Payment-Zauberketten. | Ringbürden bzw. Citadels Mehrfach-Lebenskosten genau die unerwünschten Risiken. Beide raus. |

### Memory Jar als Nicht-Game-Changer-Kartenzieher

Memory Jar kostet **{5}** und ist eine **Nichtkreatur-Artefaktkarte**, also per Arcum Dagsson, Goblin Welder und Master Transmuter zugänglich und für Mishra kopierbar. Wenn sie geopfert und getappt wird, **exilieren alle Spieler zunächst ihre bisherige Hand und ziehen sieben Karten**. Am nächsten Endsegment werfen sie die neue Hand ab und erhalten die ursprüngliche Hand zurück.

- Mishra erzeugt jeden Kampfbeginn eine **4/4 Warform von Memory Jar mit Eile**. Die Kopie kann sofort ihre {T}-Opferaktivierung einsetzen; im **zweiten Hauptsegment** dürfen die sieben temporären Karten unter normalen Regeln genutzt werden. Die Original-Jar bleibt liegen und ist nächste Runde wieder Kopiervorlage.
- Alle **Gegner ziehen ebenfalls sieben Karten** und können sofort relevante Instants/Flash-Karten einsetzen; temporär nicht genutzte Karten landen bei ihnen am Ende gewöhnlich im Friedhof. Gegen Reanimator/Instant-Combo-Gegner ist das ein reales Risiko. Die Jar ist daher kein garantierter reiner Kartenvorteil und keine unmittelbare Antwort auf gegnerische Bedrohungen.
- **Brudiclad** kann über eine nichtlegendäre Jar-Warform vorhandene Tokens in weitere dauerhaft bestehende Warforms umwandeln; das erzeugt keine ETBs. Mehrfach-Jar-Aktivierungen in einem Zug überlappen und müssen für Manabrew gesondert untersucht werden. Eine Jar ist pro Zug meist der kalkulierbare Standard.
- **Mystic Forge** als Nicht-GC wäre eine sparsamere alternative Artefakt-Topdeck-Engine, kostet {4}, kann aber bei Land oder farbigem Nichtartefakt auf der Bibliotheksoberseite stocken; optionaler Exilfilter kostet ein Leben. Memory Jar liefert sofort sieben temporäre Karten, ohne eigene Lebenszahlung und mit starker Warform-Skalierung.

### Bereinigte Konsequenzen

**Sensei's Divining Top** bleibt aus eigenem Nutzen: Urza's Saga findet sie, Fetch-/Tutor-Effekte mischen neu, und eine Top-Warform darf für eine Karte getappt werden. Der alte Citadel/Top-Loop entfällt. **Buried Ruin** ist draußen; Academy Ruins, Goblin Welder, Goblin Engineer, Emry und Scrap Trawler bieten weiterhin Artefaktrückholung. 35 Länder und 47 Artefakte bleiben, 13 benannte Mana-Artefakte ebenfalls.

**Stand:** 100 Singleton-Karten, genau drei Game Changer, 42 historische ausgeschlossene Karten sowie 99 weitere Alternativen (141 disjunkt), keine neuen Kreaturenwipes und keine absichtlich frühe Zwei-Karten-Endloskombination. **Oracle-/Bracket-Regeln sind überprüfbar; tatsächliche Manabrew-Jar-/Workshop-Ergebnisse und bessere Siegquoten sind nicht belegt.** Vor Spielbeginn die wiederholte Jar-Wheel-Linie als möglichen starken Effekt ankündigen.

---

## Vorangegangener Entscheid (12.10.2026): Brudiclad und Ashnod bleiben

**Historischer Zwischenstand (vor Workshop/Memory Jar):** Die im offenen PR #7 zunächst vorgeschlagenen Wechsel **Brudiclad → Aetherflux Reservoir** und **Ashnod's Altar → Krark-Clan Ironworks** werden rückgängig gemacht. Beide neuen Karten bleiben bewusst draußen. **Brudiclad, Telchor Engineer** erzeugt und verwandelt Tokens, **Ashnod's Altar** ist für drei Mana der günstige Opfermotor für Warforms und andere Kreaturen. Nur **Lich's Relic → Sensei's Divining Top** wird als zusätzlicher Tausch beibehalten. Brudiclad und Ashnod sind nach ausdrücklicher Nutzerentscheidung gesetzt.

**Sensei's Divining Top ohne Reservoir:** Die Top sortiert für {1} drei Karten und arbeitet mit Fetchlands und Bibliothekssuchen. Urza's Saga kann sie direkt ins Feld bringen. Wird Top für {T} aktiviert, zieht sie eine Karte und geht selbst oben auf die Bibliothek; mit **Bolas's Citadel** kann man sie dort erneut für einen Lebenspunkt wirken. Das ist wiederholbarer Kartenzugriff unter Lebenspunktkosten, aber **kein unendlicher Lebensgewinn und kein automatischer Sieg**. Im Vergleich zu Lich's Relic verlieren wir wiederholbares Kreaturen-Removal als Mishra-ETB-Ziel.

**Mishra + Brudiclad:** Beide eigenen Anfang-des-Kampfs-Auslöser lassen sich so anordnen, dass zuerst Mishra eine Warform erzeugt und danach Brudiclad ein Myr und weitere Tokens in Kopien dieser Warform verwandelt. Diese Umwandlung ist **kein neuer ETB**. Bereits zuvor vorhandene, nicht anderweitig befristete Tokens und Brudiclads Myr erhalten **keinen neuen** Opferauftrag; die ursprüngliche Warform wird weiter geopfert. **Ausnahme:** Eine gleichzeitig durch Worldwalker Helms Ersatzwirkung entstandene Map übernimmt Mishras späteren Opferauftrag und wird dadurch nicht automatisch dauerhaft. Brudiclad gibt Kreaturentokens Eile. Wird eine **Top-Warform** als Vorlage gewählt, können die entstandenen Tokenkopien stattdessen einmalig für Karten getappt werden; wenn sie sich auf die Bibliothek legen, verschwinden sie als Spielsteine. Diese Besonderheit ist regeltechnisch begründet, in Manabrew aber nicht getestet.

**Game Changer:** Demonic Tutor bleibt universeller Tutor, Mana Vault dient als günstige Beschleunigung und wiederholt kopierbare Manaquelle, Bolas's Citadel als Topdeck-Engine und über Arcum/Welder zugängliches Artefakt. Die früher auf Nutzerwunsch entfernten Rhystic Study und Cyclonic Rift bleiben ausgeschlossen. Das Fehlen des sofortigen asymmetrischen Resets von Rift ist ein Gegenargument; aktuell überwiegen nach Deckbauabwägung die Artefaktsynergien.

**Weitere Kandidaten geprüft, nicht eingebaut:** The Master, Multiplied (sechs Mana und nicht getestet), Fateful Discovery (fünf Mana, UU), Repurposing Bay (exakte Manawertstufe), Skullclamp (mehr kleine Opfer-Tokens erforderlich). Kein belegter Nettonutzen eines zusätzlichen Tauschs gegenüber dem bewährten Kern.

**Struktur:** 100 Singleton-Karten, 35 Länder, 47 Artefakte, 13 reguläre Mana-Artefakte, genau drei Game Changer. Erweiterter Kreis: 40 historische Cuts und 96 Alternativen = 136 ausgeschlossene Karten. Keine absichtlich frühe Zweikarten-Endloskombo, kein neuer Kreaturenwipe. Gewinnraten und Manabrew-Spielzüge nicht empirisch bestätigt.

---

## Vorangegangene B3-Revision: Mana Vault + Bolas's Citadel statt Rhystic Study + Cyclonic Rift (11.10.2026)

**Explizite Nutzerentscheidung:** Die Game-Changer-Slots neu besetzen. **Demonic Tutor bleibt**, **Rhystic Study und Cyclonic Rift werden entfernt**, **Mana Vault und Bolas's Citadel aufgenommen**. Die bisherige Eingangsrevision einschließlich Thousand-Year Elixir, Mephitic Draught, Tezzeret, Master of the Bridge, Arcum Dagsson, Demonic Junker, The Mightstone and Weakstone, Whir of Invention und aller Länder bleibt sonst bestehen. Maßgeblich ist ausschließlich [current.txt](current.txt).

| Karte / Rolle | Neu gewonnener Nutzen und Interaktionen | Wesentlichster Verlust / Risiko |
|---|---|---|
| **Mana Vault** ({1}, Artefakt) statt Rhystic Study | Liefert {C}{C}{C} durch Tappen und zählt als günstiges Artefakt für Metalcraft/Tezzeret. Wird von **Urza's Saga** gesucht. Mishra kann jeden Kampf eine neue 4/4-Warform daraus erzeugen, die dank Eile gleich für {C}{C}{C} tappt. **Thousand-Year Elixir** kann für {1},{T} die Warform enttappen und eine weitere Aktivierung ermöglichen. Eröffnet stärkeres Tempo für Mishra, Arcum, teure Artefakte und Citadel. | Verliert fortwährenden Multiplayer-Kartenvorteil von Rhystic Study. Mana Vault zieht keine Karten, gibt kein farbiges Mana, enttappt als Original nicht beim regulären Enttappen; **nur zu Beginn des eigenen Versorgungssegments** darfst du durch seine ausgelöste Fähigkeit {4} bezahlen, um ihn zu enttappen (nicht jederzeit). Bleibt er im eigenen Ziehsegment getappt, verursacht er 1 Schaden an dir. |
| **Bolas's Citadel** ({3}{B}{B}{B}, legendäres Nichtkreatur-Artefakt) statt Cyclonic Rift | Das **normale Wirken** braucht BBB; **Arcum Dagsson** kann sie als Nichtkreatur-Artefakt aus der Bibliothek ins Spiel legen, **Master Transmuter** aus der Hand und **Goblin Welder** aus dem Friedhof. Du kannst jederzeit die Bibliotheksoberseite ansehen, Länder von oben spielen und von oben Zauber für Lebenspunkte entsprechend ihrem Manawert wirken. Mit {T} und zehn geopferten Nichtland-Permanents verliert jeder Gegner 10 Leben. Tezzerets +2-Lebensgewinn gleicht teilweise Life-Payments aus. | Verliert Cyclonic Rifts instant-speed Interaktion und insbesondere den asymmetrischen 7-Mana-Overload-Reset. Citadel ist alleine keine sofortige Antwort auf eine gegnerische Bedrohung. Gegen mehrfach aufeinanderfolgende Länder oben kann sie stocken; der notwendige Lebenspunkte- und Tokenvorrat kann fehlen. |
| **Warum Demonic Tutor bleibt** | Universeller Zwei-Mana-Zugriff auf Commander-Schutz, Arcum, Farbmana, Citadel, Mana Vault, Knight Paladin oder andere fehlende Bausteine. Bleibt eine frei einsetzbare Karte statt noch eines zu situativen Engine-Pieces. | Mit Arcum, Whir, Engineer und Inventors' Fair schon hohe Tutor-Dichte; im vorliegenden Deck aber besonders nützlich für **Nichtartefakt**-Karten und gegen gegnerische Unterbrechung. |

**Kopier-/Timing-Caveats:** Mana Vault ist ein Nichtkreatur-Artefakt und legales Mishra-Ziel. Ein Vault-Warform-Token zählt nicht als Ramp-Artefakt der **dauerhaften 13er-Mana-Basis**, produziert aber vor dem Opfer in der Regel sofort drei farblose Mana. Bolas's Citadel lässt sich zwar ebenfalls mit Mishra kopieren; die Kopie ist **legendär**, heißt aber *Mishra's Warform* und unterscheidet sich dadurch im Namen vom ursprünglichen Bolas's Citadel. Mehrere legendäre Warforms desselben Namens können der Legendenregel unterliegen. Die Citadel-Warform erlaubt Zugriff auf die Bibliotheksoberseite **auch im Kampf**, hebt aber **keine normalen Timing-Regeln** auf: Während des Kampfs kannst du von oben nur Spontanzauber beziehungsweise Karten mit Flash wirken, keine Länder spielen oder gewöhnlichen Hexereien und Permanents wirken; dafür ist im Regelfall deine Hauptphase mit leerem Stack nötig. Für ihren {T}-Opferabschluss benötigt sie dank Mishras Eile **zehn** legale Nichtland-Permanents als Kosten; sie selbst darf eines davon sein, sofern sie noch ungetappt ist (etwa vor einem Angriff). Die Warform ist ein Spielstein, nach ihrem Verschwinden verbleibt keine Karte im Friedhof.

**Verlässlichkeit gegenüber dem bisherigen Build:** Es entfallen die beste passive Multiplayer-Draw-Engine und die asymmetrische Notbremse. Die neuen GC erhöhen den Artefakt- und Rampanteil sowie die Chance auf einen explosiven Siegzug. Dieser Nettowert ist eine **begründete Deckbauannahme**, kein nachgewiesener Gewinnrateneffekt; ohne Kontrollpartien können die stärksten Gegenargumente nicht entkräftet werden. **Mephitic Draught und Citadel kosten Leben, während Tezzeret diese erst bei seiner erfolgreichen Fähigkeit zurückgibt.** Die farbigen BBB-Kosten für Citadel bleiben trotz Mana Vault anspruchsvoll, werden jedoch durch Tutor-/Welder-/Transmuter-Möglichkeiten abgemildert.

**Aktuelle Struktur nach dem Tausch:** 100 verschiedene Karten inkl. Commander, **35 Länder**, **47 Artefakte**, **13 Mana-Artefakte** einschließlich Mana Vault, genau drei Game Changer (**Demonic Tutor, Mana Vault, Bolas's Citadel**). Kein neuer Kreaturenwipe, keine absichtliche frühe Zweikarten-Endloskombo. Der [Erweiterte Kreis](erweiterter-kreis.md) enthält **40 historische Cuts und 95 weitere geprüfte, aktuell nicht aktive Alternativen**, insgesamt **135** und disjunkt zu den 100. [Ersetzbarkeitsmatrix](replaceability.md) enthält die aktuellen 100, [Manabrew-Testfälle F1–F6](manabrew-tests.md) unterscheiden bestätigte Oracle-Regeln von **weiterhin ungetesteten** Engine-Sequenzen.

**Historischer Schnitt:** Alle folgenden älteren Deckrevisionen samt früheren 12/13 Mana-Artefakten und Rhystic/Cyclonic-GC-Zuordnungen dokumentieren ausschließlich ihre jeweiligen alten Deckstände, nicht das aktuell veröffentlichte `current.txt`.

---

## Vorangegangene Deckrevision: Mephitic Draught und Tezzeret statt Lantern und Fireweaver (historisch, 11.10.2026)

**Bestätigte Nutzerentscheidungen:** Sowohl **Chromatic Lantern** als auch **Reckless Fireweaver** sollen aus dem B3-Deck verschwinden. Die Farbversorgung wird bewusst mit den verbleibenden **12 Mana-Artefakten** und **35 Ländern** bestritten. Als Deckoptimierung wurden ein günstig kopierbarer Draw-Motor und ein von Mishra unabhängiger Abschluss aufgenommen:

| Raus | Rein | Gewonnene Funktion | Höchste Opportunitätskosten |
|---|---|---|---|
| **Chromatic Lantern** ({3}, Artefakt) | **Mephitic Draught** ({1}{B}, Artefakt) | Billiges Nichtkreatur-Artefakt: ETB Draw 1/Lose 1, beim Gang vom Feld in den Friedhof erneut Draw 1/Lose 1. Original + Mishra-Warform unterstützt frühes Metalcraft, Kartenzufuhr, Goblin Welder, Emry und Panharmonicon (nur ETB-Verdopplung). | Lantern produzierte beliebiges Farbmana und gab den Ländern universelle Farbaktivierung. Der Draught-Motor kostet bei jeder erfolgreichen ETB-/Sterbe-Schleife Lebenspunkte; trotz 12 übrigen Rocks können Doppel-/Dreifachfarben gelegentlich fehlen. |
| **Reckless Fireweaver** ({1}{R}, Nichtartefaktkreatur) | **Tezzeret, Master of the Bridge** ({4}{U}{B}, legendärer Planeswalker) | **+2:** JEDER Gegner erhält X Schaden bei X eigenen Artefakten; du erhältst einmal X Lebenspunkte (nicht pro Gegner!). **−3:** Artefaktkarte aus Friedhof auf Hand. Statisch erhalten eigene Kreaturen- und Planeswalker-Spells Affinity for Artifacts. Der Schaden funktioniert **auch ohne lebenden Mishra** und ohne weitere Artefakt-ETBs. | Sechs statt zwei Mana; Tezzeret selbst kostet {4}{U}{B}, ist kein Nichtkreatur-Artefakt für Mishra und kein Arcum-Suchziel, wird angegriffen und benötigt einen großen Artefaktbestand, um sofort spielentscheidend zu sein. Fireweaver konnte früher schon mit kleinsten Artefakt-Tokens Schaden verteilen. |

**Ergebnis:** **100 Singleton-Karten inkl. Commander, 35 Länder, 45 Artefakte, 12 Mana-Artefakte** (ein Mana-Artefakt weniger), exakt **Demonic Tutor, Rhystic Study, Cyclonic Rift** als Game Changer. Weder Wipes noch bewusste frühe Zweikarten-Endloskombination aufgenommen. Der Erweitere Kreis zählt **38 historische Cuts + 95 weitere = 133** aktuell ausgeschlossene Namen, die Ratingmatrix weiterhin genau 100 aktive Karten.

**Warum nicht stattdessen Mirkwood Bats?** Das {3}{B}-Bat bewirkt bei *Erzeugen oder Opfern* eines Tokens 1 Lebenspunktverlust bei jedem Gegner, also gute wiederholbare Warform-/Helm-Synergien. Nutzerpräferenz und klare Siegbedingung sprechen eher für Tezzerets sofortigen massiven Artefakt-basierten Gruppenschaden, der auch bei ruhender Warform-Engine funktioniert. **Warum nicht Unwinding Clock?** Vier Mana für wiederholte Aktivierungen/Enttappen von Elixir, Helm, Idol und Rocks ist mächtig, aber ohne weiteren Payoff bloß Setup. **Warum nicht Reaver Titan?** Kopierbarer {7}-Warform-Angriffsfinisher mit 5 Schaden an allen Gegnern, aber teurer und stärker von erfolgreichem Angriff/Commander abhängig. **Warum nicht The Everflowing Well?** {2}{U} ETB-Mill zwei/Draw zwei ist stark, transformiert aber bei Descend 8 in ein Artefaktland; die doppelseitige Manabrew-Funktion ist nicht validiert, während Draughts simpler ETB-/Tod-Draw leichter reproduzierbar ist.

**Einordnung:** Unter der Annahme eines bereits vorhandenen Artefaktbestands kann Tezzeret umgehend etwa X = 8–12 Schaden an jeden Gegner erzeugen, dies ist **keine empirisch gemessene Siegquote**. Mephitic Draught erzeugt Kartenzufuhr, aber bei zehn eigenen Warform-Opferschleifen potenziell 20 Leben Verlust; die Lebenspunktkosten sind daher ernst zu nehmen. Neue Testfälle E1–E5 in [manabrew-tests.md](manabrew-tests.md); die Kartentexte sind Oracle-begründet, **kein praktischer Manabrew-PASS**.

**Historische Einordnung:** Die nachfolgenden früheren Abschnitte (auch jene mit damals aktuellen Kartenzahlen, Fireweaver oder Lantern) beziehen sich ausschließlich auf die **jeweils vorherige Fassung**. Der einzige aktive Stand ist [current.txt](current.txt).

---

## Vorangegangener Bracket-3-Tausch: Thought Monitor → Thousand-Year Elixir (historisch, 11.10.2026)

**Benutzerentscheid und Umsetzung:** Thought Monitor ist aus der einzigen aktiven [current.txt](current.txt) entfernt; **Thousand-Year Elixir** wurde als neues Artefakt aufgenommen. Die Begründung ist eine höhere Verfügbarkeit der bereits vorhandenen aktivierten Artefakt-/Friedhof-Engines statt zusätzlichen einmaligen Draws.

| Aspekt | Wirkung |
|---|---|
| **Neue Synergie** | Für {3} können **Arcum Dagsson, Goblin Welder, Goblin Engineer, Emry** und **Master Transmuter** ihre Tap-Fähigkeiten sofort nach dem eigenen Ausspielen aktivieren; für {1},{T} enttappt das Elixier außerdem eine Kreatur. Es verleiht **keine Angriffs-Eile**. |
| **Arcum als Hauptgewinner** | Kann ohne einen Wartezug eine eigene **Artefaktkreatur** (insbesondere Mishras Warform) opfern und direkt ein Nichtkreatur-Artefakt beliebigen Manawerts suchen. Sind Elixier, Mana und mindestens zwei geeignete Opferziele verfügbar, kann das Enttappen eine zweite Arcum-Aktivierung ermöglichen. Das bleibt von der Manabrew-Implementierung abhängig. |
| **Mishra-Ziel** | Thousand-Year Elixir ist ein **Nichtkreatur-Artefakt** und damit ein legales Warform-Ziel. Seine Warform-Kopie hat Eile und kann ihre Tap-Enttappfähigkeit bis zum Endsegment benutzen, benötigt dafür allerdings eine andere relevante Kreatur und Mana; die eigene Eile wird durch Mishra erzeugt. |
| **Verlust** | Thought Monitor brachte dank Affinity häufig schon beim Wirken für wenig Mana **zwei Karten**, außerdem einen fliegenden Artefaktkreatur-Blocker und ein Artefaktkreatur-Opferziel für Arcum. Gerade ohne geeignete Tap-Kreatur ist der Elixir-Slot langsamer und ohne direkte Kartenzufuhr. |
| **Warum kein anderer Cut?** | Reckless Fireweaver verwandelt Artefakt-ETBs direkt in Schaden an jeden Gegner, also einen Siegweg. Strionic Resonator kopiert Mishras Kampfauslöser; Whir of Invention ist auch ohne überlebenden Arcum ein unabhängiger Sofortzugriff. Der Monitor ist bei bereits vorhandenen Ziehquellen der am ehesten verzichtbare einzelne Draw-ETB. |
| **Struktur** | 100 Singleton, **35 Länder**, **45 Artefakte**, **13 Mana-Artefakte**. Drei Game Changer (**Demonic Tutor, Rhystic Study, Cyclonic Rift**), **keine absichtliche frühe Zweikarten-Endloskombo**, keine Kreaturenwipes. |

**Erweiterter Kreis:** Thought Monitor wechselte mit **Streichgrund, Gegenargument und Rückkehrbedingung** in die historischen Cuts; Thousand-Year Elixir wurde aus den geprüften, nicht aktiven Kandidaten herausgenommen. Aktuelle Summen: **37 historische + 95 weitere = 132 nicht aktive** Karten. Die Ersetzbarkeitsmatrix listet weiterhin **nur die aktuellen 100**.

**Teststatus:** Das Verhalten der fünf Tap-Fähigkeiten, die sofortige Arcum-Aktivierung, das Enttappen und die Kompatibilität mit Manabrew sind **nicht** als erfolgreiche Partietests bestätigt. [Reproduzierbares Testprotokoll](manabrew-tests.md). Die Regeltexte erlauben die beschriebenen Interaktionen, sofern Ziele und Kosten erfüllt sind.

**Zeitliche Einordnung:** Sämtliche nachfolgenden älteren Abschnitte sind **historische Bewertungen ihrer damaligen aktiven Listen**. Insbesondere ihre Formulierungen „kein Slotwechsel“, „aktueller Stand“ und alte 36/96-Kandidatenzahlen gelten **nicht** mehr für die oben bezeichnete Fassung.

---

## Vorherige Neubewertung und Manabrew-Testgrenze (11.10.2026, nach `52899aa`)

**Eingangsstand:** GitHub-`main` `52899aa979e11b8365fff0a90af5e297a0061f31`. Ausgangszahl **100 Singleton-Karten, 35 Länder, 45 Artefaktkarten, 13 klassische Mana-Artefakte**; drei Game Changer: **Demonic Tutor, Rhystic Study, Cyclonic Rift**. Die letzten Tausche **Spine of Ish Sah → Nautiloid Ship** und **Fabricate → Arcum Dagsson** waren **bereits enthalten**, keine Dopplung. Vollständiges Prüfprotokoll: [manabrew-tests.md](manabrew-tests.md).

### Tatsächliche Prüfung und Erkenntnisgrenze

- **Reproduzierbare Vollvalidierung:** [validate.py](validate.py) wurde mit `--oracle` ausgeführt; Ergebnis `PASS` für 100 Commander-legale Grixis-Karten, 35 Länder, 45 Artefakte, 13 Mana-Artefakte und genau drei Scryfall-Game-Changer. Die **100** Bewertungszeilen und **132** außerhalb geführten Karten sind konsistent. Die Bracket-Einschätzung umfasst darüber hinaus strategische Konventionen, die kein einfacher Kartencheck beweist.
- Die Manabrew-Weboberfläche `https://play.manabrew.app` wurde in isolierter Chrome-Sitzung geladen; `Build / Import` und `Play Offline` waren auf der Startseite sichtbar. **Wegen begrenzter semantischer UI-Interaktion wurde weder das Deck importiert noch ein Spielfeldzustand erreicht.** Es liegen **keine** PASS-Nachweise für Nautiloid, Arcum, Worldwalker Helm, Brudiclad, Esoteric Duplicator, Panharmonicon, Roaming Throne oder The Master, Multiplied vor.
- Bestätigt sind die **Papierregeln/Oracle-Ziele**: Nautiloid Ships ETB exiliert einen Spielerfriedhof; die Schadenstrigger jeder einzelnen Warform dürfen nur deren **eigene** exilierte Kreaturenkarte zurückholen. Arcum Dagsson sucht bei Auflösung nach Opferung einer eigenen Artefaktkreatur ein **Nichtkreatur-Artefakt beliebigen Manawerts direkt ins Feld**; an einer gegnerischen Artefaktkreatur würde **deren Beherrscher** suchen. Arcum muss selbst ohne Einsatzverzögerung tappen können. Nach dem Angriff ist die **getappte, überlebende Warform** im zweiten Hauptsegment weiterhin Arcums legales Ziel.
- **Echter ETB versus reine Kopie:** Mishra, die Helm-Aktivierung und Duplicator erzeugen neue Spielsteine und lösen ETBs aus; **Brudiclads Umwandlung bereits liegender Tokens** tut dies nicht. Worldwalker Helm erzeugt bei Artefakttoken-Ereignissen zusätzliche Maps über eine **Ersatzwirkung**, keinen weiteren Warform-Tokentrigger. Die eigene Tap-Kopierfähigkeit des Helms erzeugt einen separaten neuen Token, der **keinen** Mishra-Opfer-Trigger erbt und die der Vorlage nur temporär gewährte Eile **nicht** kopiert.
- **Korrigierter Worldwalker-Helm-Sonderfall:** Die offizielle [Wizards-Release-Note zum Helm](https://magic.wizards.com/en/news/feature/outlaws-of-thunder-junction-release-notes) stellt klar, dass zusätzlich erzeugte **Map-Spielsteine** auch nachgelagerte Vorgaben des ursprünglich ersetzten Token-Erzeugungseffekts befolgen, nicht bloß dessen ETB-Charakteristika. Bei **Mishras Warform-Erzeugung** muss darum **auch die begleitend entstandene nichtkreaturische Map im nächsten Endsegment geopfert werden**. Das ist für Reckless Fireweaver (ETB), Marionette Apprentice und Oni-Cult Anvil (Todes-/Opfer-Synergien) relevant; eine Map aus einer separaten Helm-Kopieraktivierung hat dagegen **keinen Mishra-Opferbefehl**. The Master, Multiplied schützt aufgrund der Beschränkung auf **Kreaturenspielsteine** nicht automatisch die Map. Siehe Test C4b; **Manabrew-Engine-Beweis weiterhin ausstehend**.
- **Esoteric Duplicator:** Kostet {2} je tatsächlich geopfertem Artefakt. Opfert Arcum die Warform im zweiten Hauptsegment, kommt die Kopie im nächsten eigenen Endsegment; beim Opfer **erst durch Mishras Endsegment-Auslöser** entsteht die Duplicator-Kopie **erst beim nächsten Endsegment eines Spielers** (normalerweise des nächsten Spielers). Der neue Token erhält nicht das alte Warform-Opferereignis.
- **Roaming Throne** wählt standardmäßig für die Commander-Verdopplung **Artificer** (Mishra). Mit **Construct** kann er Warform-ETB-/Schadenstrigger verdoppeln, **nicht** Mishras Commander-Trigger. Panharmonicon verdoppelt passende ETB-Trigger, aber keine Activated Abilities und kein Brudiclad-Umformen. Legendenregel bei mehrfachen kopierten **The Mightstone and Weakstone** beachten.
- **Manabrew-Unsicherheit:** The Master, Multiplied verhindert gemäß statischem Oracle-Text die von eigenen getriggerten Fähigkeiten verlangte Opferung von eigenen Kreaturenspielsteinen, solange er im relevanten Moment im Spiel ist. Ob Manabrew dies korrekt ausführt, ist **offen**. Frühere Probleme mit Sundial werden dadurch weder gelöst noch widerlegt.

### Damals priorisierte, noch nicht umgesetzte Tauschhypothesen (historisch)

| Priorität | Kandidat / fairer Vergleich mit aktiven Slots | Erwarteter Mehrwert | Stärkstes Gegenargument / konkrete Rückkehrbedingung |
|---|---|---|---|
| **1** | **Thousand-Year Elixir** gegen **Jhoira, Weatherlight Captain** oder **Strionic Resonator** | Drei Mana, **Artefakt**; Arcum, Goblin Welder, Goblin Engineer, Emry und Master Transmuter können unmittelbar nach dem Ausspielen tappen; {1},{T} kann eine wichtige Kreatur erneut enttappen. Aktiver Arcum plus Elixir erlaubt ggf. zwei Tutoren bei genügend Opferzielen. | Jhoira ist ein eigenständiger Drawmotor bei Historic-Spells; Resonator erzeugt für {2} wiederholt einen weiteren Mishra-Auslöser, unabhängig von Arcum. Ohne funktionierenden Arcum-/Welder-/Transmuter-Boardstate ist Elixir oft lediglich ein 3-Mana-Setup-Artefakt. **Rückkehr**, wenn Manabrew Tap-Fähigkeiten korrekt zulässt und Partietests zeigen, dass der neue Tutorzugang die wegfallenden Karten/Kopien überwiegt. |
| **2 (Engine-Test)** | **The Master, Multiplied** gegen **Brudiclad, Telchor Engineer** oder einen langsameren Nichtartefakt-Synergieslot | Erhält Warforms dauerhaft ohne Sundial und schützt legendäre Spielsteine; ermöglicht gestapelten Wiederholungswert. | **Sechs Mana**, kein Artefakt, keine unmittelbare ETB-Ausbeute; Brudiclad kann bestehende Tokens direkt in offensive Kopien wandeln. **Rückkehr**, sobald C9 in Manabrew PASS und Mehrwert im tatsächlichen Boardstate beobachtet. |
| **3 (Metagame)** | **Soul-Guide Lantern** gegen **Lich's Relic** oder anderen marginalen gezielten Interaktionsslot | Günstiges Saga-Suchziel, direktes Friedhofsexil über alle Gegner statt nur ein gezielter Friedhof, Kartenoption. | Verlust eines wiederholbaren ETB-Kreaturenremovals, Nautiloid deckt bereits einen einzelnen Friedhof ab. **Rückkehr**, wenn Friedhof-Combo-Decks häufig sind oder Nautiloid nicht zuverlässig arbeitet. |
| **4** | **The Mycosynth Gardens** gegen **Darksteel Citadel** oder ein anderes farbloses Nutzland | Ein Land kann gegen {X}, {T} **selbst** zu einer Kopie eines eigenen **Nichttoken**-Artefakts werden, nachdem es zunächst als Land Mana lieferte; bis dahin zusätzliche Farboption gegen {1}. | Verliert ein früh kostenlos zählendes, unzerstörbares **Artefaktland** (Metalcraft, Affinity, Synthesizer/Urza) und hat keine ETBs durch das Umkopieren. **Rückkehr**, wenn tatsächliche Kopierziele und frühes Mana verifiziert mehr wert sind. |
| **5** | **Repurposing Bay** gegen **Strionic Resonator**, **Fateful Discovery** gegen **Jhoira**, **Shuri** gegen einen der Artefaktkostenreduzierer | Zusätzlicher Bibliothekszugriff / jede Artefakt-ETB zieht / Kostenreduktion plus **bis Zugende begrenztes** Umkopieren. | Bay tutort **nur genau Manawert +1**, braucht Sorcery-Timing und Opfer; Fateful kostet fünf plus UU und konkurriert mit bestehenden Drawengines; Shuri ist selbst **keine Artefaktkarte** und macht ein vorhandenes Artefakt **nur bis Zugende** zu einer Kopie eines anderen Artefakts (**ohne ETB**). Ohne konkrete Zugsequenzen derzeit **kein belegter Nettogewinn**. |

**Entscheidung:** **Keine Änderung an `current.txt`**. Keine Karte aus dem Erweiterten Kreis wurde aktiviert; die 132 ausgeschlossen geführten Karten bleiben korrekt dort. Die Matrix bewertet unverändert exakt die 100 aktiven Karten. Diese bewusste Nichtänderung ist keine Behauptung, das absolute Optimum bewiesen zu haben: Für einen belastbaren Tausch fehlt insbesondere die praktische Manabrew-Bestätigung von Arcum-/Nautiloid-/Master-Ketten. **Demonic Junker, The Mightstone and Weakstone, Whir of Invention** sowie die 13 Mana-Artefakte bleiben; keine Kreaturenwipes.

### Quellen

[Mishra-Release-Notes](https://magic.wizards.com/en/news/feature/the-brothers-war-release-notes) · [Arcum Dagsson](https://mtg.wtf/card/2xm/41/Arcum-Dagsson) · [Nautiloid Ship](https://scryfall.com/search?q=%21%22Nautiloid+Ship%22) · [Esoteric Duplicator](https://scryfall.com/search?q=%21%22Esoteric+Duplicator%22) · [Thousand-Year Elixir](https://scryfall.com/search?q=%21%22Thousand-Year+Elixir%22) · [The Master, Multiplied](https://mtg.wtf/card/who/146/The-Master-Multiplied) · [Worldwalker Helm](https://scryfall.com/search?q=%21%22Worldwalker+Helm%22) · [Manabrew-Spielanleitung](https://docs.manabrew.app/playing/) · [Wizards Bracket-Update Februar 2026](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-february-9-2026).

---

## Vorherige Revision: Arcum Dagsson und Nautiloid Ship im Deck (11.10.2026)

**Verifizierte aktive Liste:** [current.txt](current.txt) · [Deck-Commit `4f12397`](https://github.com/alexdermohr/magic/commit/4f12397b262d3d7b0fcd32dc6d05de5d41d340b9) · [Erweiterter Kreis](erweiterter-kreis.md) · [100-Karten-Ersetzbarkeitsmatrix](replaceability.md).

| Entfernt | Hinzugefügt | Wesentliche Verbesserung | Größtes Gegenargument |
|---|---|---|---|
| **Spine of Ish Sah** | **Nautiloid Ship** | Vier statt sieben Mana; kopierbares fliegendes Fahrzeug exiliert beim ETB den Friedhof eines Spielers. Eine fliegende 4/4-Warform mit Eile kann bei Kampfschaden eine mit **diesem Exemplar** exilierte Kreatur unter eigener Kontrolle ins Spiel bringen. | Spine zerstörte jedes beliebige Permanent und kam nach eigenem Tod auf die Hand zurück; Nautiloid reagiert stattdessen auf Friedhöfe und benötigt Kampfschaden für Reanimation. |
| **Fabricate** | **Arcum Dagsson** | Wiederholbar eigene Artefaktkreaturen, insbesondere Warforms, opfern, um jedes **Nichtkreatur-Artefakt unabhängig vom Manawert** direkt aus der Bibliothek aufs Feld zu bringen. Portal to Phyrexia ist ein hochwertiges Beispiel. | Arcum benötigt vier Mana statt drei, muss normalerweise eine Runde überleben und ein Artefaktkreatur-Ziel haben. Fabricate war sofort einsetzbar und suchte auch Artefaktkreaturen auf die **Hand**, besonders nützlich mit Master Transmuter. |

**Sequenz:** Falls Arcum bereits tappen darf, erzeugt Mishra aus Nautiloid Ship zu Kampfbeginn eine fliegende, eilende 4/4-Warform. Deren ETB exiliert einen Friedhof; nach einem erfolgreichen Angriff kann sie eine selbst exilierte Kreatur dauerhaft übernehmen. Arcum kann die Warform nach dem Kampf opfern, um Portal to Phyrexia oder ein anderes Nichtkreatur-Artefakt direkt ins Spiel zu suchen.

**Weiterhin im Deck:** **The Mightstone and Weakstone**, **Demonic Junker**, **Whir of Invention**, Master Transmuter, Tithing Blade und die 13 vereinbarten Mana-Artefakte. Kein klassischer Kreaturenwipe, Sundial/Coveted Jewel weiterhin draußen.

**Bestätigte Struktur:** 100 verschiedene Karten inklusive Commander, 35 Länder, 45 Artefaktkarten, 13 Mana-Artefakte und exakt drei Game Changer (Rhystic Study, Cyclonic Rift, Demonic Tutor). Alle 100 Namen bei Scryfall aufgelöst, Commander-legal und mit Grixis-Farbidentität.

**Erweiterter Kreis als verbindliche Pflege:** Aus allen 22 früheren B3-Revisionen stammen **36 derzeit gestrichene Karten**. Weitere **96 geprüfte, nicht aufgenommene Karten** ergeben zusammen **132 aktuell ausgeschlossene Kandidaten** in [erweiterter-kreis.md](erweiterter-kreis.md). Darunter Spine, Fabricate, The Master, Multiplied, Fateful Discovery, Repurposing Bay, Sundial und Coveted Jewel. Neue Cuts und abgelehnte Kandidaten gehören künftig in diese Datei; wieder aufgenommene Karten verschwinden aus der Ausgeschlossenen-Tabelle.

**Grenze:** Regelfunktion aus Oracle nachvollzogen, Manabrew-Unterstützung der neuen Interaktionen nicht praktisch reproduziert. Die bessere Gewinnrate ist nicht gemessen. [Nautiloid Ship](https://scryfall.com/card/clb/328/nautiloid-ship) · [Arcum Dagsson](https://scryfall.com/card/2xm/41/arcum-dagsson) · [Wizards Mishra Release Notes](https://magic.wizards.com/en/news/feature/the-brothers-war-release-notes).

---

## Frühere Revision: Meathook raus, Oni-Cult Anvil zurück (11.10.2026)

**Deck-Commit:** [ef8f05f](https://github.com/alexdermohr/magic/commit/ef8f05fe4776f3ee300e9a5cc19bc86ed3f37a7b). **Aktuelle 100-Karten-Rangliste:** [replaceability.md](replaceability.md).

**The Meathook Massacre → Oni-Cult Anvil ({B}{R}, Artefakt).** Es bleibt kein klassischer Kreaturenwipe in der aktiven Bracket-3-Deckliste. Anvil ist selbst ein Mishra-Kopierziel und eröffnet Artefaktopfer, direkten Gruppenschaden und einmal pro eigenem Zug je Anvil einen 1/1-Construct, sobald eines oder mehrere eigene Artefakte das Spielfeld verlassen. Die resultierenden Artefakt-Tokens unterstützen Reckless Fireweaver; Opfer und Todesereignisse unterstützen Marionette Apprentice, Scrap Trawler und Esoteric Duplicator.

**Gegenargument:** Meathooks passiver Lebensverlust bei eigenen Kreaturentoden entfällt. Anvil muss bereits liegen, braucht {B}{R} und Opfermaterial, und seine Construct-Erzeugung triggert höchstens einmal pro eigenem Zug pro Exemplar. Wenn eine Warform-Anvil im Kampf angreift und dabei getappt wird, kann sie nicht anschließend noch ihre Tap-Fähigkeit aktivieren; ein nicht angreifendes Exemplar hat dank Eile hingegen ein Aktivierungsfenster.

**Struktur:** 100 Singleton-Karten, 35 Länder, **45 Artefakte** statt 44 und unverändert 13 Mana-Artefakte. Die drei Game Changer sind Rhystic Study, Cyclonic Rift und Demonic Tutor. Tithing Blade, Lich's Relic, Demonic Junker, Portal to Phyrexia und Deadly Rollick bieten bereits reichlich Kreatureninteraktion.

**Offen:** Es fehlt weiterhin dedizierter Friedhofshass, da Nihil Spellbomb auf Wunsch entfernt wurde. Die neue Interaktion wurde anhand des Oracle-Texts geprüft, aber noch nicht in einer realen Manabrew-Partie getestet. [Oni-Cult Anvil – Oracle](https://scryfall.com/card/neo/230/oni-cult-anvil).

---

## Frühere Optimierung: drei Pflicht-Cuts und drei Synergie-Karten (11.10.2026)

**Deck-Commit:** [89a09f6](https://github.com/alexdermohr/magic/commit/89a09f6ae34b4ea2e34ad59a9ebda4e221f4efe0) · **Aktuelle Ersetzbarkeit und künftige Kandidaten:** [replaceability.md](replaceability.md).

| Entfernt | Neu im Deck | Begründeter Systemgewinn | Größtes Gegenargument |
|---|---|---|---|
| **Skullclamp** (Artefakt) | **Reckless Fireweaver** | Für {1}{R} direkter Gruppenschaden bei jedem Artefakt-ETB; Warform, zusätzliche Worldwalker-Helm-Maps und Treasures zählen. | Verliert einen gelegentlich extrem effizienten 1/1-Zwei-Karten-Motor, eine Artefaktkarte und ein Urza's-Saga-Suchziel. |
| **Nihil Spellbomb** (Artefakt) | **Mishra, Tamer of Mak Fawa** | Ward—Sacrifice a permanent für **alle eigenen Permanents** und Artefakt-Un­earth {1}{B}{R} aus dem Friedhof, darunter Portal. | Verliert den einzigen unmittelbaren Friedhofshass, eine Artefaktkarte und ein weiteres Saga-Ziel; Tamer kostet fünf und ist kein Artefakt. |
| **Blasphemous Act** (Sorcery) | **The Meathook Massacre** | Dosierbarer {X}{B}{B}-Boardwipe plus permanenter Drain bei jedem eigenen Kreaturentod, insbesondere Warform + Marionette Apprentice. | Höhere schwarze Manakosten, für großen X teurer als Blasphemous Act bei vollem Feld; auch Mishra kann sterben. |

**Struktur (Oracle- und veröffentlichter Deckstand):** 100 verschiedene Karten einschließlich Commander; 35 Länder, **44 Artefakte** (zuvor 46), **13 Mana-Artefakte des Ramp-Kerns** und unverändert drei Game Changer **Rhystic Study, Cyclonic Rift, Demonic Tutor**. Die drei neuen Karten sind Commander-legal mit passender Farbidentität und sind keine Game Changer. Keine neue bewusst eingeführte frühe Zweikarten-Endloskombo.

**Drei geprüfte, unveränderte Karten:** **The Mightstone and Weakstone** bleibt als fünf-Mana-Artefakt mit wiederholbarem ETB-Draw/−5/−5 und Artefaktmana. **Fabricate** bleibt als gezielter Portal-to-Phyrexia-Zugriff **auf die Hand**, der Master Transmuter direkt nutzen kann. **Darksteel Citadel** bleibt als frühes unzerstörbares Artefaktland für Affinity und Mox Opals Metalcraft, gerade weil sonst zwei Artefaktkarten entfallen.

**Verbleibende Risiken:** Ohne Nihil Spellbomb kein dedizierter Friedhofshass, und zwei zusätzliche Nichtartefaktkarten schwächen leicht frühes Metalcraft. Gegen stark graveyardlastige Tische ist **Soul-Guide Lantern** ein naheliegender späterer Seitentausch. The Meathook Massacre bietet einen Wipe, kann aber das eigene Board beschädigen. Manabrew.app wurde für die drei neuen Interaktionen nicht durchgespielt; ein höherer Sieganteil ist eine **strukturell begründete Erwartung**, keine Messung.

---

## Frühere Revision: freie Neubewertung sämtlicher Karten (10.10.2026)

**Deck-Commit:** [41db0ae](https://github.com/alexdermohr/magic/commit/41db0aec5dc14401b22ca5d4f96ab83dc036ea8f) · **Neue Ersetzbarkeitsmatrix:** [replaceability.md](replaceability.md), commit [addefa9](https://github.com/alexdermohr/magic/commit/addefa9535e34892d54ffcb5b5a5d090ac3a8bba).

**Zwei tatsächlich veröffentlichte Kartenwechsel:** `Basalt Monolith → Chromatic Lantern` (dauerhaftes U/B/R-Fixing statt einmaligem farblosem Burst), `Cyberdrive Awakener → Master Transmuter` (billigerer Artefakt-ETB-Cheat aus der Hand statt einmaligem Flieger-Alpha-Schlag). Beide Artefakt-gegen-Artefakt; nach frischer Oracle-Prüfung weiterhin **100 Singleton-Karten, 35 Länder, 46 Artefakte, 13 reguläre Mana-Artefakte**, genau drei Game Changer (**Rhystic Study**, **Cyclonic Rift**, **Demonic Tutor**), Commander-legal, Grixis-identisch.

**Bewertung ohne alte Präferenzen:** Auch Jhoira, Kappa, Demonic Junker, Fabricate, Whir of Invention, Mind Stone, Mox Opal und Tithing Blade sind frei eingestuft. Die aktuelle Matrix enthält **100 Einzelbegründungen**, acht Stufe-4-Cut-Kandidaten und 14 konkrete alternative Tauschhypothesen, jeweils mit Gegenargument und Strukturauswirkung. Die sechs speziell geprüften Karten **Master Transmuter**, **Mishra, Tamer of Mak Fawa**, **The Master, Multiplied**, **Reckless Fireweaver**, **Repurposing Bay** und **Fateful Discovery** stehen dort im direkten Kontext. **Fateful Discovery wurde bereits am 14.08.2026 in The Hobbit veröffentlicht**; die frühere Zuordnung zu Reality Fracture war falsch.

**Evidenzgrenze:** Regeldaten und GitHub-Struktur sind nachprüfbar, mehr Siege und die besondere Manabrew-Umsetzung von The Master wurden noch nicht durch vergleichbare Spieltests nachgewiesen. Alle folgenden älteren Abschnitte dokumentieren **historische Zwischenstände** und frühere Beurteilungen, nicht die gegenwärtige Rangfolge.

---

## Frühere Neubewertung: Knight Paladin statt Marionette Master (2026-10-10)

**Aktiver Deck-Commit:** [3ee616d](https://github.com/alexdermohr/magic/commit/3ee616dd8e05ef0e966ac8d146af4740dd2a20b9). **Nur eine aktive B3-Liste:** [current.txt](current.txt).

| Raus | Rein | Eindeutiger Mechanikgewinn | Stärkstes Gegenargument |
|---|---|---|---|
| **Marionette Master** ({4}{B}{B}, Nichtartefakt-Kreatur) | **Knight Paladin** ({5}, Nichtkreatur-Artefaktfahrzeug) | Sofortiger ETB-Schaden von **4 an jeden Gegner** schon bei regulärem Ausspielen und mit **jeder Mishra-Warform-Kopie** erneut. **Panharmonicon** verdoppelt diesen ETB; **Roaming Throne** kann durch zwei Mishra-Auslöser zwei Warforms erzeugen. Warforms sind 4/4 mit Eile und Trampelschaden, benötigen keine Bemannung. Ein Mana günstiger, keine Farbanforderung, zusätzliche kopierbare Artefaktkarte. | Marionette Master erzeugte mit Fabricate 3 wahlweise Servo-Futter oder über +1/+1-Marken **4 Lebenspunktverlust gegen einen gewählten Gegner pro Artefakt-Tod**, extrem stark bei großen Opferketten. Diese unmittelbare Opfer-Finisher-Spitze fehlt jetzt. **Marionette Apprentice** bleibt als Schadensausgabe beim Sterben sowie Kappa Cannoneer, Cyberdrive Awakener und Brudiclad als weitere Abschlusswege. |

**Nach aktueller Oracle-Abfrage und verifiziertem GitHub-Bestand:** **100 Singleton-Karten**, **35 Länder**, **46 Artefaktkarten** (vorher 45), **13 bisherige Mana-Artefakte**, **3 Game Changer** (Rhystic Study, Cyclonic Rift, Demonic Tutor), alle Karten legal und innerhalb Mishras Grixis-Farbidentität. Keine absichtliche neue frühe Zwei-Karten-Endloskombo. Sundial und Coveted Jewel bleiben auf Wunsch draußen; Tithing Blade, Scrap Trawler, Ashnod's Altar und Sculpting Steel bleiben drin.

### Kandidaten, bewusst noch nicht eingetauscht

| Priorität | Karte und sinnvoller Einsatz | Mögliches Austauschfenster und Nachteil |
|---|---|---|
| **Hoch** | **Master Transmuter**, {3}{U}, **Artefaktkreatur**: für {U}, Tappen und Rückgabe eines eigenen Artefakts aus dem Spiel bringt sie ein Artefakt aus der Hand direkt aufs Feld. Wiederholtes Zurücknehmen und erneutes Einsetzen von **Tithing Blade/Portal to Phyrexia** kann ETB-Effekte massiv vervielfachen. Die Handkarten müssen tatsächlich verfügbar sein. | **Idol of Oblivion** wäre ein möglicher Artefakt-Slot, aber der Verlust einer billigen, oft jede eigene Runde nutzbaren Zieh-Engine ist noch nicht eindeutig gerechtfertigt. Außerdem muss Transmuter normalerweise eine Runde überleben, bevor sie tappen darf. |
| **Hoch** | **Mishra, Tamer of Mak Fawa**, {3}{B}{R}: **Ward—Sacrifice a permanent** für alle eigenen Permanents, auch Mishra, und Unearth **{1}{B}{R}** für Artefaktkarten im Friedhof (einschließlich teurer Nichtkreatur-Artefakte). Sehr starke Schutz- und Wiederaufbausynergie. | Fünf Mana und keine Artefaktkarte. Ein passender Slot darf weder zwingende Interaktion noch die vorhandenen Token-/Schadenswege unnötig schwächen. Der Unterwelt-Rückgriff ist nur einmalig; das reanimierte Artefakt wird später ins Exil geschickt. |
| **Hoch, erst Manabrew testen** | **The Master, Multiplied**, {4}{B}{R}: Trigger können dich nicht zum Opfern oder Exilieren eigener Kreaturenspielsteine zwingen. Damit können **Mishras Warforms ohne Sundial** liegen bleiben; zusätzlich gilt die Legendenregel nicht für deine Kreaturenspielsteine. | Sechs Mana, Nichtartefakt; ersetzt mit gleicher Stärke kein einfaches Ramp-/Draw-Stück. Diese ungewöhnliche statische Fähigkeit ist in **manabrew.app** nicht für die konkrete Mishra-Warform bestätigt. |
| **Mittel bis hoch** | **Reckless Fireweaver**, {1}{R}: pro Artefakt-ETB **1 Schaden an jeden Gegner**. Zählt nicht nur Warforms, sondern Maps durch Worldwalker Helm, Treasures durch Prized Statue und andere Artefakt-Tokens; ergänzt Marionette Apprentice bei gleichzeitigem Opfer- und ETB-Plan. | Verzicht auf eine vorhandene Karte noch nicht klar. Fireweaver ist eine Nichtartefaktkreatur und nach einem gegnerischen Boardwipe ohne weiteren Token-/Artefaktaufbau schwach. |
| **Situativ** | **Repurposing Bay**, {2}{U}: opfert gegen {2}, Tappen und Sorcery-Timing ein Artefakt und legt ein beliebiges anderes Artefakt mit **genau einem höheren Manawert** direkt aus der Bibliothek ins Spiel. Besonders Warforms mit 2–4 Mana Value sind nützlich. | Bereits Demonic Tutor, Fabricate, Whir, Goblin Engineer und Inventors' Fair vorhanden. Für **Idol of Oblivion** verliert man verlässlichen Draw; zusätzliche Tutors statt unabhängiger Payoffs müssen ihren Slot erst beweisen. |
| **Beobachten** | **Fateful Discovery**, {3}{U}{U} (The Hobbit, August 2026): **Karte ziehen für jedes eigene eintretende Artefakt**, einschließlich Mishra-Warforms und Map-/Treasure-Tokens. Potenziell gewaltige Kartenmaschine. | Fünf Mana und doppeltes Blau, kein Artefakt; hoher Deckbaupreis bei bereits vielen Drawquellen. Im tatsächlichen Manabrew-Spiel noch nicht belegt. |

**Nicht empfohlen:** Ein automatischer Wechsel zu Rings of Brighthearth neben Basalt Monolith würde eine Zweikarten-Endlosmana-Kombination erzeugen und kann Bracket 3 verletzen. Zusätzliche Kopierer allein sind kein Ziel; wichtiger sind kopierbare Artefakte mit **eigenem ETB-Wert** und unabhängige Wege, aus einem stabilen Board eine Partie zu gewinnen.

**Regelhinweis:** Mishras Warforms sind **4/4 Construct-Artefaktkreaturen**, nicht pauschal Phyrexian. Kopien **legendärer** Artefakte behalten die legendäre Eigenschaft, auch wenn sie den Namen *Mishra's Warform* bekommen. Mehrere legendäre Warforms dieses Namens können deshalb der Legendenregel zum Opfer fallen. Das kann bei Mehrfachtriggern von Roaming Throne und Tokenumwandlung durch Brudiclad wichtig sein. Bei Eintritt ausgelöste Fähigkeiten werden dennoch ausgelöst. Die passive Legendenregel-Ausnahme von The Master, Multiplied könnte dies verhindern, erfordert aber Prüfung der Softwareimplementierung.

**Evidenz und Grenzen:** [Wizards: The Brothers' War Release Notes](https://magic.wizards.com/en/news/feature/the-brothers-war-release-notes), [Wizards: Brackets Update Februar 2026](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-february-9-2026), [Knight Paladin Oracle](https://scryfall.com/card/40k/160/knight-paladin), [Master Transmuter](https://scryfall.com/card/2xm/58/master-transmuter), [Mishra Tamer](https://scryfall.com/card/bro/217/mishra-tamer-of-mak-fawa), [The Master, Multiplied](https://scryfall.com/card/who/146/the-master-multiplied), [Repurposing Bay](https://scryfall.com/card/dft/56/repurposing-bay), [Fateful Discovery](https://scryfall.com/card/hob/40/fateful-discovery), [EDHREC Mishra Artefakte](https://edhrec.com/commanders/mishra-eminent-one/artifacts). Die Qualität der Alternativen ist aus Regeltext und Deckstruktur abgeleitet; **keine kontrollierten Spiele** oder nachgewiesenen Siegquoten und keine Funktionsgarantie für Manabrew.

---

## Frühere Revision: Sundial und Coveted Jewel entfernt (2026-10-10)

**Aktive Bracket-3-Deckliste:** [current.txt](current.txt). **Karten-Commit:** [27e93b1](https://github.com/alexdermohr/magic/commit/27e93b1d58bd0a04ee68292b85552a4eee7aae27).

| Raus | Rein | Konkreter Vorteil | Stärkstes Gegenargument |
|---|---|---|---|
| **Sundial of the Infinite** | **Ashnod's Altar** | Für {3} eine kopierbare Nichtkreatur-Artefakt-Opferquelle. Eine Mishra-Warform kann im zweiten Hauptsegment für {C}{C} geopfert werden. Der Opferprozess unterstützt **Scrap Trawler**, **Marionette Apprentice/Master** und **Esoteric Duplicator**. Die zwei Mana können dessen {2}-Auslösezahlung finanzieren, sodass im nächsten Endsegment eine dauerhafte Warform-Kopie entsteht. | Sundial ist nach den Papierregeln ein außergewöhnlicher Warform-Persistenz-Effekt für alle eigenen Warforms zugleich; Ashnod benötigt Kreaturen, bietet keine farbigen Mana und ersetzt die automatische Persistenz nicht. Die Sundial-Aktivierung funktioniert jedoch laut Spielbeobachtung derzeit in **manabrew.app** nicht zuverlässig. Ein reproduzierter Engine-Bug ist weiterhin nicht bewiesen. |
| **Coveted Jewel** | **Sculpting Steel** | Für nur {3} ein Nichtkreatur-Artefakt, das beim Eintritt **beliebiges Artefakt auf dem Spielfeld** kopieren kann, z. B. **Tithing Blade**, **Ichor Wellspring**, **Prized Statue** oder **Portal to Phyrexia**. Geeignete Kopien besitzen die Eintrittsfähigkeiten des Vorbildes und können selbst spätere Mishra-Ziele sein, falls Nichtkreatur-Artefakte. Ohne Jewel kein Risiko, die eigene Karte samt Kartenziehen und Manaquelle an einen ungebremsten Angreifer zu verlieren. | Jewel zog sofort drei Karten und konnte drei Mana einer Farbe erzeugen; eine Warform konnte denselben mächtigen ETB-Zug liefern. Sculpting Steel hat **keinen eigenständigen Kartenzieheffekt** und hängt von lohnenden bereits liegenden Artefakten ab. Die flexible Kopie kompensiert diesen Verlust nicht in jeder Spielsituation. |

**Regel-/Timinghinweise:** Ashnod's Altar ist eine manafähige, *nicht auf Tappen beschränkte* Opferquelle. Wenn Mishras Warform zuvor im Kampf angreifen soll, kann sie **nach dem Kampf vor dem eigenen Endsegment** geopfert werden; die Ashnod-Mana können den auf das Opfer folgenden Trigger des Esoteric Duplicator bezahlen. Dessen neuer Token erscheint zu Beginn des nächsten Endsegments und erbt **nicht** den separat von Mishra erzeugten verzögerten Opfer-Trigger. Ashnod's Altar produziert ohne Opferkreatur kein Mana: Es wird **nicht** als vierzehntes verlässliches Ramp-Artefakt des bisherigen 13er-Ramp-Kerns gezählt. Sculpting Steels Eintritt-als-Kopie ist eine **Ersatzwirkung**, kein ETB-Auslöser der Steel selbst; die kopierte Artefakt-Fähigkeit kann beim Eintritt auslösen. Beim Warform-Kopieren einer Sculpting-Steel-Kopie zählen deren zu diesem Zeitpunkt kopierbare Werte, nicht automatisch Sculpting Steels ursprüngliche Manakosten.

**Strukturelle Live-Prüfung nach Veröffentlichung:** 100 Karten, 100 verschieden; **35 Länder**, **45 Artefakte**, **13 bisherige Mana-Artefakte**, genau drei Game Changer (**Rhystic Study, Cyclonic Rift, Demonic Tutor**); alle 100 Namen wurden nach der Änderung in Scryfall gefunden und als **Commander-legal** mit Grixis-Farbidentität bestätigt. Tithing Blade, Scrap Trawler, Worldwalker Helm, Esoteric Duplicator, die fixen Ramp-Karten und beide Artefakt-Tutoren bleiben. **Nicht getestet:** reale Spielsitzungen mit den beiden neuen Karten auf manabrew.app; mögliche unvollständige Engine-Unterstützung oder tatsächliche Winrate-Unterschiede sind offen.

**Regel- und Kartengrundlagen:** [Wizards zu Mishra](https://magic.wizards.com/en/news/feature/the-brothers-war-release-notes), [Wizards zu Esoteric Duplicator](https://magic.wizards.com/en/news/feature/outlaws-of-thunder-junction-release-notes), [Wizards zu Coveted Jewel](https://magic.wizards.com/en/news/feature/commander-2018-edition-release-notes-2018-07-27), [Ashnod's Altar – Oracle](https://scryfall.com/card/cmm/368/ashnods-altar), [Sculpting Steel – Oracle](https://scryfall.com/card/brr/50/sculpting-steel), [Wizards Commander-Brackets](https://magic.wizards.com/en/formats/commander).

---

## Frühere Revision: Tithing Blade zurück (2026-10-10)

**GitHub-Commit:** [d97257f](https://github.com/alexdermohr/magic/commit/d97257fd20b2b60e0eda80a2d0a8444b2833d85c)

**Raus: Oni-Cult Anvil → Rein: Tithing Blade.** Der bisherige Tausch Sundial gegen Tithing Blade wird damit korrigiert, **ohne Sundial of the Infinite oder Scrap Trawler wieder zu streichen**. Unverändert: 100 Karten, 35 Länder, 13 Mana-Artefakte im Ramp-Kern, 45 Artefaktkarten und drei Game Changer (**Demonic Tutor**, **Rhystic Study**, **Cyclonic Rift**). Alle fest zugesagten Keep-/Out-Karten bleiben unverändert.

| Alt → Neu | Erwarteter Vorteil | Wichtigstes Gegenargument und Strukturwirkung |
|---|---|---|
| Oni-Cult Anvil → **Tithing Blade** | Günstiges, durch Mishra kopierbares Nichtkreatur-Artefakt mit **ETB: jeder Gegner opfert eine Kreatur seiner Wahl**. Als Warform in **jedem eigenen Combat** bei bestehender Blade wiederholbar; Panharmonicon kann die ETB-Opferauslösung verdoppeln. Ignoriert Hexproof, Ward, Schutz vor Zielen und Unzerstörbarkeit, weil nicht gezielt und nicht zerstört wird. | Oni-Cult Anvil war eine **wiederholbare freie Opfermöglichkeit** mit einmal pro eigenem Zug einem 1/1-Konstrukt bei Artefaktverlust sowie {T}+Artefaktopfer für Schaden an alle Gegner. Der Wechsel verschlechtert Token-/Skullclamp-Futter und kontrollierte Opferungen für Esoteric Duplicator, lässt aber alle bestehenden Manaquellen und die Artefaktzahl erhalten. |

**Wichtige Regelklarstellung:** Tithing Blade **verwandelt sich nicht automatisch** bei wenigen gegnerischen Kreaturen. Die Rückseite **Consuming Sepulcher** wird ausschließlich über **Craft with creature {4}{B}** erreicht: Exil der Blade und einer Kreatur oder Kreaturenkarte aus dem Friedhof unter den Craft-Bedingungen. Für das Deck bleibt die Vorderseite im Regelfall wertvoller als regelmäßig kopierbares Edikt. Eine mit Sundial gerettete Tithing-Blade-Warform ist eine bleibende 4/4-Artefaktkreatur; deren ETB-Effekt tritt **nicht jede Runde erneut** ein. Neue Mishra-Kopien dagegen lösen ihn erneut aus.

**Trade-off mit Sundial:** Werden die Tithing-Blade-Warform-Opfer-Trigger im eigenen Endsegment mit Sundial aus dem Stapel entfernt, bleiben die Kopien bestehen; ihre ETBs sind bereits verrechnet. Für Scrap Trawler und Esoteric Duplicator kann es im einzelnen Zug sinnvoller sein, eine andere Warform planmäßig zu opfern. Sundial und Trawler bleiben komplementär, statt gegeneinander konkurrieren zu müssen.

**Reihenfolge und Grenzen:** Zunächst darf die Tithing-Blade-Kopie ihre ETB-Opferauslösung verrechnen. Eine neu erzeugte Warform ist selbst eine Artefaktkreatur und kein zulässiges späteres direktes **Mishra-Ziel**. Bei Gegnern mit breiter Token-Produktion opfert jeder Gegner selbst einen meist schwachen Token; der Edikt-Effekt ist dort wesentlich weniger verlässlich als gezieltes Removal. Für eine höhere Gewinnrate gibt es weiterhin keine Spieltestdaten.

**Oracle-Quellen:** [Tithing Blade // Consuming Sepulcher](https://scryfall.com/card/lci/128/tithing-blade), [Oni-Cult Anvil](https://scryfall.com/card/neo/230/oni-cult-anvil), [Wizards Commander-Regeln](https://magic.wizards.com/en/formats/commander).

---

## Frühere Revision: Sundial zurück; Scrap Trawler bleibt (2026-10-10)

**Deck-Commit:** [4e2a58d](https://github.com/alexdermohr/magic/commit/4e2a58d8a62a9c6663ada0c4aecaba02d0057589)

**Raus: Tithing Blade → Rein: Sundial of the Infinite.** Scrap Trawler bleibt ausdrücklich im Deck. Der Tausch erhält 100 Karten, 35 Länder, 13 Mana-Artefakte, 45 Artefaktkarten und die drei Game Changer **Demonic Tutor**, **Rhystic Study** und **Cyclonic Rift**; alle verbindlichen Keep-/Out-Karten bleiben wie gewünscht.

| Alt → Neu | Gewinn | Wichtigstes Gegenargument |
|---|---|---|
| Tithing Blade → Sundial of the Infinite | Günstiges Nichtkreatur-Artefakt mit besonderer Mishra-Synergie: Das Aus-dem-Stapel-Entfernen bereits ausgelöster Warform-Opfer-Trigger bewahrt sämtliche betroffenen Warforms dauerhaft. Gleichzeitig bleibt Scrap Trawler für Artefaktrekursion enthalten. | Tithing Blade ließ bei jedem ETB jeden Gegner eine Kreatur opfern, auch durch Hexproof oder Unzerstörbarkeit hindurch. Sundial benötigt {1}, Tappen, das korrekte Endsegment-Prioritätsfenster und beendet den eigenen Zug vorzeitig. |

**Richtige Anwendung:** Die Warform(s) im Kampf erzeugen. Im eigenen Endsegment **erst die verzögerten Opfer-Trigger auslösen und auf den Stapel legen lassen**. Dann in Reaktion Sundial für {1} aktivieren und verrechnen lassen. Die Opfer-Trigger werden entfernt und lösen später nicht erneut aus. **Nicht während des Kampfes aktivieren**, wenn die Warforms dauerhaft bleiben sollen: Dann wird der Trigger nur zum nächsten Endsegment, meist dem des nächsten Gegners, verschoben. Wenn manabrew.app nach der Verrechnung von Sundial den Zug nicht beendet, ist das keine regelkonforme Auflösung; die konkrete Softwareabweichung wurde nicht reproduziert.

**Synergiekonflikt bewusst entscheiden:** Das Bewahren einer starken Warform (z. B. Portal to Phyrexia, Coveted Jewel) kann mehr bringen als ihr planmäßiges Opfer. Alternativ kann man gezielt opfern, damit Scrap Trawler, Esoteric Duplicator und Marionette Apprentice ihre Effekte auslösen. Sundial ist also kein Automatismus in jedem Zug. Die Anzahl der Artefakte und kopierbaren Nichtkreatur-Artefakte bleibt beim aktuellen 1:1-Tausch gleich.

**Rationale für Tithing Blade als Cut:** Das Artefakt leistet guten Edikt-ETB-Removal, überschneidet sich aber stärker mit vorhandener Entfernung durch Demonic Junker, Lich's Relic und Portal to Phyrexia als Sundials einzigartige Warform-Persistenz. Schwer zielbare oder unzerstörbare gegnerische Kreaturen bleiben das stärkste Gegenargument. Ein höherer Sieganteil ist nicht empirisch belegt.

Quellen: [Offizielle Wizards-Regelhinweise zu Sundial](https://media.wizards.com/2025/downloads/TLA_Release_Notes_06HVqa76yI/EN_MTGTLA_ReleaseNotes_20250925.pdf), [Tithing Blade, Oracle](https://scryfall.com/card/lci/128/tithing-blade), [Wizards Commander-Brackets](https://magic.wizards.com/en/formats/commander).

---

## Vorheriger Audit vom 10. Oktober 2026 (historisch, vor Sundials Rückkehr)

**Entscheidung:** **Sundial of the Infinite raus → Scrap Trawler rein**; veröffentlicht unter [Commit c97482d](https://github.com/alexdermohr/magic/commit/c97482da11d4d92d7c2c2b15cc67e471e97f9de9). Keine weiteren Kartenänderungen: alle vorgegebenen Keep-/Out-Karten, 35 Länder und 13 Ramp-Artefakte bleiben unverändert. **45 Artefakte einschließlich Kreaturen und Artefaktländern**, 100 verschiedene Karten einschließlich Commander, 3 Game Changer (Rhystic Study, Cyclonic Rift, Demonic Tutor), keine bewusste frühe Zwei-Karten-Endloskombo.

**Wichtigste verbleibende Schwächen:** (1) Mishra muss oft bis zum Kampfbeginn überleben; (2) eine relevante Anzahl günstiger Artefakte nach Boardwipe wiederaufbauen, speziell nach Exil statt Zerstörung; (3) `Whir of Invention` verlangt trotz Improvise **UUU**; (4) mehrfach sieben- bis neunmana-teure Payoffs können ohne Mishra/Welder im Opening Hand verklumpen; (5) einige Value-Engines sind Nicht-Artefaktkreaturen und werden nicht von Mishra kopiert. Nach der gezielten Änderung sind **13 Mana-Artefakte und alle 35 Länder erhalten**.

**Starthände (reine Kombinatorik, keine Mulligans oder Kartenauswahl):** Aus den **99 Karten der Bibliothek ohne Commander** mit 35 Ländern enthalten zufällige sieben Karten etwa **21,8 %** der Fälle null oder ein Land, und **73,1 %** zwei bis vier Länder. Die 13 Mana-Artefakte machen etliche niedrige Landzahlen spielbar, ersetzen aber nicht zwingend farbiges Mana. Diese Rechnung ist kein Siegquotentest und berücksichtigt auch keine Entscheidung zum Mulligan.

### Priorisierte Tauschprüfung

| Priorität | Raus → Rein | Belegbarer Nutzen | Stärkstes Gegenargument | Entscheidung |
|---|---|---|---|---|
| 1 | **Sundial of the Infinite → Scrap Trawler** | Warform-Tode mit hoher kopierter Mana Value können niedrigere Artefaktkarten zurückholen; mehrere Trigger bei Boardwipe; keine verlorene Artefakt- oder Manaquelle. | Sundial kann bei korrektem Endsegment-Timing Warforms dauerhaft bewahren, was Trawler nicht kann; Trawler ist ein nicht kopierbares Kreatur-Artefakt und braucht Friedhofsziel. | **Umgesetzt.** Eine Nichtkreatur-Kopieroption weniger, eine Artefaktkreatur mehr. |
| 2 | **Coveted Jewel → Sculpting Steel** | Niedrigere Manakosten, kopiert bestes vorhandenes Artefakt ohne Kontrollübernahme-Risiko. | Jewel liefert sofort drei Karten und drei Mana, die Warform ist extrem stark; Steel braucht lohnendes Vorbild. | **Nicht umgesetzt.** Verlust des explosiven Card-Draw-/Mana-Topends nicht gerechtfertigt. |
| 3 | **Marionette Master → Mirkwood Bats** | Günstigerer Schaden an allen Gegnern auch beim Erzeugen von Tokens, einschließlich Karten wie Worldwalker Helm. | Master kann mit hoher Stärke einzelne Gegner erheblich härter treffen; Bats sind kein Artefakt und das Deck spielt bereits Apprentice/Anvil. | **Nicht umgesetzt.** Redundanz und unbewiesene Verbesserung. |
| 4 | **Tithing Blade → Sculpting Steel** | Kopiert flexibel auch wertvolle gegnerische Artefakte; kann höhere ETB-Qualität liefern. | Weniger niedrigkostige wiederholbare Edikt-Effekte gegen große Einzelkreaturen. | **Nicht umgesetzt.** Abhängig vom gegnerischen Feld. |
| 5 | **Blasphemous Act → Toxic Deluge** | Bessere Dosierbarkeit, -X/-X gegen Unzerstörbarkeit. | Lebenspunktkosten, eigene Kreaturen sterben weiter; Act kostet in Kreaturenspielen oft nur ein Mana. | **Nicht umgesetzt.** Metagameabhängig. |

### Warform-Interaktionen und präzise Regeln

- **Mishra** kopiert nur ein eigenes *Nichtkreatur-Artefakt*. `Roaming Throne`, `Scrap Trawler`, `Thought Monitor` und `Demonic Junker` als echte Karten sind deshalb keine direkten Kopierziele. Ein **Warform-Token** bleibt eine kopierbare Vorlage für Effekte, die Artefakt-/Tokenkopien allgemein erlauben.
- **Roaming Throne**: Human oder Artificer wählen, um Mishras Kampfbeginn-Trigger zu verdoppeln. **Panharmonicon** hingegen verdoppelt passende ETB-Trigger, nicht Mishras Kampfbeginn-Trigger.
- **Worldwalker Helm** hat eine *Ersatzwirkung* für Artefakt-Token-Erzeugung, keinen normalen ETB-Trigger. Für ein Ereignis mit einem oder mehreren Artefakt-Tokens kommt zusätzlich **eine Map** hinzu. Sein aktivierter Effekt kann ein Warform-Token kopieren; die zusätzliche Kopie hat **nicht** Mishras verzögerten Opfertrigger.
- **Esoteric Duplicator** verlangt ein echtes Opfer und zusätzlich {2}. Die dadurch ausgelöste Kopie erscheint zu Beginn des *nächsten* Endsegments, bei normalem Mishra-Opfer im eigenen Endsegment meist beim nächsten Gegner. Die Kopie behält kopierbare Warform-Eigenschaften, aber nicht Mishras ursprünglichen, separat erzeugten Opfertrigger.
- **Determined Iteration**: Mishras Trigger im Combat-Beginn so anordnen, dass zunächst die Warform entsteht und **danach Populate** sie kopieren kann. Iterations eigene Kopie wird im nächsten Endsegment geopfert.
- **Simulacrum Synthesizer** reagiert auf ein eintretendes Artefakt mit Mana Value ≥3, nicht nur auf gewirkte Artefaktzauber; Mishras passende Warforms reichen. **Oni-Cult Anvil** sieht dagegen Artefakte, die während **deines Zuges** das Spielfeld verlassen, und triggert höchstens einmal je Zug und Anvil. **Marionette Master** trifft einen gewählten Gegner, **Marionette Apprentice** jeweils alle Gegner bei passenden Todesereignissen.
- **Scrap Trawler**: Geht eine Portal-Warform mit kopiertem Mana Value neun in den Friedhof, kann Trawler eine Artefaktkarte mit geringerem Mana Value zurückholen. Der Token selbst ist keine zurückholbare Artefaktkarte und verschwindet. Bei einem gemeinsamen Zerstörungsereignis werden Trawler-Trigger für die anderen Artefakte ebenfalls ausgelöst.
- **Sundial of the Infinite** (damals ausgetauscht, jetzt wieder im Deck): während des Kampfes stoppt die verrechnete Fähigkeit sofort den Zug, aber Mishras bisher nicht ausgelöster Opfertrigger verschiebt sich auf das nächste Endsegment. Reagiert man erst **auf den bereits auf dem Stack liegenden eigenen Endsegment-Opfertrigger**, wird dieser entfernt und die Warform bleibt. Beim Aktivieren sofort nach Kampfbeginn kann die Funktion nicht dauerhaft retten. Wenn die App den Zug nach **Verrechnung** von Sundial nicht beendet, ist das ein Engine-/UI-Verdacht, kein regulärer Regelausgang; ohne Log, Spielmodus und Engine nicht reproduziert.
- Die Rust-Implementierung von Manabrew hat einen `EndTurnEffect`, der den Stack leert und `end_turn_requested` setzt; der Game-Loop soll danach direkt zum Cleanup springen. Für Commander/Play-vs-AI gibt es seit August 2026 zusätzlich eine experimentelle browserbasierte Forge-Engine. **Kein** durchgespielter Reproduktionstest in der Nutzerumgebung wurde ausgeführt.

**Externe Prüfquellen:** [Wizards: Commander und Brackets](https://magic.wizards.com/en/formats/commander), [Commander-Game-Changer-Update 21.10.2025](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-october-21-2025), [Update 09.02.2026](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-february-9-2026), [Commander-Bannliste](https://magic.wizards.com/en/banned-restricted-list), [Mishra-Regeln](https://magic.wizards.com/en/news/feature/the-brothers-war-release-notes), [Sundial-Regeln](https://magic.wizards.com/en/news/feature/avatar-the-last-airbender-release-notes), [Esoteric-Duplicator-Regeln](https://magic.wizards.com/en/news/feature/outlaws-of-thunder-junction-release-notes), [Manabrew/Forge-2026](https://manabrew.app/blog/graalvm/), [Manabrew Rust EndTurnEffect](https://github.com/witchesofthehill/manabrew/blob/main/manabrew-rs/crates/manabrew-engine/src/ability/effects/end_turn_effect.rs), [Scrap Trawler Oracle und Rulings](https://scryfall.com/card/aer/175/scrap-trawler).

### Historische Einzelprüfung der vorherigen 100 Karten (Fassung vor Elixir)

*Urteile sind qualitative Rollen- und Risikoeinschätzungen, keine gemessenen Winrate-Beiträge. „Fix“ heißt vorgegeben oder strukturell essenziell, nicht unfehlbar.*

| Karte | Urteil | Rolle, Synergie und wesentliche Schwäche |
|---|---|---|
| Mishra, Eminent One | Kern | Kommandeur: Kampf-Beginn kopiert ein eigenes Nichtkreatur-Artefakt; Kopierziel und Überleben sind Kernrisiko. |
| Emry, Lurker of the Loch | Stark | Wiederholbarer Artefakt-Cast aus dem Friedhof; Friedhofs- und Tap-Abhängigkeit. |
| Jhoira, Weatherlight Captain | Fix | Kartenziehen bei gewirkten historischen Sprüchen, nicht beim Erzeugen von Warform-Spielsteinen; nützlich bei billigen Artefakten. |
| Etherium Sculptor | Stark | Verbessert Artefaktzauber-Taktung; selbst anfällige Kreatur, reduziert keine Warform-Kopierkosten. |
| Enthusiastic Mechanaut | Stark | Zweiter günstiger Artefakt-Kostenreduzierer mit evasivem Körper; benötigt Artefaktzauber. |
| Knight Paladin | Stark / neu | Kopierbares Nichtkreatur-Artefaktfahrzeug: ETB verursacht vier Schaden bei jedem Gegner, auch als Warform; für fünf generische Mana castbar, über Panharmonicon/Roaming Throne skalierbar. |
| Marionette Apprentice | Stark | Günstiger verlustrelevanter Schaden gegen alle Gegner; begünstigt Opfer- und Token-Ketten. |
| Sai, Master Thopterist | Stark | Thopter-Futter und Karten bei Opferung; erzeugt Tokens aus gewirkten Artefakten, nicht jeder Warform. |
| Goblin Welder | Stark | Tauscht Feld-Artefakt gegen Friedhofs-Artefakt; enormer Portal-Cheat, aber fragil und braucht Setup. |
| Goblin Engineer | Stark | Sucht Artefakt in den Friedhof und holt nur kleine Artefakte unmittelbar zurück; unterstützt Welder. |
| Brudiclad, Telchor Engineer | Situativ stark | Tokenmasse wird zu Warform-/anderen Tokenkopien; sechs Mana, ohne Tokenfeld langsam. |
| Cyberdrive Awakener | Stark | Beendet Spiele durch fliegende 4/4-Artefakte; sechs Mana und benötigt ein vorhandenes Board. |
| Thought Monitor | Stark | Artefaktkreatur mit Affinity und ETB-Draw 2; nicht selbst Mishra-Ziel. |
| Roaming Throne | Stark | Human oder Artificer wählen, um Mishras Kampfauslöser zu verdoppeln; als Artefaktkreatur kein Mishra-Ziel. |
| Kappa Cannoneer | Fix | Ward, Affinity und unblockbarer wachsender Druck; direkte Siegeslinie neben Schadens-Engines. |
| Urza, Lord High Artificer | Stark | Erzeugt großen Construct und macht Artefakte zu blauen Manaquellen; starker Whir-Farbhelfer. |
| Sol Ring | Fix | Unverzichtbare frühe farblose Beschleunigung, aber keine farbigen Mana. |
| Arcane Signet | Fix | Günstiger verlässlicher UBR-Fix; ein Artefakt-Mana-Rock. |
| Fellwar Stone | Fix | Frühe Beschleunigung, Farben hängen von gegnerischen Ländern ab. |
| Dimir Signet | Fix | UB-Fix; braucht vor der Aktivierung ein Mana. |
| Izzet Signet | Fix | UR-Fix; braucht vor der Aktivierung ein Mana. |
| Rakdos Signet | Fix | BR-Fix; braucht vor der Aktivierung ein Mana. |
| Talisman of Dominance | Fix | Unmittelbar nutzbarer UB-Fix mit möglichem Lebenspunktpreis. |
| Talisman of Creativity | Fix | Unmittelbar nutzbarer UR-Fix mit möglichem Lebenspunktpreis. |
| Talisman of Indulgence | Fix | Unmittelbar nutzbarer BR-Fix mit möglichem Lebenspunktpreis. |
| Mind Stone | Fix | Farblose Beschleunigung und spätere Kartenumwandlung; nicht streichen. |
| Liquimetal Torque | Fix | Farblose Beschleunigung, zusätzliche Artefakt-Typisierung eines Permanents bei Bedarf. |
| Ichor Wellspring | Stark | Warform erzeugt ETB-Karte und beim Opfern Todes-Karte; sehr effizientes Ziel. |
| Cryogen Relic | Stark | Warform triggert Kartenziehen beim Eintritt und Verlassen, sofern Feldwechsel entsprechend erfolgt. |
| Esoteric Duplicator | Stark | Für zwei Mana kann geopferte Warform als Kopie zum nächsten Endsegment zurückkommen, ohne Mishras eigenen Opfertrigger. |
| Worldwalker Helm | Stark | Ergänzt Map bei Artefakt-Token-Ereignissen und kopiert später eigene Artefakt-Tokens; Mana- und Tap-Kosten. |
| Prized Statue | Stark | Treasure beim Eintritt und Tod; Warform sehr effizient für Ramp und Marionette. |
| Skullclamp | Situativ stark | Zwei Karten für 1/1-Futter; ohne passende Token schwächer, kein gutes Warform-Ziel. |
| Nihil Spellbomb | Stark | Günstiger Friedhofshate plus bedingter Draw; Urza's Saga-findbar. |
| Ashnod's Altar | Stark / aktuell | Kopierbares Nichtkreatur-Artefakt mit freiem Kreaturen-Opfer für {C}{C}; finanziert Duplicator und triggert Trawler/Marionette, braucht Kreaturen und liefert nur farbloses Mana. |
| Idol of Oblivion | Stark | Fast jede Mishra-Runde mit Token erlaubt zusätzliche Karte; früh kopierbares Mana-2-Artefakt. |
| Strionic Resonator | Stark | Verdoppelt Mishra-Kampfauslöser für zwei Mana und Tap; zusätzliches Aktivierungsfenster nötig. |
| Mox Opal | Fix | Farbige Beschleunigung bei Metalcraft; vor drei Artefakten inaktiv, dennoch behalten. |
| Basalt Monolith | Fix | Großer farbloser Burst; kein Farbfix und untappt nicht natürlich. |
| Panharmonicon | Stark | Verdoppelt ETB-Trigger geeigneter Warforms; verdoppelt nicht Mishras Kampfauslöser. |
| Scrap Trawler | Neu/Kern | Rekursion beim Opfer/Tod höherwertiger Warforms und bei Boardwipes; braucht passendes kleineres Artefakt im Friedhof. |
| Rhystic Study | Fix | Game Changer 1: kontinuierlicher, oft hoher Kartennachschub. |
| The Mightstone and Weakstone | Stark | Warform-ETB: zwei Karten oder Kreaturenreduktion; Original unterstützt Artefaktmana. |
| Sculpting Steel | Stark / aktuell | Kopiert bei Eintritt ein bereits liegendes Artefakt einschließlich ETB-Werten; flexibel als zweites Blade/Wellspring/Portal, aber ohne geeignete Vorlage kein eigenständiger Ertrag. |
| Spine of Ish Sah | Stark | Flexibles permanentes ETB-Removal auf Warform; sieben Mana beim regulären Cast. |
| Portal to Phyrexia | Stark | Warform räumt bis zu drei Kreaturen pro Gegner; neun Mana ohne Kopie/Welder, auf Kreaturmeta fokussiert. |
| Simulacrum Synthesizer | Stark | MV≥3-Artefakte, die eintreten (auch Warforms), erzeugen skalierende Construct-Token; behalten. |
| Lich's Relic | Stark | Billiges kopierbares Equipment: ETB kann gegen zwei Extramana gegnerische Kreatur/Planeswalker je Gegner entfernen. |
| Demonic Junker | Fix | Kopierbares Ziel mit Kreaturenzerstörungs-ETB; Affinity hilft beim tatsächlichen Wirken. |
| Lightning Greaves | Stark | Haste und Shroud schützen Mishra; Shroud verhindert auch eigene direkte Ziel-Effekte. |
| Determined Iteration | Stark | Populate kann die soeben erzeugte Warform duplizieren bei richtigem Trigger-Stack; Kopie wird ebenfalls geopfert. |
| Cyclonic Rift | Fix | Game Changer 2: Überladen räumt asymmetrisch und eröffnet Siegzug. |
| Mana Drain | Stark | Effizienter Counter mit späterem Mana, aber UU-Farbanforderung. |
| An Offer You Can't Refuse | Stark | Ein-Mana-Protection/Counter; geschenkte gegnerische Treasures sind echter Preis. |
| Chaos Warp | Stark | Flexibles permanentes Removal einschließlich Verzauberungen; möglicher zufälliger Rückschlag. |
| Deflecting Swat | Stark | Oft kostenlose Umlenkung mit Mishra; erfordert ein geeignetes Ziel und den Commander. |
| Deadly Rollick | Stark | Mit Mishra kostenloses Kreaturen-Exil, sonst vier Mana. |
| Feed the Swarm | Stark | Wichtiger schwarzer Verzauberungs- und Kreaturen-Hate; Sorcery und Lebenspunktkosten. |
| Vandalblast | Stark | Einseitiger Artefakt-Reset als Overload, eigene Artefakte bleiben unberührt. |
| Blasphemous Act | Situativ | Oft billiger flächiger Reset; trifft Mishra, Trawler und alle eigenen Kreaturen. |
| Mystic Remora | Stark | Früh exzellenter Draw, aber Upkeep-Zahlungen wachsen und Kreatur-Meta senkt Ertrag. |
| Fabricate | Fix | Universeller Artefakt-Tutor zur Hand, auch für teure Win-Objekte; kein eigener Boardswing. |
| Whir of Invention | Fix | Instant-Artefaktzugang direkt ins Spiel; UUU bleibt trotz Improvise zu bezahlen. |
| Demonic Tutor | Fix | Game Changer 3: sucht fehlendes Boardteil oder Antwort, reduziert Varianz. |
| Tithing Blade | Stark | Kopierbares ETB-Edikt für jeden Gegner ohne zusätzliche Kosten; gut mit Mishra/Panharmonicon, schwächer gegen breite Tokenboards. |
| Command Tower | Rainbow/Fix | Farbfix für Mishra; bedingte Farben bei Reflecting Pool/Spire, Lebensverlust bei Brass/Confluence. |
| Xander's Lounge | Triom | Fetchbares UBR-Land; kommt getappt ins Spiel, Cycling gegen Flood. |
| Misty Rainforest | Fetchland | Findet typisierte Shock-/Dual-Länder, mit je nach Namen eingeschränktem Suchspektrum; 1 Lebenspunkt. |
| Reflecting Pool | Rainbow/Fix | Farbfix für Mishra; bedingte Farben bei Reflecting Pool/Spire, Lebensverlust bei Brass/Confluence. |
| Spire of Industry | Rainbow/Fix | Farbfix für Mishra; bedingte Farben bei Reflecting Pool/Spire, Lebensverlust bei Brass/Confluence. |
| City of Brass | Rainbow/Fix | Farbfix für Mishra; bedingte Farben bei Reflecting Pool/Spire, Lebensverlust bei Brass/Confluence. |
| Seat of the Synod | Artefaktland | Farbige Artefaktquelle und Metalcraft; besonders anfällig gegen Artefakt-Hate. |
| Vault of Whispers | Artefaktland | Farbige Artefaktquelle und Metalcraft; besonders anfällig gegen Artefakt-Hate. |
| Great Furnace | Artefaktland | Farbige Artefaktquelle und Metalcraft; besonders anfällig gegen Artefakt-Hate. |
| Darksteel Citadel | Artefaktland | Unzerstörbare Artefakt-Manaquelle; nur farblos und erhöht Farbengpass. |
| Flooded Strand | Fetchland | Findet typisierte Shock-/Dual-Länder, mit je nach Namen eingeschränktem Suchspektrum; 1 Lebenspunkt. |
| Marsh Flats | Fetchland | Findet typisierte Shock-/Dual-Länder, mit je nach Namen eingeschränktem Suchspektrum; 1 Lebenspunkt. |
| Academy Ruins | Utility farblos | Legt Artefakt zurück oben auf die Bibliothek für 1U und Tap; nur farbloses Landmana. |
| Buried Ruin | Utility farblos | Opfert sich für einmalige Artefaktkarte aus dem Friedhof auf die Hand; nur farbloses Mana. |
| Inventors' Fair | Utility farblos | Artefaktbasierter Lifegain und langsamer Tutor; kein farbiges Mana. |
| Urza's Saga | Utility farblos | Sucht Artefakte MV 0/1 und erzeugt Construct-Token; opfert sich planmäßig, kein Farbfix. |
| Otawara, Soaring City | Channel-Land | Blaue Quelle plus Channel-Bounce bei Bedarf; selten ohne echte Verwendung. |
| Takenuma, Abandoned Mire | Channel-Land | Schwarze Quelle plus potenzieller Friedhofs-Kreaturenrückgriff per Channel. |
| Sokenzan, Crucible of Defiance | Channel-Land | Rote Quelle oder Channel-Token zur Offensive/Skullclamp. |
| Polluted Delta | Fetchland | Findet typisierte Shock-/Dual-Länder, mit je nach Namen eingeschränktem Suchspektrum; 1 Lebenspunkt. |
| Scalding Tarn | Fetchland | Findet typisierte Shock-/Dual-Länder, mit je nach Namen eingeschränktem Suchspektrum; 1 Lebenspunkt. |
| Bloodstained Mire | Fetchland | Findet typisierte Shock-/Dual-Länder, mit je nach Namen eingeschränktem Suchspektrum; 1 Lebenspunkt. |
| Watery Grave | Shockland | Fetchbare Zweifarben-Länder, für Tempo gegebenenfalls zwei Lebenspunkte. |
| Steam Vents | Shockland | Fetchbare Zweifarben-Länder, für Tempo gegebenenfalls zwei Lebenspunkte. |
| Blood Crypt | Shockland | Fetchbare Zweifarben-Länder, für Tempo gegebenenfalls zwei Lebenspunkte. |
| Underground Sea | Dual-Land | Fetchbares, ungetapptes Zweifarben-Land ohne ETB-Lebensverlust. |
| Volcanic Island | Dual-Land | Fetchbares, ungetapptes Zweifarben-Land ohne ETB-Lebensverlust. |
| Badlands | Dual-Land | Fetchbares, ungetapptes Zweifarben-Land ohne ETB-Lebensverlust. |
| Underground River | Painland | Sofortiges farbiges Mana gegen Lebenspunktpreis; bietet auch farbloses Mana. |
| Shivan Reef | Painland | Sofortiges farbiges Mana gegen Lebenspunktpreis; bietet auch farbloses Mana. |
| Sulfurous Springs | Painland | Sofortiges farbiges Mana gegen Lebenspunktpreis; bietet auch farbloses Mana. |
| Mana Confluence | Rainbow/Fix | Farbfix für Mishra; bedingte Farben bei Reflecting Pool/Spire, Lebensverlust bei Brass/Confluence. |
| Island | Standardland | Basics für Fetch, Nichtbasisland-Hate und stabile einzelne Farbe. |
| Swamp | Standardland | Basics für Fetch, Nichtbasisland-Hate und stabile einzelne Farbe. |
| Mountain | Standardland | Basics für Fetch, Nichtbasisland-Hate und stabile einzelne Farbe. |

**Frisch geprüfter GitHub- und Oracle-Stand (2026-10-10):** Alle 100 Einträge aus der veröffentlichten `current.txt` in zwei aktuellen Scryfall-Collection-Abfragen gefunden, **100/100 in Commander legal**, bei **100/100 die Farbidentität innerhalb Blau/Schwarz/Rot**, **35 Länder**, **45 Artefakte** nach Scryfall-Kartentypen, **13 vereinbarte Mana-Artefakte**. Die **drei Game Changer** wurden gegen die Wizards-B3-Liste geprüft. Der Deck-Commit änderte nur `decks/mishra/current.txt`, der Audit-Commit nur `decks/mishra/analysis.md`. **Grenze:** Kein vollständiger Match-/Goldfish-Test und keine reproduzierte Manabrew-Sitzung; ein Siegquotenvorteil gegenüber Sundial ist nicht nachgewiesen. Quelle der strukturierten Kartenverifikation: [Scryfall Cards Collection API](https://scryfall.com/docs/api/cards/collection); für Bannliste, Brackets und Regelfragen sind die oben verlinkten Wizards-Primärquellen maßgeblich.

---

## Ziel und Ergebnis

Eine einzelne, deutlich farbstabilere **Upper-Bracket-3**-Version. Das Deck behält seinen bestehenden Artefakt-Value-/Token-Plan bei. Eine weitere B3-Version wird nicht gepflegt.

Die zuvor vorhandenen Konzept- und B3-Snapshots wurden auf ausdrücklichen Wunsch aus dem aktuellen Verzeichnis entfernt; die Historie bleibt über Git erhalten.

## Frühere Revision: Scrap Mastery durch Oni-Cult Anvil ersetzt (2026-10-10)

**Ein gezielter Kartenwechsel:** Scrap Mastery wurde aus der einzigen aktiven Bracket-3-Liste entfernt. **Oni-Cult Anvil (Oni-Kult-Amboss)** ist jetzt im Deck, um Mishras Opfer- und Token-Spielplan zuverlässiger zu unterstützen.

| Raus | Rein | Vorteil | Gegenargument |
|---|---|---|---|
| **Scrap Mastery** | **Oni-Cult Anvil** ({B}{R}, Artefakt) | Günstiges, kopierbares Nichtkreatur-Artefakt. Immer wenn ein oder mehrere eigene Artefakte während des eigenen Zuges das Spielfeld verlassen, erzeugt es **einmal je Zug** einen 1/1-Construct-Artefaktkreaturenspielstein. Mit Tappen und Opfern eines Artefakts fügt es jedem Gegner 1 Schaden zu und gewährt 1 Leben. | Scrap Mastery war der einzige Sorcery-Massen-Reanimationszauber im Deck und konnte nach einem Artefakt-Boardwipe viele eigene Artefakte auf einmal zurückbringen (mit symmetrischem Effekt auch für Gegner). Eine Abfolge einzelner Rückhol-Effekte ersetzt diesen Vorteil nicht vollständig. |

**Mishra-Interaktion:** Oni-Cult Anvil ist ein reguläres Mishra-Kopierziel (Nichtkreatur-Artefakt); die Warform-Kopie ist eine Artefaktkreatur und dank Eile sofort für ihre Tapp-Fähigkeit nutzbar. Mishras geplantes Warform-Opfer im Endsegment kann die Construct-Erzeugung des ursprünglichen Anvils auslösen. Die dadurch entstandenen 1/1-Artefaktkreaturen sind wiederum Futter für Skullclamp, Marionette Master und Marionette Apprentice. Als Quelle eigener Tokens und Opfer-Effekte ergänzt Anvil die Schadenspläne, ohne Mirkwood Bats zu benötigen.

**Aktuelle Struktur nach dem Tausch:** genau 100 Singleton-Karten inklusive Commander; **35 Länder**, **13 Mana-Artefakte im Ramp-Kern**, **45 Artefaktkarten** (vorher 44), unverändert die drei Game Changer **Rhystic Study, Cyclonic Rift und Demonic Tutor**. Jhoira, Weatherlight Captain; Kappa Cannoneer; Demonic Junker; Skullclamp; Lich's Relic; Esoteric Duplicator; Fabricate; Whir of Invention und alle Mana-Artefakte bleiben enthalten.

**Bewusst akzeptierte Schwäche:** Nach massenhaftem Artefakt-Exil oder Zerstörung ist die Wiederherstellung schwieriger. Einzelne Rückholwege sind weiterhin Goblin Welder, Goblin Engineer, Emry, Academy Ruins und Buried Ruin. Ob der frühere Aufbau mit Anvil die geringere Resilienz insgesamt kompensiert, wurde nicht durch Spiele getestet. Ältere Abschnitte weiter unten beschreiben jeweils historische Deckzwischenstände, auch wo Scrap Mastery noch als enthalten bezeichnet wird.

**Kartentext/Regeln:** https://mtg.wtf/card/neo/230/Oni-Cult-Anvil ; https://magic.wizards.com/en/news/card-image-gallery/kamigawa-neon-dynasty-card-image-gallery

## Vorherige Revision: Demonic Junker und Skullclamp statt Skysovereign und Servo Schematic (2026-10-10)

**Zwei Artefakt-gegen-Artefakt-Tausche** gemäß der überarbeiteten Kartenprioritäten. Die einzige aktive Bracket-3-Deckliste ist weiterhin [current.txt](current.txt); ältere Stände bleiben im Git-Verlauf.

| Raus | Rein | Grund | Gegenargument / Trade-off |
|---|---|---|---|
| **Skysovereign, Consul Flagship** | **Demonic Junker** | Junker hat Affinity for artifacts und kann beim Eintritt für **jeden Spieler** bis zu eine Zielkreatur dieses Spielers zerstören (eigene Kreatur kann ausgelassen werden). Mishras Warform des Fahrzeugs wiederholt diesen ETB-Effekt ohne normale Manakosten und benötigt keine Crew. | Skysovereign bietet wiederholbaren Angriffs-Schaden, Flugfähigkeit und kann auch gegnerische Planeswalker beschädigen. Junker trifft nur Kreaturen, nicht Planeswalker. Seine echten Manakosten sind {6}{B}, bevor Affinity sie reduziert; Mishras Kopie umgeht sie. |
| **Servo Schematic** | **Skullclamp** | Für {1} ein günstiges Artefakt; Equip {1} und +1/-1 lassen ein 1/1-Token sofort sterben und ziehen dabei zwei Karten. Nutzbare Tokens liefern Sai, Master Thopterist, Marionette Apprentice oder Sokenzan. Urza's Saga kann Skullclamp mit Kapitel III suchen. | Servo Schematic produziert selbst Servos und eignet sich als eigenständiges günstiges kopierbares Mishra-Wertziel. Skullclamp ist **kein vergleichbar gutes Warform-Kopierziel** und braucht geeignete kleine Kreaturen. In tokenarmen Händen kann es wenig tun. |

**Warum keine Mirkwood Bats?** Die Karte ist legitim und trifft mit Mishras Warforms alle Gegner, reduziert aber beim direkten Tausch gegen ein Artefakt die Artefaktdichte und konkurriert mit der bereits vorhandenen Schadensstrategie (Marionette Master/Apprentice). Nachdem sie nur optional gewünscht wurde, bleibt sie draußen. Repurposing Bay wurde als alternatives Artefakt geprüft, ist aber neben Demonic Tutor, Fabricate und Whir of Invention ein weiterer kostenpflichtiger Tutor und verlangt {2}, Tappen, Opfer sowie Sorcery-Timing; Skullclamp ergänzt eher die entfallenen Mephitic-Draught-Karten.

**Unverändert und überprüfbar:** Jhoira, Weatherlight Captain; Kappa Cannoneer; Lich's Relic; Esoteric Duplicator; Fabricate und Whir of Invention; 35 Länder; 13 Mana-Artefakte einschließlich Mind Stone, Mox Opal und Basalt Monolith; **44 Artefaktkarten insgesamt** inklusive Artefaktkreaturen und -ländern; 100 eindeutige Karten. Offizielle Game Changer weiterhin **Rhystic Study, Cyclonic Rift und Demonic Tutor (3/3)**.

**Nicht nachgewiesen:** Mehr Siege oder eine schnellere Durchschnittspartie sind ohne getestete Partien nicht belegt. Durch die Streichung von Servo Schematic hat das Deck weniger eigene, sichere 1/1-Quellen als zuvor; Skullclamp soll deshalb erst anhand realer Token-Entwicklung bewertet werden.

**Regelquellen:**
- https://gatherer.wizards.com/DFT/en-us/307/demonic-junker
- https://scryfall.com/card/dft/83/demonic-junker
- https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-october-21-2025
- https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-february-9-2026
- https://media.wizards.com/2021/downloads/MH2_Release_Notes/EN_MTGMH2_FAQ_06022021.pdf

## Vorangegangene Revision: Lich's Relic und Esoteric Duplicator (2026-10-10)

**Zwei gezielte Artefakt-gegen-Artefakt-Tausche in der einzigen aktiven Bracket-3-Liste:**

| Raus | Rein | Grund | Wichtigstes Gegenargument |
|---|---|---|---|
| **Demonic Junker** | **Lich's Relic** (*Relikt des Lichs*, Reality Fracture, 2026-10-02) | Kopierbares Ein-Mana-Equipment mit wiederholtem ETB-Effekt: beim Eintritt {2} bezahlen, um bei jedem Gegner bis zu eine Kreatur oder einen Planeswalker zu zerstören; benötigt beim Ausspielen keine Artefaktdichte. | Junker profitiert stark von Affinity und zerstört beim Eintritt bis zu eine Kreatur **je Spieler** ohne zusätzliche Zahlung. Relic braucht pro ETB-Aktivierung {2} und scheitert an Unzerstörbarkeit oder nicht zielbaren Permanents. |
| **Mephitic Draught** | **Esoteric Duplicator** | Für {2} beim Opfern einer Mishra-Warform entsteht zu Beginn des **nächsten** Endsegments eine neue Kopie mit kopierbaren Warform-Eigenschaften, aber ohne Mishras ursprünglichen verzögerten Opfer-Trigger. Mehr dauerhafte Spielfeldpräsenz, insbesondere mit starken ETB-Artefakten. | Draught zieht beim ETB und Sterben jeweils eine Karte, kostet aber jeweils einen Lebenspunkt. Duplicator kostet {2}{U} plus {2} pro erzeugter Kopie, ist langsamer und verlangt Mana, bis die Warform geopfert wurde. |

**Gewählte Cuts gegenüber den zuvor erwogenen Alternativen:** Jhoira, Weatherlight Captain und Kappa Cannoneer bleiben ausdrücklich. Kein Mirkwood Bats. **Skysovereign, Consul Flagship** bleibt als fliegende Druck-/Removal-Option, **Servo Schematic** bleibt als frühe Tokenquelle für Artefaktsynergien und einen möglichen späteren Skullclamp-Plan. Für Lich's Relic weicht stattdessen das im Removal-Zweck ähnliche Demonic Junker, für Duplicator der durch Ichor Wellspring, Cryogen Relic, Rhystic Study, Mystic Remora, Jhoira, Idol of Oblivion und andere Effekte teilweise aufgefangene Draw-Slot Mephitic Draught.

**Regel- und Timingdetails:** Mishra kann weiterhin nur ein *Nichtkreatur-Artefakt* kontrollieren und kopieren. Duplicators spätere Kopie einer geopferten Warform ist selbst eine 4/4-Artefaktkreatur und kein weiteres Mishra-Ziel; die durch Mishra verliehene Eile ist nicht Teil der kopierbaren Eigenschaften. Wird die Warform in unserem Endsegment geopfert, ist das **nächste Endsegment** normalerweise das des nächsten Spielers. Sundial of the Infinite kann den Warform-Opfer-Trigger entfernen, aber verhindert damit auch die Opferauslösung, die Duplicator verwerten würde: pro Warform eine bewusste Entscheidung. Lich's Relic benötigt das zusätzliche {2} bei jedem ETB, auch wenn eine Warform das Relikt kopiert; es ist kein kostenloser Wiederholungs-Boardwipe.

**Bewahrte Deckstruktur:** 100 Singleton-Karten inklusive Commander, **35 Länder, 13 Mana-Artefakte des bisherigen Ramp-Kerns und 44 Artefaktkarten** (inklusive Artefaktkreaturen und -ländern). Beide Artefakt-Tutoren **Fabricate und Whir of Invention**, sämtliche bisherigen Mana-Artefakte, Jhoira, Kappa Cannoneer bleiben erhalten. Nach der offiziellen Bracket-3-Game-Changer-Liste weiterhin genau **Demonic Tutor, Rhystic Study, Cyclonic Rift (3/3)**. Keine neue absichtliche frühe Zwei-Karten-Endloskombo oder Extra-Turn-Schleife.

**Offen:** Die höhere Gewinnrate gegenüber der vorigen Version ist nicht empirisch nachgewiesen. Gegen viele breite Boardwipes ohne einzelne relevante gegnerische Ziele kann Demonic Junker beziehungsweise der zusätzliche sofortige Kartennachschub durch Mephitic Draught vermisst werden. Ein nächster Slot für Skullclamp oder Repurposing Bay sollte erst mit einem begründeten Austausch geprüft werden und weder Artefaktdichte noch frühen Manazugang blind verschlechtern.

**Karten- und Regelquellen:**
- https://magic.wizards.com/en/news/feature/outlaws-of-thunder-junction-release-notes
- https://magic.wizards.com/en/news/feature/the-brothers-war-release-notes
- https://mtg.wtf/card/fra/57/Lichs-Relic
- https://www.mtgnexus.com/cards/aetherdrift/109013-demonic-junker
- https://magic.wizards.com/en/formats/commander

## Vorherige Revision: Fabricate und Whir gemeinsam (2026-10-10)

**Einziger Kartenwechsel gegenüber dem vorherigen Stand: Trash for Treasure raus, Fabricate rein.** Whir of Invention und Basalt Monolith bleiben im Deck; ebenso die vollständigen 13 Mana-Artefakte, alle 35 Länder und die bestehende Anzahl an Artefaktkarten.

- **Warum Fabricate wieder drin ist:** Für {2}{U} sucht Fabricate jedes Artefakt unabhängig vom Manawert auf die Hand. Das erleichtert vor allem den Zugriff auf Portal to Phyrexia, Coveted Jewel, Worldwalker Helm oder das passende Warform-Ziel. Whir of Invention bleibt die komplementäre Instant-Option, die ein Artefakt für {X}{U}{U}{U} dank Improvise direkt ins Spiel bringt; Improvise kann nur generische Manakosten, nicht die drei blauen Mana, reduzieren.
- **Warum Trash for Treasure weicht:** Der Drei-Mana-Zauber ist eine einmalige Opfer- und Reanimationslinie, deren Funktion teilweise durch Goblin Welder und Scrap Mastery aufgefangen wird. Emry, Academy Ruins und Buried Ruin bieten zusätzlich andere Arten der Wiederverwendung. Fabricate ist unabhängiger vom Friedhof, setzt keine Opferkarte voraus und findet früh benötigte Artefakt-Engines verlässlich.
- **Stärkstes Gegenargument:** Trash for Treasure kann in Verbindung mit Goblin Engineer ein teures Artefakt wie Portal to Phyrexia schon für {2}{R} direkt aus dem Friedhof ins Spiel bringen. Das ist schneller als Fabricate, das Portal nur auf die Hand sucht. Der neue Stand verliert bewusst genau diese zusätzliche günstige Cheat-Linie. Falls frühe Portal-Reanimation häufig spielentscheidend war, wäre dieser Slot erneut zu prüfen.
- **Erhalten:** Mind Stone, Mox Opal, Basalt Monolith, Whir of Invention, Marionette Master, Marionette Apprentice, Scrap Mastery, Blasphemous Act, alle anderen ursprünglichen Artefakte und Manaquellen. Genau **100 Singleton-Karten inklusive Mishra**, **35 Länder**, **13 Mana-Artefakte im Ramp-Kern** und weiterhin die drei offiziellen Game Changer **Demonic Tutor, Rhystic Study, Cyclonic Rift**. Fabricate ist selbst kein Game Changer, zusätzliche Artefaktdichte entsteht bei diesem Schritt nicht.
- **Grenze der Aussage:** Kartenzahl, Eingriffsumfang und die Bracket-3-Liste werden gegen den gespeicherten Stand geprüft; der angenommene Spielstärkegewinn ist nicht durch Partien oder Starthand-Simulationen bewiesen.

## Vorherige Revision: Whir of Invention zurück im Deck (2026-10-10)

**Raus: Fabricate. Rein: Whir of Invention.** Basalt Monolith bleibt dabei erhalten. Damit ist der zuvor entfernte Sofortzauber-Tutor wieder verfügbar, ohne die gewonnenen Mana-Artefakte oder die höhere Artefaktdichte aufzugeben.

- **Vorteil:** Whir of Invention kann als Instant direkt ein Artefakt mit Manawert bis X ins Spiel bringen. Mit *Improvise* können eigene Artefakte die **generischen X-Kosten** bezahlen; die erforderlichen **{U}{U}{U}** bleiben tatsächlich zu bezahlen. Whir ist besonders gut für ein situativ benötigtes günstiges bis mittelgroßes Artefakt oder eine Reaktion vor dem eigenen Zug.
- **Preis:** Fabricate konnte für nur {2}{U} **jedes** Artefakt unabhängig von seinem Manawert auf die Hand suchen, darunter auch ein teures Portal to Phyrexia. Whir muss für ein Artefakt mit Manawert neun tatsächlich X=9 erreichen; dieser Tausch schwächt deshalb den verlässlichen Zugang zu großen Artefakten. Weitere Suchwege bleiben Demonic Tutor, Goblin Engineer, Inventors' Fair und Urza's Saga – mit jeweils unterschiedlichen Einschränkungen.
- **Konstanz:** Mind Stone, sämtliche anderen zwölf Mana-Artefakte einschließlich Basalt Monolith, alle 35 Länder, Scrap Mastery, Marionette Master und die anderen Finisher bleiben unberührt. Weiterhin 100 Singleton-Karten, 13 Mana-Artefakte des Ramp-Kerns, 3 Game Changer (**Rhystic Study, Cyclonic Rift, Demonic Tutor**).
- **Nicht empirisch bewiesen:** Ob Whirs Reaktionsmöglichkeiten und direkter Spielfeldzugriff die billigere universelle Suche mit Fabricate im konkreten Metagame übertreffen, erfordert Partien. Die Wahl erhält bewusst den vom Nutzer gewünschten flexiblen Toolbox-Ansatz und verzichtet auf eine zusätzliche nichtartefaktbasierte Suchkarte.

## Vorherige Revision: Basalt-Monolith-Beschleunigung (2026-10-10)

**In diesem Zwischenstand: Whir of Invention raus, Basalt Monolith rein.** Die einzige aktive Bracket-3-Liste in `current.txt` erhielt ein zusätzliches Mana-Artefakt. Whir of Invention wurde in der oben beschriebenen neuesten Revision wieder aufgenommen; Fabricate musste dafür weichen. Alle bisherigen Länder und Mana-Artefakte bleiben vorhanden, insbesondere Mind Stone und Mox Opal. Historische Git-Commits bleiben erhalten.

- **Mana und Artefaktdichte:** 35 Länder, **13 Mana-Artefakte im günstigen/mittleren Ramp-Kern** (zuvor 12) und genau 100 Singleton-Karten inklusive Commander. Die absolute Anzahl an Artefaktkarten im Deck steigt um **eins**, da ein Nichtartefakt-Spontanzauber durch ein Artefakt ersetzt wurde. The Mightstone and Weakstone liefert darüber hinaus eingeschränktes Mana für Artefaktzauber und wird wie zuvor nicht in der 13er-Ramp-Kernzahl mitgezählt.
- **Vorteil:** Basalt Monolith kostet {3} und kann durch Tappen {C}{C}{C} produzieren. Für {3} lässt er sich enttappen, aber nicht automatisch in der Enttapp-Phase. Das Artefakt fördert frühe generische Manaentwicklung und hilft insbesondere bei größeren Artefaktzaubern. Mishras Warform-Kopie eines Monoliths kommt ungetappt ins Spiel und kann dank Eile nach dem Kampf, sofern sie nicht angegriffen hat, im zweiten Hauptsegment drei farblose Mana erzeugen.
- **Nachteil:** Whir of Invention war ein flexibler Sofortzauber-Tutor für Artefakte und legte die gefundene Karte direkt ins Spiel. Seine Kosten {X}{U}{U}{U} sind allerdings farbintensiv. Im damaligen Zwischenstand verblieben u. a. Demonic Tutor, Fabricate, Goblin Engineer, Inventors' Fair und Urza's Saga als Suchmöglichkeiten mit unterschiedlichen Einschränkungen. Die anschließende Revision ersetzt Fabricate wieder durch Whir. Basalt Monolith erzeugt **kein farbiges Mana** und kann bei langsamen Händen oder nach dem einmaligen Manaschub weniger leisten als ein dauerhaft enttappendes Mana-Artefakt.
- **Bewusst nicht gestrichen:** Scrap Mastery bleibt als einzigartige Massenrekursion nach Boardwipes, Marionette Master als direkter Schadensabschluss, Sundial of the Infinite und Skysovereign wegen ihrer Mishra-Interaktionen. Es wurden keine weiteren Slots verändert.
- **Bracket-3-Grenze:** Die drei offiziellen Game Changer bleiben **Rhystic Study, Cyclonic Rift und Demonic Tutor**; Basalt Monolith ist auf der offiziellen Liste vom Oktober 2025 einschließlich der Februar-2026-Ergänzung nicht genannt. Keine absichtlich hinzugefügte frühe Zwei-Karten-Endlos-Combo (z. B. Rings of Brighthearth wird nicht gespielt). Die reale Gewinnrate und der Einfluss von zusätzlicher Manaflut sind ungetestet.

## Vorherige Optimierung: Mystic Remora und Mox Opal (2026-10-09)

Der aktuelle Bracket-3-Stand ersetzt zwei Karten, ohne den Artefakt-Value-Plan zu verlassen:

| Entfernt | Hinzugefügt | Vorteil | Gegenargument |
|---|---|---|---|
| **Thoughtcast** | **Mystic Remora** | Für {U} früh im Multiplayer potenziell deutlich mehr Kartennachschub bei Nichtkreatur-Zaubern der Gegner; Zahlung von {4} verhindert den jeweiligen Draw | Thoughtcast zieht sofort zwei Karten und ist bei Affinity verlässlich günstig; Remora verlangt mit jeder Runde kumulative Unterhaltskosten |
| **Lithoform Engine** | **Mox Opal** | Kostenlose Artefaktkarte; bei Metalcraft ein Mana beliebiger Farbe, mit Urza's Saga suchbar | Lithoform Engine ist eine flexible Kopier-Engine für Fähigkeiten und Zauber; Mox Opal ist vor Metalcraft kein Mana-Beschleuniger |

Mox Opal **zählt selbst** zu den für Metalcraft benötigten drei Artefakten; zwei weitere eigene Artefakte genügen. Artefaktländer und günstige Mana-Artefakte helfen beim frühen Aktivieren. Die Lithoform-Engine-Funktion wird teilweise durch Strionic Resonator und Roaming Throne aufgefangen, aber deren Einsatzmöglichkeiten sind nicht deckungsgleich. Mystic Remora ist gegen Decks mit vielen Nichtkreatur-Zaubern besonders stark; bei kreaturenlastigen Gegnern ist der Tausch nicht zwingend besser.

**Kennzahlen nach dieser früheren Revision:** 100 Einzelkarten inklusive Commander; **35 Länder**, **12 Mana-Artefakte** einschließlich des bedingten Metalcraft-Mana-Artefakts Mox Opal (mit dem neueren Monolith-Tausch nun 13). Weiterhin **genau drei Game Changer:** Rhystic Study, Cyclonic Rift und Demonic Tutor. Mystic Remora und Mox Opal sind nach der offiziellen Game-Changer-Liste (Stand Oktober 2025 einschließlich Februar-2026-Ergänzungen) keine Game Changer. Die ältere B3-Fassung ist über den Git-Verlauf rekonstruierbar; es wird keine zweite aktive B3-Datei angelegt.

Eine höhere tatsächliche Gewinnrate ist **nicht gemessen**. Ohne Spieltests sind höhere Ramp-Geschwindigkeit und Kartenzufuhr plausible Vorteile, aber keine Garantie.

## Vorangegangene Game-Changer-Optimierung (2026-10-09)

**Änderungen an der einzigen gepflegten Bracket-3-Liste:**

| Raus | Rein | Begründung und Nachteil |
|---|---|---|
| Ancient Tomb | Marsh Flats | Die Fetchland-Manaquelle findet früh einen passenden Sumpf-Dual (u. a. Underground Sea, Watery Grave, Badlands, Blood Crypt) und ermöglicht den GC-Slot für Demonic Tutor. Dafür entfällt Ancient Tombs Beschleunigung mit zwei farblosen Mana; die Land-Nutzung kostet nun einmalig 1 Lebenspunkt zum Suchen statt potenziell wiederholt 2 Schaden beim Tappen. |
| Baleful Strix | Demonic Tutor | Die universelle Suche für {1}{B} findet je nach Spielsituation ein bestes Kopierziel (z. B. Portal to Phyrexia), Schutz, Interaction oder Finisher. Dafür entfallen Strix' sofortige Karte und ein früher fliegender Deathtouch-Blocker. Die Suche macht die Spielzüge auch weniger abwechslungsreich und verlangt mehr Entscheidungen. |
| Aether Spellbomb | Marionette Apprentice | Die günstige Kreatur mit Fabricate 1 schafft selbst einen Servo-Spielstein und lässt bei jedem geopferten Warform alle Gegner je 1 Leben verlieren. Sie ergänzt Marionette Master als früher Schadensmotor. Dafür entfällt ein flexibles, kopierbares Artefakt mit Bounce-/Zieh-Option. |

**Game Changer nach diesem früheren Schritt:** Rhystic Study, Cyclonic Rift, Demonic Tutor (**3/3**). Ancient Tomb und The One Ring sind nicht mehr in B3. Mystic Remora, Bolas's Citadel, Jeska's Will, Necropotence, Mana Vault und Mishra's Workshop waren damals weitere Überlegungen; Mystic Remora wurde erst mit der oben dokumentierten neuesten Revision aufgenommen. Besonders **Bolas's Citadel** hat als kopierbares Artefakt die höchste Obergrenze, verlangt aber viel Mana und Lebenspunkte, und ein Top-of-Library-/Storm-Paket würde den derzeitigen Bracket-3-Value-Plan deutlich verändern.

**Warum dieser Tausch?** Dass diese Wahl in realen Vierer-Partien die höchste Gewinnrate ergibt, ist ohne Spieltests und Metagame-Daten nicht belegt.

**Bei jenem früheren Schritt unverändert:** 35 Länder, 11 Mana-Artefakte, genau 100 Singleton-Karten einschließlich Commander, Rhystic Study und Cyclonic Rift. Das neuere Mox-Opal-Update erhöht die aktuelle Zahl der Mana-Artefakte auf 12. Keine absichtliche frühe Zwei-Karten-Endlos-Kombination und kein Extra-Turn-Loop im B3-Plan.

## Vorheriger Game-Changer-Tausch vom 2026-10-09

**Raus: The One Ring. Rein: Rhystic Study.** Genau ein Kartenslot wird getauscht, die übrige Deckstruktur bleibt unverändert.

- **Grund:** Rhystic Study kann insbesondere in Multiplayer-Partien wiederholt Karten nachziehen, ohne durch Bürdemarken wachsenden Lebenspunktverlust zu erzeugen. Das ist eine bewusste Abwägung, keine garantierte Verbesserung jeder Starthand und jeder Partie.
- **Nachteil:** Die Verzauberung kann von Mishra nicht zu einer Warform kopiert werden; Gegner können zusätzlich {1} bezahlen und damit den Kartennachschub verhindern. Der einmalige Schutz von The One Ring beim Wirken entfällt ebenfalls.
- **Bracket:** Rhystic Study ist selbst ein Game Changer und ersetzt genau den Game-Changer-Slot von The One Ring. Damals waren Ancient Tomb und Cyclonic Rift die anderen beiden Game Changer. Nach der oben beschriebenen Folgeänderung ersetzt Demonic Tutor den Ancient-Tomb-Slot; es bleiben drei.
- **In diesem damaligen Einzelschritt** keine weiteren Änderungen an Ramp, Ländern oder sonstigen B3-Karten. Der anschließende Optimierungsschritt ist oben dokumentiert.

## Vorherige Mana-Optimierung: drei gezielte Verbesserungen

| Raus | Rein | Grund und Trade-off |
|---|---|---|
| **Glimmervoid** | **City of Brass** | Sofort jede benötigte Farbe, ohne Artefakt auf dem Spielfeld halten zu müssen. Beim Tappen 1 Lebenspunkt Schaden. |
| **Exotic Orchard** | **Misty Rainforest** | In 1v1 unabhängig von den gegnerischen Farben; sucht hier vor allem passende Länder mit Insel-Typ (u.a. Underground Sea, Volcanic Island, Watery Grave, Steam Vents, Xander's Lounge). Kostet 1 Leben beim Aktivieren. |
| **Treasure Vault** | **Flooded Strand** | Tauscht eine farblose Artefakt-Land-Manaquelle gegen zuverlässigen Zugriff auf Insel-Duals und damit U/B/R je nach Ziel. Verliert die späte X-Treasure-Aktivierung und einen Artefaktland-Synergieslot. |

### Bewusst **nicht** geändert

- **Buried Ruin** bleibt: wichtiges Artefakt direkt aus dem Friedhof auf die Hand zurückholen; als redundante Wiederherstellung wertvoll.
- **Academy Ruins**, **Inventors' Fair**, **Urza's Saga** bleiben als zentrale Artefakt-Nutzländer.
- **Seat of the Synod**, **Vault of Whispers**, **Great Furnace**, **Darksteel Citadel** bleiben wegen direkter Artefakt-Synergie.
- **Ancient Tomb** wurde später durch Marsh Flats ersetzt, um farbige Quellen zu stärken und einen Game-Changer-Slot für Demonic Tutor zu öffnen; der frühere Tempo-Vorteil entfällt.
- Alle **11 vorhandenen Mana-Artefakte** bleiben unverändert, insbesondere Sol Ring, die drei Signets und drei Talismane.

### Frühere Mana-Struktur vor dem Mox-Opal-Tausch

- **35 Länder**
- **11 Mana-Artefakte** (Sol Ring; Arcane Signet; Fellwar Stone; drei Signets; drei Talismane; Mind Stone; Liquimetal Torque)
- **5 rein farblos produzierende Länder**, statt der ursprünglich 7
- Misty Rainforest und Flooded Strand schufen flexible Farbzugänge; das später hinzugefügte Marsh Flats erweitert diese und machen die bereits vorhandenen Original-Duals, Schockländer und das Triom konsistenter nutzbar.

**Warum nicht 36 Länder?** Ein weiteres Land würde angesichts des Decks mit 11 Mana-Artefakten nur einen kleinen statistischen Stabilitätsgewinn liefern, aber einen funktionierenden Artefakt-, Value- oder Finisher-Slot kosten. Ohne Daten aus realen Starthänden und Spielen ist ein viertes Swap nicht eindeutig besser. **35 bleibt die begründete Standardannahme**, keine empirisch bewiesene optimale Quote.

**Wichtige Einschränkung:** Fetchländer sind keine unmittelbar tappbaren farbigen Länder; sie kosten Aktivierung/Leben und benötigen noch passende Ziele in der Bibliothek. Xander's Lounge kommt getappt. Glimmervoid ist in artefaktreichen Spielen gut, kann aber beim frühen Land-Drop ausfallen. City of Brass schadet beim Tappen. Die Änderungen verbessern deshalb primär die Zuverlässigkeit der Farbwahl und reduzieren die Zahl riskanter Anfangsländer, nicht die absolute Produktion von Mana pro Karte.

## Historischer Spielplan (ältere B3-Fassung, nicht verbindlich)

1. Starthand: drei Länder oder zwei Länder mit mehreren billigen Mana-Artefakten sind meist ein guter Ausgangspunkt; nötige U/B/R-Verfügbarkeit prüfen.
2. Fetchländer früh für die fehlende Farbe verwenden. Eine sofort ungetappte Manaquelle ist oft wichtiger als maximales späteres Value.
3. Mana-Artefakte ausspielen, dann gute Nichtkreatur-Artefakte und Mishra. Mox Opal liefert erst Mana, wenn einschließlich Mox Opal drei eigene Artefakte im Spiel sind. Basalt Monolith liefert drei farblose Mana auf einmal, enttappt aber nicht von selbst; er ersetzt kein erforderliches blaues, schwarzes oder rotes Mana für Mishra.
4. Ichor Wellspring, Cryogen Relic und Idol of Oblivion liefern wiederholbaren Wert, während Esoteric Duplicator aus geopferten Warforms nach {2}-Zahlung neue dauerhafte Kopien schaffen kann. Rhystic Study und Mystic Remora sind separate Kartenengines, als Verzauberungen aber keine regulären Mishra-Kopierziele; bei Remora die steigenden Unterhaltskosten beachten.
5. Tithing Blade, Demonic Junker, Lich's Relic, Spine of Ish Sah und Portal to Phyrexia sind Warform-Kontrolle. Demonic Junker kann bei jedem Spieler bis zu eine Kreatur zerstören, Lich's Relic benötigt jeweils zusätzliche {2} für den ETB-Effekt. Skullclamp sorgt unabhängig von Mishra bei kleinen Kreaturenspielsteinen für Karten.
6. Mit Worldwalker Helm können zusätzliche dauerhafte Kopien von Mishras Warform entstehen; die vom Helm aktivierte Fähigkeit erzeugten Kopien besitzen **nicht** Mishras verzögerten Opfer-Trigger.
7. Sundial of the Infinite kann eine Warform retten, **wenn** der passende End-Step-Opfer-Trigger bereits auf dem Stack liegt. Dabei wird sie nicht geopfert und löst Esoteric Duplicator nicht aus; stattdessen je nach Ziel den Duplicator für eine spätere Kopie nutzen.
8. Marionette Apprentice lässt beim Sterben jeder eigenen Warform alle Gegner 1 Leben verlieren; Marionette Master (normalerweise Fabricate mit drei +1/+1-Marken) richtet mit Artefakt-Opfern erheblichen Einzelziel-Lebensverlust an. Oni-Cult Anvil erzeugt günstige Construct-Spielsteine und kann eigene Artefakte für 1 Schaden an jedem Gegner opfern. Cyberdrive Awakener, Brudiclad, Kappa Cannoneer und Simulacrum Synthesizer sind weitere Abschlüsse.

## Historische Bracket-Prüfung (ältere B3-Fassung, nicht verbindlich)

Die offiziellen Brackets sehen in **Bracket 3 (Upgraded)** bis zu drei Game Changer vor; zusätzlich sollen frühe Zwei-Karten-Endlos-Combos, regelmäßige Extra-Turn-Ketten und Mass Land Denial vermieden werden.

**Game Changer in der aktuellen Liste:** Demonic Tutor, Rhystic Study, Cyclonic Rift. Die Fetchländer und City of Brass sind keine Game Changer.

- 100 Karten einschließlich Mishra, Singleton
- drei Game Changer; keine offensichtliche Commander-Bannkarte
- keine Gonti's-Aether-Heart-Extra-Turn-Combo und keine entsprechende Tutoren-/Fast-Mana-Dichte

Es wurden die veränderten Länder, Deckanzahl und relevante Bann-/Bracket-Vorgaben geprüft. Ein vollständiges Re-Scannen jedes Oracle-Texts, aller theoretischen Kartenkombinationen und reale Gewinnraten wurden nicht durchgeführt. Der Begriff „optimiert“ beschreibt eine begründete Entscheidung über den konkreten Mana-Engpass, nicht einen mathematischen Beweis absoluter Maximalleistung.

## Offizielle Referenzen

- https://magic.wizards.com/en/formats/commander
- https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-october-21-2025
- https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-february-9-2026
- https://magic.wizards.com/en/banned-restricted-list

## Commander-Update 2026-12-14 (Clash)

- Mox Opal → Moonsnare Prototype: Kopierbares Nichtkreaturartefakt, nutzt Artefakt-Token.
- Mishra's Workshop → Drossforge Bridge: Artefaktland für Synergie und Fixing, bewusst langsamer.

100 Karten, Singleton und Game-Changer-Kartengrenzen nach datierter Regelbasis geprüft; die alte Liste bleibt byteidentisch erhalten. Scryfall hat alle neuen Karten am 14.12.2026 als Commander-legal gemeldet, einschließlich Griselbrand und Sylvan Primordial. Vollständige Oracle-/Kombinationsprüfung und Spielabnahme getrennt dokumentieren; kein behaupteter Winrate-Nachweis.

## Aktueller Clash-Review-Nachtrag (15.12.2026)

Sensei's Divining Top + Mystic Forge + Etherium Sculptor/Enthusiastic Mechanaut: Draw-Schleife; Mishra + Strionic Resonator + Ashnod's Altar: separate Trigger-Schleife. Wiederholte Landverweigerung ist kein Clash-Ziel.

Fachreview e20b04fe50fa40a5baca3dc5 / PR #337, HEAD fbc911aa. Frühere Versionsabschnitte dokumentieren historische Listen. Keine neue Kartenänderung oder empirische Tempoabnahme in diesem Nachtrag.
