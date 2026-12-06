# Manabrew für iPad/iOS und Linux

**Aktuelle Prioritäten und verifizierte Release-Basis:** [MASTERPLAN.md](MASTERPLAN.md). Die nachfolgenden datierten Befunde sind Historie, kein aktueller PR- oder Betriebsstatus.

## Deck-only-Updates ohne Engine-/Web-Neubau

Das Repository bleibt die einzige Quelle der aktiven `decks/*/current.txt`.
Der bestehende Export verwendet die Struktur-/Singleton-Prüfung aus
`scripts/validate_decks.py` und prüft aufgelöste Scryfall-Kartennamen,
Commander-Legalität, Farbidentität und vorhandenen Game-Changer-Status.
Die Zahl der Game Changer wird ausgegeben; sie ist allein keine vollständige
Bracket-Einstufung. Der Import ersetzt keine lokal geänderten Listen.
Dauerhafte Slug-IDs und Quellhashes bleiben erhalten; unterschiedliche Listen
mit demselben Commander erhalten eindeutige Anzeigenamen.

Aus einem sauberen, versionierten Quellcheckout einen **separaten** Kandidaten
erstellen (Python mit Pillow, Node und GNU cp; kein laufender Dienst wird
geändert):

```bash
python3 apps/manabrew/scripts/update-ipad-decks.py /bisheriges/dist /neues/dist
```

Der Befehl überprüft das bisherige Assetmanifest und kopiert das Paket
copy-on-write, soweit das Dateisystem es unterstützt. Er verwendet den
vorhandenen Kartenexport und Artwork-Import, aktualisiert das bestehende
Offline-Manifest und bricht ab, sobald sich ein Nicht-Deck-Asset ändert.
Der Quellcheckout muss für `decks/` sauber sein; die Revision wird vor und nach
dem Build abgeglichen. Der Zielordner darf nicht existieren, sein Elternordner
muss existieren. Ohne zusätzliche Option werden die verwendeten Kartendrucke
gegen Scryfall aktualisiert. `--cached-card-data` ist für isolierte Tests,
kein Nachweis aktueller Legalität. Für den automatisierten Deckabgleich
`--if-changed` ergänzen: Bei identischen Quellhashes aller aktiven Decks
liefert der Befehl `status: unchanged`, `candidate: null`, ohne Scryfall-
Abruf, Kandidatenkopie oder Manifeständerung. Bei Änderungen liefert er nach
vollständiger Generierung `status: built` und den Kandidatenpfad.
Metadatenaktualisierungen bei unveränderten Listen bleiben mit dem regulären
Aufruf ohne `--if-changed` möglich.

**Abnahme und Auslieferung bleiben getrennt:** Den Kandidaten mit den
vorhandenen Deckstart-/Offline-Tests prüfen, insbesondere die Kartenverfügbarkeit
im gepinnten Forge-Cardset. Die vollständige Startmatrix gegen einen isolierten
Kandidaten-Origin ausführen (`cd apps/manabrew`):

```bash
yarn test:ipad-deck-start-matrix http://127.0.0.1:8088
```

Ohne Limitargument prüft die Matrix alle Decks des Kandidaten, in separaten
Browserläufen mit jeweils höchstens acht Starts. Ein echter Mulligan-Prompt
und bestätigtes Spielende sind erforderlich. Die Matrix prüft die
Startfähigkeit, nicht den gesamten Kartenbestand während einer Vollpartie.
Eine erfolgreiche Generierung beweist noch keine vollständige Commander-Regel-
oder Engine-Kompatibilität. Über den bestehenden
Releaseweg aktivieren, nicht die produktive Verzeichniskopie überschreiben.
Der vorhandene Installer und seine Baselines bzw. Spielstandsschutzmechanismen
bleiben maßgeblich; kein neues Deckdatenbanksystem.

## WebKit-Offline-Serienprüfung (Release-Gate, ab Dezember 2026)

Vor einem PWA-Release mit Änderungen an Offline-Installation, Service Worker,
Forge-WASM, Spielstart/Spielende oder Lifecycle/Recovery zusätzlich zum schnellen
Worker-CI den vollständig vorbereiteten, unveränderten Release-Kandidaten prüfen:

```bash
cd apps/manabrew
yarn test:ipad-webkit-offline-series /absoluter/pfad/zum/dist
```

Der Test nutzt Python 3, rootless Podman und Linux x86_64. Die WebKit-Binaries
(Revision 2388) samt nativer Laufzeit sind im offiziellen Playwright-1.65.0-Image
über den plattformspezifischen Registry-Digest fest gebunden. Einmalig bereitstellen:

```bash
podman pull mcr.microsoft.com/playwright/python@sha256:3eb610b2fa7741aea0679a251150e63bd6cf1a31b9fcd94df7498945e734b493
```

Der Launcher prüft die exakte Image-ID
`32cfab2f09595b0266babd6ef76ee175ef024617f4077797bcecf235fe88eb68`.
In einem separaten Vorbereitungsschritt installiert pip die vollständig
versions- und SHA-256-gebundenen Python-Wheels aus PyPI (Lock im Testskript).
Der Browser-Test selbst läuft anschließend mit `--network=none` und dem bereits
im Image enthaltenen WebKit; kein CDN-Browserdownload. Playwright 1.65.0 und
WebKit 27.2 werden zur Laufzeit zusätzlich geprüft. Ein fehlendes Image oder
eine fehlgeschlagene Paketprüfung ist ein Infrastrukturfehler, kein Testpass.
Das Release braucht ein vollständiges Offline-Manifest und die Commander-Testdecks
Kaalia of the Vast und Hearthhull, the Worldseed.

