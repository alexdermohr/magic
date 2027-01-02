# Minn, Wily Illusionist — Karten-, Regel- und Spielanalyse (Bracket 3 / Clash)

**Aktuelle Liste:** [current.txt](current.txt) · **Stand:** 31.12.2026  
**Zielstufe:** Commander Bracket 3 (*Clash*, gemäß [Commander Brackets Beta Update vom 14.12.2026](https://magic.wizards.com/en/news/announcements/commander-brackets-beta-update-december-14-2026))

## 1. Kernidee & Deckbau-Philosophie

Dieses Deck verkörpert ein **präzises, interaktives Uhrwerk**: Jeder Kartenslot bedient idealerweise zwei bis drei Achsen gleichzeitig (Kartenfluss + Timing in fremden Zügen + Synergie mit Illusions-Stärke/Todes-Triggern), ohne auf Stax-Locks, Extrazug-Ketten oder plötzliche Zwei-Karten-Endlosschleifen zurückzugreifen.

**Verifizierter Oracle-Text von Minn, Wily Illusionist (`{1}{U}{U}`, 1/3 Legendary Creature — Gnome Wizard):**
- *„Whenever you draw your second card each turn, create a 1/1 blue Illusion creature token with 'This token gets +1/+0 for each other Illusion you control.'“*
- *„Whenever an Illusion you control dies, you may put a permanent card with mana value less than or equal to that creature's power from your hand onto the battlefield.“*

### Schlüsselinteraktionen & Regeldetails

- **Instant-Speed „Draw Two“ in gegnerischen Zügen:** Minn triggert *einmal pro Zug*, nicht nur im eigenen. Mit `Teferi, Master of Time`, `Consecrated Sphinx`, `Rhystic Study`, `Pollywog Prodigy`, `Ledger Shredder`, `Faerie Mastermind`, `The Unagi of Kyoshi Island`, `Wavebreak Hippocamp`, `Teferi's Ageless Insight` sowie Instant-Lootern (`Merfolk Looter`, `Kitsa, Otterball Elite`, `Jace, Vryn's Prodigy`, `Agna Qel'a`, `Geier Reach Sanitarium`) und Instant-Draw-Sprüchen (`Brainstorm`, `Frantic Search`, `Brainsurge`, `Thirst for Discovery`, `Perilous Research`, `Read the Runes`, `Meeting of Minds`, `Archmage's Charm`) entstehen bis zu **vier neue Illusionen pro Tischrunde**.
- **Widerstandskraft 1 als struktureller Vorteil:** Minns Token erhalten `+1/+0`, behalten aber standardmäßig **Widerstandskraft 1**.
  - **`Skullclamp`:** Ausgerüstet für `{1}` stirbt ein `X/1`-Illusions-Token sofort, zieht 2 Karten (löst im eigenen/frühen Fenster oft sogar eine neue Illusion aus) **und** legt über Minns Todes-Trigger eine bleibende Karte mit MV `≤ X + 1` direkt aus der Hand ins Spiel.
  - **`Tetsuko Umezawa, Fugitive`:** Macht alle `X/1`-Token komplett **unblockbar**, selbst wenn sie zu `8/1` oder `12/1` angewachsen sind. (Achtung beim Sequencing: `Lord of the Unreal` und `Banner of Kinship` erhöhen die Widerstandskraft über 1 und heben Tetsukos Unblockbarkeit auf — dafür bieten sie Hexproof bzw. sofortigen tödlichen Pump.)
  - **`Heraldic Banner`:** Gibt blauen Kreaturen `+1/+0` — erhöht also Schlagkraft *und* Cheat-Reichweite, belässt die Widerstandskraft aber bei 1 für `Tetsuko` und `Skullclamp`.
- **Tod als Ramp und uncounterbarer Tempo-Cheat:**
  - Ein `1/1`-Illusions-Token reicht bereits, um ein **Land** (MV 0) oder `Sol Ring` / `Skullclamp` / `Mystic Remora` (MV 1) direkt ins Spiel zu bringen.
  - **`Abjure` (`{U}`):** Opfert als Zusatzkosten eine blaue Illusion, neutralisiert *jeden* Spruch für ein einzelnes Blau und löst Minns Todes-Trigger auf Instant-Speed aus.
  - **`Perilous Research` (`{1}{U}`)** und **`Read the Runes` (`{X}{U}`):** Verbinden Instant-Speed-Kartenziehen mit dem Opfern von Illusionen in einem einzelnen Zauber.
  - **`Sphinx of False Conclusions` (`{2}{U}{U}`, Flash, Flying, 4/2 Illusion):** Stirbt sie zum ersten Mal (Nicht-Token), triggert Minn (bis MV 4) *und* die Sphinx erzeugt eine `4/2`-Token-Kopie — die bei ihrem eigenen Tod Minn ein zweites Mal auslöst.
- **Trigger-Verdopplung:** `Roaming Throne` (Kreaturentyp **Wizard** wählen, da Minn ein Gnome Wizard ist) verdoppelt sowohl die Token-Erzeugung beim zweiten Ziehen als auch Minns Todes-Trigger. `Spark Double` (selbst eine Illusion!) kopiert Minn nicht-legendär mit demselben Effekt.
- **Boardwipe-Resilienz:** Wenn ein Gegner das Feld räumt, sehen alle sterbenden Illusionen noch die **volle Stärke** zum Zeitpunkt des Sterbens (Last Known Information, CR 608.2h): Bei vier Illusions-Token sterben vier `4/1`-Kreaturen gleichzeitig, sodass Minn bis zu **vier bleibende Karten mit MV ≤ 4** sofort nach dem Wipe aufs leere Feld legt.

## 2. Bracket-3-Prüfung (Policy Stand 14.12.2026)

Live-Verifikation vom **31.12.2026** gegen Scryfall (`/cards/collection`), die Repository-Policy (`scripts/commander-policy-2026-12-14.json`) und Commander Spellbook (`/find-my-combos/`):

- **Legalität & Farbidentität:** 100/100 Karten sind paper-legal im Format Commander mit reiner Mono-Blue-Farbidentität (`{U}`).
- **Bannliste:** 0 gebannte Karten.
- **Game Changers (3/3 erlaubt, 0 Permanent Fast Mana):**
  1. `Rhystic Study` (*Resource Advantage*)
  2. `Cyclonic Rift` (*Disruption*)
  3. `Fierce Guardianship` (*Disruption*)
  - `Consecrated Sphinx` wurde am 14.12.2026 von der Game-Changers-Liste entfernt und zählt nicht gegen das Limit.
  - Sämtliche Permanent-Fast-Mana-Game-Changer (`Ancient Tomb`, `Chrome Mox`, `Gemstone Caverns`, `Grim Monolith`, `Mana Vault`, `Mox Amber`, `Mox Opal`) wurden gemäß B3-Clash-Regel (`max_permanent_fast_mana = 0`) bewusst ausgeschlossen.
- **Zwei-Karten-Kombos:** **0** gemeldete Zwei-Karten-Kombos laut Commander Spellbook. Einzige gemeldete Kombination überhaupt ist eine **Vier-Karten-Spätspiel-Synergie** (`Kitsa, Otterball Elite` + `Frantic Search` + `Minamo, School at Water's Edge` + `Nykthos, Shrine to Nyx` bei ausreichend hoher blauer Devotion) — klar innerhalb von Bracket 3. `Meloku the Clouded Mirror` wurde bewusst ausgeschlossen, um freie Drei-Karten-Schleifen mit den Altären zu vermeiden.
- **Extrazüge & Massen-Landverweigerung:** 0 Extrazug-Karten, 0 Landzerstörungs- oder Land-Lock-Pläne.

## 3. Manakurve & Rollenverteilung

- **35 reine Länder + 2 MDFCs** (`Sink into Stupor // Soporific Springs`, `Sea Gate Restoration // Sea Gate, Reborn`) = **37 Landquellen**, davon **33 blaue Quellen** (inklusive **25 Standard-Islands** für `Mystic Sanctuary`, `Agna Qel'a`, `Thirst for Discovery` und `Spectral Deluge`) und lediglich **4 farblose Utility-Länder** (`High Market`, `Lazotep Quarry`, `Geier Reach Sanitarium`, `Nykthos, Shrine to Nyx`).
- **65 Nichtländer nach Oracle-Vorderseite (inkl. Minn und der 2 MDFCs):**
  - **MV 1:** 15 · **MV 2:** 22 · **MV 3:** 11 · **MV 4:** 10 · **MV 5:** 3 · **MV 6:** 3 · **MV 7:** 1 (`Sea Gate Restoration`)
  - Durchschnittlicher Nichtland-Manawert: **2,58** (ohne `Sea Gate Restoration`: **2,52**).
- **Rollenabdeckung (Karten mit Mehrfachrollen gezählt):**
  - Ramp & Kostenreduktion: 7 Artefakte + `Emrakul's Messenger` + `Nykthos` + Minns Land-Cheats
  - Wiederkehrende Draw-/Loot-Engines: 14 + 3 Utility-Länder (`Agna Qel'a`, `Geier Reach Sanitarium`, `Cephalid Coliseum`)
  - Instant-Draw & Cantrips: 9 (+ `Archmage's Charm`, `Sea Gate Restoration`)
  - Illusionen & Tribal-Payoffs: 10 (+ Minn)
  - Sacrifice-Outlets: 9 (`Skullclamp`, `Drowned Rusalka`, `Altar of Dementia`, `Phyrexian Altar`, `Perilous Research`, `Read the Runes`, `Abjure`, `High Market`, `Lazotep Quarry`)
  - Interaktion, Schutz & Wipes: 15 (inkl. `Sink into Stupor`, `Otawara, Soaring City`, `Slip Out the Back`, `Cyclonic Rift`, `Spectral Deluge`)

## 4. Reproduzierbare Starthand-Simulation (100.000 Ziehungen)

Seed `20261231`, 99-Karten-Bibliothek ohne Mulligan-Anpassung und ohne Einrechnung von 1-Mana-Cantrips (rein konservative Kartenverfügbarkeit, keine reale Gewinnrate):

| Messgröße | Ergebnis |
|---|---:|
| 2–4 Landquellen (inkl. MDFCs) in der Starthand | **74,60 %** |
| Mindestens 2 blaue Landquellen in der Starthand | **74,41 %** |
| Nominelles `{1}{U}{U}`-Mana für Minn bis Zug 3 (10 Karten gesehen) | **85,48 %** |
| Minn-Mana + frühe Draw-/Loot-Engine bis Zug 4 (11 Karten gesehen) | **81,91 %** |
| Interaktion oder Schutz bis Zug 4 gesehen | **85,43 %** |
| Sacrifice-Outlet bis Zug 5 gesehen (12 Karten gesehen) | **70,34 %** |

## 5. Stärken, Risiken & Spielhinweise

- **Stärken:** Extrem konstante Zug-3-Kurve dank 33 blauer Landquellen; hohe Resilienz gegen klassische Kreaturen-Boardwipes durch Minns Todes-Trigger; unauffälliger, aber exponentiell wachsender Druck in fremden Zügen; mehrere saubere Abschlusswege (`Tetsuko`, `Wonder`, `Banner of Kinship`, `Cyclonic Rift` / `Spectral Deluge`, `Altar of Dementia`-Mill als Notfall-Plan mit großen Illusionen).
- **Risiken:**
  - **Exile-Wipes (`Farewell`, `Sunfall`):** Exilierte Illusionen sterben nicht und lösen Minn nicht aus — hier `Altar of Dementia`, `Phyrexian Altar`, `High Market`, `Lazotep Quarry` oder Counterspells bereithalten, um die eigenen Illusionen vor der Verrechnung selbst zu opfern.
  - **Anti-Draw-Hate (`Orcish Bowmasters`, `Notion Thief`, `Narset, Parter of Veils`):** `Pongify`, `Rapid Hybridization`, `Resculpt` und `Sink into Stupor` frühzeitig für diese Ziele reservieren.
  - **Handgröße & Tempo:** Nicht jede Illusion sofort opfern — oft ist der Aufbau auf 3–4 Illusionen (je 3/1 bzw. 4/1) entscheidend, bevor man gezielt eine Illusion für `Teferi, Master of Time`, `Kindred Discovery` oder `Consecrated Sphinx` eintauscht.
