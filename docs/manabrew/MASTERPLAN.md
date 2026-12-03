# Manabrew – Entwicklungs- und Abnahmeplan

Stand: 2. Dezember 2026 (historische Ausgangslage unten). Dieser Plan koordiniert die Arbeit; [AI_ROADMAP.md](AI_ROADMAP.md) bleibt die fachliche KI-Roadmap, [README.md](README.md) und [releases/](releases/) dokumentieren technische Historie und Releases. Keine parallele Auftragsliste.

## Verbindlich: Upstream zuerst (2. Dezember 2026)

Vor eigener Manabrew-Implementierung `python3 scripts/manabrew-upstream-audit.py check` im Repository-Stamm ausführen. Bei veralteter Basis zuerst die bestehende [Upstream-Aufgabe #128](https://github.com/alexdermohr/magic/issues/128) bearbeiten. Die tägliche Überwachung vergleicht Release-Tag **und Commit**, die PR-Prüfung meldet veraltete Basis bei App-Änderungen. Nur dokumentierte akute Betriebsreparaturen gemäß [AGENTS.md](../../AGENTS.md) sind ausgenommen. Keine automatische produktive Auslieferung ungeprüfter Releases.

**Vollständiger Drei-Wege-Abgleich:** eigene Basis e52241c, Upstream v3.81.0 / 49d684fab668faef47593dc5b4099e0444a967e2, Ziel v3.101.0 / 8a4179651fd21e6aa298fc6edeae6dc4bc53cdeb. 2602 identische, 404 nur upstream veränderte, 208 nur lokal veränderte, 65 beidseitig unterschiedliche Pfade und ein bereits identischer Backport; tatsächlicher Git-Merge: 40 Konfliktpfade. Evidenz: Grabowski-Tasks 7f108cb438c74bbb9847356d und 8faca8dbd5664a19b29338a8. Forge-Gitlink upstream, eigener gepinnter Bootstrap lokal; bewusst zusammenführen. Keine Konfliktauflösung oder Build-Abnahme behauptet.

**Nächste Reihenfolge:** (1) integrierter Upstream-Kandidat mit #1221 (retained tables/rematch), #1280 (browser bot rewind, nicht native Persistenz) und #1276 (deprecates Rust rules engine, not ManaBot); vorhandene eigene Hybrid-/Transportkorrekturen prüfen statt doppeln; (2) native dauerhafte Spielpersistenz und Identität, physisches iPad und natürliche Viererpartien; (3) messen und gezielt verbessern, bestehende Benchmarks und Deckanalyse nutzen. Neue eigene Features erst nach aktueller Upstream-Basis. Keine zweite Regelengine, kein zweiter Deckeditor oder Rematch.

## Integrationskandidat v3.101.0 (3. Dezember 2026)

Basis `165c8a7`, Upstream `8a417965`, Forge `9e2a4032`. Alle Mergekonflikte im App-Baum bearbeitet. Der eigene Replay-Clock-Patch wird durch das deterministische Upstream-Arbeitsbudget ersetzt; Zwangsangriff-Patch bleibt aufgrund nachgewiesenen Gegenfalls erhalten (14/14). Optionale Commander-Overlays auf neuem Forge-Pin geprüft.

Kandidatenabnahme: 396 Frontend-Tests, 59 Worker/Transport/Recovery-Tests, 48 Relay-Tests, 37 ManaBot-Tests, Java-Harness inklusive Regelregressionen, Rust-Node-Kompilierung, WebImage-Build und PWA-Build erfolgreich. Offline-Install und echte automatische Spielwiederaufnahme mit weiterem persistiertem Zug in Chromium bestanden. Vierer-WebImage-Replay 100→135→145 Entscheidungen über drei Prozesse mit exakten Replay-Grenzen bestanden. Kandidatenrelease `19dda1c1457f41f51822`, WebImage SHA256 `1f52ee1ab929074cfb35b046cd5117f75aad52b08032400c72a2bfc2c99c15da`. 44 Deck-Quellhashes und IDs unverändert (generierte Kartenmetadaten ändern sich). Belege: Grabowski-Tasks `18ca1dbd88224c8ba42fd091`, `286e527498d544a69fa32a48`, `d1ccfe76e2a9453890c410f1`, `3aeb05b6a6a74727af422bc1`.

**Nicht freigegeben:** WebKit 27.2 mit ausgeschaltetem Origin: erster Start/Spiel/Ende bestanden; zweiter Start bestätigt, UI-Wartebedingung auf sieben Handkarten nach 60 s nicht erfüllt. Card-Render-Worker meldet Ladefehler. Neuer Startspielerprompt als mögliche Testlücke noch zu prüfen; Freeze-Ursache nicht bewiesen. Task `1798698ca2bd4030b22da317`. Physisches iPad, natürliche Vollpartie, isolierter Online-/Rematch-Nutzerweg sowie Review und Rollout offen. Produktionsversion und alte Spielstände unberührt. Die Baseline-Änderung ist Teil des Integrationskandidaten, erst Merge macht sie zu Main-Wahrheit. #128 bleibt offen.

## Ziel und Grenzen

Ein zuverlässiges, vollständig offline spielbares Commander-Labor für Linux und iPad, mit 44 persönlichen Decks (Stand heute), vorzugsweise vier Spielern und Deckentwicklung im Bracket 3. Forge bleibt Regelinstanz und Standardgegner. ManaBot ist ein messbarer strategischer Herausforderer; keine zweite Regelengine, kein Sprachmodell im Zugloop. Kein Reset persönlicher Daten oder stiller Engine-Wechsel bei laufender Partie.

## Verifizierte Ausgangslage

- Main `99ff629824597403a9316d612c58d9bd3ed22889`: PR157 produktive Implementierung, PR158/159 Testkorrekturen. Aktiver PWA-Release `cb71caad890853b145d5`, 3806 Dateien, 431725930 Bytes, 44 unveränderte Decks. Forge-WebImage erneuert; sechs andere WASM-Artefakte unverändert. Rückfall `6cc2031aa20c6828210f`.
- PR157: Fragmentierung großer Forge-Nachrichten statt stillem Verlust ab 262136 Bytes Nutzdaten, Reader-Neustart ohne Verlust akzeptierter Fragmente; korrigierte Hybrid- und farbige X-Mana-Proben. 6/6 Transport-, 11/11 Seat-, 10/10 Mana-Fälle; 5/5 Review-Achsen und CI. [PR157](https://github.com/alexdermohr/magic/pull/157), [#110](https://github.com/alexdermohr/magic/issues/110#issuecomment-7269846325), [#128](https://github.com/alexdermohr/magic/issues/128#issuecomment-7269847267).
- Produktiver Chromium-Offline-Kaltstart, echte Partie, Reload und weitere Entscheidung bestätigt; stabiler Haltepunkt vor/nach Reload gleich (Phase, Hand, Leben, Spiel-ID, Release, Journal). Tatsächlicher Wechsel PR156→157 mit und ohne Altpartie geprüft, Alt-Engine bleibt geschützt. WebKit HTTPS und isolierter Start nach Origin-Abschaltung bis Mulligan/chooseAction bestanden. Kartenbild-/Audiowarnungen bleiben; physisches iPad-Serienstarten und Flugmodus nicht bestätigt. #155 offen.
- Linux: frühere 44/44 Serienstarts mit Liftoff, historische vollständige Vier-Spieler-UI-Partie; auf aktuellem Artefakt kein unassistierter natürlicher Vollpartienachweis. Ursache der sporadischen Freezes nicht bewiesen. Keine Gleichsetzung von Transportfix mit vollständiger Lösung von #110.
- Upstream-Basis bei Audit v3.97.2 gegenüber lokaler 3.81.0, Vergleich 92 Commits. Priorisierte Transport-/Mana-Fixes integriert; Rest #128. Bei Wiederaufnahme neu vergleichen. Kein blinder Versionssprung.
- Historische Replay-Messung 96.071 s für einen konkreten Kandidaten, nicht als aktueller Benchmark ausgeben; alte exakte Journale/Engine-Versionen erhalten. KI-Stichprobe vier gepaarte Spiele, kein belastbarer allgemeiner Siegquotenvorteil.

## Arbeitspakete (68, gruppiert; Status nicht mit Live-Abnahme verwechseln)

| Phase | Arbeitspakete | Priorität / Abnahme |
|---|---|---|
| S Stabilität (8) | S01 Release/Rückfall; S02 physisches iPad offline; S03 Linux-Freeze; S04 Worker; S05 Crash-Persistenz; S06 Hintergrund/Übernahme; S07 Regressionen; S08 Diagnose | P0: zuerst S02/S03/S07. Bestehende Tests prüfen, tatsächliche UI- und Engine-Fortsetzung. S01 auf obigem Release belegt; S04/S05/S06 teilweise belegt. |
| U Upstream (8) | U01 Drei-Wege-Diff; U02 lokale Patchliste; U03 Regeln; U04 UI; U05 Offline/Recovery; U06 regelmäßige Integration; U07 Altpfade; U08 Doku | P1: #128, atomare nützliche Änderungen, eigene Funktionen erhalten; vorhandenen Monitor nutzen. U03 teilweise erledigt (PR157). |
| P Performance (9) | P01 Baselines; P02 Offline-Inventar; P03 überflüssige WASM/Bilder; P04 Delta-Update; P05 Kaltstart; P06 Rendering/GPU; P07 KI-Profil; P08 Replay; P09 Checkpoint-Machbarkeit | P1: messen, dann vereinfachen; 350 MB/60 s nur Hypothesen für vergleichbare Messungen, keine Freigabeschwellen. Ironsmith-Offlinebedarf prüfen, nicht vorschnell entfernen. |
| R Regeln (7) | R01 Fähigkeiten/Kosten; R02 Mana; R03 Trigger/Ersatz; R04 Commander-Schaden/Kampf; R05 Decksynergien; R06 Regressionen; R07 Forge-Upstream | P1 nach reproduziertem Fehler. R02 teilweise erledigt; keine Karten-Sonderregeln als Ersatz für Enginekorrektur. |
| K KI (11) | K01 Benchmark; K02 Forge-Fehler; K03 Bedrohung; K04 Kampf; K05 Mana/Planung; K06 Deckprofile; K07 ManaBot; K08 Vergleich; K09 Self-play; K10 Schwierigkeit; K11 Ironsmith | P1 K01–K06; P2 Rest nur bei Nutzen. Details in AI_ROADMAP. Vierer-Pods, Seeds, Sitzrotation, Versionen, legale sichtbare Informationen; Siegquote, Fehlentscheidungen, Latenz, Vollpartien. |
| B Bedienung (10) | B01 Resume; B02 technische Details; B03 iPad-Viererlayout; B04 legale Aktionen; B05 Stack/Trigger; B06 Priorität; B07 Inspektion; B08 Rematch; B09 Online; B10 KI-Erklärung | P2, B01 P0 falls defekt. Vorhandenes verwenden; keine fiktiven KI-Begründungen. B09 realer Login/Partie noch unbestätigt. |
| L Commander-Labor (10) | L01 stabile Deck-ID/Version; L02 Statistik; L03 Simulation; L04 A/B; L05 Kartenentscheidungen; L06 Schwächen; L07 Vorschläge; L08 Bracket3; L09 GitHub; L10 Turniere | P2: lokale nachvollziehbare Daten, Versionsbezug, gepaarte Seeds, kein Überschreiben lokaler Decks. |
| G Spielstände (5) | G01 Export; G02 Import; G03 Engine-Pin; G04 Gerätetransfer; G05 optionale Synchronisation | P2 Export/Import zuerst, P3 Sync; vollständige verifizierbare Journale, keine heimliche Migration. G03 vorhandene Schutzfunktion erhalten. |

## Unmittelbare Reihenfolge

1. S07: vorhandene Vier-Spieler-/Replay-Beobachter auf PR157-Transportvertrag prüfen; Tests selbst dürfen nicht als Ursache eines vermeintlichen Freezes gelten. Historische Engine-Archive weiterhin unterstützen.
2. S03/S02: aktive Version im tatsächlichen Spielweg prüfen; wiederholte Starts und vollständige Viererpartien, Renderer/Worker/AI/Transportzustand trennen. Physische Geräteabnahme bleibt offen, wenn kein autorisierter Gerätezugriff besteht. #110/#155 nicht aufgrund grüner CI schließen.
3. U01/U02: aktuelles Upstream-Dreieck und lokale Patchliste erheben; Kandidaten nach Regelkorrektheit, Stabilität und Aufwand ordnen.
4. P01/P02/P04/P05/P08: gleiche Artefakte/Seeds/Umgebung vergleichen; Nutzungsbedarf der Assets sowie Journal/CPU-Anteil messen. Keine Checkpoint-Neuarchitektur ohne belegten Gewinn.
5. K01/R05/K02–K06: reproduzierbare Vierer-Baseline, konkrete Forge-Fehler, kleine Regressionen; ManaBot/Ironsmith erst anhand fairer Vergleichsergebnisse bewerten.
6. B/L/G: Spielbarkeit, lokale Deckentwicklung und sicherer Spielstandtransfer nach tatsächlichem Bedarf. Bestehende Funktionen vor Neuimplementierung prüfen.

## Abnahme und Arbeitsweise

- Aktive Version und Rückfall prüfen; vorhandene Evidenz wiederverwenden. Hypothese → reproduzierbarer Gegenfall → kleinster Fix → gezielter RED/GREEN-Test → Build/Review/CI → Rollout → tatsächlicher Nutzerweg. Tests risikogerecht statt pauschal wiederholen.
- Für Engine-/Transportwechsel: passendes Client-/WASM-Paar, Fragment- und Unicode-Grenzen, Reader-Ersatz, alte Replay-Archive, reale Neuinstallation und Upgrade, weitere Entscheidung nach Reload. Keine Veränderung persönlicher Profile.
- Für Freeze-/KI-Arbeit: natürliche Vollpartie ohne Engine- oder Loop-Guard-Eingriff; UI-Steuerung darf nur legale sichtbare Aktionen ausführen. Unbekannte Prompts als Testlücke getrennt vom Enginefehler behandeln. Serienumfang anhand beobachteter Ausfallrate bestimmen; 100 Starts sind ein möglicher Stressversuch, kein Ritual.
- Für Performance: Rohmessungen und Referenzversion; warme/kalte Starts unterscheiden. Orientierungsziele (nicht zugesichert): Menü warm <1 s/kalt <3 s, Mulligan warm <5 s/kalt <15 s, menschliche Eingabe <200 ms, gewöhnliche Botentscheidung <5 s.
- Für Deck-/Telemetriedaten: lokale Statistiken, klare Einwilligung für externe Übermittlung, keine vollständigen privaten Journale als Telemetrie; tatsächliche Konfiguration prüfen.
- Entscheidungen und offene Aufgaben an vorhandenen Issues/Chronik/Bureau festhalten. Keine konkurrierenden Writer; Merge und Dienstzustand sind nicht gleich Funktionsabnahme. Stoppen bei Zielerreichung oder fehlendem Nettonutzen.
