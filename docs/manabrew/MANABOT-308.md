# ManaBot #308 – temporäre Artefaktumwandlung (12.12.2026)

Die folgende Messreihe gilt für den isolierten Kandidaten vor der P2-Korrektur auf PR #314. Sie belegt keine produktive Abnahme. Bahn 1 besitzt die alleinige Integrations-/Auslieferungsverantwortung; #308 bleibt offen.

## Beleg und Änderung

Basis: `154cde32cc7667dc8706cbd490a1187c206992e0`. Historische reale Zustände: Tasks `c94a85a1234942caaaf75a8c`, `2153286da38f42f0b6ae358c`. Der bestehende Bot behandelte die reine Typänderung wie einen eigenen Buff und wählte in zwei real angebotenen Zielprompts den eigenen Ape Token. Der zweite historische Verlauf zerstörte den eigenen 9/9-Affen später durch Bane of Progress.

Die schmale Policy erkennt den beobachteten Tap-Kosten-Text und die zwei vollständigen Artifact-Destroy-ETB-Textformen. Handkarten allein rechtfertigen im leeren eigenen Hauptphasen-Stack keine vorgezogene Umwandlung. Bereits bezahlte eigene permanente Kreaturenzauber auf dem Stack brauchen keine zweite Manaprüfung. Die verfügbare Manaquelle verursacht nur einen heuristischen Opportunitätsabzug. Die vorhandenen Kartenwert-/Boardheuristiken vergleichen die neue Option mit bereits vorhandenen Artefaktzielen. Im Zielprompt entscheidet nur die tatsächliche Kandidatenliste; die spätere ETB-Legalität bleibt Forge vorbehalten. Die Moduswahl nutzt bei Gearbane nur die Zerstörungsoption. Deshalb zählen eigene bleibende Karten weder als lohnendes Umwandlungsziel noch als vorhandene Opferalternative. Unabhängige Artefaktsynergien behalten ihre bisherige Behandlung. Unbekannte Textformen bleiben beim bisherigen Verhalten; keine allgemeine Regel- oder Synergieerkennung.

### Korrektur der Modusbewertung auf PR #314

Gearbane wählt im vorhandenen Moduspfad die Zerstörung. Die Bewertung rechnet daher keinen Bonus für das Opfern eigener Karten an. Bei alleinigen eigenen Zielen verwirft der Bot die optionale Umwandlung. Ein vorhandenes eigenes Artefakt erhöht die Schwelle für gegnerische Ziele nicht mehr.

Mit dieser Korrektur bestanden 87 von 87 Rust-Tests einschließlich der Gegenprobe mit einem eigenen entbehrlichen Ziel. Die acht aufgezeichneten Entscheidungen blieben bytegleich. Die beiden Zielangebote 709 und 849 führten weiterhin zu Docent of Perfection und Surrak and Goreclaw. Das Replay belegt die Entscheidungen im vorliegenden Angebot. Die spätere Auflösung in einer neuen Partie bleibt offen.

- Rust-Aufgabe `af66568f5dc149a3ae4ca149`
- WASM `8f05bae505245a8ea441599ab3c04ebe5ad875c321e4927751360ee062342cf6` bei unverändertem Glue
- Die Aufgabe `3a66cd44ebb44d2e97373363` zeichnete das Ergebnis auf. Ihr JSON-Leser brach an zwei Initialisierungsmeldungen ab. Aufgabe `fe5ff5faec6649739e83891c` prüfte die vorhandenen Bytes, alle acht IDs und alle Ergebnisse. Bericht `50615b5f1a4a18ab380c063e9eb058c4e5d8dc367ee4bc1ea16a6215390d3be3`.

### Frühere Messreihe auf d58f21dd

| Prompt | Baseline | Kandidat |
|---|---|---|
| 700 | Bloodstained Mire | gleich |
| 701 | Uktabi Orangutan | gleich |
| 708 | Liquimetal aktivieren | gleich |
| 709 | eigener Ape Token | Docent of Perfection (angeboten: engine-card-91) |
| 843 | Forest | gleich |
| 844 | Gearbane Orangutan | gleich |
| 848 | Liquimetal aktivieren | gleich |
| 849 | eigener Ape Token | Surrak and Goreclaw (angeboten: engine-card-320) |

87/87 Rust-Tests, darunter drei neue gezielte Gegenproben; Task `f79fd99ac4d84d3bb3cad40f`, Receipt `8f6aaf3a9c06f0c3c59329415ace99e03bf861b51ba5dc2d0df9ba2945bfd15a`. 8/8 Realprompt-Replays auf Baseline und Kandidat: Task `510ba4e509aa4cf3a55127e3`, Receipt `73b665f867d24b1174bc18945adca2a1290cf7071d930326acdf54f10f46f3b4`. Der frühere Replay-Task `b063331999f94e18b410c49d` baute erfolgreich, scheiterte am Node-Argumentindex; korrigierter Replay ohne Neubau.