Der Test installiert die Dateien in einem neuen Browserkontext (bei reinem
Loopback-Netz über die reale Schaltfläche „Offline-Daten herunterladen“), verifiziert
Cache-Release und Service Worker und schaltet den separaten Loopback-Origin
physisch ab. Danach müssen acht echte Starts über die Spieloberfläche mit je
sieben Handkarten, neuer Mulligan- und chooseAction-Entscheidung, Browser-Zurück,
Beendigungsdialog und Rückkehr ins Menü in derselben Dokumentinstanz gelingen.
Frische Startbestätigungen werden nach Zeit und Instanz ausgewertet; die begrenzte
Lifecycle-Historie muss nicht alle acht Zyklen gleichzeitig enthalten.
Rendererabstürze, JavaScript-Seitenfehler, Forge-Worker-Fehler und
Startfehler führen zum Fehlschlag. Andere Worker-Warnungen bleiben sichtbar.
Nicht die WebKit-Offlinesimulation verwenden: bei älterem WebKit wurde deren
Fehler selbst mit einem unabhängigen In-Memory-Blob nachgewiesen (#155).

Das Release-Verzeichnis ist read-only eingebunden; temporäre Profile und
Browserdateien sind isoliert. Keine laufenden Dienste, persönlichen Profile
oder gespeicherten Spiele verändern. Jeder Container hat eine eindeutige Identität,
einen Podman-seitigen Timeout und eine gezielte Aufräumroutine. Die kostspielige
Acht-Zyklen-Prüfung ist
ein lokales Release-Gate; sie läuft noch nicht automatisch in GitHub CI, weil
das vollständige Offline-Paket und die gepinnte Container-Laufzeit dort nicht
bereitgestellt sind. Die schnellen Worker-Regressionen bleiben unverändert
in CI. Exit 0 und `WEBKIT27_UI_ORIGIN_DOWN_RESULT` mit `passed: 8` sind
erforderlich; ein laufender Job oder die bloße Installation ist kein Pass.
Physische Safari-/Home-Screen- und Flugmodus-Abnahme bleiben separat.

## Lokale OAuth-Anmeldung auf selbstgehosteten Origins (20. November 2026)

**Nachgewiesene Ursache:** Der Hub speichert bei `POST /api/auth/oauth/github/start`
mit `client=web` als Rücksprung-URL immer seinen konfigurierten
`auth.web_app_url`. Auf der öffentlich betriebenen Instanz ist das
`play.manabrew.app` – nicht die lokale Magic-PWA auf `127.0.0.1:8088`
oder deren iPad-Tailnet-HTTPS-Origin. Der bisherige Browser-OAuth-Flow
führt damit von der selbstgehosteten App weg; die neue lokale Origin
übernimmt weder Session noch Refresh-Token. Dies ist eine funktionale
Origin-Grenze, kein Anlass für eine Tokenmigration.

**Reparatur:** Außerhalb der offiziellen Web-Origin
`play.manabrew.app` nutzt `SignInFlow` die bereits vorhandene Hub-Option
`client=desktop`, bei der nach erfolgreicher GitHub-/Discord-Anmeldung
ein Einmalcode angezeigt wird. Der Code wird im ursprünglichen
Manabrew-Fenster über die vorhandene `exchangeCode`-API eingelöst. Ein
expliziter Link **Open sign-in page** öffnet die Autorisierungsseite im
zweiten Browser-Tab und umgeht asynchron blockierte Popups. Sollte
iPadOS die PWA zwischenzeitlich neu laden, kann der bestehende Code über
**Enter an existing sign-in code** eingegeben werden. Öffentliche
`play.manabrew.app`-Logins und native Tauri-Desktop-Logins bleiben beim
bisherigen Ablauf. Keine Passwörter, Refresh-Tokens oder Browserprofile
werden kopiert.

**Isolierte Kandidaten-Abnahme:** Der sourcegebaute PWA-Kandidat hatte
Manifest `71bce4ae3e4395397391` und 3.790 SHA-256-erfasste Dateien.
Forge WebImage, Rust-WASM und Cardset waren bitidentisch mit der
produktiven Vorversion. Die App bestand TypeScript und Vite-Build, den
Linux-Offline-Erststart mit 44/44 Commander-Decks und 44 Baselines,
Offline-Kaltstart und historischen direkten Solo-Einstieg. Playwright
bestand `scripts/test-local-oauth-code-flow.mjs` an Port 8140:
OAuth-Start forderte `client=desktop` an, zeigte Link und Codefeld in
der lokalen Origin; die Code-Eingabe war nach Neuladen erneut erreichbar.
Ein absichtlich ungültiger Code wurde zurückgewiesen, ohne Originwechsel
oder JavaScript-Seitenfehler. Die echten anonymen Hub-Startendpunkte für
`client=web` und `client=desktop` lieferten jeweils HTTP 200 und einen
GitHub-Providerlink.

**Abnahmegrenze:** Ein tatsächlich abgeschlossener persönlicher
GitHub-/Discord-Login einschließlich Ausstellen und Einlösen eines echten
Einmalcodes ist ohne Anmeldung durch den Nutzer nicht nachgewiesen.
Auch physische iPad-Safari-Home-Screen-Rückkehr und Decksynchronisation
bleiben echte Gerätetests. Der bisherige 8087-Konto-Desktop-Aktionsweg
bleibt bis dahin als Rückfall erhalten.

## Gemeinsame Linux-App (19. November 2026, getesteter Kandidat)

Der aktuelle Magic-Client auf Port 8088 bietet bereits die Spielmodi
**Singleplayer** (lokale Forge-/ManaBot-KI) und **Multiplayer** (Online-Lobby).
Der bisherige Desktop-Starter führte immer nach
`/play/offline/constructed` und verdeckte dadurch den vorhandenen Mehrspielerweg.
Die neue Vorlage `apps/manabrew/ops/local-linux/manabrew.desktop` zeigt
**einen** Menüeintrag *Manabrew* und öffnet über
`/offline-setup.html?desktop=1&entry=play` nach der vorhandenen
Offline-Vorbereitung die gemeinsame Auswahl auf `/play`.
Gespeicherte Forge-Spiele werden weiterhin vorrangig wiederaufgenommen;
`?desktop=1` ohne `entry=play` und iPad-Home-Screen-Starts bleiben kompatibel.
Der Offline-Paketbuilder leitet nur noch `/`, nicht mehr `/play`, zum
Installer um. Die alten Desktop-Vorlagen werden im Repository ersetzt,
die bisherigen Online-Web-/Relay-Dienste bleiben zunächst als Rückfall
aktiv. Bestehende Decks, Browserprofile, Konten und Spielstände bleiben erhalten.

**Isolierte Abnahme auf Heim-PC:** Aus der am 19.11.2026 aktiven, unveränderten
Forge-Recovery-Engine und nur zwei aktualisierten Bootstrap-Dateien wurde
der Kandidat Manifest `a7022ecc24e0eb1281aa` mit 3790
SHA-256-erfassten Dateien erstellt. Ein neues Chromium-Profil erreichte
nach automatischer Installation die echte `/play`-Moduswahl,
importierte **44/44 persönliche Commander-Decks** mit 44 Baselines,
bestand den Offline-Kaltstart, den wiederholten Einstieg und den
Legacy-Solo-Einstieg; **0 JavaScript-Seitenfehler**.
Separat öffnete Chromium per Multiplayer-Link die echte `/lobby`-Route,
meldete eine Verbindung zum öffentlichen Relay und zeigte die Live-Spielerliste;
der Kandidaten-Proxy für `/api/auth/providers` antwortete mit HTTP 200.
Diese Belege sind kein vollständiger OAuth-Login oder eine Zwei-Menschen-Partie.

**Produktiv-Rollout und Nachprüfung (19. November 2026):** Das lokal
ausgelieferte Release liegt unter
`~/.local/share/manabrew-ipad-magic-0d2ff8a25a7a91fa4598b70fb4e943ad757277dc-20261119`.
Nach Umschalten ausschließlich der beiden schreibgeschützten PWA-Mounts
meldete die aktive HTTP-Origin Port 8088 Manifest
`a7022ecc24e0eb1281aa`, 3790 Dateien. Die alte Releasekopie auf
Commit `993d295d440499864f405dbca5d1c3c6112b2375` bleibt bestehen.
Die vorherige PWA-Dropin-Konfiguration liegt bytegenau unter
`~/.local/state/manabrew-release-backup/20261119-before-manabrew-unified.conf`
(SHA-256 `71b21d94d682d0399d0029544a0ccc506d217522aa201c2b9bd62c5744a8f433`).
Auch der alte Desktopstarter ist unter
`~/.local/state/manabrew-release-backup/20261119-before-manabrew-unified.desktop`
gesichert. Im Linux-App-Menü bleibt genau ein Starter:
`~/.local/share/applications/manabrew.desktop`.

Ein **neues** Chromium-Profil auf dem aktiven Port 8088 bestand den
Erstimport 44/44 mit 44 Baselines, Offline-Kaltstart, erneuten Einstieg
und historischen Solo-Einstieg ohne JavaScript-Seitenfehler. Ein weiterer
frischer Browser öffnete die Multiplayer-Lobby über den Moduslink,
meldete eine aktive Relay-Verbindung und ein verfügbares `Set up a table`.
Der echte Forge-WASM-Selbsttest im produktiven Offline-Cache erreichte
ohne Internet eine Commander-Mulligan-Entscheidung, mit
`SharedArrayBuffer` und ohne JavaScript-Seitenfehler.
Ein zusätzlicher, isolierter **Zwei-Browser-Forge-Commander-Test** auf exakt
der produktiven Port-8088-Version meldete zwei getrennte Benutzer am privaten
Loopback-Relay, Host- und Gastdeck Ashling, 2/2 Spieler bereit, Start game
und anschließend **beide echte Spielerbretter** mit 40 Lebenspunkten,
99 Kartenbibliotheken und je korrekter gegnerischer Sitzansicht
(Grabowski-Task 2dfa5c83f47b4b3a90083a07, Exit 0, 0 JS-Seitenfehler).
Der aktualisierte, versionierte Zwei-Client-Test aus dem Repository bestand
danach dieselbe Forge-Commander-Strecke auf der aktiven Version nochmals
(Grabowski-Task d0e03e4c343b404eabf4be35, Exit 0, echte Host-/Gastbretter).
Die Relay-E2E-Reparaturen betrafen nur veraltete Playwright-Selektoren,
nicht die produktive Engine. **Nicht nachgewiesen** sind eine regulär zu
Ende gespielte Zweimenschen-Partie und ein vollständiger OAuth-Login.
Der alte Webdienst auf Port 8087 bleibt als Rückfall erhalten.

**Konto-Origin beim Wechsel:** 8087 und 8088 besitzen getrennten Browser-
Storage; die vorhandene 8087-Kontositzung kann nicht automatisch auf
8088 übernommen werden. Der eine Linux-Starter bietet deshalb die
Desktop-Aktionen **Bisheriger Online-Client (Konto-Sitzung)** und
**Konto anmelden (bisheriger Zugang)** für die ursprüngliche Origin.
So bleibt die gespeicherte Anmeldung erreichbar; die neue 8088-Origin
erfordert eine reguläre erneute Anmeldung. Es werden keine Tokens kopiert
oder Kontodaten verändert. Der vollständige 8088-OAuth-Rücksprung ist
noch nicht physisch mit einem fremden Kontozugriff abgenommen.

**Rückfall:** Die gesicherte PWA-Dropin-Datei an die ursprüngliche Stelle
`~/.config/systemd/user/manabrew-ipad-pwa.service.d/10-magic-release.conf`
zurückkopieren, `systemctl --user daemon-reload` und
`systemctl --user restart manabrew-ipad-pwa.service` ausführen, danach
das vorherige Releasemanifest prüfen. Den alten Desktopstarter aus
seinem Backup unter `manabrew-magic-offline.desktop` wiederherstellen
und `manabrew.desktop` entfernen. Keine Browserdaten oder Decks löschen.

**KI-Entwicklungsfahrplan:** [Forge zuerst verbessern, ManaBot gezielt stärken und lokal lernen](AI_ROADMAP.md). Ziele, Arbeitsreihenfolge, messbare Erfolgskriterien und Voraussetzungen für einen produktiven KI-Wechsel sind dort festgelegt.

## iPad-Deckimport: Safari-Quota-Reparatur (17. November 2026, Kandidat)

**Nutzerbeleg:** Die physische iPad-Oberfläche meldete beim Installieren der persönlichen Decks `QuotaExceededError: The quota has been exceeded`; gleichzeitig bestand der geräteseitige Forge-KI-Selbsttest bis zum echten Mulligan. Engine-Startfähigkeit und Deckspeicherung sind deshalb getrennt zu prüfen. Die zuvor beobachtete Startabbruchmeldung `Game ended before startup completed.` ist dadurch nicht automatisch als behoben nachgewiesen.

**Bestätigte Ursache des Deckimports:** Der bisherige `offline-setup.html`-Installer speicherte alle 44 ausführlichen GitHub-Commander-Decks unkomprimiert unter `manabrew-deck-storage` in Web Storage. Der reale Paketbestand benötigt serialisiert **5.920.682 UTF-16-Bytes** und überschreitet damit ein übliches 5-MiB-localStorage-Limit, noch ohne andere Präferenzen. Für den stabilen Deck-Snapshot wird in `src/lib/deckStorageCodec.ts` deshalb eine synchrone, verlustfreie LZW-Kodierung verwendet: nur bei `QuotaExceededError` bzw. bereits komprimiertem Vorgängerwert, weiterhin derselbe Schlüssel und dasselbe vollständige JSON nach Dekodierung. Alte unkomprimierte Daten, Druckvarianten, Kosmetik und lokale Anpassungen bleiben lesbar; jeder ersetzende `setItem` ist atomar. Die Quelle wird über `scripts/prepare-ipad-dist.mjs` unverändert als Browser-ES-Modul für den Installer bereitgestellt und im React-Zustand-Speicher direkt eingebunden. Forge-IndexedDB-Spielstände werden nicht berührt; **kein Löschen von Nutzer-Browserdaten**.

**Gegenproben:** `node --experimental-strip-types scripts/test-ipad-deck-storage-quota.mjs` mit dem echten 44-Deck-Paket: RED (5-MiB-Simulation) ohne Kodierung, GREEN mit **2.353.706 UTF-16-Bytes**, exaktem Roundtrip, eigenem Unicode-Deck, alten Rohdaten, erhaltenem letztem Snapshot nach fehlgeschlagenem Schreiben und Warnung bei korrupten Daten. Der sourcegebaute Chromium-Kandidat (Manifest `2c18e85f97a5aa775163`, 3.790 SHA-256-gebundene Dateien, 430.714.089 Bytes) bestand auf temporärem Podman/Caddy die vollständige Cacheinstallation, den erzwungenen Speicherlimit-Import **44/44**, 44 Baselines, Offline-Kaltstart sowie eine echte Anowon-vs.-Gahiji-Forge-Partie bis zu einer spielbaren `chooseAction`-Entscheidung ohne JavaScript-Seitenfehler (Grabowski-Task `1f1331950dff48ad857bf0a9`). Unveränderte Forge-WebImage-SHA-256 `3de98cc8dae96f9239fdacd15e14754a5edd1bd4aae27b48ff5a8bab96593fdc`.

**Statusgrenze:** Die technische Ursache des Deck-Speicherfehlers ist im Browser reproduziert und im Kandidaten behoben. Echtes iPadOS-Safari/Home-Screen-WebKit einschließlich Bestandsdaten ist noch keine abgeschlossene E2E-Abnahme. Dieser Abschnitt behauptet vor dem Rollout keinen produktiven iPad-Erfolg.

## Updatepfade (Entwicklungskandidat 15. November 2026, noch nicht produktiv)

Die Magic-Fork-Quellen basieren weiterhin auf Manabrew v3.69.0 mit eigenen Offline-/Forge-/Wiederherstellungspatches. Upstream hatte am 15. November 2026 v3.80.3 veröffentlicht. Das wöchentliche GitHub-Workflow `.github/workflows/manabrew-upstream-monitor.yml` prüft den neuesten stabilen Upstream-Release und aktualisiert **ein** offenes Tracking-Issue, statt ungetestete Upstream-Quellen oder ein neues Forge-WebImage blind einzuspielen. Das ist Versionsüberwachung, noch kein automatisches Upstream-Rebase oder Produktivdeployment.

Für die **aus Magic ausgelieferten** Offline-Pakete installiert die Home-Screen-PWA künftig Folgeversionen automatisch, sobald beim Start ein neues Servermanifest und eine bereits vollständig vorbereitete lokale Version vorliegen. Die Erstinstallation auf dem iPad bleibt bewusst eine bestätigte Aktion; eine große Datenübertragung erfordert, dass die PWA im Vordergrund bleibt. Während des Folge-Downloads bleibt die bisherige vollständige Offline-Version spielbar; unveränderte Dateien werden anhand ihres SHA-256 wiederverwendet, neue Dateien vollständig geprüft. Ein zur bisherigen Engine gehörender gespeicherter Forge-Spielstand wird immer zuerst fortgesetzt. Der Versionswechsel hält denselben exklusiven Web Lock wie laufende Forge-Partien; auch ein während des Downloads entstandener Spielstand verhindert die Aktivierung oder Löschung der alten Engine. Lokale Deckänderungen und ältere Kartenbilder behalten ihre bisherigen Schutzmechanismen. Linux startet die Offline-Paketvorbereitung weiterhin über seinen Desktopstarter automatisch.

Die gezielte CI `.github/workflows/manabrew-offline-tests.yml` führt bei Installeränderungen `node scripts/test-ipad-auto-upgrade.mjs` und `node scripts/test-ipad-offline-hash.mjs` mit Playwright/Chromium aus. Vor produktiver Auslieferung: vollständiger PWA-Build aus diesem Branch, SHA-256-Releaseabnahme, Offline-Neustart, echte Forge-Partie samt Wiederherstellung; die physische iPadOS-WebKit-Abnahme ist damit nicht ersetzt. Die bisherige produktive Releasekopie bleibt bis zur erfolgreichen Umschaltung unverändert.

## Aktueller Produktivstand: exklusive Forge-Spielstände über Browser-Tabs (14. November 2026)

**Aktiv:** Der PWA-Dienst `manabrew-ipad-pwa.service` liefert Commit `8039d2e1a5f15d5a496cfcfc3d238d3260f48402` aus PR #94 als eigenständigen Release `~/.local/share/manabrew-ipad-magic-8039d2e1a5f15d5a496cfcfc3d238d3260f48402-20261114`, Manifest `6e02c41dc4edf8715bb6`. Das Archiv enthält **43 persönliche Commander-Decks, 3.728 einzeln SHA-256-geprüfte Dateien und 417.744.010 Bytes**. Das aktuell sourcegebaute, replayfähige Forge-WebImage hat SHA-256 `29e6a06e2e130fb1cb432c0e2b5b5cd823804e6618d6b64583959bf7d7116a40`. Der Build prüft diesen Engine-Modus und weist das alte inkompatible v3.69.0-WebImage zurück.

**Fehlerursachen und Reparaturen:** Der neue Web-Locks-Eigentümer verhindert, dass ein zweiter Browser-Tab denselben Forge-Spielstand parallel schreibt, löscht oder nach einer konkurrierenden IndexedDB-Journalfolge strandet. Nach Schließen des ursprünglichen Tabs übernimmt ein neuer Tab den frei gewordenen Lock erst zum vollständigen, verifizierten Replay. Ein fehlgeschlagener neuer Forge-Start terminiert den beendeten Worker, sodass der nächste Start möglich bleibt. `resolve.dedupe: ["react", "react-dom"]` beseitigt die doppelte React-Modulinstanz, die zuvor eine leere App mit `useLayoutEffect`-Fehler erzeugte. Der Supervisor übergibt außerdem den beim Replay erhaltenen Aufnahmestatus erst nach erfolgreicher Wiederherstellung.

**Frische Abnahmen:** **270/270** Frontend-Vitest-Tests, **15/15** Worker-Supervisor-Tests und TypeScript-Check bestanden. Die vollständige Kandidaten-PWA wurde auf dem unveränderten Podman/Caddy-Stack mit 43 Decks offline installiert und im echten Chromium mit zwei Tabs geprüft: Tab A spielte Anowon gegen Forge/Gahiji und hielt den exklusiven Lock; Tab B durfte keine zweite schreibende Instanz erzeugen; Tab A speicherte weitere Aktionen; nach dessen Schließen stellte Tab B denselben Spielzustand wieder her und speicherte eine neue echte Entscheidung, ohne JavaScript-Seitenfehler. Weitere frische Browser-Gegenproben bestanden den Seitenneustart, die drei automatischen Einstiegspfade und den Home-Screen-Relaunch. Das anschließend freigegebene **identische Source-Commit** wurde erneut gebaut und erneut im Zwei-Tab-Offline-Spiel mit denselben Erfolgskriterien getestet (Exitcode 0). Die aktuelle Produktiv-TLS-Origin `https://heim-pc.tail6dbb90.ts.net:8443` lieferte nach Rollout genau Manifest `6e02c41dc4edf8715bb6` und bestand anschließend einen Offline-Kaltstart sowie einen echten Forge-Reload mit weiterer gespeicherter Spielentscheidung.

**Betrieb und Rückfall:** Nur die zwei read-only-Mounts des vorhandenen `manabrew-ipad-pwa.service` wurden geändert; Dienst `active/running`, `NRestarts=0` nach dem Wechsel. Das vorige Paket `~/.local/share/manabrew-ipad-magic-b9cefd8e0213c6bf0dbd6a7d6983c58b8176d32a-20261114` (Manifest `74018b494c599bc84eb5`) bleibt erhalten. Die vorherige systemd-Dropin-Konfiguration ist exakt unter `~/.local/state/manabrew-release-backup/20261114-before-8039d2e.conf` archiviert, SHA-256 `dd2c906f606e5c1e8fa47c4794a0a10f3e2d1385818206fc9e5724dfb1e26b8f`. Rollback: gesicherte Dropin-Datei an ihre alte Stelle setzen, `systemctl --user daemon-reload` und `systemctl --user restart manabrew-ipad-pwa.service`; anschließend Manifest und Diensthealth prüfen. Linux-Onlineclient und Relay wurden nicht verändert. Der erfolgreiche Rollout ist als `grabowski-task:9e81a8f525ae49329dd8c900` beobachtet und als kanonisches `agent.run.completed` in Chronik importiert.

**Physisches iPad:** Das gekoppelte iPad 10. Generation mit iPadOS 26.7.1 rief über normale TLS-Zertifikatsprüfung die aktuelle Tailnet-Origin ab: HTTP 200, Manifest `6e02c41dc4edf8715bb6`, 3.728 Dateien, 417.744.010 Bytes, COOP `same-origin`, COEP `require-corp`. Juno-Job `job-mcp-f1044ddd-5f73-4595-a18a-0a3fd94d40e5`, Receipt-SHA-256 `aa864460e884546f81a78ae3d6373b5804938809bc855afffeb2a80374c934fd`. **Das ist ein HTTPS-Nachweis aus der separaten Juno-Python-Umgebung, nicht die Abnahme einer tatsächlichen iPad-Safari-/Home-Screen-WebKit-Prozessbeendigung**. Die übergeordneten GitHub-PRs #74 und #85 sowie #94 selbst sind weiterhin nicht gemergt; #84 und #87 wurden zuvor regulär integriert.

## Historischer Produktivnachtrag: Crash-Speicherung und physisches iPad-HTTPS (14. November 2026)

**Damals aktiver Release:** `manabrew-ipad-pwa.service` lieferte `~/.local/share/manabrew-ipad-magic-b9cefd8e0213c6bf0dbd6a7d6983c58b8176d32a-20261114` mit Manifest `74018b494c599bc84eb5`: **43 persönliche Commander-Decks, 3.726 SHA-256-verifizierte Dateien, 417.526.210 Bytes**. Commit `b9cefd8e0213c6bf0dbd6a7d6983c58b8176d32a` verhindert, dass ein beim Engine-Absturz erhalten gebliebener Save nach anschließendem ausdrücklichem Spielverlassen wieder erscheint. Der Vorgängerrelease `94e74f5bd5570b696f717ab3880fdb024f86ad23-20261114` und die vor dem Rollout SHA-256-verifizierte systemd-Dropin-Sicherung `~/.local/state/manabrew-release-backup/20261114-before-b9cefd8.conf` (SHA-256 `1e414a5b6bb0e0028a4e2f5a5ab05d11deac9b7ac9ac81ee4899525e6d19837d`) sind für den Rückfall erhalten. PWA, Linux-Onlineclient und Relay meldeten nach Auslieferung `active/running`, jeweils `NRestarts=0`.

**Aktuelle Browser- und Gerätebelege:** Auf der produktiven Tailnet-TLS-Origin `https://heim-pc.tail6dbb90.ts.net:8443` bestanden Chromium-156-E2E-Tests mit frischer Offlineinstallation, echter Forge-Commander-Partie, verifizierter IndexedDB-Wiederherstellung, neuer gespeicherter Entscheidung, automatischem Einstieg über `/`, `/play` und `/offline-setup.html` sowie vollständigem Browser-Neustart ohne Vollcache (**Exitcode 0**, keine JavaScript-Seitenfehler). Das gekoppelte **physische iPad 10. Generation mit iPadOS 26.7.1** hat anschließend über reguläre TLS-Zertifikatsprüfung die aktive HTTPS-Version direkt abgerufen: HTTP 200, Manifest `74018b494c599bc84eb5`, 3.726 Dateien, 417.526.210 Bytes, COOP `same-origin`, COEP `require-corp`. Authentifizierter Juno-Job `job-mcp-2dcd1cb9-1ba0-4775-83c8-b8b8e1eef8a5`, Receipt-SHA-256 `a3fb495826ca21e29ab3b2e0363d7ca00030beaf142d641e1f39254638b670f9`.

**Abnahmegrenze:** Der physische Gerätebeleg ist ein HTTPS-Abruf aus der separaten Juno-Python-Umgebung, **kein Test einer laufenden Safari-/Home-Screen-PWA auf dem iPad**. Für einen tatsächlichen WebKit-Prozessabbruch fehlen weiterhin WebKit-UI-/Service-Worker-Nachweise. Die GitHub-PR-Kette ist dadurch nicht gemergt.

## Produktivabnahme: Forge-Auto-Resume mit eigenem WebImage (14. November 2026)

Der iPad-PWA-Benutzerdienst `manabrew-ipad-pwa.service` nutzte zwischenzeitlich den eigenständig gebauten Release `~/.local/share/manabrew-ipad-magic-94e74f5bd5570b696f717ab3880fdb024f86ad23-20261114` (Manifest `52a96c05c400dd5df8f9`, **3.726 einzeln SHA-256-verifizierte Dateien, 417.525.654 Bytes, 43 persönliche Commander-Decks**). Das aus aktuellen Java-Harness-Quellen kompilierte Forge-WebImage hat SHA-256 `29e6a06e2e130fb1cb432c0e4d4f5ef8806d6ab3aa0f8cea1db0fb1cf` und 86.181.655 Bytes. Commit `94e74f5bd5570b696f717ab3880fdb024f86ad23` in PR #94 behebt dauerhaft den vorherigen Offline-Buildpfad, der noch das nicht replayfähige v3.69.0-WebImage bezog.

**Betrieb und Rückfall:** Es wurden ausschließlich die zwei read-only-Mountpfade im vorhandenen `~/.config/systemd/user/manabrew-ipad-pwa.service.d/10-magic-release.conf` geändert. Die vorherige Konfiguration liegt bytegleich gesichert unter `~/.local/state/manabrew-release-backup/20261114-before-94e74f5.conf` (SHA-256 `bb915f1e57af211633076d4c7c704c803c2f13c6bc7048e9c9754ba2f05250d3`); der zuvor aktive Release `7d751b1b03434b461fc7-20261112` blieb vollständig erhalten. Rollback: diese Sicherung wieder als Dropin einsetzen, `systemctl --user daemon-reload` und `systemctl --user restart manabrew-ipad-pwa.service`; anschließend altes Manifest prüfen. Der Produktivdienst ist `active/running` mit `NRestarts=0`. Der getrennte Linux-Online-Client und Relay wurden nicht umgestellt.

**Frischer echter Nutzerweg auf der damals aktiven Version:** Der unveränderte Podman/Caddy-Stack auf Port 8088 und die gültig zertifikatsgeprüfte Tailnet-SNI-Origin `https://heim-pc.tail6dbb90.ts.net:8443` liefern dasselbe neue Manifest mit HTTP 200, COOP `same-origin` und COEP `require-corp`. In einem frischen Chromium-156-Browserprofil wurde **über die aktive HTTPS-Origin** der vollständige Offline-Cache installiert. Eine echte Anowon-/Gahiji-Commander-Partie wurde offline begonnen, nach Browser-Reload **automatisch wieder auf demselben Spielbrett angezeigt** und um eine neue dauerhaft gespeicherte Forge-Entscheidung fortgesetzt. Der gleiche Spielstand erschien nach Eingabe über `/`, `/play` und den Home-Screen-Startpfad `/offline-setup.html` ohne ungeschütztes Menü. Ein neueres Servermanifest löschte den alten Cache nicht. Eine separate normale Browser-Partie **ohne zuvor installierten Vollcache** wurde nach vollständigem Browser-Prozessneustart auf derselben HTTPS-Origin wieder angezeigt und mit einer weiteren gespeicherten Entscheidung fortgesetzt. Alle produktiven Chromium-Tests endeten mit Exitcode 0 und ohne JavaScript-Seitenfehler.

**Grenze:** Das beweist Live-HTTPS-Chromium mit iPad-artigen Browserparametern, **nicht** ein von iPadOS beendetes Safari-/Home-Screen-WebKit auf einem physischen iPad. Bereits gespeicherte Spiele erfordern ihre ursprüngliche Engine-Version; ein neueres Online-Manifest darf einen alten lokalen Cache nicht ungültig machen. Die PR-Kette #74/#85/#87/#94 wurde dadurch nicht gemergt.

## Bestand und Quellen (3. November 2026)

Die Anwendung wird unter [apps/manabrew](../../apps/manabrew/) im Magic-Repository gepflegt. Der iPad-Client ist eine **installierbare Web-App (PWA)**, keine signierte native iOS-App. Linux nutzt bisher einen lokalen Chrome-Webclient und einen Relay; der mitgelieferte Tauri-Quellcode ermöglicht zusätzlich einen nativen Desktop-Build, der hier noch nicht nachgewiesen wurde.

| Komponente | Belegter Heim-PC-Zustand |
| --- | --- |
| iPad-PWA | Dienst manabrew-ipad-pwa.service auf 127.0.0.1:8088; am 8. November 2026 aktiv auf Release e030a1ea68f12e8c5157f8c9de356de79ff29287 mit Manifest f813b926403e82d4f741; Vorgänger 45ad3368546703a2d13fec9baca5f98e6243f78b bleibt als Rückfall erhalten |
| Linux-Magic-Offline | Zusätzlicher Desktopstarter manabrew-magic-offline.desktop nutzt den aktuellen Magic-PWA-Dienst auf 127.0.0.1:8088 direkt für Offline-Commander gegen Forge-KI; alte Linux-Version bleibt verfügbar |
| Linux-Web | Aktiver manabrew-local-web.service auf 127.0.0.1:8087 und Chrome-Desktopstarter manabrew-local.desktop |
| Linux-Relay | Aktiver manabrew-local-relay.service auf den Loopback-Ports 9443/9444 |
| Neue Quellen | React/TypeScript, PixiJS, Rust-WASM, Forge-WebImage, Tauri, PWA-Skripte, bereinigte Linux-Betriebsvorlagen |

Die Quellübernahme basiert auf Manabrew v3.69.0, Upstream-Commit 4f4ed9e784a054f076bd933ba2412c63590e0d3a, einschließlich der neun lokalen Änderungen und achtzehn ergänzten iPad-Dateien des früheren Arbeitsbaums. Es wurden ursprünglich 2.923 Dateien übernommen; persönliche Profile, Secrets, alte Dist-Archive, temporäre Screenshots und Git-Metadaten wurden nicht importiert.

Der nicht als Gitlink importierte Forge-Unterbaum wird vom Skript scripts/bootstrap-forge.sh mit dem exakten Upstream-Commit be9e0c8a5b561ae3e909c2f9a8bdac0a7fa2b097 nachgeladen. Beim ursprünglichen Import wurde die Java/GraalVM-Forge-WebAssembly-Laufzeit **nicht** aus Java-Quellen neu kompiliert, sondern über scripts/bootstrap-webimage.sh aus dem veröffentlichten Manabrew-Webimage v3.69.0 bezogen und per SHA-256 geprüft. Der aktuelle Recovery-Build verwendet stattdessen die weiter unten beschriebene sourcegebaute Engine. Die eigene Rust-WASM-Bibliothek und das Frontend werden hingegen aus den hier versionierten Quellen erstellt.

Manabrew ist unter AGPL-3.0-or-later lizenziert. Lizenz und Drittanbieterhinweise wurden unter apps/manabrew beibehalten.

## Stabilität bei Hintergrundwechsel und Wiederaufnahme (8. November 2026)

Die Web-App pausiert beim Verlassen des Vordergrunds die lokale Multiplayer-Reconnect-Frist. Nach Rückkehr läuft die **verbleibende Frist** weiter; der Browser darf eine Partie nicht allein wegen eines von iPadOS angehaltenen Timers beenden. Ein `pagehide` darf bei einer laufenden Offline-Partie weder den Spielabschluss vorwegnehmen noch den Karten-Rendering-Worker zwangsweise beenden. Beim ausdrücklichen Beenden wird die Offline-Partie weiterhin abgeschlossen. Auf iPhone/iPad erhält der Kartenrenderer aus Rücksicht auf WebKit-Speicherdruck nur einen Worker, auf Desktopgeräten bis zu drei.

Die Grenzen bleiben wichtig: Die Forge-Spiel-Engine einer echten Offline-Partie läuft weiter **im Browserprozess**. Beendet iPadOS den gesamten WebKit-/PWA-Prozess (z. B. bei Speicherdruck), überlebt der Enginezustand nicht. Noch fehlt ein dauerhaft gespeicherter, verifizierter Spielstand mit Wiederanlauf; reduzierte Workerzahl und Timer-Fix sind **kein** Ersatz für Engine-Persistenz.

Regressionen: `src/hooks/useMultiplayerInterruption.test.ts` simuliert fünf Minuten Hintergrundphase und den anschließenden Fristablauf im Vordergrund. `src/lib/reconnectDeadline.test.ts` und `src/lib/cardWorkerBudget.test.ts` prüfen Fristen und iPad-Erkennung. Auf dem produktionsgleichen Caddy-Kandidaten bestand zusätzlich ein vollständiges Offline-Commander-Duell in Chrome ohne Seitenfehler. `node scripts/test-ipad-background-game.mjs http://127.0.0.1:8099` überprüfte nach zuvor installiertem Offline-Cache eine laufende Partie mit Chrome-CDP-Lifecycle `frozen`/`active` und einer anschließenden echten Spielaktion bei ausgeschaltetem Netzwerk. Die komplette Vitest-Suite bestand mit 220/220 Tests. Diese Chrome-/Unit-Nachweise sind **kein** iPadOS-/Safari-Ende-zu-Ende-Nachweis.

**Live-Auslieferung vom 8. November 2026:** Die unveränderte, separat gebaute Distribution liegt unter `~/.local/share/manabrew-ipad-magic-c65962a4557b3a695c224e3f833c3ceaba91dabe/dist`. Das Offline-Manifest `b728e23f58c6ab6588b9` enthält **3.476 Dateien mit 402.267.931 Bytes** und **38 persönliche Commander-Decks**. Nur der iPad-PWA-Dienst auf 127.0.0.1:8088 wurde auf diese Distribution umgeschaltet; die alte e55f-Version bleibt unverändert und die Linux-Online-/Konto-Version auf Port 8087 wurde nicht angetastet. Die neue Version lieferte direkt auf 8088 und über `https://heim-pc.tail6dbb90.ts.net:8443` HTTP 200 mit COOP/COEP; die reale HTTPS-Origin bestand in Chrome die vollständige Cache-Installation, SharedArrayBuffer-Überprüfung und einen Offline-Kaltstart mit eigenen Decks. Die lokale Test-Chrome-Instanz verwendete wegen fehlender MagicDNS-Auflösung eine nur dort gesetzte Host-Zuordnung; die TLS- und HTTPS-Origin-Identität blieben unverändert. Dies beweist weiterhin **keine** Wiedereinsetzung eines von iPadOS beendeten Safari-Prozesses und ersetzt keinen Safari-Gerätetest.

**Abnahme des tatsächlich aktiven Release:** Über die echte Tailnet-HTTPS-Origin wurde eine vollständig netzlose Anowon/Gahiji-Commander-Partie in Chrome nach **159 UI-Aktionen / 129 Sekunden** regulär beendet; die Ergebnisanzeige blieb fünf Sekunden stehen, die Rückkehr ins Menü funktionierte und es gab **null JavaScript-Seitenfehler**. Der Linux-Chrome-Erststart auf Port 8088 installierte **38/38 Decks** mit **38 Baselines**, verwaltete alle **3.476 Offline-Dateien**, bestand den Offline-Kaltstart und das schnelle Wiederöffnen ohne Fehler. Der ergänzende `scripts/test-ipad-background-session.mjs` simulierte `visibilitychange` und ein BFCache-artiges `pagehide` im laufenden Offline-Spiel; nach dem Zurückwechseln wurde eine weitere echte Forge-Spielentscheidung verarbeitet, ohne Partieverlust oder Seitenfehler. Die getrennte `test-ipad-background-game.mjs`-Prüfung simulierte mit Chrome-CDP eine tatsächliche Page-Lifecycle-Freeze-Phase. Auch zusammen beweisen diese Tests **keine** persistente Spielfortsetzung nach einem vollständigen iPadOS-WebKit-Prozessabbruch.

### Speicherschonendes iPad-Rendering und produktive Abnahme (8. November 2026)

**Ursache und minimaler Eingriff:** Neben der rund 86 MB großen Forge-WebAssembly-Engine hat `useGamePrefetch` auch unter iPadOS komplette Deck-Pools als Bilder und generierte Kartenflächen vorbereitet, selbst wenn die Karten noch nicht sichtbar waren. Das kann den WebKit-Prozess unter zusätzlichem Speicherdruck belasten. Der im bestehenden PR #85 enthaltene Commit `f1cd4376b373c0f632132c8ff26f62dbf1f4ec83` begrenzt die Sammelvorladung deshalb **nur auf iPhone/iPad**: sowohl die klassische iPad-Kennung als auch die Desktop-Safari-Kennung `MacIntel` mit Touch werden erkannt. Sofort sichtbare Hand-, Kommandozonen- und Spielfeldkarten sowie die lokal bekannte Bibliotheksoberseite bleiben priorisiert und werden bei Bedarf gerendert; die Zuordnung der Deckkarten für den Bibliothekskopf bleibt auch ohne vollständiges Vorzeichnen erhalten. Der Desktop-Pfad wärmt die gesamten Decks unverändert vor. Beim Verlassen der Spieloberfläche endet ein noch laufender Deck-Warmup. **Ein quantifizierter Speichergewinn oder eine konkrete Reduktion von iPadOS-Jetsam-Abbrüchen wurde auf echter Hardware noch nicht gemessen.**

**Quellcode-Regressionsnachweis:** Vollständiger TypeScript-Check erfolgreich, **224/224 Vitest-Tests in 40 Dateien bestanden**. Die ergänzten Hooktests sichern ab, dass auf iPad die vollständige Deckvorladung entfällt, auf Desktop erhalten bleibt und beim Verlassen der Ansicht abgebrochen wird. Die erweiterte iPad-Erkennung wird separat geprüft. Browser-E2E-Skripte akzeptieren die optionale `MANABREW_TEST_USER_AGENT`-Variable. Ein so emulierter iPad-Safari-User-Agent in **Chromium** ändert nicht die Browserengine in WebKit.

**Vor Produktivwechsel:** Aus Commit `f1cd437` wurde die komplette PWA gebaut (Manifest `e614ab041ea3b02cd4af`, **3.476 Dateien**, **402.268.379 Bytes**, **38 persönliche Commander-Decks**). Die isolierte Caddy-Version auf Port 8099 bestand Cacheinstallation, Service Worker, Cross-Origin-Isolation und komplett netzlosen Kaltstart. Ein vollständiges Anowon/Gahiji-Commander-Duell endete regulär nach **98 UI-Aktionen** im normalen mobilen Chromium-Profil, ein zweiter Durchlauf mit emuliertem iPad-Safari-UA nach **131 UI-Aktionen**. Beide behielten die Ergebnisanzeige fünf Sekunden, kehrten ins Menü zurück und hatten **0 JavaScript-Seitenfehler**. Der emulierte Tabwechsel einschließlich `visibilitychange` und `pagehide` ließ die Partie bestehen; eine weitere Engine-Entscheidung gelang. Vor dem Umschalten wurde jede der 3.476 Manifestdateien in der neuen unveränderlichen Releasekopie einzeln anhand Größe und SHA-256 geprüft.

**Produktiv und nach dem Wechsel frisch geprüft:** Der iPad-PWA-Dienst verwendet jetzt ausschließlich die beiden schreibgeschützten Container-Mounts unter `~/.local/share/manabrew-ipad-magic-f1cd4376b373c0f632132c8ff26f62dbf1f4ec83/`. Die bisherige Mount-Konfiguration wurde vor dem Tausch exakt unter `~/.local/state/grabowski/manabrew-ipad-deploy-20261108/10-magic-release.before-f1cd437.conf` gesichert; der Vorgängerrelease `c65962a4557b3a695c224e3f833c3ceaba91dabe` ist erhalten. `manabrew-ipad-pwa.service` meldete **active/running, enabled, 0 Restarts**; HTTP 8088 und die echte Tailnet-HTTPS-Origin `https://heim-pc.tail6dbb90.ts.net:8443` lieferten die neue Version mit HTTP 200 sowie COOP/COEP. Aus einem neuen Browserprofil wurde **über das produktive HTTPS** der vollständige Offline-Cache installiert und netzlos erneut geöffnet. Eine danach auf dieser Origin vollständig offline gespielte Partie **Anowon gegen Gahiji** endete mit emulierter iPad-Safari-Kennung nach **111 UI-Aktionen / 84 Sekunden**, 5 Sekunden Ergebnisanzeige, erfolgreicher Menürückkehr und **0 JS-Seitenfehlern**. Auf derselben echten HTTPS-Origin blieb eine weitere Offline-Partie bei emuliertem Tabwechsel und BFCache-`pagehide` aktiv und akzeptierte nach Rückkehr eine neue Forge-Entscheidung, **0 JS-Seitenfehler**. Für den lokalen Test-Chromium war eine reine Browser-Hostzuordnung zum Tailnet erforderlich; Zertifikat und URL-Identität blieben gültig. Der Linux-Chrome-Offlinestarter bestand auf dem **neuen produktiven** Port 8088 den automatischen Erstimport **38/38 Decks und Baselines**, vollständigen Cache, Kaltstart ohne Netzwerk und erneutes Öffnen ohne Seitenfehler. Linux-Online-Client und Relay wurden nicht umgestellt.

**Noch nicht gelöst:** Nach einem vollständigen iPadOS-Safari-Prozessabbruch ist der Forge-Enginezustand weiterhin nicht dauerhaft wiederherstellbar. Das vorhandene Forge-Entscheidungsjournal ist keine persistierte, universelle Spielstandserialisierung; insbesondere sind die internen Forge-AI-Züge nicht deterministisch replayfähig. Die neue Speicherschonung ist eine gezielte Prävention, **keine** Persistenz-/Resume-Implementierung. Die erfolgreiche Browserabnahme mit Safari-Kennung beweist weder die echte iPadOS-WebKit-Speichernutzung noch eine vollständige offline auf einem physischen Home-Screen-iPad gespielte Partie.

### Begrenzter Rastercache und weniger GPU-Speicher auf iPads (8. November 2026)

**Zusätzlicher konkreter Speicherbefund:** Der fertige Kartenraster-Cache `cardRenderer.ts` durfte auch auf iPadOS **256 MiB bzw. 1.024 Karten** gleichzeitig halten, zusätzlich zur Forge-WebAssembly-Engine, Decodercaches und zwei großen Pixi-Canvas. Bei langen Commander-Partien kann dieses ungenutzte Rasterkontingent den WebKit-Speicherdruck unnötig erhöhen. Commit `b54424f470c88a47a39c9deb01fb4b1bedc982b1` führt einen einzigen Apple-Mobile-Budgetpfad ein: **maximal 64 MiB / 256 fertige Cache-Raster** auf iPhone/iPad, **256 MiB / 1.024** weiterhin auf Desktop. Bereits sichtbare Karten werden über bestehende Referenz-Leases nicht mit dem Cacheeintrag freigegeben; ältere Cacheeinträge werden nach LRU verdrängt und bei Bedarf erneut berechnet oder aus der vorhandenen lokalen Kartenflächenablage gelesen. Keine Änderung der Forge-Regelengine oder KI.

**Pixi-GPU:** Der Hauptspielplan und das Overlay begrenzen ihre backing resolution auf mobilen Apple-Geräten auf **1,5 statt 2 Pixel je CSS-Pixel**, soweit die Gerätepixeldichte dies erlaubt; bestehende globale Pixel- und Telefonlimits gelten weiter. Damit sinkt die Pixelzahl bei DPR 2 rechnerisch um **43,75 % pro Canvas**. Der reale Browser-E2E auf einem emulierten iPad mit `deviceScaleFactor=2` bestätigte für **beide** 1180×820-CSS-Pixel-Spielcanvas jeweils **1770×1230 Backing-Pixel**. Es sind tatsächliche DOM-/Pixi-Canvas-Messwerte im Chromium-Test, **keine** Messung des nativen WebKit-RAM-Verbrauchs oder eine garantierte entsprechende Gesamtspeicherersparnis.

**Tests und isolierter Release:** Vollständiger TypeScript-Check und **229/229 Vitest-Tests in 41 Dateien** bestanden, darunter neue iPad-/Desktop-Budget- und Overlay-Pixeltests. Ein frischer Caddy-Offline-Kandidat auf Port 8099 bestand mit iPad-Safari-User-Agent-Kennung die vollständige Cacheinstallation und den Offline-Kaltstart; anschließend wurde ein laufendes Offline-Spiel bei emuliertem `visibilitychange` und `pagehide` fortgesetzt, eine neue Forge-Entscheidung verarbeitet und in beiden Canvas das 1,5x-Limit gemessen (**0 JS-Seitenfehler**). Eine vollständige Offline-Commander-Partie **Anowon gegen Gahiji** endete regulär nach **108 Aktionen / 81 Sekunden**, mit fünf Sekunden stabiler Ergebnisansicht, Menürückkehr und **0 JS-Seitenfehlern**.

**Produktiver Stand und frische Gegenprobe:** Aus dem Quellcommit `b54424f` wurde ein neues unveränderliches Release mit Manifest `f383c6c6d0f5502d64a8` erstellt (**3.476 einzeln SHA-256-geprüfte Dateien, 402.268.688 Bytes, 38 persönliche Commander-Decks**). Nur die zwei read-only-Mounts des bestehenden `manabrew-ipad-pwa.service` wurden nach CAS-Abgleich und atomarer Sicherung umgestellt; der Vorgängerrelease `f1cd437` bleibt erhalten. Die exakte vorherige systemd-Konfiguration liegt unter `~/.local/state/grabowski/manabrew-ipad-deploy-20261108/10-magic-release.before-b54424f.conf`. Der Dienst lief danach `active/running`, `enabled`, **0 Restarts**; über `https://heim-pc.tail6dbb90.ts.net:8443` antwortete das neue Manifest unter gültigem TLS mit HTTP 200 und COOP/COEP. Auf **dieser tatsächlich ausgelieferten HTTPS-Version** wurde in einem neuen Chrome-Profil ein vollständiger Offline-Cache installiert, netzlos kaltgestartet und das Pixi-DPR-Limit für beide Canvas gemessen. Eine laufende Partie überstand einen emulierten Tabwechsel mit zusätzlicher echter Spielaktion; anschließend endete eine komplett offline gespielte Anowon/Gahiji-Partie regulär nach **102 Spielaktionen / 80 Sekunden**, fünf Sekunden Ergebnisanzeige, Menürückkehr und **0 JavaScript-Seitenfehlern**. Linux-Chrome-PWA auf 8088 bestand danach den automatischen Erstimport aller **38/38 Decks und Baselines**, Offline-Kaltstart und erneutes Öffnen fehlerfrei; Onlineclient auf 8087 und Relay wurden nicht umgestellt. Die Test-Chrome-Instanz nutzte nur eine lokale Hostauflösungsregel für die weiterhin korrekt zertifikatsgeprüfte Tailnet-Origin.

**Physisches iPadOS-Gerät (gleicher Live-Release):** Der bereits gekoppelte Juno-Agent auf dem echten iPad (iPadOS 26.7.1) hat am 8. November das neu produktiv ausgelieferte Manifest über `https://heim-pc.tail6dbb90.ts.net:8443/offline-assets.json` mit normaler Zertifikatsprüfung direkt vom Gerät aus abgerufen: **HTTP 200**, Version `f383c6c6d0f5502d64a8`, **3.476 Dateien**, **402.268.688 Bytes**. Authentifizierter Juno-Jobbeleg `job-mcp-d25a2b1a-68fa-40ee-8ebe-d4d2cda044a0` mit erfolgreich abgeschlossenem read-only Python-Job. Damit ist die neue Live-Version auf dem tatsächlichen iPad per Tailnet-HTTPS erreichbar. **Nicht** nachgewiesen sind Safari-Home-Screen-Installation, Service Worker oder eine offline auf dem Gerät gespielte Partie; Juno-HTTPS ist kein Safari-WebKit-Spieltest.

**Verbleibende Grenze:** Das ist eine nachprüfbare Reduzierung der **reservierbaren Cache- und Canvas-Budgets**, kein Beweis behobener iPadOS-Jetsam-Crashes. Physisches Safari-/Home-Screen-Spiel samt Speicher-/Dauertest ist weiterhin offen. Ein **vollständig beendeter Browser-/WebKit-Prozess** verliert den Forge-AI-Enginezustand weiterhin; dessen zuverlässige persistente Wiederherstellung ist nicht implementiert. Das vorhandene Replay-Journal unterstützt gerade die interne Forge-AI nicht deterministisch. Keine Gleichsetzung von Tabwechseltest, Prozesskill und echter Safari-Abnahme.

### GPU-Kontextverlust: statische Pixi-Dialoge nach WebGL-Wiederaufnahme neu zeichnen (8. November 2026)

**Konkreter Codefehler:** Pixi v8 erzeugt GPU-Ressourcen nach einem `webglcontextrestored` bereits selbst neu. Die eigene `OverlayRenderScheduler`-Schicht zeichnete jedoch nur bei geänderter Spielsituation oder anderen Renderanforderungen. War nach einem Safari-/WebGL-Kontextverlust weiter **dieselbe menschliche Spielentscheidung** offen, konnte der statische Aktions-/Dialog-Overlaybereich ohne neues Spielereignis ungerendert bleiben. Commit `45ad3368546703a2d13fec9baca5f98e6243f78b` reagiert darauf direkt am bestehenden Pixi-Canvas: Während `webglcontextlost` unterbleiben unnütze Renderframes, bei `webglcontextrestored` wird **ein neuer Draw über den vorhandenen Scheduler** angefordert; beim Unmount verschwinden die Eventlistener. Forge und die eigentlichen Spielregeln bleiben unverändert. Die veraltete feste Angabe von „35 Decks“ im Offlineinstaller wurde entfernt, da die tatsächliche GitHub-Deckzahl bereits automatisch angezeigt wird.

**Tests:** TypeScript-Check bestanden, gesamte Vitest-Suite **232/232 Tests in 41 Dateien** erfolgreich. Drei neue OverlayScheduler-Fälle verifizieren das Aussetzen der Frames beim GPU-Verlust, automatisches Neuzeichnen einer sonst statischen Eingabe nach Wiederherstellung, Restore im Hintergrund und Listener-Cleanup. Die ausführbare Browser-Gegenprobe `MANABREW_TEST_WEBGL_CONTEXT_RESTORE=1 node scripts/test-ipad-background-session.mjs …` löst über `WEBGL_lose_context` die **tatsächlichen WebGL-Kontextverlust- und -Wiederherstellungsereignisse beider Pixi-Canvas** aus, prüft ihre erneute Verfügbarkeit und anschließend die fortbestehende Forge-Partie samt neuer Entscheidung nach emuliertem Tabwechsel/BFCache-`pagehide`. Mit DPR 2 blieben beide Canvas auf 1770×1230 Pixel für 1180×820 CSS-Pixel begrenzt. Im separaten Caddy-Kandidaten auf Port 8099 bestanden komplette Offlineinstallation, Offline-Kaltstart, GPU-/Tabwechselprobe und eine vollständig abgeschlossene **Anowon/Gahiji-Partie nach 101 UI-Aktionen / 73 Sekunden**, Ergebnisansicht fünf Sekunden, Menürückkehr, **0 JavaScript-Seitenfehler**.

**Produktiv-Release:** Aus genau diesem Commit wurde ein neues vollständiges Offline-PWA-Paket gebaut und unter `~/.local/share/manabrew-ipad-magic-45ad3368546703a2d13fec9baca5f98e6243f78b` unveränderlich abgelegt: Manifest `f012927778562e103505`, **3.476 einzeln nach Größe und SHA-256 geprüfte Dateien**, insgesamt **402.269.326 Bytes**, **38 persönliche Commander-Decks**. Nach SHA-256-/CAS-Abgleich des bisherigen systemd-Dropins wurden ausschließlich die beiden schreibgeschützten Release-Mountpfade des `manabrew-ipad-pwa.service` geändert. Die genaue Vorgängerkonfiguration ist unter `~/.local/state/grabowski/manabrew-ipad-deploy-20261108/10-magic-release.before-45ad336.conf` gesichert; der Release `b54424f` bleibt vollständig erhalten. Automatischer Rückfall bei fehlgeschlagenem Deployment war vorgesehen und wurde nicht benötigt.

**Frische Abnahme auf dem laufenden Live-Release:** `manabrew-ipad-pwa.service` meldete nach der Umschaltung `active/running`, `enabled`, **0 Restarts**. Das Manifest und die App antworteten über `https://heim-pc.tail6dbb90.ts.net:8443` mit gültiger TLS-/HTTPS-Origin, HTTP 200, COOP `same-origin` und COEP `require-corp`. Ein neuer Chromium-Browser mit emulierter iPad-Safari-Kennung installierte **über diesen produktiven HTTPS-Ursprung** alle Offline-Dateien und startete ohne Internet kalt. Beide WebGL-Kontexte wurden im laufenden Offline-Spiel verloren und wiederhergestellt; nach emuliertem Hintergrundwechsel erfolgte eine weitere Forge-Entscheidung, **0 JavaScript-Seitenfehler**. Auf derselben ausgelieferten Version endete danach eine vollständig offline gespielte **Anowon/Gahiji-Partie nach 94 Aktionen / 68 Sekunden** regulär, Ergebnis fünf Sekunden sichtbar, Rückkehr ins Menü, **0 JavaScript-Seitenfehler**. Der produktive Linux-Chrome-Offline-Erststart bestand **38/38 Commander-Decks mit 38 Baselines**, vollständige Installation, Offline-Kaltstart und schnelles Wiederöffnen ohne Fehler. Linux-Online-Client/Relay auf Port 8087/9443/9444 wurden nicht umgestellt. Nur für die lokale Chrome-Probe wurde der fehlenden MagicDNS-Auflösung mit einer Chrome-internen Host-Resolver-Regel begegnet; die echte TLS-Identität blieb erhalten.

**Echtes iPad:** Der gekoppelte Juno-Agent auf iPadOS 26.7.1 prüfte die neue Live-Version vom physischen Gerät aus per normal zertifikatsgeprüftem HTTPS: Manifest `f012927778562e103505`, **3.476 Dateien**, **402.269.326 Bytes**, HTTP 200. Juno-Auftragsreceipt: `job-mcp-cd59b8a4-9260-42e6-a5a1-0a822452d5c0`, erfolgreich. Dies beweist die echte Geräte-Tailnet-Erreichbarkeit und Releaseidentität, **nicht** einen Safari-Home-Screen-Offlinespieltest. Die Chromium-Simulation ist kein Test der iPadOS-WebKit-Engine. Ein vollständiger Browserprozessabbruch verliert weiterhin den Forge-AI-Enginezustand; die Änderung **stellt WebGL-Ausgabe nach Kontextrestoration wieder her**, keine persistierte Partie nach Prozesskill. Das optionale gerenderte Kartenflächen-Cache hatte im untersuchten installierten Chromium-Profil **0 Einträge**; die gesamte belegte Origin-Quota von rund 406 MB kam überwiegend vom erforderlichen Offline-Paket. Deshalb keine zusätzliche ungeprüfte Verkleinerung dieser CacheStorage-Grenze.

### Pixi-Kartenraster auf die tatsächliche iPad-GPU-Auflösung abstimmen (8. November 2026)

**Ursache / kleiner Eingriff:** Nach der ersten iPad-DPR-Begrenzung auf 1,5 berechneten `CardSprite.selectRasterTier` und `PlayerHudCapsule.applyHandFace` die intern gerenderten Kartenflächen weiterhin mit **DPR 2**, obwohl der iPad-Spielfeldrenderer nur 1,5 Pixel pro CSS-Pixel anzeigen konnte. Dadurch konnten einzelne Karten statt der ausreichenden **244-Pixel-Tischvariante** ohne Sichtbarkeitsgewinn eine **488-Pixel-Rasterfläche** reservieren (bei gleicher Form bis zu vierfache Pixelzahl). Commit `e030a1ea68f12e8c5157f8c9de356de79ff29287` verbindet beide tatsächlich rendernden Codepfade über den bereits bestehenden Apple-Mobile-DPR-Wert, den auch `BoardCanvas` verwendet. Der Desktop behält bis zu DPR 2; Karten mit tatsächlichem Bedarf erhalten weiterhin größere Tiers. **Dies ist eine obere Rasterbudget-Korrektur, keine empirisch gemessene Safari-Speicherersparnis.**

**Quell- und E2E-Nachweis:** TypeScript erfolgreich; **234/234 Vitest-Tests in 41 Dateien**, einschließlich des expliziten Vergleichs von 150×210 CSS-Pixeln bei DPR 1,5 (Tier `table`) gegen DPR 2 (`native`). Isolierter kompletter PWA-Neubau mit **38 persönlichen Commander-Decks**, Manifest `f813b926403e82d4f741`, **3.476 Dateien / 402.269.368 Bytes**. Die separat gestartete Caddy-Kandidatenversion auf Port 8099 bestand Service Worker, SharedArrayBuffer, vollständigen Offline-Cache und netzlosen Kaltstart mit iPad-Safari-Kennung in Chromium. Beide WebGL-Kontexte überstanden jeweils ein simuliertes `webglcontextlost`/`webglcontextrestored`, der Spielzustand blieb auch über emulierten Tabwechsel mit Folgeentscheidung bestehen (**0 JS-Seitenfehler**). Eine vollständig offline gespielte Commander-Partie **Anowon gegen Gahiji** erreichte nach **101 Spielaktionen / 72 Sekunden** regulär das Game-over, fünf Sekunden Ergebnisanzeige und Rückkehr ins Menü (**0 JS-Seitenfehler**). Vor der Produktivumschaltung wurden sämtliche **3.476 Manifestdateien in der unveränderlichen Releasekopie einzeln auf Größe und SHA-256** geprüft.

**Aktive Live-Installation und Rückfall:** Ausschließlich die zwei schreibgeschützten Release-Mounts des bestehenden `manabrew-ipad-pwa.service` wurden nach atomarem SHA-/CAS-Abgleich auf `~/.local/share/manabrew-ipad-magic-e030a1ea68f12e8c5157f8c9de356de79ff29287/` geändert. Vorherige systemd-Konfiguration: `~/.local/state/grabowski/manabrew-ipad-deploy-20261108/10-magic-release.before-e030a1e.conf`. Vorgänger `45ad336` bleibt vollständig für Rollback vorhanden. Nach Rollout: Dienst **active/running, enabled, 0 Restarts**; tatsächlicher HTTPS-Origin `https://heim-pc.tail6dbb90.ts.net:8443` antwortete HTTP 200 mit gültigem TLS und COOP/COEP. In einem **frischen Browserprofil auf diesem ausgelieferten HTTPS-Ursprung** bestanden erneut vollständige Offlineinstallation, Kaltstart, beide GPU-Kontextrestaurationen und Tabwechsel mit neuer Forge-Entscheidung, **0 JS-Seitenfehler**. Eine weitere vollständig offline gespielte **Anowon/Gahiji-Partie** endete auf der aktiven HTTPS-Version regulär nach **132 Aktionen / 90 Sekunden**, fünf Sekunden Ergebnissichtbarkeit und Menürückkehr (**0 JS-Seitenfehler**). Linux-Chrome-PWA auf 8088 installierte **38/38 Commander-Decks und 38 Baselines**, startete ohne Netz und öffnete sich erneut fehlerfrei; getrennter Onlineclient und Relay blieben unangetastet. Das **physische iPadOS-26.7.1-Gerät** prüfte die neue Live-Manifestversion über regulär zertifikatsgeprüftes HTTPS mit HTTP 200, **3.476 Dateien / 402.269.368 Bytes**: Juno-Receipt `job-mcp-eeb5c864-7659-4a5c-9869-3776da3c316b`.

**Weiterhin nicht nachgewiesen:** Echte Safari-/Home-Screen-Spielpartie und gemessene WebKit-RAM-Jetsam-Rate auf dem iPad. Der Gerätetest war ein iPad-seitiger HTTPS-Manifestabruf über den Juno-Agenten, kein Safari-UI-Test. Nach vollständigem iPadOS-WebKit-Prozessabbruch fehlt weiterhin die persistierte Forge-AI-Engine-Wiederherstellung. Die neue GPU-Rasterbudget-Verbesserung ist keine Lösung für dieses getrennte Problem.

### Persönliche Commander-Decks und echter Vier-Spieler-Pod: zusätzliche Offline-Abnahme (8. November 2026)

**Breitere Gameplay-Gegenprobe, unverändertes Produktiv-Release:** Auf der tatsächlich installierten HTTPS-PWA (Quellrelease `e030a1e`, Manifest `f813b926403e82d4f741`) starteten mehrere Commander-Partien aus einem bereits vollständig offline vorbereiteten Chromium-Profil mit emuliertem iPad-Safari-User-Agent und **ausgeschaltetem Browsernetzwerk**. Neben der bisherigen Anowon/Gahiji-Abnahme wurden **Arahbo, Roar of the World gegen Rin and Seri, Inseparable** nach **92 UI-Aktionen / 68 Sekunden** sowie **Helga, Skittish Seer gegen Teysa, Opulent Oligarch** nach **150 Aktionen / 107 Sekunden** regulär beendet. Beide behielten das Ergebnis fünf Sekunden sichtbar, kehrten ins Menü zurück und meldeten **0 JavaScript-Seitenfehler**.

**Tatsächlicher Commander-Pod:** `scripts/test-ipad-four-player-full-game-ui.mjs` startete auf derselben produktiven HTTPS-Version **Arahbo gegen drei lokale Forge-AI-Sitze** (mit Rin and Seri als gewähltem Gegendeck) als echten Vier-Spieler-Pod. Der zweite Versuch erreichte ein reguläres Game-over nach **126 UI-Aktionen / 92 Sekunden**, drei Spieler waren eliminiert, Gewinner war **Forge bot 2**. Neun Modalbestätigungen, fünf Sekunden Ergebnisanzeige und Rückkehr zum Menü funktionierten, **0 JavaScript-Seitenfehler**. Ein früherer Versuch lief über 450 Aktionen und endete wegen der bisherigen auf nur 18 unveränderte Statusabfragen begrenzten Test-Stall-Erkennung. Da in einem Pod mehrere Forge-Bots auf dieselbe menschliche Entscheidung folgen, darf ein kurzzeitig unveränderter UI-Prompt nicht mit einem Stillstand gleichgesetzt werden. Die Testhülle setzt deshalb jetzt auf **45 Sekunden ohne beobachtbaren Spielzustandsfortschritt**; der erfolgreiche Folgelauf ist ein neuer Spielverlauf und keine Wiederaufnahme des abgebrochenen Tests.

**Kleinster Testfix:** `scripts/test-ipad-full-game-ui.mjs` kann nun bei `reorder` mit der **existierenden Pixi-Enter-/CONFIRM-ORDER-Aktion** antworten, statt den Engine-Weg zu umgehen. Das wurde durch einen echten Reorder-Prompt im ersten Helga/Teysa-Lauf als fehlender Testzweig erkannt; der abschließende erfolgreiche Zufallslauf benötigte selbst **keine** Reorder-Aktion (`reorders=0`), daher ist dieser UI-Zweig noch nicht separat im Browser verifiziert. Der Vier-Spieler-Test akzeptiert jetzt optional die Safari-UA-Kennung. Dies sind **ausschließlich E2E-Test- und Dokumentationsänderungen**: das bereits produktive PWA-Bundle, die Forge-Engine und die 38 persönlichen Decks wurden nicht erneut gebaut oder geändert. Chromium mit Safari-Kennung bleibt **kein** echter iPadOS-Safari-/Home-Screen-Test.

**Unabhängige ForgeBot-Korrektheitsgrenze:** Die parallele, noch offene [PR #84](https://github.com/alexdermohr/magic/pull/84) behebt in einem optionalen JVM-Patch eine falsch erkannte tödliche Commander-Bedrohung nach gewöhnlichem Blocken. Eine neue **echte Java-RED/GREEN-Gegenprobe am aktuellen PR84-HEAD `503b2fd`** deckte aber den entgegengesetzten Fall auf: ein **2/2-Commander mit Deathtouch + Trample** gegen **Wall of Omens (0/4)** bei 20/21 erhaltenem Commander-Schaden wird vom neuen Patch fälschlich als *nicht tödlich* gewertet. Original-Forge meldete `deathtouchTrample=1`, aktueller PR84-Patch `0`, weil er vier statt des erforderlichen einen dem Blocker zuzuweisenden Schadenspunkts abschätzt. Original und Patch wurden mit gleichem gepinnten Forge-Checkout, JDK 21 und temporärem Klassenoverlay geprüft; das Original fällt umgekehrt bei normalem Blocken falsch positiv auf. Der neue Fall und die benötigte Regression sind unter [PR84 – dokumentierter Gegenbeweis](https://github.com/alexdermohr/magic/pull/84#issuecomment-6723440854) festgehalten. **Kein produktiver ForgeBot-Defaultwechsel auf diesen unvollständig korrigierten Patch.**

## Reproduzierbarer Offline-Build

Vom Stamm des Magic-Repositories:

    cd apps/manabrew
    yarn build:ipad-offline

Der Befehl ruft scripts/build-ipad-offline.sh auf.

Auf dem bereits eingerichteten Heim-PC lässt sich vorhandene Kartenbildkunst für den ersten Build wiederverwenden:

    MANABREW_ART_SOURCE="$HOME/.local/share/manabrew-ipad-personal-v2-20261102" ./scripts/build-ipad-offline.sh

Bereits heruntergeladene Kartenbilder werden unter ~/.cache/manabrew-ipad-art gespeichert und beim folgenden Vite-Rebuild wiederverwendet. Dadurch erzwingt eine Änderung an React/Pixi nicht erneut 3.070 Scryfall-Bilddownloads.

Voraussetzungen: Node.js ab 24 mit Corepack/Yarn, Rust/Cargo inklusive wasm32-unknown-unknown, Podman, Git, Python 3 und entweder Nix oder wasm-pack samt WebAssembly-Linker. Das Skript stellt über Nix bei Bedarf wasm-pack, Binaryen und lld bereit. Python Pillow wird nur beim **Neudownload** bislang fehlender Kartenbilder benötigt. Beim ersten Build werden Forge und noch nicht gecachte Scryfall-Daten über das Internet geholt.

**Aktueller Recovery-Build:** Automatische Forge-Partiewiederherstellung benötigt ein WebImage mit `experimentalInternalAiReplay` und Browser-Checkpoints. Das ältere veröffentlichte Forge-WebImage v3.69.0 unterstützt diese Kombination nicht und verhindert dann bereits den Mulligan. Der Offline-Builder verwendet deshalb standardmäßig die vorhandene Oracle-GraalVM-WebImage-Toolchain (`WEBIMAGE_GRAALVM_HOME`, andernfalls `~/.local/state/manabrew-webimage-toolchain/graalvm-25.3.4.1-dev+0.1`) zum Kompilieren des aktuellen Java-Harness. Alternativ übernimmt `MANABREW_FORGE_WEBIMAGE_DIR` ein bereits kompatibel gebautes Paar aus Launcher und WASM. Vor dem Frontend-Build prüft `yarn verify:forge-browser-resume` die benötigten Fähigkeitsmarker im WebImage; das inkompatible Legacy-Binary wird nicht mehr still als spielfähiges Recovery-Release ausgeliefert. Bei fehlender Toolchain oder inkompatiblem Kandidaten bricht der Build mit nachvollziehbarem Fehler ab. Dies ist eine Buildvoraussetzung, kein Nachweis der physischen iPad-Safari-Funktion.

Das Skript führt in einer Reihenfolge aus:

1. Gepinnte Forge-Quellen und veröffentlichte Forge-WASM-Laufzeit beziehen und verifizieren.
2. Eingefrorene Yarn-Abhängigkeiten installieren, Rust-Protokolltypen und Rust-WASM mit dem Kartenarchiv bauen, TypeScript prüfen und Vite bauen.
3. Den neuen Forge-Worker erhalten, Offline-Setup und Service Worker einbauen und die eigenen aktuellen Magic-Commander-Decks einlesen.
4. Kartenbilder, Mana-Symbole und Kartenrücken aufbereiten; abschließend das inhaltsadressierte Offline-Manifest erzeugen.

Das Ergebnis liegt in apps/manabrew/dist. Der am 4. November 2026 aktualisierte Release 93f37e9d99c05cce8be7 enthält **3.338 Offline-Dateien mit 393.299.876 Bytes**, 35 persönliche Commander-Decks, 1.535 vollständige Kartenbilder, 1.535 separat lokal gespeicherte Artwork-Crops und ein Forge/Rust-Kartenarchiv mit 33.977 Karten. Deckdaten stammen aus decks/*/current.txt im Magic-Repository und verwenden den Metadatencache ~/.cache/manabrew-ipad-scryfall-cards.json (über MANABREW_SCRYFALL_CACHE übersteuerbar; derselbe Pfad wird an Deckgenerator und Bildvorbereitung übergeben). Beim Quellbuild wird VITE_SCRYFALL_ASSET_BASE=/ gesetzt, damit Mana-Symbole und der Kartenrücken über die bereits heruntergeladenen lokalen Dateien geladen werden.

Der frühere Legacy-Patcher scripts/patch-ipad-offline-bundle.mjs bleibt zur Wiederherstellung älterer Release-Bundles erhalten. Er erwartet konkrete Minifizierungssignaturen und ist **nicht** der Quellbuild-Pfad. Das Skript scripts/prepare-ipad-dist.mjs unterstützt dagegen die neue und die ältere Build-Variante.

### Lokal unter Linux starten

Nach dem Build kann der Client auf dem Heim-PC ohne zusätzliche Container auf Loopback gestartet werden:

    node node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port 8095

In Chrome http://127.0.0.1:8095/offline-setup.html öffnen. Der Preview-Server setzt die für Forge-WASM nötigen Cross-Origin-Opener-/Embedder-Header. Für einen dauerhaften Linux-Webdienst Caddy bzw. die vorhandenen Quadlets verwenden, nicht den Vite-Preview-Server zum öffentlichen Server erklären. Die bereinigten Laufzeitvorlagen und die bisherige lokale Kontoanmeldung stehen unter [ops/local-linux](../../apps/manabrew/ops/local-linux/).

Zusätzlich kann auf dem Heim-PC der aus Magic gebaute PWA-Client als Linux-Chrome-App gestartet werden: `install -m 644 apps/manabrew/ops/local-linux/manabrew-magic-offline.desktop ~/.local/share/applications/` (vom Repository-Stamm). Der Menüeintrag **Manabrew (Magic offline)** öffnet über Port 8088 den neuen `?desktop=1`-Startpfad. Bei einem frischen Chrome-Profil werden die rund 375 MiB Programmdateien und die persönlichen Commander-Decks **automatisch** installiert; danach erfolgt die Weiterleitung zur Deckauswahl. Spätere Starts öffnen die Deckauswahl ebenso automatisch, auch bei deaktiviertem Netzwerk. Dieser komplette Ablauf wurde im produktiven Linux-Chrome-Appmodus mit 35 GitHub-Decks, SharedArrayBuffer und echtem Offline-Kaltstart geprüft. Der bisherige Online-/Konto-Client heißt im Menü jetzt **Manabrew (Online / Konto)** (weiter Port 8087), ohne Änderung seiner Service-/Accountdaten. Ein nativer Tauri-Build wurde dadurch nicht erstellt; der lokale PWA-Dienst auf dem Heim-PC muss für den Menüstart erreichbar bleiben.

Die Laufzeit-Relay-Schlüssel sind **nicht** im Repository. Die vorhandenen Linux-Web-/Relay-Dienste und Desktopstarter werden durch den Build nicht ausgetauscht.

**Linux-Webclient, 3. November 2026:** Der bestehende `manabrew-local-web.service` blieb auf dem bisherigen Upstream-Stand (Port 8087), ebenso der Relay auf 9443/9444. Der erste Account-API-Test ergab HTTP 502; das Caddy-Journal belegte einen DNS-Timeout für `api.manabrew.app` im alten Container. Ein Neustart **nur** des Linux-Webdiensts mit unveränderter Quadlet-Konfiguration beseitigte den Fehler: Webclient `/` liefert wieder HTTP 200 mit COOP/COEP, `/api/auth/oauth/github/start` nimmt POST an. Ein tatsächlicher POST mit `mode=signin` und `client=desktop` lieferte auf **8087 und 8088 HTTP 200** mit einer HTTPS-GitHub-Autorisierungsadresse. Damit ist der OAuth-Einstieg über beide lokalen Proxys belegt, **nicht** der abgeschlossene Login, der bestehende Account, eine Decksynchronisierung oder Multiplayer. Credentials und Relay-Schlüssel wurden weder ersetzt noch im Repository gespeichert. Die Linux-Web-/Relay-Dienste wurden bewusst nicht auf eine ungeprüfte neue Version umgestellt.

### Installation der iPad-PWA

Die bereitgestellte HTTPS-Seite /offline-setup.html in Safari öffnen und zum Home-Bildschirm hinzufügen. Den Download aller Offline-Dateien **in der installierten Home-Screen-App** ausführen. Safari und die installierte PWA können getrennte Speicherbereiche haben. Danach WLAN/Mobilfunk ausschalten, die PWA vollständig schließen, wieder öffnen und ein eigenes Commander-Deck gegen die lokale Forge-KI starten.

Das Offline-Solospiel darf nach Installation weder den Heim-PC noch einen öffentlichen Relay benötigen. Online-Multiplayer und Account-Synchronisierung brauchen weiterhin eine Internetverbindung. iPadOS kann den PWA-Cache bei Speicherdruck löschen; bei einem Paket von rund 393 MB bleibt eine echte Speicher-/WebKit-Prüfung auf dem iPad notwendig.

## Tests und nachgewiesene Ergebnisse

Beim Testen des gebauten Webclients sind Cross-Origin-Isolation (COOP/COEP) sowie ein zuvor installierter vollständiger Offline-Cache nötig. Die Playwright-Skripte verwenden PLAYWRIGHT_MODULE, PLAYWRIGHT_CHROMIUM_EXECUTABLE und MANABREW_TEST_PROFILE, wenn diese Umgebungsvariablen gesetzt sind. Der gezielte Browser-Test `yarn test:ipad-offline-hash` prüft auf echten Cache-API-Responses, dass gleich große, aber SHA-256-falsche Assets keinen neuen Offline-Ready-Marker erhalten, ein vorheriger funktionsfähiger Cache nicht gelöscht wird und ein erneuter Download den defekten Zwischenstand repariert. Dieser Test ist von einem vollständigen iPadOS-/WebKit-Nachweis zu unterscheiden.

    node node_modules/vitest/vitest.mjs run
    node scripts/test-ipad-service-worker-cache.mjs
    node scripts/test-ipad-standard-web-navigation.mjs
    python3 scripts/test-ipad-art-crop.py
    node scripts/test-ipad-offline.mjs http://127.0.0.1:8095
    node scripts/test-ipad-fast-relaunch.mjs http://127.0.0.1:8095
    yarn test:ipad-art-upgrade
    yarn test:ipad-forge-selftest
    yarn test:linux-offline-first-run
    node scripts/test-ipad-personal-game.mjs http://127.0.0.1:8095
    node scripts/test-ipad-full-game-ui.mjs http://127.0.0.1:8095
    node scripts/test-ipad-four-player-full-game-ui.mjs http://127.0.0.1:8095
    node scripts/test-ipad-zoom-reset.mjs http://127.0.0.1:8095

**Frisch aus Magic gebauter und geprüfter Stand, 3. November 2026:** Alle 212 Vitest-Tests erfolgreich. Nach vollständig offline vorbereitetem Cache startete der Chromium-Browser ohne Verbindung und fand 35 GitHub-Decks. Drei wiederholte PWA-Starts verwendeten jeweils sechs Cache-Lookups; die manuelle Vollprüfung untersuchte weiterhin alle 3.338 Dateien. Ein Partner-Duell Ardenn/Rograkh gegen Malcolm/Breeches erreichte Starthand, Mulligan, Spielbrett und weitere Aktionen. Im isolierten Caddy-/Podman-Kandidaten erreichte ein vollständiges Solo-Duell Anowon gegen Gahiji nach **105 Spielaktionen** die reguläre Eliminierung; die Ergebnisansicht blieb fünf Sekunden stehen und die Rückkehr ins Menü funktionierte. Der Pinch-Zoom-Test bestätigte den thematisierten Resetknopf, stabile Zoomstellung trotz ResizeObserver-Updates, Touch-Action und die lokal verfügbare Kartenrückseite (HTTP 200). Alle sechs Caddy-E2E-Szenarien (Kaltinstallation, Warmstart, Wiederholung, eigene Partie mit Artwork-Crop, Zoom und vollständiges KI-Spiel) bestanden ohne JavaScript-Seitenfehler. Zusätzlich wurde die echte Tailnet-HTTPS-Origin auf Port 8443 in Chromium neu installiert, bei deaktivierter Verbindung neu geöffnet und ein eigenes Partner-Commander-Duell über Mulligan bis Main 1 erfolgreich gestartet.

**Vorheriger Release aab878beb67218a3c8f2, nach der ersten PR-Review-Nachbesserung:** Echte Caddy-/Podman-Browserprüfung gegen Port 8096 mit lokalem Chrome 156: Neuinstallation und Offline-Kaltstart, 35 persönliche Decks, SharedArrayBuffer und Forge-Worker erfolgreich. Beim Cache-Upgrade blieben ein lokal verändertes Deck (36 statt 35 gespeicherte Decks) und ein nur im vorherigen Cache vorhandenes 38.180-Byte-Kartenbild nach Löschen des alten Caches verfügbar; Offline-Abruf HTTP 200. Die Reparatur klont den Cache-Response vor einer mehrfachen Größenmessung. Der Pinch-Zoom-Reset bestand für Vergrößern und Zurücksetzen einschließlich Touch-Action und Kartenrücken. Drei schnelle Wiederöffnungen brauchten jeweils nur sechs Cache-Lookups, die erzwungene Vollprüfung kontrollierte weiterhin alle 3.338 Dateien. Die vollständige Partie Anowon gegen Gahiji erreichte nach **231 regulären Browser-Eingaben** die Eliminierung, hielt die Ergebnisanzeige fünf Sekunden sichtbar und kehrte ins Menü zurück; JavaScript-Seitenfehler: keine. Ein Partner-Commander-Duell (Ardenn/Rograkh gegen Malcolm/Breeches) bestand Mulligan und den Übergang nach Main 1; der separate JPEG-Artwork-Crop wurde offline dekodiert (626 × 457 Pixel). Alle 212 Vitest-Tests, TypeScript und alle 70 Magic-Python-Tests bestanden. Die E2E-Tests erkennen auch eine Eliminierung bei positiven Lebenspunkten (z. B. durch Commander-Schaden) als reguläres Spielende; das Reveal-Dialog-Confirm erfolgt über den echten Tastatureingabepfad statt über eine variable Pixelposition.

**Live-Origin, 3. November 2026:** Anschließend wurde die unveränderte Distribution unter ~/.local/share/manabrew-ipad-magic-aab878beb67218a3c8f2 bereitgestellt und nur der iPad-PWA-Dienst umgeschaltet. Über https://heim-pc.tail6dbb90.ts.net:8443/offline-setup.html wurden mit Chromium und derselben HTTPS/SNI-Identität alle Dateien installiert, im Offlinemodus neu geöffnet und eine persönliche Partner-Commander-Partie bis Main 1 gespielt. Zusätzlich endete eine vollständig offline durchgespielte Commander-Partie über denselben HTTPS-Origin nach **238 UI-Eingaben** mit natürlicher Eliminierung; das Ergebnis blieb fünf Sekunden sichtbar und die Menü-Rückkehr gelang ohne JavaScript-Seitenfehler. **Lokale Einschränkung:** Der Heim-PC konnte den Tailnet-FQDN per DNS nicht auflösen; für diese Browserprüfungen wurde die nachgewiesene Tailnet-Adresse 100.68.88.111 mittels MANABREW_TEST_HOST_RESOLVER_RULES="MAP heim-pc.tail6dbb90.ts.net 100.68.88.111" nur im Testbrowser zugeordnet. HTTPS-Zertifikats- und Origin-Prüfung blieben erhalten. Daraus folgt kein Nachweis der Namensauflösung auf dem iPad selbst.

**Metadaten-Upgrade, 4. November 2026:** Ein weiterer Reviewbefund zeigte, dass bei unveränderten `current.txt`-Decklisten aktualisierte `art_crop`-Metadaten nicht in bereits installierte, unmodifizierte Decks übernommen wurden. Ein neuer Browser-E2E-Test reproduzierte den Fehler am vorherigen Release aab878beb67218a3c8f2 (RED: `cleanMetadataUpdated=false`). Der Installer prüft jetzt neben dem Decklisten-`sourceHash` auch den Hash des generierten Deckinhalts. Gegen Release 127d23bea1447704bce7 bestand derselbe Test (GREEN): Ein unmodifiziertes GitHub-Deck erhielt seinen separaten Artwork-Crop, ein bewusst lokal bearbeitetes GitHub-Deck blieb unangetastet, ein weiteres rein lokales Deck und dessen nur im alten Cache vorhandenes Bild blieben nach Löschen des Alt-Caches offline erhalten (38.180 Bytes, HTTP 200). Im getrennten Caddy-/Podman-Kandidaten auf Port 8097 bestanden zusätzlich ein vollständiges Forge-Duell bis zur Eliminierung nach **169 UI-Aktionen**, Mulligan und Main 1 mit Partner-Commandern, JPEG-Artwork-Dekodierung, Pinch-Zoom mit Reset, drei schnelle Wiederöffnungen mit je sechs Cache-Lookups und die manuelle Prüfung aller 3.338 Dateien. Für diese kleine HTML-Korrektur wurden die unveränderte geprüfte Forge-/Rust-WASM-Laufzeit und Kartenbilder aus dem vorherigen Release übernommen und das Offline-Manifest neu erzeugt; die komplette Forge-Engine wurde nicht unnötig neu gebaut.

**Vorheriger HTTPS-Liverelease 127d23bea1447704bce7, 4. November 2026:** Die neue unveränderliche Distribution wurde in einem eigenen Verzeichnis installiert und nur der iPad-PWA-Dienst umgeschaltet. Die echte Tailnet-HTTPS/SNI-Origin lieferte HTTP 200 mit COOP/COEP, das neue Manifest meldete exakt 3.338 Dateien und 393.293.447 Bytes. Unter Chromium mit einem bereits installierten Vorgänger-Cache wurde der neue Stand vollständig aktualisiert, danach ohne Netzwerk kalt gestartet und ein persönliches Partner-Commander-Duell über den Mulligan bis Main 1 gespielt. Auch ein **vollständiges Offline-Duell über denselben HTTPS-Origin** endete nach **130 Eingaben** mit natürlicher Eliminierung, fünf Sekunden stabiler Ergebnisanzeige und erfolgreicher Rückkehr ins Menü, ohne JavaScript-Seitenfehler. Mangels lokaler MagicDNS-Auflösung blieb für die Test-Chromium-Instanz die vorab geprüfte Host-Zuordnung `MANABREW_TEST_HOST_RESOLVER_RULES="MAP heim-pc.tail6dbb90.ts.net 100.68.88.111"` notwendig; TLS/SNI- und Origin-Identität blieben unverändert. Dies ist kein physischer iPadOS-/WebKit-Test.

**Baselinelose Altdeck-Migration und neuer Live-Release f7283c87075ae778e0d8, 4. November 2026:** Bei PWA-Installationen aus der Zeit vor den GitHub-Deck-Baselines wurden korrigierte Artwork-Crops bisher nicht übernommen. Ein erweiterter Browserregressionstest reproduzierte den Fehler am vorherigen Live-Release 127d23bea1447704bce7 (RED: `legacyMetadataUpdated=false`). Der Installer erkennt jetzt ausschließlich das alte Muster `art_crop === normal`: Nur wenn der Deckinhalt nach der reinen Crop-Normalisierung vollständig mit der neuen GitHub-Version übereinstimmt, wird das importierte Deck aktualisiert und eine Baseline angelegt. Jede andere Änderung, einschließlich eigener Deckbeschreibungen, bleibt geschützt. Derselbe Test bestand mit Release f7283c87075ae778e0d8 (GREEN: `legacyMetadataUpdated=true`, `legacyEditPreserved=true`); außerdem blieben aktuelle Baseline-Decks mit und ohne lokale Änderungen korrekt, ein rein lokales Deck sowie sein 38.180-Byte-Altbild nach Cachelöschung erhalten. Der Bildabruf ohne Netzwerk ergab HTTP 200.

**Produktionsnahe Browser-E2E:** Unter Caddy/Podman auf Port 8099 bestanden das vollständig offline durchgespielte Forge-Duell Anowon gegen Gahiji nach **160 Spielaktionen** inklusive stabiler Game-over-Anzeige und Rückkehr ins Menü, Partner-Commander mit Siebenkarten-Mulligan bis Main 1, separate JPEG-Artwork-Crops, Pinch-Zoom/Reset und drei schnelle Wiederöffnungen mit jeweils sechs Cacheabfragen. Die manuelle Vollprüfung kontrollierte alle 3.338 Offline-Dateien. Lediglich der Installer und das inhaltsadressierte Manifest wurden neu erzeugt; die bisher geprüfte Rust-/Forge-WASM-Laufzeit und die Bilder wurden unverändert wiederverwendet.

**Vorheriger Tailnet-HTTPS-Nutzerweg (f7283c):** Die statische Distribution liegt unter `~/.local/share/manabrew-ipad-magic-f7283c87075ae778e0d8/dist`; nur die beiden schreibgeschützten systemd-Mountpfade wurden umgestellt. Über `https://heim-pc.tail6dbb90.ts.net:8443` ist Release f7283c87075ae778e0d8 mit 393.295.542 Bytes tatsächlich erreichbar. Die Cachemigration mit unveränderten GitHub-Decks, zwei unterschiedlichen lokal veränderten Decks, fehlenden Baselines und altem Kartenbild wurde **über diesen echten HTTPS-Origin** erneut offline erfolgreich geprüft. Eine vollständige Offline-Partie Anowon gegen Gahiji endete darüber nach **130 Spielaktionen**, fünf Sekunden Ergebnisanzeige und erfolgreicher Menürückkehr ohne Seitenfehler. Für den Testbrowser wurde weiterhin nur eine Host-Resolver-Regel für den lokalen MagicDNS-Ausfall verwendet; auf einem physischen iPad wurde weder Safari noch die tatsächliche Dauerpersistenz des Home-Screen-Speichers überprüft.

**Forge-Selbsttest korrigiert (vorheriger Release 1ededb4aa71e5a253284, 4. November 2026):** Der vorherige Diagnoseknopf nutzte fälschlich einen Modul-Worker ohne Launcher-/WASM-URLs und meldete dadurch, dass Forge nicht starten könnte. Nach einem reproduzierten Offline-RED-Fehler bootet die Diagnose mit klassischem Worker, den gehashten Runtime-Assets und lokaler Forge-KI. Derselbe Browser-E2E-Test bestand offline bis zum echten Mulligan (GREEN). Eine normale komplette Commander-Partie endete nach 212 Browseraktionen mit natürlicher Eliminierung und Menürückkehr ohne JavaScript-Seitenfehler; auch über die echte HTTPS-Origin wurde ein vollständiges Duell erfolgreich abgeschlossen. Das vorherige Release bleibt als Rückfallstand erhalten.

**Linux-Autostart und Anmeldung (aktiver Release 93f37e9d99c05cce8be7, 4. November 2026):** Die neue Linux-Desktopdatei startet mit `?desktop=1`, erkennt den Linux-Browser, zeigt keine iPad-Installationshinweise und bereitet die 3.338 Dateien sowie alle 35 Decks ohne manuelle Klicks vor. Ein **frisches** Chrome-Profil erreichte nach dem Download direkt die eigene Deckauswahl; mit deaktiviertem Netzwerk bestanden Kaltstart und erneutes Öffnen. Derselbe Weg wurde anschließend auf dem **aktiven 8088-Dienst** in einem Chrome-Appfenster erneut erfolgreich durchlaufen. Mit emuliertem iPad-User-Agent bleibt das alte Safari-/Home-Screen-Setup bewusst manuell.

Der unter Linux berichtete Dialog **„Sign-in methods could not be loaded“** wurde ursächlich untersucht: Der bereits laufende lokale Altclient auf Port 8087 liefert im frischen Chromium die GitHub-, Discord- und E-Mail-Methoden tatsächlich (GET `/api/auth/providers` = HTTP 200); die Anzeige war dort nicht reproduzierbar. Der neue 8088-PWA-Container meldete dagegen reproduzierbar HTTP 502. Das Caddy-Journal zeigte einen **DNS-Timeout für `api.manabrew.app`**, weil der Container statt des funktionierenden Routers nur nicht erreichbare Ausweichresolver verwendete. Der Dienst nutzt jetzt ausdrücklich den vorab am 8087-Client nachgewiesenen Router-DNS `192.168.178.1` (`podman run --dns 192.168.178.1`). Der versionierte PWA-Builder setzt außerdem `window.__MANABREW_RUNTIME__.hubApiUrl = "/"`, damit Account-Methoden über den vorhandenen Same-Origin-`/api/*`-Proxy und nicht per blockierter Cross-Origin-Anfrage geladen werden. Der getrennte Podman/Caddy-Kandidat und **beide Live-Dienste** antworteten danach jeweils mit HTTP 200 und aktivierten GitHub-, Discord- und E-Mail-Methoden. Die 8088-Auth-Abfrage bestand auch im realen Chromium-Kontext. Dies ist ein Nachweis der Providerabfrage, **kein** abgeschlossener OAuth-Login oder Deck-Sync.

Der unveränderliche 93f37e-Build enthält 3.338 SHA-256-geprüfte Dateien mit zusammen 393.299.876 Bytes. Am getrennten Caddy-Kandidaten bestanden die Offline-Cropmigration auch für Legacy-Decks ohne Baseline, der Erhalt zweier absichtlich bearbeiteter Decks, eines lokalen Decks und seines 38.180-Byte-Kartenbilds nach Cachewechsel, der Forge-Selbsttest bis Mulligan, Pinch-Zoom und eine vollständige Forge-Partie Anowon gegen Gahiji mit **181 UI-Aktionen**, Game-over-Anzeige und Rückkehr zum Menü ohne Seitenfehler. Die Rust-/Forge-WASM-Artefakte und Kartenbilder wurden für diese lokale HTML-/Konfigurationskorrektur nicht neu gebaut.

**Live-HTTPS-Gegenprobe für 93f37e:** Über `https://heim-pc.tail6dbb90.ts.net:8443` wurde auch das aktuelle, über HTTPS/SNI ausgelieferte Paket im Chromium-Browser vollständig installiert. Nach Cacheupgrade blieben korrigierte GitHub-Crops, zwei verschiedene lokal geänderte Decks, ein lokales Deck und dessen 38.180-Byte-Bild ohne Netzwerk erhalten. Anschließend endete ein vollständiges Offline-Commander-Spiel Anowon gegen Gahiji auf diesem **produktiven HTTPS-Origin** nach **206 UI-Aktionen** regulär; die Ergebnisanzeige blieb fünf Sekunden sichtbar, die Rückkehr ins Menü gelang, und es traten keine JavaScript-Seitenfehler auf. Für die lokale Browserprobe wurde wegen nicht funktionierender Heim-PC-MagicDNS-Auflösung ausschließlich die frühere Host-Resolver-Regel verwendet; die echte HTTPS-/SNI-Identität blieb gültig. Ein physisches iPad/Safari wurde weiterhin nicht geprüft.

Die zwei anfangs blockierenden Forge-Informationsprompts (KI-Kartenwarnung und Würfelereignis) werden nur **beim Spielstart** automatisch quittiert. Spätere informative Spielentscheidungen werden weiterhin der Oberfläche übergeben. Der Offline-Vorladevorgang blockiert den Spielfeldstart nicht mehr bis sämtliche Decktexturen fertig sind. Der manuelle Cache-Gesamttest bleibt verfügbar.

### Laufender Release und Rückfall

Der iPad-HTTPS-Livedienst (Tailnet-Port 8443, Weiterleitung auf Loopback-Port 8088) verwendet jetzt die statische, bei der Bereitstellung unverändert kopierte Distribution unter ~/.local/share/manabrew-ipad-magic-93f37e9d99c05cce8be7/dist. Die Caddy-Konfiguration wurde aus dem versionierten apps/manabrew/ops/manabrew-ipad.Caddyfile in diesen Release kopiert. Der bestehende systemd-Benutzerdienst wird ausschließlich durch ~/.config/systemd/user/manabrew-ipad-pwa.service.d/10-magic-release.conf übersteuert. Seine ursprüngliche Unit, der ältere 269-MB-PWA-Release und der Linux-Web-/Relay-Betrieb bleiben erhalten.

Schneller Rückfall auf den unmittelbar vorherigen und geprüften Magic-Release 1ededb4aa71e5a253284 (nur bei belegtem kritischem Fehler):

    sed -i 's/manabrew-ipad-magic-93f37e9d99c05cce8be7/manabrew-ipad-magic-1ededb4aa71e5a253284/g' ~/.config/systemd/user/manabrew-ipad-pwa.service.d/10-magic-release.conf
    systemctl --user daemon-reload
    systemctl --user restart manabrew-ipad-pwa.service

Falls auch 1ededb tatsächlich fehlschlägt, kann durch denselben Austausch zunächst auf f7283c87075ae778e0d8, dann 127d23bea1447704bce7 und schließlich die älteren bewahrten Versionen zurückgegangen werden. Der separat ergänzte DNS-Parameter bleibt beim reinen Versionswechsel erhalten. Erst wenn auch dieser Stand nachweislich scheitert, den Override deaktivieren und die ursprüngliche Unit aktivieren:

    mv ~/.config/systemd/user/manabrew-ipad-pwa.service.d/10-magic-release.conf ~/.config/systemd/user/manabrew-ipad-pwa.service.d/10-magic-release.conf.disabled
    systemctl --user daemon-reload
    systemctl --user restart manabrew-ipad-pwa.service

**Prüfgrenzen:** Die Tests, einschließlich der erfolgreichen echten HTTPS/SNI-Origin (mit lokaler DNS-Zuordnung), wurden unter Chromium auf Linux mit emulierten Touch-Gesten durchgeführt, **nicht** auf physischem iPadOS/Safari WebKit. Die lokale Offlinefähigkeit ist nachgewiesen, die tatsächliche langfristige Speicherpersistenz im installierten iPad-Home-Screen-WebKit und dessen Touch-Rendering dagegen noch nicht. Die native Tauri-Linux-Verpackung und die Online-Account-/Multiplayer-Wege des neuen Builds wurden nicht Ende-zu-Ende getestet.


### Produktiv-Release 32e6d409 mit ManaBot-Korrekturen, 5. November 2026

**Quellstand:** `32e6d409075c900d44d3d0d15d0454c5d512007c` aus dem von PR #74 abhängigen PR #76. Bei der Bereitstellung waren beide PRs noch offen; die Release-Kopie ist davon unabhängig. Die neue Quelle wurde vollständig zu einer PWA gebaut (Rust-WASM, TypeScript/Vite, gepinnte Forge-WebImage) und in `~/.local/share/manabrew-ipad-magic-32e6d409075c900d44d3d0d15d0454c5d512007c/dist` abgelegt. Die Caddy-Konfiguration wurde unverändert vom vorherigen Release übernommen und gegen `ops/manabrew-ipad.Caddyfile` verglichen. Sämtliche **3.346 Dateien** des Manifests `4ec5c51b22ef9925f98b` wurden bei der Release-Kopie einzeln auf Größe und SHA-256 geprüft; das Manifest meldet **393.795.867 Bytes**. Das Paket enthält 35 eigene Commander-Decks und lokale Kartenbilder/Crops.

**Produktiver Nutzerweg:** Ausschließlich die zwei schreibgeschützten Release-Mountpfade im systemd-Benutzerdropin `manabrew-ipad-pwa.service.d/10-magic-release.conf` wurden auf diesen Release geändert. Der alte Release `93f37e9d99c05cce8be7` bleibt erhalten, die alte Dropin-Version liegt unter `~/.local/state/manabrew-release-backup/20261105-32e6d40-before.conf` (SHA-256 `266502461d30edd82d8b4de80bf335e3c9d5be84658aa51fa2202d7e309519b9`). Nach `daemon-reload` und Neustart von **nur** `manabrew-ipad-pwa.service` war der Dienst wieder `active/running`. Port 8088 lieferte das neue Manifest mit COOP/COEP. Auch die echte Tailnet-HTTPS-Origin `https://heim-pc.tail6dbb90.ts.net:8443` antwortete mit HTTP 200, gültiger TLS-/SNI-Identität und COOP/COEP.

**Frische Browserprüfungen auf der ausgelieferten Version:** Die PWA wurde über den echten HTTPS-Ursprung in einem neuen Chromium-Profil vollständig installiert; ohne Netzwerk ließ sie sich erneut öffnen und zeigte die eigenen Commander-Decks, ohne JavaScript-Seitenfehler. Nach Auswahl von `ManaBot` über die echten App-Einstellungen und Prüfung des persistierten `aiController=manabot` endete eine vollständig offline gespielte Partie **Anowon gegen Gahiji nach 93 UI-Aktionen** regulär durch Eliminierung; die Ergebnisanzeige blieb fünf Sekunden sichtbar, die Rückkehr zum Menü gelang, Seitenfehler: **0**. Zuvor waren im isolierten Kandidaten vollständige Offline-Spiele gegen Forge (130 UI-Aktionen) und ManaBot (131 UI-Aktionen) regulär beendet worden; alle **212 Frontend-Tests** bestanden. Dies ist ein Gameplay-Nachweis, keine statistisch gesicherte Verbesserung der KI-Spielstärke.

**Linux und Bestandsdaten:** Auf dem aktiven 8088-Dienst bestand ein frischer Linux-Chrome-App-Erststart einschließlich automatischem Download, 35 von 35 GitHub-Decks und Baselines, vollständigem Offline-Kaltstart, erneutem Öffnen und korrekter Linux-Installationsansicht (keine JavaScript-Seitenfehler). Die Kontoanbieterliste wurde auf **8088 und 8087** jeweils mit HTTP 200 für GitHub, Discord und E-Mail geladen; ein abgeschlossener Login oder eine Decksynchronisierung ist damit nicht bewiesen. Über die echte HTTPS-Origin bestand außerdem ein simulierter Cache-/Deck-Upgrade-Test mit **35 unveränderten GitHub-Decks und einem lokalen Deck**, Schutz zweier lokaler Bearbeitungen, Übernahme der verbesserten Artwork-Crops auch bei alten Decks ohne Baseline sowie Erhalt eines alten **38.180-Byte-Bildes**, offline HTTP 200.

**Physisches iPad:** Der gekoppelte Juno-Agent auf einem iPad mit iPadOS 26.7.1 löste den Tailnet-Namen ohne lokale DNS-Umgehung auf `100.68.88.111` auf und bestätigte über natives, zertifikatsgeprüftes HTTPS die Installationsseite und das Manifest (je HTTP 200; Versionskennung und 3.346 Einträge stimmen). Ein vollständiger Safari-/WebKit-Home-Screen-Spieltest oder dauerhaft persistenter iPad-Cache ist damit **noch nicht** belegt; die vollständigen Offline-Spiele wurden in Chromium durchgeführt.

**Rückfall:** Falls ein realer Fehler dieses Releases nachgewiesen wird, die archivierte vorherige Dropin-Datei zurückkopieren und ausschließlich den PWA-Benutzerdienst neu laden/starten:

    cp ~/.local/state/manabrew-release-backup/20261105-32e6d40-before.conf ~/.config/systemd/user/manabrew-ipad-pwa.service.d/10-magic-release.conf
    systemctl --user daemon-reload
    systemctl --user restart manabrew-ipad-pwa.service

Der bisherige Linux-Online-Client (8087), Relay, Accountdaten und persönliche Deckspeicher wurden durch das Release nicht umgestellt.

### Produktivrelease 1a99374 mit Netto-X-Mana, 5. November 2026

Der im [ManaBot-PR #76](https://github.com/alexdermohr/magic/pull/76) veröffentlichte Quellstand `1a99374df729354aaccdbe0e35ff60354adb6428` behebt zusätzlich die Überschätzung kostenpflichtig erzeugten Manas bei X-Zaubern (zum Beispiel bei Signets). **22/22 Rust-Tests** bestanden; in **24/24** direkten A/B-Commander-Partien gab es reguläre Ergebnisse (14:10 Siege für den neuen Bot, keine statistisch gesicherte allgemeine Spielstärkensteigerung). Ein vollständig aus den Quellen neu gebauter PWA-Kandidat wurde im isolierten Caddy-Browser offline installiert, einschließlich eines regulär beendeten ManaBot-Solospiels nach **161 UI-Aktionen**. Ein anderer Zufallsdurchlauf überschritt die sechsminütige Testgrenze, ohne eine bestimmte KI-Ursache nachzuweisen.

Das unter `~/.local/share/manabrew-ipad-magic-1a99374df729354aaccdbe0e35ff60354adb6428/dist` unveränderlich abgelegte Release enthält **3.346 einzeln SHA-256-geprüfte Offline-Dateien**, **393.797.601 Bytes**, Manifestkennung `f62fdd1039d42fc1230e` und 35 persönliche Commander-Decks. Die bestehende Caddy-Konfiguration und der DNS-Proxy blieben unverändert. Nach atomarem Wechsel ausschließlich der beiden read-only-Mountpfade des `manabrew-ipad-pwa.service` bestätigten systemd (`active/running`), Port 8088 und die echte TLS-/SNI-Origin `https://heim-pc.tail6dbb90.ts.net:8443` die neue Version mit HTTP 200 und COOP/COEP.

**Frischer E2E auf dem produktiven HTTPS-Ursprung:** Eine vollständige Neuinstallation in Chromium mit darauf folgendem Offline-Kaltstart bestand ohne Seitenfehler. Über die sichtbare Settings-Oberfläche wurde `aiController=manabot` gesetzt und mit der Manifestversion abgeglichen. Eine anschließend vollständig offline gespielte Commander-Partie Anowon gegen Gahiji endete nach **100 UI-Aktionen** regulär durch Eliminierung, mit fünf Sekunden erhaltener Ergebnisanzeige, Menürückkehr und **0 JavaScript-Seitenfehlern**. Ein frisches Linux-Chrome-App-Profil bereitete alle 35 GitHub-Decks automatisch vor und bestand den Offline-Kaltstart und erneutes Offline-Öffnen. Die Cacheupgrade-Regression bewahrte zwei lokale Deckänderungen, ein eigenes Deck und dessen altes **38.180-Byte-Kartenbild**. Der gekoppelte physische iPad-Agent löste den Tailnet-Namen auf und bestätigte die neue Version samt Manifest über natives, zertifikatsgeprüftes HTTPS; **eine Safari-/Home-Screen-Partie und die langfristige WebKit-Cachepersistenz sind weiterhin nicht bestätigt**.

**Rückfall auf den unmittelbar zuvor geprüften Release `32e6d40`:** Das exakte vorherige systemd-Dropin liegt unter `~/.local/state/manabrew-release-backup/20261105-1a99374-before.conf` (SHA-256 `c1ac7b9a63d454300d88e805db9c8f4e775fcd0e1fb3d11d0a7f1e79cfffd968`). Nur bei nachgewiesenem Fehler zurückkopieren und ausschließlich den PWA-Dienst neu laden:

    cp ~/.local/state/manabrew-release-backup/20261105-1a99374-before.conf ~/.config/systemd/user/manabrew-ipad-pwa.service.d/10-magic-release.conf
    systemctl --user daemon-reload
    systemctl --user restart manabrew-ipad-pwa.service

PR #74 und der von ihm abhängige PR #76 waren bei dieser Auslieferung weiterhin offen; ein getesteter Live-Build ist kein GitHub-Merge. Der Konto-/Relay-Dienst auf Port 8087 und die Kontoanmeldung wurden durch dieses Update nicht verändert.

### Produktivrelease 32da4ed mit korrigierten Opferkosten, 5. November 2026

**Build und Karten:** Aus Quellcommit `32da4ed727b40809fdc85184eb7d91391644aa50` wurde die vollständige Offline-PWA mit gepinnter Forge-WebImage, Rust-WASM und 35 persönlichen Commander-Decks neu gebaut. Der unveränderliche Release liegt unter `~/.local/share/manabrew-ipad-magic-32da4ed727b40809fdc85184eb7d91391644aa50/dist`; Manifest `ebea563278331d874713`, **3.346 Dateien**, **393.798.030 Bytes**. Bei der Kopie wurden alle Manifestdateien einzeln anhand Größe und SHA-256 geprüft. Der bisherige produktive Release `1a99374` wurde nicht gelöscht.

**Ursache und Tests:** Der neue X-Mana-Schätzer überschätzte zuvor `Phyrexian Altar`, wenn keine Kreatur zum Opfern vorhanden war. Der Fix ignoriert Ressourcen mit ungesicherten Fremdopfer-, Discard-/Exil- oder sonstigen Zahlungskosten und behält belegbare Selbstopfer-Manaquellen wie Treasure und Lotus Petal. **24/24 Rust-Tests** bestanden. 24 direkte Commander-A/B-Partien gegen den vorigen Bot endeten regulär: mit der persönlichen Marchesa-Liste (enthält Phyrexian Altar) und Helga 8:4, mit Magar und Malcolm/Breeches 6:6, insgesamt **14:10**. Ein statistisch gesicherter allgemeiner Spielstärkenvorteil folgt daraus nicht; die Opferkosten-Schätzung ist bei fremden Opferressourcen bewusst konservativ.

**Vollständiger Nutzerweg:** Die Version wurde im isolierten Caddy-Kandidaten neu installiert, offline kaltgestartet und gegen den über die UI gewählten ManaBot nach **140 regulären Eingaben** bis zur Eliminierung gespielt (fünf Sekunden Ergebnisanzeige, Rückkehr ins Menü, **0 Seitenfehler**). Danach wurden allein die beiden read-only-Release-Mountpfade des bestehenden `manabrew-ipad-pwa.service` auf das neue, vollständig überprüfte Verzeichnis umgestellt; DNS, Caddy-Konfiguration und sonstige Dienste blieben unverändert. Der Dienst war danach `active/running`; Port 8088 lieferte das genaue neue Manifest mit COOP/COEP und die echte Tailnet-HTTPS-/SNI-Adresse war mit HTTP 200 erreichbar.

**Produktive End-to-End-Gegenprobe:** Ein neues Chromium-Profil installierte über `https://heim-pc.tail6dbb90.ts.net:8443` alle Offline-Dateien, startete bei abgeschaltetem Netzwerk neu, zeigte die 35 Commander-Decks und aktivierte ManaBot über die sichtbaren Einstellungen (`aiController=manabot`). Das vollständige Offline-Spiel Anowon gegen Gahiji endete über diese echte HTTPS-Origin nach **87 UI-Aktionen** durch Eliminierung, hielt die Ergebnisansicht fünf Sekunden stabil und kehrte ohne JavaScript-Seitenfehler ins Menü zurück. Der frische Linux-Desktop-Erststart über Port 8088 installierte alle 35 Decks automatisch; Offline-Kaltstart, erneutes Öffnen, korrekte Linux-Installationsansicht und JavaScript-Fehlerfreiheit wurden bestätigt.

**Physisches iPad und Grenzen:** Der gekoppelte Juno-Agent auf dem iPad verifizierte nach dem Update die reale Tailnet-MagicDNS-Auflösung, gültiges HTTPS, COOP/COEP und das exakt passende Manifest `ebea563278331d874713` mit 3.346 Einträgen. **Kein physischer Safari-/WebKit-Home-Screen-Spieltest** wurde ausgeführt; die langfristige Offline-Cachepersistenz auf iPadOS bleibt ungeprüft. GitHub-PR #74 und der davon abhängige PR #76 sind weiterhin offen; ein laufender Produktivrelease ist kein Merge.

**Rückfall:** Die direkte Vorgängerversion `1a99374` und das exakte vorherige Dropin `~/.local/state/manabrew-release-backup/20261105-32da4ed-before.conf` (SHA-256 `61595d488498f57a2477bce36b7c1bf41889af7932c164997b776e73674de21d`) sind erhalten. Bei nachgewiesenem Betriebsproblem nur die frühere Konfiguration wiederherstellen und den PWA-Dienst neu starten:

    cp ~/.local/state/manabrew-release-backup/20261105-32da4ed-before.conf ~/.config/systemd/user/manabrew-ipad-pwa.service.d/10-magic-release.conf
    systemctl --user daemon-reload
    systemctl --user restart manabrew-ipad-pwa.service

Der separate Linux-Online-/Account-Client auf Port 8087 und der Relay wurden durch diese PWA-Umschaltung nicht verändert.


### Produktive PWA `b9eb3af` und neue ManaBot-X-Mana-Regression, 6. November 2026

**Live-Befund vor weiteren Änderungen:** `manabrew-ipad-pwa.service` lief mit den beiden schreibgeschützten Mounts des unveränderlichen Releases `~/.local/share/manabrew-ipad-magic-b9eb3af80dfa6b14a6516b782617b598f977b2da` (Manifest `696c0a29a2a0c0684384`, 3.346 Offline-Dateien, 35 persönliche Commander-Decks). Port `127.0.0.1:8088` war erreichbar; das Offline-Manifest wurde über die HTTPS-/SNI-Adresse auf Port 8443 mit HTTP 200 und den vorgesehenen COOP-/COEP-Headern ausgeliefert. Die direkte MagicDNS-Auflösung auf dem Host war bei der Prüfung nicht verfügbar; die SNI-Route wurde deshalb mit expliziter Tailnet-IP geprüft. Der vorherige Release `32da4ed727b40809fdc85184eb7d91391644aa50` und die Rückfallkonfiguration `~/.local/state/manabrew-release-backup/20261106-b9eb3af-before.conf` sind vorhanden.

**Neue Ursache in PR #76:** Beim Klassenverzauberungs-Text von *Alchemist's Talent* wertete `SimpleAi::net_mana_from_text` die innerhalb von Anführungszeichen an *Treasure*-Spielsteine verliehene Manafähigkeit fälschlich als eigene Manaquelle der Verzauberung. Der Schätzer zählt jetzt keine innerhalb eines Zitats beginnende, fremdverliehene Manafähigkeit. Eine Regression bestätigt, dass die Klasse selbst dafür null Mana liefert und eine echte eigene Land-Manafähigkeit daneben erhalten bleibt. Das ändert nur die konservative X-Mana-Abschätzung, keine Forge-Regel.

**Frische Prüfungen:** **27/27 Rust-Unit-Tests**, Rustfmt-Check und `git diff --check` erfolgreich. Ein neues, isoliertes ManaBot-WASM-Paket wurde aus diesen Rust-Quellen mit `wasm-pack --release` erstellt unter `~/.local/state/manabrew-mana-quoted-fix-wasm-20261106`. Mit exakt diesem Paket und der bestehenden Browser-Forge-Engine wurden acht echte, sitzrotierte Zweispieler-Commander-Partien gespielt: Anowon/Helga (Seeds 38211–38214) **4/4 `game:over`, ManaBot gegen Forge 2:2**; Magar/Malcolm-Breeches (Seeds 38215–38218) **4/4 `game:over`, ebenfalls 2:2**. Keine Zeitüberschreitung in den gültigen Serien. Die ManaBot-Zahlungsabbruchmetrik war nicht generell null; dies ist ein Integrationsbeleg, **keine belastbare Verbesserung der Siegquote**. Ein vorbereitender Lauf mit falsch eingegebenem Piraten-Deckslug scheiterte sofort an der Deckauflösung; er zählt nicht zu den acht gültigen Partien und wurde mit dem korrekten Slug wiederholt.

**Nachtrag zu PR #76, 6. November 2026 – Urza's Saga:** Der Review des bisherigen Alchemist's-Talent-Filters zeigte einen Gegenfehler: `Urza's Saga` verleiht sich nach Kapitel I die zitierte Fähigkeit `{T}: Add {C}` selbst; diese gehört beim X-Mana-Schätzer zum Land, anders als die an andere Objekte verliehene Treasure-Fähigkeit. `SimpleAi::net_mana_from_text` erkennt die explizite Selbstverleihung anhand des Kartennamens, ohne allgemeine Zitate freizuschalten. Die gezielte Regression prüft Kapitel I, das Folgetext-Beispiel sowie beide Fremdverleihungs-Gegenproben. **29/29 Rust-Unit-Tests** und Rustfmt wurden mit bereits vorhandener Nix-Toolchain geprüft. Dieser Nachtrag ist zunächst **Rust-Quellcode und Test**, noch keine neue, produktiv ausgelieferte ManaBot-WASM-Version und kein zusätzlicher Siegquotennachweis.

**Grenze:** Der neu kompilierte ManaBot-Fix ist zunächst nur im isolierten WASM getestet, **nicht** im laufenden Release `b9eb3af` ausgerollt. Der bisherige produktive Offline-Nutzerweg bleibt unverändert; ein physisches Offline-Commander-Spiel mit installiertem iPad-Safari/WebKit-Home-Screen-Client ist weiterhin nicht nachgewiesen. GitHub-Integration, ein produktiver neuer Release und Forge-Java-WebImage-Neubuild müssen separat verifiziert werden.


### Isolierter PWA-Kandidat mit eigener Forge-WebImage-KI, 6. November 2026

**Quellen und Build:** PR #77 wurde mit dem aktualisierten PR #76 einschließlich des ManaBot-Fixes `d609dc9` auf `9df58feb71b7da13d5c47fa30d6a94bc93da7bac` konvergiert. Für den Forge-Pin `be9e0c8a5b561ae3e909c2f9a8bdac0a7fa2b097` erzeugte der vorhandene Oracle-GraalVM-WebImage-Buildpfad (Upstream-CI-Pin `jdk-25i3-25.0.4.1-ea.03`, GCC und Binaryen über Nix) mit dem versionierten `forge-ai-commander-pressure.patch` ein neues Browser-WASM: **86.206.076 Bytes**, SHA-256 `412fe56c89068e45d83ab4c36a18ebf8e5357ef1af9f9aed9839e679b2e6ce75`. `MANABREW_FORGE_AI_PATCH=commander-pressure` aktiviert die Strategieänderung beim Java- und WebImage-Build; ein EXIT-Trap setzt die gepinnte Java-Quellkopie zurück. `MANABREW_FORGE_WEBIMAGE_DIR` erlaubt dem Offline-Builder, explizit diese zwei frisch kompilierten Forge-Browserartefakte zu verwenden. Ohne Opt-in gilt weiterhin die geprüfte unveränderte Forge-WebImage-Version.

**Reproduzierbare Befehle** (von `apps/manabrew`, bei installierter GraalVM-WebImage-Toolchain und Nix/Node/Rust-Voraussetzungen):

```sh
nix shell nixpkgs#maven nixpkgs#binaryen nixpkgs#gcc nixpkgs#openssl nixpkgs#pkg-config --command \
  env WEBIMAGE_GRAALVM_HOME=/pfad/zur/oracle-graalvm \
  MANABREW_FORGE_AI_PATCH=commander-pressure scripts/build-forge-wasm.sh
MANABREW_FORGE_WEBIMAGE_DIR="$PWD/forge-harness/native/wasm" ./scripts/build-ipad-offline.sh
```

**Kandidat statt Produktivwechsel:** Der vollständig aus dem gemeinsamen PR-Stand gebaute Offline-Kandidat hat Manifestversion `5ecaf9e6446438062c0d`, **3.346 Offline-Dateien** mit insgesamt **393.985.028 Bytes** und **35 persönliche Commander-Decks**. Bei getrennter Installation auf `127.0.0.1:8099` mit COOP/COEP bestand Chromium 156 nach frischer Cachevorbereitung den Offline-Kaltstart, die Linux-Desktop-Auto-Installation aller 35 Decks und den erneuten Linux-Kaltstart; keine JavaScript-Seitenfehler. Der Forge-Selbsttest erreichte offline eine echte Mulligan-Entscheidung. Die anschließende vollständige UI-Partie **Anowon gegen Gahiji** endete nach **145 Eingaben** durch Eliminierung, zeigte das Ergebnis fünf Sekunden stabil und kehrte fehlerfrei ins Menü zurück (Exitcode 0). Das ist ein Chrome-/Chromium-Nachweis, **kein physischer iPadOS-/WebKit-Test**.

**Headless-Bench und Grenzen:** Vier Zweispieler-Partien mit diesem neuen Forge-WebImage endeten regulär, vier Vier-Spieler-Partien hatten **3 reguläre Ergebnisse und 1 Timeout bei 300 Sekunden**. Keine statistisch nachgewiesene höhere Siegquote. Der lokale Forge-Lehrerexport mit dem neuen WebImage muss gesondert geprüft werden. Auf Port `127.0.0.1:8088` und über die produktive HTTPS-Origin bleibt das zuvor geprüfte, unveränderliche Release `b9eb3af80dfa6b14a6516b782617b598f977b2da` aktiv. Der Release `32da4ed727b40809fdc85184eb7d91391644aa50` und die vorherige Konfiguration unter `~/.local/state/manabrew-release-backup/20261106-b9eb3af-before.conf` bleiben als Rückfall erhalten. Kein produktiver Neustart und kein Account-/Relay- oder Linux-Online-Client-Wechsel wurde für diesen Test durchgeführt.


### Produktivrelease 7198ebf mit eigenem Forge-WebImage, 6. November 2026

**Auslieferung:** Der getestete Forge-WebImage-Build aus Git-Commit `7198ebf5a6f1c15c9ceaaa61009b058784dc6ccd` ist jetzt als separate Releasekopie unter `~/.local/share/manabrew-ipad-magic-7198ebf5a6f1c15c9ceaaa61009b058784dc6ccd` produktiv. Manifest `5ecaf9e6446438062c0d`: **3.346 Dateien**, **393.985.028 Bytes**; jede Manifestdatei einzeln anhand Größe/SHA-256 nach der Kopie geprüft. Forge-WASM-SHA-256 `412fe56c89068e45d83ab4c36a18ebf8e5357ef1af9f9aed9839e679b2e6ce75`, Caddyfile-SHA-256 unverändert `ec884c87a18f9e71c3907bc5de605252d4fe924a5a434aa83c6c5fc556001f8d`. Nur die zwei schreibgeschützten Release-Mounts des PWA-Benutzerdienstes wurden nach exakter Konfigurationssicherung umgestellt; `manabrew-ipad-pwa.service` läuft seit **13:16:30 CET** auf `127.0.0.1:8088`. Die produktive HTTPS-/SNI-Origin auf Port 8443 antwortete mit **HTTP 200**, COOP `same-origin`, COEP `require-corp`. Linux-Online-Konto und Relay blieben unverändert.

**Nach Umstellung frisch geprüft:** Chromium 156 installierte über die **produktive HTTPS-Origin** in zwei getrennten Browserprofilen die PWA. Der vollständige Offline-Cache überstand im iPad-artigen Profil den Offline-Kaltstart ohne JS-Seitenfehler; Linux importierte **35/35 Commander-Decks**, vollständigen Cache und wiederholten Offline-Neustart. Der neue ForgeBot erreichte offline über die sichtbare App den echten Mulligan. Anschließend endete das vollständige Offline-Browser-Spiel **Anowon gegen Gahiji nach 109 UI-Aktionen** regulär durch Eliminierung, Ergebnisanzeige fünf Sekunden sichtbar, Rückkehr zum Menü, **0 JavaScript-Seitenfehler**. Separater Update-Regressionstest: **35 GitHub-Decks plus ein lokales Deck**, zwei lokal veränderte Decks und ein älteres **38.180-Byte-Kartenbild** blieben erhalten; das Bild war nach Bereinigung des alten Caches offline mit HTTP 200 abrufbar.

**Rückfall:** Der vorherige Release `~/.local/share/manabrew-ipad-magic-b9eb3af80dfa6b14a6516b782617b598f977b2da` blieb erhalten. Exaktes vorheriges systemd-Dropin unter `~/.local/state/manabrew-release-backup/20261106-7198ebf-before.conf`, SHA-256 `1bf24d04c455742d41775ab728fa6008e5d202c40b991b16518195534821fa8b`. Bei nachgewiesenem Produktionsfehler kann es zurückkopiert werden; danach nur `systemctl --user daemon-reload` und `systemctl --user restart manabrew-ipad-pwa.service`.

**Grenzen:** Dies beweist einen produktiven Offline-Chromium-Nutzerweg, **keinen physischen installierten iPadOS-/Safari-Home-Screen-Test** und keine höhere Forge-Siegquote. Die Forge-Lehrdatenaufzeichnung des neuen WebImages bleibt separat zu prüfen; bei dieser Auslieferung waren PR #74/#76/#77 noch nicht in `main` integriert.


### Forge-Lehrertrace im produktiven WebImage geprüft (6. November 2026)

Der produktive Release `7198ebf` und sein tatsächlich kompiliertes Forge-WASM
(SHA-256 `412fe56c89068e45d83ab4c36a18ebf8e5357ef1af9f9aed9839e679b2e6ce75`)
wurden **ohne Dienstneustart** über den vorhandenen headless Node/WebImage-Adapter
mit den persönlichen Commander-Decks getestet. Vier beendete Partien
(Seeds 25012–25015) exportierten **57 Forge-Lehrentscheidungen**, sämtlich
aus echten angebotenen Cast-Aktionen. Es gab **0** verworfene Samples,
**0** ungültige gewählte Aktions-IDs und **0** offengelegte gegnerische
Hand-/Bibliothekskarten. Dieses E2E bestätigt den WebImage-Export,
**nicht** ein physisches Safari-/Home-Screen-Spiel.

Ganze Spiele als Holdout: **40/57** Forge-Übereinstimmungen für vier
separat trainierte Foldmodelle gegenüber **32/57** des bisherigen festen
Modells und **15/57** für First-Cast. Die anschließenden drei jeweils
acht Partien umfassenden Vergleiche gegen dasselbe Forge-WebImage auf
neuen Seeds zeigten für ManaBot ohne Modell, mit altem und mit
Forge-trainiertem Modell **jeweils 2:6 Siege**, alle Partien regulär.
Deshalb keine Lern-KI-Aktivierung oder Spielstärkenbehauptung.
Details und Reproduktionsparameter: [LEARNED_POLICY.md](../../apps/manabrew/scripts/engine-bench/LEARNED_POLICY.md).

**Betriebsgrenze:** Diese Prüfung veröffentlichte kein neues
PWA-/ManaBot-Artefakt und änderte weder den Dienst
`manabrew-ipad-pwa.service` noch seine Rückfallversionen.
Der SHA-256-Installer-Fix in PR #74 und die selbstverliehene
`Urza's Saga`-Manafähigkeit in PR #76 sind auf GitHub korrigiert,
aber nicht allein durch diesen Test produktiv ausgeliefert.

### Forge-WebImage-Builder: Read-only-Referenz statt In-place-Patch, 6. November 2026

**Ursache:** Ein P1-Reviewbefund in PR #77 zeigte, dass der optionale
`commander-pressure`-Build die geteilte Forge-Referenzquelle während
der Kompilierung mit `git apply` veränderte. Ein EXIT-Trap machte dies
erst **nachträglich** rückgängig; die vorgeschriebene Read-only-Grenze
galt während des Builds nicht.

**Korrektur:** `apps/manabrew/scripts/build-forge-wasm.sh` überprüft weiterhin
den exakten Forge-Pin und sauberen Checkout, baut zunächst das unveränderte
Harness-JAR und kopiert dann ausschließlich die betroffene Java-Klasse
`AiAttackController.java` in ein temporäres Verzeichnis. Dort wird
`forge-ai-commander-pressure.patch` angewendet und mit der gepinnten
Oracle-GraalVM kompiliert. Der Build erstellt eine **separate Kopie** des
Harness-JAR mit der korrigierten Klasse und übergibt diese über
`HARNESS_JAR` an den bereits vorhandenen `build-wasm.sh`-Pfad.
Die Forge-Referenz, deren Git-Status und das ursprüngliche Harness-JAR
werden weder gepatcht noch zurückgesetzt. Ohne Opt-in bleibt der
bisherige Standard-Buildpfad erhalten.

**Gezielte Nachweise:** `bash -n` erfolgreich; aus einer frischen
Originalklasse erzeugtes Control-JAR lieferte bei der echten JVM-Probe
`wounded=19 intact=11` und Exitcode 1, das isoliert gepatchte
JAR `wounded=30 intact=0` mit Exitcode 0. Die Quell- und
Original-JAR-SHA-256 blieben vor und nach der Probe gleich; Forge
blieb git-sauber. Zusätzlich wurde der unveränderte
`forge-harness/build-wasm.sh`-Pfad in einer vollständig getrennten
GraalVM-/Binaryen-Arbeitskopie **wirklich kompiliert**:
WASM `86.175.717` Bytes, SHA-256
`31d3a0987f96a19e37a0f95bc2e6ba493ede8dc3e04a67a58850713bccf80607`.
Damit wurde die neue `HARNESS_JAR`-Kopplung bis zur Browserengine
geprüft; ein Komplettdurchlauf des äußeren `build-forge-wasm.sh`-Skripts
war dies nicht.

**Spielnachweis:** Das frisch aus dem isolierten JAR kompilierte WASM wurde über die
existierende Node-/WebImage-Engine mit den persönlichen Commander-Decks
**Anowon gegen Helga**, Seed `27011`, und Forge als zweitem KI-Sitz
vollständig durchgespielt: `game:over`, **22 gültige Forge-Lehrentscheidungen**,
**0 verworfene Samples**, keine Engine-Ausnahme. Die Java-Buildkorrektur
wurde damit außerhalb des JVM-Harness in einem tatsächlichen neuen
WebImage bis zum Spielende geprüft.

**Auslieferungsgrenze:** Der Build liegt als separater Kandidat unter
`~/.local/state/manabrew-forge-overlay-webimage-p1-20261106`.
Das Produktivrelease `7198ebf`, dessen WebImage-SHA und die gesicherten
Rückfallversionen wurden **nicht** verändert. Ein physisches Safari-/WebKit-
Home-Screen-Spiel und die Integration der PR-Kette in `main` bleiben offen.

### Produktiv-Release 2d44fef mit 38 Decks und unveränderter Forge-Referenz, 6. November 2026

**Quell- und Laufzeitstand:** Aus Git-Commit `2d44fef38e04351b62545f3fd2d112d18d170e9b` (PR #77 auf PR #76/#74) wurde eine neue vollständige PWA mit dem opt-in verbesserten, aus einer **separaten Harness-JAR-Kopie** kompilierten Forge-WebImage, neuem Rust-WASM und den aktuell **38 persönlichen Commander-Decks** gebaut. Der inhaltsgebundene Manifeststand `cd95a53f1fc82ac9258a` umfasst **3.476 Offline-Dateien und 402.413.113 Bytes**. Jede Manifestdatei wurde nach dem Kopieren in die unveränderliche Distribution einzeln anhand ihrer tatsächlichen Dateigröße und SHA-256 geprüft. Das Forge-WASM unter `/assets/forgeharness.js-DHCn7n9g.wasm` hat SHA-256 `31d3a0987f96a19e37a0f95bc2e6ba493ede8dc3e04a67a58850713bccf80607`; die Caddy-Konfiguration ist zu Release `7198ebf` byteidentisch (SHA-256 `ec884c87a18f9e71c3907bc5de605252d4fe924a5a434aa83c6c5fc556001f8d`).

**Vor der Umschaltung im isolierten Caddy-Kandidaten auf Port 8099:** Eine echte netzlose Chromium-156-Commander-Partie **Anowon gegen Gahiji** endete nach **98 UI-Aktionen** durch reguläre Eliminierung, mit fünf Sekunden sichtbarem Ergebnis, Rückkehr ins Menü und **0 JS-Seitenfehlern**. Ein fabrikneues Linux-Chrome-Profil installierte automatisch **38/38 Decks**, startete ohne Netzwerk kalt und öffnete den Client auch wiederholt offline. Pinch-Zoom, Reset und lokale Kartenrückseite bestanden. Die Cacheupgrade-Probe bewahrte zwei absichtlich bearbeitete GitHub-Decks, ein zusätzliches eigenes Deck, korrigierte Artwork-Crops und ein aus dem alten Cache übernommenes **38.180-Byte-Kartenbild** nach Cachelöschung mit Offline-HTTP-200.

**Produktive Umschaltung und Rückfall:** Der als eigenständige Kopie verifizierte Release liegt unter `~/.local/share/manabrew-ipad-magic-2d44fef38e04351b62545f3fd2d112d18d170e9b/dist`. Nach Hash-/CAS-Prüfung des bisherigen systemd-Dropins wurden ausschließlich dessen zwei **read-only** Release-Bind-Mounts auf die neue Version geändert. Das vorherige vollständige Dropin wurde vorher unter `~/.local/state/manabrew-release-backup/20261106-2d44fef-before.conf` gesichert. Ein fehlgeschlagener Neustart hätte das alte Dropin automatisch wiederhergestellt. Der neue Dienst `manabrew-ipad-pwa.service` wurde mit `active/running`, **0** Neustarts und Manifestversion `cd95a53f1fc82ac9258a` auf Port **8088** verifiziert. Die produktive Tailnet-Origin `https://heim-pc.tail6dbb90.ts.net:8443/offline-setup.html` lieferte unter gültigem TLS/SNI **HTTP 200**, COOP `same-origin` und COEP `require-corp`. Der bestehende Linux-Online-Client auf Port 8087 lieferte weiterhin HTTP 200; seine Konto-/Relay-Dienste wurden nicht verändert.

**Frische End-to-End-Tests auf genau dem ausgelieferten Release:** Chromium 156 installierte über die **echte HTTPS-Origin** ein neues vollständiges Service-Worker-Paket; ohne Netzwerk folgte ein erfolgreicher Kaltstart mit den Commander-Decks, Cross-Origin-Isolation, `SharedArrayBuffer`, `Atomics` und Forge-Worker, ohne JS-Seitenfehler. In demselben produktiven HTTPS-Testprofil endete eine **vollständige offline gespielte Anowon/Gahiji-Partie nach 131 UI-Aktionen** regulär; fünf Sekunden stabile Ergebnisanzeige, Menürückkehr, **0 JS-Seitenfehler**. Der produktive Linux-Desktop-Pfad `http://127.0.0.1:8088/offline-setup.html?desktop=1` bestand in einem separaten fabrikneuen Profil die automatische Installation aller **38/38** Decks, Kaltstart, Linux-spezifische Hinweise und wiederholten Offline-Neustart, ebenfalls ohne JS-Seitenfehler.

**Weiterhin offen:** Physisches iPadOS/Safari-Home-Screen-Spiel mit WLAN aus und dauerhafter Cachepersistenz; die obigen Touchtests sind Chromium, nicht WebKit. Der `commander-pressure`-Patch hat eine gezielte Forge-JVM-Regression verbessert (19/30 → 30/30 bei der Auswahl des fast durch Commander-Schaden besiegten Gegners), aber **keine statistisch belegte höhere Forge-Siegquote**. Die trainierte ManaBot-Policy bleibt experimentell und deaktiviert; Forge ist weiterhin der Standardgegner. Die GitHub-PR-Kette #74 → #76 → #77 ist durch diese **bereits produktive** Distribution noch nicht automatisch in `main` integriert. Der frühere Live-Release `7198ebf` und seine Vorgänger bleiben als vollständige Rückfallstände erhalten.

**Erweiterte Regression nach Live-Release:** Eine echte Forge-WASM-Startmatrix mit **allen 38 persönlichen Commander-Decks**, jeweils gegen das nächste vorhandene Deck, erreichte in **38/38** Fällen reguläre Mulligans und eine erste legale Aktion ohne Enginefehler, fehlende Karten oder Unsupported-Warnungen. Der erste Durchlauf des alten Deck-Coverage-Testskripts zeigte bei Arahbo und Kastral zwei **falsch negative** Ergebnisse: Ein legitimer `chooseFromSelection`-Prompt vor der ersten gewöhnlichen Aktion wurde als Fehler gewertet. Das Testskript beantwortet diese vorgelagerte Engineauswahl jetzt mit dem vorhandenen gewichteten `selectionDecision`-Protokoll. Die Regressionen berücksichtigen außerdem automatisch die tatsächliche Zahl gebündelter Decks statt `35` festzuschreiben. Auf der **produktiven HTTPS-Origin** konnte ein vollständig offline gestartetes **Ardenn/Rograkh gegen Malcolm/Breeches**-Partnerduell über die echte 7-Karten-Starthand, Mulligan und Main 1 spielen. Seine vollständigen Kartenbilder und separaten JPEG-Artwork-Crops wurden ohne Netzwerk dekodiert (**626×457 Pixel**), JS-Seitenfehler: **0**. Die gesamte unveränderte Vitest-Suite bestand **212/212 Tests in 36 Dateien**; Service-Worker-Cachetest und normale Webnavigation bestanden ebenfalls. Der SHA-256-Installer-E2E-Test bestätigte erneut, dass gleichlange aber falsche Dateien keine neue Ready-Marke erhalten, die alte nutzbare Version erhalten bleibt und ein korrekter Folgedownload repariert. Die hier genannten Deck-Coverage-Testkorrekturen sind keine nachträgliche Veränderung des laufenden PWA-Binärpakets.

**Vier-Spieler-Pod auf produktivem HTTPS:** Auch der reale Commander-Pod-Modus mit **Arahbo, Roar of the World** als eigenem Deck, **Rin and Seri, Inseparable** als gewähltem Gegner und zwei weiteren unterschiedlichen Forge-kompatiblen Commander-Presets startete im vollständig **offline** geschalteten Chromium auf der produktiven Tailnet-HTTPS-Origin. Der UI-Test bestätigte **vier Sitze** (`you`, `Forge bot`, `Forge bot 2`, `Forge bot 3`), jeweils 40 Startleben, den echten Mulligan und anschließende legale Engineaktionen bis **Main 1** mit permanenter Spielfeldänderung (zwei Permanents), **0 JS-Seitenfehler** und ohne Relay-Reconnect. Zuvor hatte dasselbe vierköpfige Setup mit Ardenn/Rograkh und Malcolm/Breeches ebenfalls die Vier-Sitz-Mulligan-Oberfläche erreicht; nur die zunächst doppelt maskierten Escape-Zeichen einer neu eingefügten Test-RegExp ergaben dort einen **Test-Harness-Fehlalarm** (der Browser zeigte korrekt vier Spieler). Die RegExp wurde korrigiert, das Testskript prüft nun explizit die Sitzanzahl und scheitert bei JS-Seitenfehlern. Der anschließende vollständig beendete Vier-Spieler-Langlauf ist unten gesondert nachgewiesen.

**Physisches iPad: HTTPS-Laufzeitprobe (7. November 2026):** Der auf dem echten iPadOS-26.7.1-Gerät bereits gekoppelte Juno-Agent führte **ausschließlich lesende HTTPS-GET-Anfragen** an die produktive Manabrew-Origin aus, mit normaler Zertifikatsprüfung über `ssl.create_default_context`. `/offline-setup.html` antwortete **HTTP 200**, `/offline-assets.json` ebenfalls **HTTP 200** und lieferte exakt Manifestversion `cd95a53f1fc82ac9258a`, **3.476 Dateien**, **402.413.113 Bytes**. Juno-Jobbeleg `job-mcp-7d7e9621-80c2-42f0-9744-6ba36d6aa031` endete erfolgreich ohne Geräteänderungen. Damit sind **echter iPad-Tailnetzugriff, TLS und Releaseidentität** bewiesen; **nicht** bewiesen sind Safari-/Home-Screen-WebKit-Service-Worker, 400-MB-Speicherpersistenz oder eine offline auf dem Gerät gespielte Partie. Die Juno-Python-Laufzeit verfügt zwar über Rubicon-ObjC und native WebKit-Klassen, doch weder eine reine Geräte-HTTPS-Anfrage noch deren Klasseninventur sind ein WebKit-Spieltest.

**Vollständig beendeter Vier-Spieler-Pod (7. November 2026):** Auf der **tatsächlich ausgelieferten produktiven HTTPS-Origin** wurde in Chromium 156 der vollständige Commander-Pod mit **Arahbo** als eigenem Deck, **Rin and Seri** als gewähltem Gegner und zwei weiteren KI-Presets gespielt, während `navigator.onLine === false` blieb. Die reale Forge-WASM-Partie endete regulär nach **366 Browseraktionen** und **333 Sekunden**: `You` bei -8 Leben, `Forge bot` bei -6 und `Forge bot 2` bei -1 jeweils eliminiert; **`Forge bot 3` gewann mit 33 Leben**. Es wurden **350 Passaktionen**, **13 Cleanup-Abwürfe** und **3 modal bestätigte Auswahlaktionen** registriert. Die Ergebnisansicht blieb mindestens **fünf Sekunden** sichtbar; der Rückweg ins Deckmenü wurde nachweislich abgeschlossen, **JavaScript-Seitenfehler: 0**. Der getrennte, versionierte Test `scripts/test-ipad-four-player-full-game-ui.mjs` kontrolliert vier Sitze, legale Eliminierungen, Netzlosigkeit, ein Zeit- und Aktionslimit, stabile Ergebnisanzeige und Menürückkehr. Seine Eingaben verwenden die bereits implementierten Pixi-Tastaturbestätigungen für Reorder/Boolean/andere angebotene Auswahldialoge. Ein früherer Testlauf erreichte drei Eliminierungen, aber der bisherige **feste Pixelklick** traf die bei vier Spielern höher gelegene Rückkehrschaltfläche nicht. Beide Vollspieltests (1v1 und 4 Spieler) verwenden deshalb jetzt die vorhandene semantische `Enter`-Aktion `RETURN TO MENU` aus `PromptLayer.handleKey`; die App selbst musste dafür nicht geändert werden. Der Erfolgsnachweis umfasst einen echten vollständigen **Vier-Spieler-Chromium-Clientlauf**, weiterhin **keinen physischen Safari-/Home-Screen-Offlinelauf**.

**Game-over-Enter-Regression 1v1:** Nach derselben Eingabeänderung endete auch ein neues vollständiges, netzloses **Anowon/Gahiji-Duell auf der produktiven HTTPS-Origin** regulär nach **93 UI-Aktionen und 77 Sekunden**. Die Pixi-Ergebnisanzeige blieb mindestens fünf Sekunden erhalten; `Enter` brachte die Ansicht fehlerfrei ins Deckmenü zurück, **0 JavaScript-Seitenfehler**. Damit ist der neue Menürückkehrpfad sowohl für 1v1 als auch den oben dokumentierten Vier-Spieler-Pod direkt im ausgelieferten Webclient getestet. Für weitere vollständige Vier-Spieler-Prüfungen ist `yarn test:ipad-four-player` verfügbar; wie bei 1v1 benötigt der Offline-Test vorher ein vollständig installiertes Browserprofil derselben Origin.

**Natives iPadOS-WebKit statt bloßem HTTPS (7. November 2026):** Auf dem echten iPad (iPadOS 26.7.1) startete der bereits gekoppelte Juno-Agent über Rubicon-ObjC 0.5.4 ein **isoliertes, nicht sichtbares `WKWebView` auf dem UIKit-Hauptthread**. Das produktive `/offline-setup.html` wurde mit fertig gerendertem DOM, gültigem HTTPS-Ursprung und `crossOriginIsolated=true` geladen. Auch `/play/offline/constructed` zeigte in der nativen WebKit-Engine die tatsächliche React-Commander-Deckauswahl. Dort waren `Worker`, `WebAssembly`, `SharedArrayBuffer` und `Atomics.wait` verfügbar. Die Bedienung im isolierten Browser reagierte: Über echte DOM-Buttons wurden die Starterdecks **Ashling, the Limitless** und **Kaalia of the Vast**, `Fight`, die Tischbestätigung sowie `1v1` gewählt; danach erschien die genuine `Game starting…`-/Setup-Fortschrittsansicht. Der native Forge-WASM-Start blieb bei der weiteren Beobachtung allerdings **ohne Mulligan- oder Spielbrettnachweis**; nach ungefähr 47 Sekunden wurde lediglich `[wasm] availableProcessors=1` protokolliert, eine spätere JavaScript-Statusabfrage schlug mit `WKErrorDomain Code=5` fehl. Diese offscreen-Juno-WebKit-Probe belegt deshalb **WebKit-Rendering und echte App-Interaktion**, **nicht** einen erfolgreichen Engine-Start oder eine offlinespielbare iPad-PWA. Die temporäre Ansicht wurde wieder auf leeres HTML gesetzt, aus Juno freigegeben und der gekoppelte Geräteagent anschließend als gesund bestätigt.

**Warum daraus kein Safari-Urteil folgt:** In der **Juno-eigenen, nicht mit Safari geteilten WKWebView-App-Sandbox** war `navigator.serviceWorker` **nicht verfügbar**, obwohl Cross-Origin-Isolation und WASM-Grundlagen vorhanden waren. Service-Worker-Berechtigungen von eingebetteten WKWebViews unterscheiden sich je nach Host-App-Konfiguration von Safari (siehe [WebKit: App-Bound Domains](https://webkit.org/blog/10882/app-bound-domains/) und [Apple: Default Web Browser](https://developer.apple.com/documentation/Xcode/preparing-your-app-to-be-the-default-browser)). Daraus folgt **kein Beleg**, dass Service Worker in der installierten Safari-Home-Screen-App fehlen. Die tatsächliche iPad-Home-Screen-Installation mit vollständigem Offline-Cache, Netzabschaltung und bis zum Spielende gespielter Partie bleibt unbestätigt.

**Konkrete nutzerwirksame Abhilfe im Quellstand:** Bei fehlender `navigator.serviceWorker`- oder Cache-API meldet `public/offline-setup.html` künftig nicht mehr nur `Service Worker oder Cache API nicht vorhanden`, sondern nennt direkt den Weg **in Safari öffnen → zum Home-Bildschirm hinzufügen → Download in der installierten App**. Der bestehende echte Chromium-Cache-/SHA-256-Regressionslauf wurde erweitert und bestand sowohl den Cache-Race-Test als auch `IPAD_UNSUPPORTED_IN_APP_WEBVIEW_GUIDANCE_PASS` mit deaktivierter Service-Worker-API. Die Reparatur ist eine Installer-/Teständerung in PR #77; sie ändert **nicht** rückwirkend die bereits unveränderlich ausgelieferte Distribution `2d44fef` oder deren Manifest.

### Produktiver Installer-Release e55f063, 7. November 2026

**Ausgelieferte Version und Rückfall:** Die in PR #77 eingecheckte, gegen fehlende Service Worker verbesserte Installationsseite ist jetzt tatsächlich auf dem produktiven `manabrew-ipad-pwa.service` (Loopback `127.0.0.1:8088`, Tailnet `https://heim-pc.tail6dbb90.ts.net:8443`) aktiv. Die separate, zuvor vollständig SHA-256-geprüfte Distribution liegt unter `~/.local/share/manabrew-ipad-magic-e55f0631bfad4b55a8005c08b1b56f78f86d4081/dist`. Das Manifest **`c002aa657d6a7685b3f6`** enthält **3.476 Dateien mit 402.413.326 Bytes**. Gegen die vorherige Distribution `2d44fef` hat sich **ausschließlich `/offline-setup.html`** verändert (SHA-256 `568277f47ba2dc2a2da464d2592542131d4be49565f927054b4a952a29358911`); **3.475 andere Dateien einschließlich aller 38 Decks und des kompilierten Forge-WASM blieben byteidentisch**. Forge-WASM-SHA `31d3a0987f96a19e37a0f95bc2e6ba493ede8dc3e04a67a58850713bccf80607`, Caddy-Konfigurations-SHA `ec884c87a18f9e71c3907bc5de605252d4fe924a5a434aa83c6c5fc556001f8d`. Das alte vollständige Dienst-Dropin liegt unverändert unter `~/.local/state/manabrew-release-backup/20261107-e55f063-before.conf`. Nach atomarem, vorbildgebundenem Austausch der genau zwei read-only-Mounts (Drop-in-SHA vorher `daeace84fb92bd70c255157cb337a2ecdd4fbe9f3a63909ed954447b54e5a9a9`, nachher `833f5cac20d2d3b59f912d8516078cc6d3a93523341e2eb81909dca01dd19245`) wurde der Dienst neu gestartet; die automatische Fehlerrücknahme war vorbereitet, musste aber nicht eingreifen. Frisch geprüft: Dienst **active/running, NRestarts=0**, Manifest/Installer-Bytes HTTP 200, Tailnet-HTTPS mit korrektem Zertifikat, Online-Client auf Port 8087 und Auth-Route HTTP 200.

**Echte Nutzerwege auf genau dem neuen Produktivstand:** In einem frisch installierten Chromium-Profil auf der echten **HTTPS-Origin** wurden alle 3.476 Offline-Dateien samt **38 persönlichen Commander-Decks** installiert, danach Netzverbindung ausgeschaltet und die PWA kalt gestartet; Cross-Origin-Isolation, SharedArrayBuffer, Atomics, Service Worker und lokale Forge-Worker funktionierten, **0 JavaScript-Seitenfehler**. In einem getrennten neuen **Linux-Chromium-Profil** bestand der produktive Dienst außerdem die automatische 38/38-Deck-Ersteinrichtung, einen Offline-Kaltstart und einen erneuten Offline-Neustart. Auf dem produktiven **HTTPS-Client** endete eine echte, vollständig netzlos gespielte **Anowon/Gahiji-Zweierpartie nach 104 UI-Aktionen und 92 Sekunden** durch Eliminierung, mit fünf Sekunden stabiler Ergebnisanzeige, erfolgreicher Menü-Rückkehr und **0 JS-Fehlern**. Auf dem **produktiven Linux-Loopback-Client** endete ein vollständiger, offline gespielter **Vier-Spieler-Pod mit Arahbo gegen Rin and Seri und zwei weitere Forge-Presets** nach **259 UI-Aktionen/199 Sekunden**; drei Sitze wurden eliminiert, `Forge bot 3` gewann mit 32 Leben. Ergebnisanzeige fünf Sekunden stabil, Menü-Rückkehr erfolgreich, **0 JS-Fehler**. Der UI-Test `test-ipad-four-player-full-game-ui.mjs` beantwortet neben Cleanup-Discards jetzt auch zusätzliche `chooseCards`-Dialoge über die von Pixi bereitgestellten **Accessibility-Kartenbuttons und Enter**, statt Engineantworten direkt vorzutäuschen. Eine vorherige Testausführung stoppte bei einem legitimen `chooseCards`-Prompt in Main 2 am damaligen Testskript, nicht an einer nachgewiesenen Engine-Abstürzstelle.

**Upgrade, lokale Decks und Grenzen:** Ein bereits installiertes **älteres HTTPS-Testprofil mit Manifest `cd95a53f1fc82ac9258a`** wechselte nach erneutem Installerbesuch erfolgreich auf `c002aa657d6a7685b3f6`, installierte alle Assets und startete danach offline kalt mit vollständiger Deckliste und ohne JS-Fehler. Eine getrennte produktive HTTPS-Migrationsprobe bewahrte **zwei gezielt lokal geänderte GitHub-Decks**, ein zusätzliches eigenes Deck (39 insgesamt), reparierte alte Art-Crop-Metadaten selektiv und erhielt eine lokale **38.180-Byte-Kartenbilddatei** nach erneuter Cachevorbereitung sogar ohne Netzwerk mit HTTP 200. Der neue Safari-Hinweis ist damit auf der ausgelieferten Version produktiv; **nicht** geprüft sind Home-Screen-Safari-Installation, Browser-Speicherpersistenz oder ein vollständiges Offline-Spiel **auf dem physischen iPad**. Ein zwischenzeitlicher Juno-Gerätezugriff schlug mit einem Netzwerkzeitlimit fehl; die erneute erfolgreiche Geräteprüfung ist nachfolgend dokumentiert. Die **Safari-Home-Screen-Abnahme** bleibt offen. GitHub-PRs #74/#76/#77 bleiben wegen fehlender gültiger Merge-Freigaben trotz produktiver Runtime offen.

**Neuer physischer iPad-Test des aktiven c002-Release (7. November 2026):** Der gekoppelte Juno-Agent auf dem echten iPadOS-26.7.1-Gerät erreichte nach dem kurzfristigen Verbindungsproblem wieder die tatsächliche Produktiv-HTTPS-Origin, **mit normaler TLS-Zertifikatsprüfung**. Das exakt ausgelieferte `/offline-assets.json` kam mit HTTP 200 und Manifestversion **`c002aa657d6a7685b3f6`** (3.476 Dateien, 402.413.326 Bytes). `/offline-setup.html` kam mit HTTP 200 und erwarteter SHA-256 **`568277f47ba2dc2a2da464d2592542131d4be49565f927054b4a952a29358911`**; der neue direkte Safari-/Home-Bildschirm-Hinweis ist enthalten. In einer danach auf demselben physischen iPad **isoliert gestarteten nativen `WKWebView`** wurde die produktive Installationsseite über JavaScript beobachtet: `crossOriginIsolated=true`, aber `navigator.serviceWorker` fehlt in dieser **Juno-App-WebView**. Die UI zeigte deshalb die **vorgesehene neue Klartextmeldung** mit Safari-/Home-Bildschirm-Anleitung, Status `Offline-Vorbereitung nicht verfügbar` und deaktiviertem Installationsknopf. Die temporäre WebView wurde danach gestoppt und auf leeres HTML zurückgesetzt. Das ist ein tatsächlicher **Geräte- und WebKit-Test der neuen Fehlerführung**, aber **kein** Nachweis über die Service-Worker-Fähigkeit von Safari, seine Speicherpersistenz oder eine auf dem iPad vollständig offline gespielte Partie.

**iPad-Testgrenze präzisiert: Hintergrund-Juno statt Safari-Vordergrund (7. November 2026):** Eine weitere **lesende** UIKit-Prüfung am physischen iPad ergab `UIApplication.applicationState=2` (Hintergrund). Das isolierte `WKWebView` meldete `document.visibilityState="hidden"`/`document.hidden=true`. Der `requestAnimationFrame`-Zähler stieg während drei Sekunden lediglich auf **1**, und ein 100-ms-`setInterval` lief nur neunmal. Die vorherige lange `Game starting…`-Anzeige entstand somit in einer **hintergrundgedrosselten, nicht sichtbaren Juno-Testansicht**; sie belegt **keinen Forge-WASM-Kompatibilitätsfehler in aktivem Safari**. Ein echter iPad-Abnahmetest braucht eine sichtbar im Vordergrund geöffnete Safari-Home-Screen-App, zuvor vollständig geladenen Service-Worker-Cache und eine danach tatsächlich offline gespielte Partie. Die Juno-Prüf-WebView wurde jedes Mal wieder gestoppt; der produktive Forge-Release und Safari-Speicher blieben unverändert.

**Manabrew-PR-Basisumfang:** Das Git-Diff des Open-Source-Import-PR [#74](https://github.com/alexdermohr/magic/pull/74) gegen seinen aktuellen PR-Base umfasst **2.945 geänderte Dateien**, darunter **1.096 unter `apps/manabrew/manabrew-rs`** und **1.038 unter `apps/manabrew/src`**. Es handelt sich überwiegend um importierten Engine-/Frontend-Quellcode, nicht bloß zufällig angesammelte Release-Binärdateien. Diese Größe erklärt den fehlenden vollständigen diffgebundenen Captain-Reviewnachweis; ein grüner CI-Check oder lauffähiges Produktionsrelease ersetzen dessen Voraussetzung nicht. Keine direkte Umgehung des Mergepfads.

### iPad-Pause: Transportreparatur und Diagnose (8. November 2026)

**Nutzerbeobachtung maßgeblich:** Beim echten Appwechsel auf dem iPad
bricht die laufende Partie weiterhin ab. Der unten beschriebene
Quellcode-Fix wurde noch nicht in der Safari-Home-Screen-PWA abgenommen.

**Gefundene Transportlücke:** Der dedizierte Sitzlese-Worker
(src/workers/seat-reader.worker.ts) quittierte ein Forge-SAB-Frame
bisher, bevor die Hauptanwendung dieses tatsächlich erhalten hatte.
Wenn WebKit den Sitzleser nach Quittung, aber vor der Zustellung
beendete, war die Nachricht verloren und die lebende Forge-Engine
konnte auf eine nie sichtbare Entscheidung warten. Nun erfolgt
die SAB-Quittung erst im Main-Thread-Empfangs-Callback. Ein separater
4-Byte-SAB-Zustellzähler verhindert, dass ein sofort auf ACK folgendes
neues READY-Frame versehentlich vom Leser übergangen wird. Alle
1,5 Sekunden im Leerlauf meldet der Leser einen Heartbeat.
Nach Visibility-/PageShow-Rückkehr bekommt er acht Sekunden Zeit;
nur ein weiterhin stummer Sitzleser wird ersetzt, ohne die
eigentliche Forge-WASM-Engine zu beenden. Workerfehler führen
ebenfalls zu einer Neuanbindung.

**Diagnose für das echte Gerät:** Ein auf 32 Einträge begrenzter
lokaler Verlauf hält Dokumentstart, vorher aktive Offline-Partie,
App-Hidden/Visible, Pagehide/Pageshow mit BFCache-Indikator sowie
Workerfehler fest. In Settings → Preferences → Copy interruption diagnostics
kann man den Verlauf kopieren. Bei einem neuen Dokument mit zuletzt
aktivem Spiel wird document_restarted_with_active_game festgehalten,
statt einen fortgesetzten Spielstand vorzutäuschen. Es werden keine
Kartennamen, Hände, Prompts, Zugangsdaten oder Geheimnisse gespeichert
oder versendet. Ist localStorage gesperrt, bleibt das Spielen möglich.

**Quell- und Kandidatenbelege:** TypeScript-Check, ESLint und
240/240 Vitest-Tests (43 Dateien) bestanden. Drei zusätzliche echte
Node-worker_threads/SAB-Tests prüfen den Workerabbruch vor Zustellung,
einen direkt auf Quittung folgenden nächsten Prompt und den Idle-Heartbeat.
Der vollständige reproduzierbare iPad-Offline-Build mit gepinnter
Forge-WebAssembly-Engine und neu gebauten Rust-Artefakten ergab
Manifest 375316ebdefeca4c7e67, 3.476 Dateien / 402.276.174 Bytes
sowie 38 persönliche Commander-Decks. Auf dem isolierten
Produktions-Caddy-Kandidaten (127.0.0.1:8099) bestanden komplette
Offline-Cacheinstallation und Kaltstart in Chromium 156 samt
SharedArrayBuffer und Cross-Origin-Isolation. Eine laufende Forge-Partie
überstand emuliertes Visibility/BFCache, beide WebGL-Kontextverluste
und ein neues tatsächliches Spielkommando (0 JS-Fehler). Danach
bestand auch ein echtes CDP-Freeze/Active mit weiterer
Forge-Spielentscheidung bei abgeschaltetem Netzwerk.
Chromium mit Safari-Kennung bleibt Chromium, nicht WebKit.

**Finale Kandidatenabnahme auf genau Manifest 375316ebdefeca4c7e67:**
Eine neue Chromium-Offlineinstallation mit 38 Decks startete vollständig
ohne Netzwerk, die Diagnose-Kopierfunktion erschien fehlerfrei direkt
im Standard-Einstellungstab Preferences. Danach überstand eine
laufende Anowon/Gahiji-Partie den emulierten BFCache-/Tabwechsel,
zweimal WebGL-Kontextverlust, 1,5×-Canvas-Backing und eine weitere
echte Forge-Spielentscheidung. Ein zweiter vollständiger
Anowon/Gahiji-Offline-Lauf endete nach **105 UI-Aktionen / 78 Sekunden**
regulär mit Spielereliminierung, mindestens fünf Sekunden
Ergebnisanzeige, erfolgreicher Menürückkehr und **0 JavaScript-Seitenfehlern**.
Diese Tests liefen auf Chromium 156 und nicht im echten iPad-Safari.


**Grenze der Reparatur:** Wird der gesamte WebKit-Prozess oder der
Forge-Engine-Worker beendet, überlebt der interne Enginezustand
nicht. Forge besitzt zwar GameCheckpoint/DecisionJournal zum
deterministischen Replay einschließlich Zustand und RNG. Der
bestehende Journalmodus ist für interne Forge-AI-Sitze verboten
(ManaBrewEngineAdapter.startGameLocked); die Standard-KI-Partie ist
deshalb noch nicht vollständig dauerhaft wiederherstellbar.
Nur die sichtbare gameView in IndexedDB zu legen wäre keine echte
Fortsetzung. Für P1 braucht es zuerst einen erfolgreichen
Rekonstruktions-Roundtrip einer echten Partie einschließlich
interner KI-Züge, verdeckter Zonen und Stack, danach atomare lokale
Persistenz und Resume-UI.

**Noch ausstehend:** Echtes Safari-/Home-Screen-Spiel auf dem
physischen iPad, kurzer und mehrminütiger Appwechsel, Sperrbildschirm,
vollständiger Prozessabbruch und weitere gültige Spielentscheidung
nach Rückkehr. Der vorhandene Juno-Agent kann nur in seiner eigenen
Python-/WKWebView-Sandbox testen, nicht die Safari-PWA bedienen.
Ein Chromium- oder Juno-Teilergebnis ist keine Safari-Abnahme.


**Finale produktionsgleiche Gegenprobe:** Nach dem Verschieben der
Diagnose-Kopieraktion nach Settings/Preferences wurde die PWA vollständig
neu gebaut und installiert (Manifest 375316ebdefeca4c7e67).
Der Diagnoseknopf ist im neuen Chromium-Client sichtbar und wirft keinen
JS-Fehler. Der schon in der bisherigen Produktivversion bestehende
transformCallback-JavaScript-Fehler beim Öffnen von Settings/Cache ist
getrennt reproduziert und nicht durch diesen Patch eingeführt.
Im finalen Releasekandidaten überstand eine laufende Forge-Partie einen
emulierten BFCache-Appwechsel und WebGL-Kontextverlust mit weiterer
gültiger Entscheidung. Ein anschließendes Anowon/Gahiji-Duell endete
vollständig offline nach 105 Aktionen / 78 Sekunden mit regulärer
Eliminierung, fünf Sekunden Ergebnisanzeige, erfolgreicher Menürückkehr
und null JavaScript-Seitenfehlern. Die echte iPad-Safari-Abnahme und
dauerhafte Engine-Spielstandrekonstruktion bleiben offen.
