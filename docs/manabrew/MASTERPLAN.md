# Manabrew – Masterplan

Aktueller Stand und Prioritäten auf einer Seite. Belege, Hashes und Task-IDs gehören in Issues, PRs und [releases/](releases/), nicht hierher. Der bis 12.12.2026 geführte Plan mit allen Nachweisen liegt unverändert im [Archiv](../archive/manabrew/MASTERPLAN-2026-12-12.md). Fachliche KI-Roadmap: [AI_ROADMAP.md](AI_ROADMAP.md).

## Stand

- **Integrierte Upstream-Basis:** maßgeblich ist allein [`upstream-baseline.json`](upstream-baseline.json); hier wird sie bewusst nicht wiederholt, damit nichts veraltet. Aktuelle Frische: `python3 scripts/manabrew-upstream-audit.py check` (fällt bei gesperrter Release-API auf Git-Tags zurück und meldet `"source": "tags"`).
- **Lokale Patches:** [PATCHES.md](PATCHES.md), erzeugt aus [`patch-status.json`](patch-status.json) per `scripts/manabrew-patch-table.py`; die PR-Prüfung schlägt bei Abweichung fehl.
- **Abstand zu Upstream:** `python3 scripts/manabrew-delta.py report` misst die geänderten Zeilen gegenüber der Basis je Bereich. Die PR-Prüfung schlägt fehl, wenn ein Bereich sein Budget in [`delta-budget.json`](delta-budget.json) überschreitet; wer den Abstand vergrößert, hebt das Budget per `update` im selben PR an und begründet es. Nach einer Integration wird das Budget neu geschrieben.
- **CI:** Root-Workflows prüfen ManaBot, Relay, Worker, Offline-Installer, Upstream-Frische, Patchtabelle sowie Web-Typen, generierte Protokolltypen, Vitest (mit echtem WASM-Modul) und `self-hosted-node`. Noch nicht in der Root-CI: Forge-Harness-Java-Tests (brauchen Forge-Checkout), ESLint/Prettier (bestehende Altlasten), WebKit-/iPad-Serien.

## Verbindlich: Upstream zuerst

Siehe [AGENTS.md](../../AGENTS.md). Kurz: Vor neuer App-Arbeit Audit ausführen. Ist Upstream neuer, zuerst ein eigener Integrations-PR mit Label `upstream-integration`. Ausnahmen nur für echte Störungen mit `upstream-emergency` und `Upstream-First-Exception:`. Lokale Abweichungen, die Upstream inzwischen abdeckt, nach Regressionstest entfernen.

## Prioritäten

1. **Upstream-Integration** jeweils sofort nach neuem Release (Monitor-Issue). Danach auf frischem Main weiterarbeiten.
2. **Delta abbauen** (Budget senken, sobald `check` Spielraum meldet): `upstream-candidate`-Patches aus PATCHES.md upstream anbieten (Forge-Regelkorrekturen, Pixi-Lifetime) sowie lokale iPad-Anpassungen (WebGL-Kontextverlust, Speicherbudget), Browser-Bot-Gerätebindung. Jeder angenommene Patch spart Konflikte bei jeder künftigen Integration. `unclassified` entscheiden.
3. **Stabilität und Recovery:** #187 (native Hosted-Recreation), #197 (geräteübergreifende Sitzwiederaufnahme), #155 (iPad-Neustart bei wiederholtem Offline-Start), #338 (Frameverluste in langen Hosted-Partien).
4. **Nutzerwege:** #334 (Textimport „Load failed“), #331 (vollständiger Deck-Sync), #332 (Regelbefund Hosted-Partie), #324 (KI-Eignungswarnung; lokale Unterdrückung vorhanden, Upstream unterdrückt seit v3.106.0 ebenfalls – zusammenführen und schließen).
5. **ManaBot (#308, #207):** nur mit hartem Stoppkriterium auf gepaarten Seeds. Kartentext-Abfragen (`contains("…")` auf Oracle-Text) nicht weiter ausbauen; Merkmale stattdessen aus strukturierten Forge-Kartenskripten ableiten und `simple_ai.rs` in Module zerlegen. Ohne messbaren Nutzen fließt Arbeit in die Forge-KI-Patches.

## Arbeitspakete

Die 68 langfristigen Pakete (S Stabilität, U Upstream, P Performance, R Regeln, K KI, B Bedienung, L Commander-Labor, G Spielstände) gelten unverändert; Tabelle und Abnahmekriterien siehe [Archiv](../archive/manabrew/MASTERPLAN-2026-12-12.md#langfristige-arbeitspakete-68-gruppiert-keine-zweite-issue-liste). U02 (lokale Patchliste) ist mit PATCHES.md umgesetzt.

## Arbeitsweise

- Hypothese → reproduzierbarer Gegenfall → kleinster Fix → gezielter Test → CI → Rollout → tatsächlicher Nutzerweg. Merge ist keine Produktivabnahme.
- Engine-/Transportwechsel: passendes Client-/WASM-Paar, alte Replays, Neuinstallation und Upgrade, weitere Entscheidung nach Reload. Persönliche Decks und Spielstände nie zurücksetzen.
- KI-Arbeit: Regelkorrektheit vor Siegquote, gepaarte Seeds und Sitzrotation, keine stillen Einschränkungen legaler Aktionen, keine Karten-Sonderregeln als Ersatz für Enginekorrekturen.
- Telemetrie: lokale Statistiken, Einwilligung für externe Übermittlung, keine privaten Journale.
- Offene Aufgaben in Issues festhalten, nicht in diesem Dokument.
