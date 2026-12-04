# Kibo – Der Bananenkrieg (Upper B3 v2)
Stand 2026-12-04. 100 Karten, 36 Länder, 63 Nichtlandkarten + Kibo. Ziel: interaktive Viererpartien, nicht frühestmöglicher Combo-Kill.

## Architektur
Hybrid aus Affen/Changelings, Artefaktökonomie, Markenvermehrung und Kampfschaden. Schwache oder zu teure Affen (Kird Ape, Grunn) weichen funktionalen Kreaturen; Maskwood Nexus erweitert die Stammesdichte. Roaming Throne wählt Monkey: verdoppelt Kibos Marken- und Angriffstrigger, nicht seine aktivierte Fähigkeit. Kibo, Sting und Muse erlauben Aktivierungen auf gegnerischen Zügen, aber Bananen vor gegnerischen Hauptphasen können Ramp für einen Combo-Spieler bedeuten. Nach Möglichkeit erst im End Step oder nach dem Angriff aktivieren. Illusionist's Bracers kopiert die Nicht-Mana-Fähigkeit. Pro Aktivierung 1 eigene, 3 gegnerische Bananen; bei deren Verbrauch +3/+3 pro eigenem Affen. Bei drei Affen +9 Gesamtstärke, bei Throne +18; mit Branching Evolution +36. Gleichzeitige Verluste triggern einzeln. Opfer statt Exil; Masked Vandal bleibt als Enchantment-Interaktion und Changeling trotzdem sinnvoll. Gegnerisches Artefakt zählt unabhängig vom Besitzer. Kibos Fähigkeit muss das Verlustereignis sehen; bei gleichzeitigem Verlassen des Spielfelds gelten die Regeln für Leaves-the-Battlefield-Trigger (Last Known Information). Marken erhalten bei Auflösung nur dann kontrollierte Affen/Monkeys. Beim Angriff opfert der verteidigende Spieler ein Artefakt, wenn möglich.

Descent into Avernus liefert gegnerische Treasures, Curse of Opulence Gold; Genesis Chamber gibt allen Spielern Myr (auch Blocker). Viridian Revel zieht optional pro gegnerischem Artefaktverlust. Gorilla Shaman kann für 1 Mana einen nichtkreatürlichen Token mit MV 0 zerstören; Vandalblast overload trifft nur gegnerische Artefakte. Meltdown X=0 vernichtet auch eigene Bananen und andere 0-MV-Artefakte, Bane of Progress eigene Engines: nur bei asymmetrischem Nettogewinn. Liquimetal Torque nur Nichtländer, Coating auch Länder: ausschließlich Nichtländer als bewusstes Spielprinzip, keine Landzerstörungs-Locks. Kein Lattice, Karn-Lock oder absichtlicher Mass Land Denial.

## Sieg und Wiederaufbau
Trample durch Garruk's Uprising, Kodama (modifizierte Kreaturen), Kessig Wolf Run; Champion of Lambholt macht Blocks schwieriger. Stampede und Unnatural Growth sind finite Kampfschaden-Finisher. Kibo mit 19 Marken erreicht 21 Commander-Schaden; Wolf Run ergänzt fehlende Stärke. Greater Good schützt Kartenwert gegen Removal, Inspiring Call schützt nur Kreaturen mit +1/+1-Marken gegen Zerstörung, Heroic Intervention nicht gegen Exil/Opfer. Ozolith konserviert Marken, sofern er selbst liegen bleibt. Survival sucht situative Antworten und Stammeskörper. The Great Henge belohnt neue Nichttoken-Kreaturen mit Marken und Karten; nach einem Boardwipe ist der Wiederaufbau ohne den Ring schwieriger. Deflecting Swat schützt nicht gegen ungezielte Wipes.

## Alternativen
Reines Tribal hat zu viele schwache Körper; reine Artefaktökonomie schenkt ohne Kibo zu viel Mana und macht weniger Druck; reines Counters-Goodstuff verliert Eigenart. Primal Vigor bufft auch Gegner, Doubling Season ist teurer als Branching Evolution. Bootleggers' Stash erzeugt keine gegnerischen Artefakte; Fangren Marauder/Lifegain und Magnetic Mine sind weniger effizient als Viridian Revel, direkte Schadenslinie via Descent. Grunn teuer, Kird Ape schwach; Patriar's Seal/Magewright's Stone weniger effektiv als Sting/Elixir/Muse. Kein geplantes Infinite, keine Extra-Turn-Kette. Spellbook-Kibo-Kombos mit KCI/Voltaic Construct oder Battered Golem/Staff bewusst ausgelassen. Spielstärke nicht empirisch bewiesen.

## Quellen
- https://magic.wizards.com/en/formats/commander
- https://edhrec.com/commanders/kibo-uktabi-prince
- https://edhrec.com/articles/building-ape-typal-commander-with-kibo-uktabi-prince
- https://commanderspellbook.com/card/2625/
- https://api.scryfall.com/ (Collection, Game Changer Search, live)

