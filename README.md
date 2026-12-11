# 📌 IMAP StickyNote für Thunderbird

[![CI](https://github.com/scheckmedia/imap-stickynote/actions/workflows/ci.yml/badge.svg)](https://github.com/scheckmedia/imap-stickynote/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/scheckmedia/imap-stickynote?display_name=tag)](https://github.com/scheckmedia/imap-stickynote/releases)
[![Thunderbird](https://img.shields.io/badge/Thunderbird-128%20%E2%80%93%20160%2B-0a84ff?logo=thunderbird&logoColor=white)](https://www.thunderbird.net/)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-22c55e)](https://webextension-api.thunderbird.net/)
[![License: MIT](https://img.shields.io/badge/License-MIT-eab308.svg)](LICENSE)

**Farbige Haftnotizen mit Kommentar-Diskussionen (wie in Google Docs) direkt an E-Mails in Thunderbird – plattformunabhängig und nativ über IMAP im Team synchronisiert.**

Kein externer Sync-Server, keine Cloud-Dateifreigabe, keine Veränderung der Original-E-Mail: Alle Kommentare, Farben und Prioritäts-Kategorien werden als leichtgewichtige `.eml`-Einträge im eigenen IMAP-Ordner (`StickyNotes`) gespeichert und über die `Message-ID` verknüpft.

<p align="center">
  <img src="docs/images/preview.svg" alt="IMAP StickyNote Vorschau in Thunderbird" width="100%" />
</p>

---

## ✨ Features

- **💬 Diskussions-Threads auf dem Haftzettel:** Mehrere Kommentare pro E-Mail mit Initialen-Avatar, Autor, relativem + exaktem Zeitstempel, Inline-Bearbeiten, 2-Stufen-Löschbestätigung, **„✓ Erledigen“ / „Wieder öffnen“** sowie **„Löschen“** für den gesamten Thread.
- **🔄 Konfliktfreier IMAP-Team-Sync:** Jeder Kommentar ist ein eigener Eintrag – gleichzeitige Kommentare mehrerer Teammitglieder überschreiben sich nie. Notizen bleiben auch beim Verschieben von E-Mails in andere Ordner erhalten.
- **🎨 6 Farben & anpassbare Kategorien:** *Gelb, Rot, Orange, Blau, Grün, Lila* plus frei konfigurierbare Prioritäts-Kategorien (Standard: *Dringend, Wichtig, Aufgabe, Rückfrage, Freigabe / OK, Notiz / Idee*) – direkt per IMAP synchronisiert.
- **📌 Sichtbare Markierungen in der Nachrichtenliste:** Automatische, farblich passende Thunderbird-Schlagwörter (`📌 StickyNote`, `📌 Dringend`, optional `✓ Notiz erledigt`) inkl. automatischem Konto-Abgleich – selbst auf IMAP-Servern ohne Custom-Keyword-Sync.
- **🧩 Frei konfigurierbare Darstellung:** Inline in der E-Mail (oben oder schwebend rechts), als Toolbar-Button mit farbigem Zähler-Badge, oder beides kombiniert. Isoliert über **Shadow DOM**, sodass fremdes E-Mail-CSS das Layout nicht zerstört.
- **🌍 Plattformunabhängig & Modern:** Reines Manifest-V3-Add-on ohne native Abhängigkeiten für Windows, macOS und Linux (Thunderbird 128 ESR – 160+). Automatische `INBOX.`-Namespace-Erkennung für Provider wie Dovecot, Cyrus, Courier, Strato, Ionos & Co.

---

## 📦 Installation

### Option 1: Fertiges `.xpi`-Paket (Empfohlen)
1. Lade die neueste `.xpi`-Datei aus den [GitHub Releases](https://github.com/scheckmedia/imap-stickynote/releases) herunter.
2. Öffne in Thunderbird **Extras → Add-ons und Themes** → Zahnrad-Symbol → **Add-on aus Datei installieren…**
3. Wähle `imap-stickynote-<version>.xpi` aus und bestätige die Berechtigungen.

### Option 2: Selbst bauen
Voraussetzung: **Node.js ≥ 20** und `zip`.

```bash
git clone git@github.com:scheckmedia/imap-stickynote.git
cd imap-stickynote
npm run check
npm test
npm run build
```

Das fertige Paket liegt anschließend unter `dist/imap-stickynote-<version>.xpi`.

### Option 3: Temporär zum Entwickeln laden
1. In Thunderbird **Extras → Entwickler-Werkzeuge → Add-ons debuggen** (`about:debugging`) öffnen.
2. **Temporäres Add-on laden…** → `manifest.json` im Repository auswählen.

---

## 👥 Schnellstart für Team-Sync über IMAP

1. **Ersten Kommentar schreiben:** Beim ersten Speichern legt das Add-on automatisch den Ordner `StickyNotes` (bzw. `INBOX/StickyNotes` bei `INBOX.`-Namespace-Servern) im IMAP-Konto an.
2. **Automatischen Hintergrund-Sync aktivieren (einmalig pro Nutzer):**  
   Rechtsklick auf den IMAP-Ordner **`StickyNotes`** → **Eigenschaften** → **„Diesen Ordner auf neue Nachrichten überprüfen“** aktivieren.
3. **Spalte „Tags“ einblenden (optional in Tabellenansicht):**  
   In der Nachrichtenliste ganz rechts auf das Spalten-Symbol klicken → **„Tags“** aktivieren, um `📌 StickyNote` / `📌 Dringend` direkt in der Liste zu sehen.
4. **Anzeigename bei geteilten Postfächern (`info@…`):**  
   In den Add-on-Einstellungen (⚙) einen persönlichen **Anzeigenamen** hinterlegen, damit Kollegen sofort sehen, wer kommentiert hat.

Ausführliche Anleitung & Troubleshooting: **[docs/imap-team-setup.md](docs/imap-team-setup.md)**

---

## ⌨️ Tastenkürzel

| Kontext | Kürzel | Aktion |
| --- | --- | --- |
| Kommentar- / Bearbeitungsfeld | `Enter` | Kommentar senden / speichern (IME-sicher) |
| Kommentar- / Bearbeitungsfeld | `Shift + Enter` | Zeilenumbruch einfügen |
| Kommentar bearbeiten | `Esc` | Bearbeitung abbrechen |

---

## ⚙️ Einstellungen

Über das Zahnrad-Symbol (`⚙`) im Sticky Note oder im Add-ons-Manager:

- **Darstellung:** *Inline + Toolbar-Button*, *Nur Inline*, oder *Nur Popup* (mit optionaler 1-Zeilen-Hinweis-Leiste)
- **Inline-Verhalten & Position:** Automatisch bei vorhandenen Notizen / eingeklappt / immer sichtbar; oben oder schwebend rechts
- **Farben & Kategorien:** Standardfarbe sowie eigene Kategorien inkl. Farbzuordnung
- **IMAP & Markierungen:** Ordnername, optionaler Anzeigename, automatische Nachrichtenlisten-Tags (`📌 …`), Markierung erledigter Diskussionen, Sync-Intervall und **„Markierungen jetzt abgleichen“**
- **Diagnose-Log:** Lokales Protokoll der letzten IMAP-Schritte mit 1-Klick-Kopierfunktion für Support & Debugging

---

## 🏗️ Architektur & Dokumentation

- **[docs/architecture.md](docs/architecture.md)** – IMAP-Speicherformat (`.eml`), Konfliktlösung, inkrementeller Cache, Tag-Abgleich & Shadow-DOM-Architektur
- **[docs/imap-team-setup.md](docs/imap-team-setup.md)** – Team-Einrichtung, geteilte Postfächer / IMAP-ACLs & Fehlerbehebung
- **[CHANGELOG.md](CHANGELOG.md)** – Versionshistorie
- **[CONTRIBUTING.md](CONTRIBUTING.md)** – Entwicklung, Tests & Release-Prozess

### Projektstruktur

```text
imap-stickynote/
├── manifest.json                 # Thunderbird Manifest V3
├── icons/                        # SVG-Icons
├── src/
│   ├── shared/
│   │   ├── note-format.js        # RFC-5322-.eml-Serialisierung & Thread-Merger
│   │   ├── settings.js           # Einstellungs-Schema, Farben & Kategorien
│   │   ├── debug-log.js          # Persistentes Diagnose-Log
│   │   └── sticky-ui-core.js     # Gemeinsame Sticky-Note-UI (Inline & Popup)
│   ├── background/
│   │   ├── imap-store.js         # IMAP-Ordner, inkrementeller Cache, CRUD & Tags
│   │   └── background.js         # MV3 Event Page, Badges, Events & RPC-Router
│   ├── content/
│   │   └── message-display.js    # Shadow-DOM-Mount in der E-Mail-Ansicht
│   ├── popup/                    # Toolbar-Popup (message_display_action)
│   └── options/                  # Einstellungsseite inkl. Kategorie-Editor & Log
├── scripts/
│   ├── check.mjs                 # Manifest- & Syntax-Validierung
│   └── build-xpi.mjs             # Paketiert dist/imap-stickynote-<version>.xpi
├── tests/                        # Node-Unit- & Multi-User-IMAP-Sync-Tests
└── .github/workflows/            # CI & automatische GitHub Releases
```

---

## 🧪 Entwicklung & Tests

```bash
npm run check   # Prüft manifest.json, Assets, Versionsgleichheit & JS-Syntax
npm test        # Führt alle Unit- & Multi-User-IMAP-Sync-Tests aus
npm run build   # Erstellt dist/imap-stickynote-<version>.xpi
```

## 📄 Lizenz

Veröffentlicht unter der [MIT-Lizenz](LICENSE).