| Identität | SHA-256 |
|---|---|
| simple_ai.rs | 9f3557fef1af32e97840037c39cce3ac19abf0d0ed6fa75cef3e121459e4c0dd |
| Baseline-WASM | 2d6b30ced74004e1674945313cde7880b5dae7177e9ae1033a2fa0e9d0035b24 |
| Kandidat-WASM | ba8ec481c0e64faa2ab778246cb8adda83ac9452e8a0c6d3222604e735335ee0 |
| Glue (beide) | e7324f8c349c7724f230852f9889590f8df49570d22baf465893930af9be804e |
| eingefrorene Realprompts | 4adc0595f818f0ec35fb5431249d332e4207519aefee56d8fb3afaf080262ee4 |
| Ergebnis | 996c497d1f4899de5b1f650c26fed72c33d595b044e223e4bb3425ba70a7d0e7 |
| Qualifikationsbericht | 762e00c0b3cdfed743a805748ea497c00c6e9c2c75be46eb1a33dca3f57e62c2 |

Lokaler Kandidat: `~/.local/state/manabrew-benchmarks/liquimetal-308-candidate.xq4rbsa9/wasm`; Bericht `qualification-fixed.json` im Elternverzeichnis. Rohzustände bleiben lokal. Keine neue Forge-Regelengine, kein Forge-Build. Die bisherigen 64 Alt-WASM-, zehn Heist-, neun Zahlungs-, 14 Timing-, zwölf Grift-Nachweise und tatsächlichen Forge-Auflösungen bleiben historische, revisionsgebundene Belege; sie sind nicht pauschal neue WASM-Testergebnisse. Vor produktiver Schließung ist die tatsächliche ausgelieferte Version mit diesen Entscheidungsfällen zu binden. Die zwei Gegenentscheidungen sind kein nachgespielter alternativer Forge-Auflösungsverlauf. Unbekannte Synergieformen und die langfristige Spielstärke sind nicht abgenommen.

## Gepaartes Vergleichsdesign (keine Siegquotenbehauptung)

Die bereits versionierten Kibo-Listen werden unverändert verwendet: v2 `66fe090b08d5258f25c5c856e89d592c14484de92f4336cbd23d6986105ecf15`, v3 `3c8771aa050e94630fe0275b107188d723c61fc5a8cd606954c9e577791ebfc6`. Bestehender Harness `apps/manabrew/scripts/engine-bench/manabot-game.mjs`, qualifiziertes unverändertes Forge-WebImage, exakte Hashes auch für Glue/Harness/Decks. Vier Seeds 205001–205004; rotiere Kibo durch alle vier Plätze, gleiche Sitzordnung je Seed-Paar. Anowon/Helga/Master unverändert. Faktor Deck v2/v3 und Kibo-Bot ManaBot/Forge separat, einen festen externen Vergleichssitz für den Forge-Kibo-Arm beibehalten, damit der Harness mindestens einen externen Bot hat; für jedes Paar identische übrige Bots. Beide Bot-Arme mit gleichem Zeitlimit. Erst Kartenauflösung und Pilot prüfen, dann weitere Paare. Nur echte game:over-Ergebnisse zählen als natürliche Abschlüsse; Enginefehler, andere Abbrüche und Zeitlimit-Zensierung getrennt ausweisen, keine künstliche Niederlage oder ungültige Paarung. Keine LLM-Aufrufe.

## Statische Profile – Untersuchung, kein Hybridauftrag

Ein optionales, versioniertes Deckstrategieprofil kann offline aus sichtbarer Deckliste/Oracle-Texten vorbereitet werden: wenige gewichtete strategische Ziele (z.B. Kibo: gegnerischer Artefaktverlust, eigene Marken-/Ziehengine schützen, gegnerisches Ramp-Geschenk dosieren, Kampfschaden), keine eigene Regelprüfung, keine illegalen Aktionen, keine Gegnerhand. Für einen fairen Vergleich dieselben tatsächlichen Forge-Prompts, identische Engine und Botbasis, gleiche Seeds/Sitze, Baseline gegen Profil. Zuerst prüfen, ob generische bestehende Nutzenheuristiken ausreichen; keine Laufzeitintegration ohne belegten Zusatznutzen. Statische Daten sind günstiger als laufende Modellabfragen (keine pro-Prompt-Modellkosten oder Netzlatenz), aber nicht automatisch strategisch überlegen. Live-LLM-/Hybridberatung bleibt ohne Nachweis und Kostenautorisierung aus. Forge ist weiter Standard und einzige Regelinstanz.