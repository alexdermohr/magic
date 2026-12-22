# Winota, Joiner of Forces – Boros-Aggro (V4)

## V4 – Bessere Treffer für Winota (22. Dezember 2026)

Aktive Liste: [current.txt](current.txt) · Vorgänger: [Clash-Fassung](versions/2026-12-14-clash-v1.txt) · [V4](versions/2026-12-22-b3-v4.txt).

Alex hat die Auswahl freigegeben („überlege, was optimal ist und setze es um“).

| Raus | Rein | Grund |
| --- | --- | --- |
| Greymond, Avacyn's Stalwart | **Adeline, Resplendent Cathar** | Greymonds +2/+2 braucht vier Menschen. Adeline kostet drei statt vier und bringt bei jedem Angriff einen Token pro Gegner. Die Token sind Menschen und lösen Winota nicht aus. |
| Idol of Oblivion | **Cloud, Midgar Mercenary** | Mensch, also ein Treffer für Winota. Sucht Skullclamp, Lightning Greaves oder Rabbit Battery. Das Idol zieht nur in Zügen mit eigenem Token. |
| Thalia's Lieutenant | **Zealous Conscripts** | Das Lieutenant ist ein schwacher Treffer. Conscripts übernimmt bis zum Zugende eine beliebige bleibende Karte; über Winota geschieht das vor dem Blocken. |
| Dolmen Gate | **Reconnaissance** | Ein Mana statt zwei. Geblockte Angreifer verlassen den Kampf, nachdem Winota ausgelöst hat. Nach dem Schaden enttappt es die übrigen im Endkampfsegment. |
| Shinka, the Bloodsoaked Keep | **Plains** (4 statt 3) | Mehr Weiß für die Einser und mit Fetchländern suchbar. |

### Zahlen

22 statt 21 Menschen in der Bibliothek: Trefferchance pro Auslöser 78,8 % statt 77,1 % (sechs von 99 Karten).

Goldfish-Simulation, je 40.000 Spiele über sechs Züge, ohne Gegner:

| | Clash-Fassung | V4 |
| --- | ---: | ---: |
| Winota-Auslöser bis Zug 6 | 8,4 | 8,6 |
| Starke Treffer bis Zug 6 | 2,6 | **3,3** |
| Spiele mit mindestens einem starken Treffer | 81 % | **85 %** |

Als stark zählen Angrath's Marauders, Blade Historian, Myrel, Captain of the Watch, Palace Jailer, Anim Pakal, Adeline und Zealous Conscripts. Die Einstufung ist eine Einschätzung. Das Modell prüft keine Farben, keine Blocker und kein Removal, und es bewertet weder den Kartenzug des Idols noch Reconnaissance oder den Plains-Tausch.

### Geprüft und verworfen

- **Raise the Alarm raus:** kostet in der Simulation rund 0,3 Auslöser pro Spiel. Es bleibt.
- **Jeska's Will als dritter Game Changer:** in der Simulation kein Gewinn, egal ob für Deep Gnome Terramancer oder Idol of Oblivion. Der Platz bleibt frei.
- **Loran of the Third Path raus:** wäre für Cloud möglich gewesen, ist aber eine der wenigen Antworten auf Artefakte und Verzauberungen.

### Preis und Grenzen

- Zealous Conscripts kostet fünf Mana und ist früh auf der Hand schwach.
- Reconnaissance wird pro Kreatur einzeln aktiviert; Dolmen Gate wirkte von allein. Laut Quelltext der App gibt es im Endkampfsegment ein Prioritätsfenster, solange Angreifer im Kampf sind. In einer Partie getestet ist das nicht.
- Delney verdoppelt Winotas Auslöser nicht, weil Winota Stärke 4 hat.
- 100 Karten, 35 Länder und Adanto. Zwei Game Changer (Drannith Magistrate, Teferi's Protection), kein Permanent Fast Mana, keine namentlich gebannte Karte laut Repo-Policy vom 14.12.2026.
- Kartentexte und Farben stammen aus den Forge-Kartendaten. Scryfall und Commander Spellbook waren nicht erreichbar; Testpartien gibt es nicht.

## Commander-Update 2026-12-14 (Clash)

- Ancient Tomb → Rugged Prairie: Farbiges Mana für Winota/frühe Kreaturen.

100 Karten, Singleton und Game-Changer-Kartengrenzen nach datierter Regelbasis geprüft; die alte Liste bleibt byteidentisch erhalten. Scryfall hat alle neuen Karten am 14.12.2026 als Commander-legal gemeldet, einschließlich Griselbrand und Sylvan Primordial. Vollständige Oracle-/Kombinationsprüfung und Spielabnahme getrennt dokumentieren; kein behaupteter Winrate-Nachweis.