## Automatische Prüfungen (v1, historisch)
Scryfall: alle 90 unterschiedlichen Namen exakt aufgelöst, Commander-legal, Farbidentität RG. Game Changer: Seedborn Muse, Survival of the Fittest, The One Ring. Stammeskörper (Oracle-Typ/Changeling, ohne Kibo/Nexus): 16.
Monte Carlo 50000 Starthände, Seed 20261204, ohne Mulligan/Draw: 2-4 lands=73.75%, 2-4 lands and early ramp=35.90%, 2+ tribal bodies=31.65%. Keine Aussage über Gewinnrate.
Forge-/Manabrew-Live-Abnahme und gezielte Banana-Trigger-Tests noch offen; keine Produktionsbehauptung.

## Isolierter Forge-Pilot v1 2026-12-04
Grabowski-Task b7b74c249f864a25865af1f3, Lifecycle-Receipt bb8d1c7961cd5fa57d746b784b8626f25a29f33784f05ff5aed690e8f53c83ad. Seed 205001, vier Spieler, Forge-Kibo/Anowon/Master und ManaBot-Helga. Natürlicher Abschluss game:over, Sieger player-1 (Anowon), Kibo verlor; globaler Turn 31, Dauer 66.072s. Kibo einmal gewirkt. Resultat-SHA256 2817334432eb1dfe6c864091f17039af6dcd2faa96d3768f7e2bcae17c8489b4. Keine Aussage zur relativen Spielstärke aus einem Lauf. Der Pilot nutzt einen vorhandenen isolierten Engine-Build, nicht die aktive Commonserver-Version. Gezielte Banana-Aktivierungs-, Mehrfachtrigger- und Changeling-Regressionstests sowie physische iPad- und produktive Abnahme bleiben offen.

## Weitere Kandidatenentscheidungen
- Kird Ape, Grunn: geringe utility pro Slot bzw. hohe Kurve. Simian Simulacrum und weitere Nicht-Affen nur bei besserer Nexus-unabhängiger Leistung. Adaptive Automaton ist eine mögliche flexible Typ-Alternative; Bloodline Pretender und Realmwalker haben besseren Einzelwert.
- Doubling Season, Innkeeper's Talent: starke Alternativen; Branching Evolution verdoppelt Marken bereits für drei Mana, ohne teure Level oder irrelevante Token-Verdopplung. Champion of Lambholt benötigt keine Trample-Quelle für viele Angriffe.
- Akroma's Memorial: sieben Mana, keine Kreaturen; Stampede ist deutlich früher ein situativer Finisher. Haste-Schutz (Swiftfoot Boots/Lightning Greaves) ist eine sinnvolle Pilot-Alternative zu Agitator Ant, aber kein Wechsel auf Basis einer einzelnen Niederlage.
- Hull Breach, Shattering Spree, Artifact Mutation: gute situative Alternativen; vorhandenes Paket bevorzugt wiederholbare Typ-Kreaturen, flexible Instant-Antworten und Token-Sweeps. Artifact Mutation erzeugt eigene, nicht gegnerische Saprolinge; Nexus kann diese als Stamm nutzen.
- Crime Novelist verstärkt eigene Artefaktopfer, nicht gegnerische Verluste. Bootleggers' Stash erzeugt nur eigene Treasures. Fangren Marauder gewinnt Leben auch bei eigenen Artefaktverlusten, liefert jedoch weniger Karten/Druck als Viridian Revel. Magnetic Mine trifft Artefaktcontroller und kann auch uns schaden. Descent erzeugt gegnerische Ressourcen und globalen Druck, muss gegen schnellere Decks dosiert werden.
- Magewright's Stone, Patriar's Seal und Instill Energy: zusätzliche finite Aktivierungen; im ersten Entwurf ist deren Redundanz durch Sting, Quest, Elixir, Bracers und Muse begrenzt. Instill Energy ist kein Schutz vor Removal.

## v2 – Markenökonomie statt One Ring (2026-12-04)
- The One Ring -> The Great Henge: Kostenreduktion durch hohe Kreaturenstärke (mindestens GG), Nichttoken-Kreaturen erhalten beim Eintritt eine Marke und ziehen eine Karte. Mit Branching Evolution mehr Marken, mit Seedborn Muse zusätzliche Mana-Aktivierungen. Kein Game Changer. Henge gibt keine pauschale Schutzrunde und ist ohne Kreaturen schwerer zu wirken.
- Bonders' Enclave -> Gaea's Cradle: wächst mit der Zahl eigener Kreaturen, nicht deren Stärke; untappt durch Muse, ermöglicht große Kessig-Wolf-Run-Aktivierungen. Cradle produziert ohne Kreaturen kein Mana, ist kein Forest und wird nicht von Fetchlands gefunden. Gegen Wipes riskanter; Anzahl der Länder und Stammeskörper unverändert. Kein weiterer Tausch.
- Aktuelle Scryfall-Prüfung: 100 Karten, 90 verschiedene Namen, 36 Länder, Singleton außer Basics, RG, Commander-legal. Genau drei Game Changer: Gaea's Cradle, Seedborn Muse, Survival of the Fittest. v1-Starthandstatistik bleibt für die untersuchten Kategorien gleich; sie misst nicht farbige Mana-Verfügbarkeit oder Cradle als situative Manaquelle. v1-Pilot ist kein v2-Spieltest.
