# Team-Sync & Einrichtung über IMAP

Diese Anleitung erklärt, wie mehrere Nutzer mit demselben IMAP-Postfach (oder geteilten IMAP-Ordnern) Sticky Notes in Echtzeit teilen.

## 1. Voraussetzungen

- **Thunderbird 128 ESR oder neuer** (getestet bis 160+) auf Windows, macOS oder Linux
- **IMAP StickyNote** bei allen beteiligten Personen installiert
- **Lese- und Schreibrechte** auf dem gemeinsamen IMAP-Konto (z. B. `info@firma.de`, `team@firma.de`) bzw. auf dem geteilten IMAP-Ordner

## 2. Ersten Kommentar anlegen

1. Öffne eine beliebige E-Mail im gemeinsamen IMAP-Konto.
2. Klicke im E-Mail-Header auf den Button **IMAP StickyNote** und speichere einen ersten Kommentar.
3. Das Add-on legt automatisch den Ordner **`StickyNotes`** (bzw. **`INBOX → StickyNotes`**) auf dem IMAP-Server an.

> **Hinweis:** Alle Teammitglieder müssen in den Add-on-Einstellungen denselben **IMAP-Ordnernamen** eingetragen haben (Standard: `StickyNotes`).

## 3. Automatischen Live-Sync aktivieren (Wichtig!)

Thunderbird überprüft bei IMAP-Konten standardmäßig oft nur den **Posteingang (INBOX)** automatisch auf neue Einträge. Damit Kommentare von Kollegen ohne manuelles Klicken erscheinen, einmalig bei jedem Nutzer einstellen:

### Option A: Nur für den `StickyNotes`-Ordner (Empfohlen)
1. Rechtsklick in der Ordnerliste auf **`StickyNotes`** (ggf. unter `Inbox`).
2. **Eigenschaften** öffnen.
3. Haken setzen bei **„Diesen Ordner auf neue Nachrichten überprüfen“** (*When getting new messages for this account, always check this folder*).
4. Mit **OK** bestätigen.

### Option B: Global für alle IMAP-Ordner
1. **Einstellungen → Allgemein → Konfiguration bearbeiten…** (`about:config`).
2. Nach `mail.server.default.check_all_folders_for_new` suchen und auf `true` setzen.

Zusätzlich sollte unter **Konten-Einstellungen → Server-Einstellungen** die Option **„Sofortige Server-Benachrichtigungen beim Empfang neuer Nachrichten erlauben“ (IMAP IDLE)** aktiviert sein.

## 4. Persönlicher Anzeigename bei gemeinsamen Postfächern

Wenn mehrere Personen dasselbe Postfach (z. B. `team@firma.de`) einbinden, haben oft alle dieselbe Konten-Identität. Damit in Diskussionen klar sichtbar ist, wer welchen Kommentar geschrieben hat:

1. Klicke im Sticky Note auf **⚙ (Einstellungen)**.
2. Trage unter **„Anzeigename für eigene Kommentare“** deinen Namen ein (z. B. `Anna Meier`).
3. Klicke auf **Einstellungen speichern**.

## 5. Markierungen (`📌`) in der Nachrichtenliste sichtbar machen

- **Kartenansicht (Cards View):** Farbige Schlagwörter wie `📌 StickyNote` oder `📌 Dringend` erscheinen automatisch direkt auf jeder E-Mail-Karte.
- **Tabellenansicht (Table View):** Klicke ganz rechts neben der Spalte *Datum* auf das kleine **Spalten-Auswahl-Symbol** und aktiviere **„Tags“ / „Schlagwörter“**. Zusätzlich färbt Thunderbird die gesamte E-Mail-Zeile in der jeweiligen Notizfarbe ein.
- **Nach Notizen filtern:** Öffne die **Schnellfilterleiste** (`Strg + Umschalt + K`) → klicke auf **Schlagwörter / Tags** → wähle z. B. `📌 Dringend` oder `📌 StickyNote`, um sofort alle kommentierten E-Mails zu sehen.

## 6. Fehlerbehebung

### Kollegen sehen neue Notizen erst nach manuellem Klick auf `↻`
- Prüfe Schritt 3 (*„Diesen Ordner auf neue Nachrichten überprüfen“* auf dem `StickyNotes`-Ordner).
- Stelle sicher, dass das **Aktualisierungsintervall** in den Einstellungen > `0` ist (Standard: `2` Minuten).

### Markierungen fehlen bei einem Teammitglied in der Nachrichtenliste
- Öffne **Einstellungen (⚙)** → klicke auf **„Markierungen in allen Konten jetzt abgleichen“**.
- Prüfe, ob die Option **„E-Mails mit Notizen automatisch in der Nachrichtenliste markieren“** aktiv ist.

### Probleme mit dem IMAP-Server analysieren
- Öffne **Einstellungen (⚙)** und scrolle ganz nach unten zum **Diagnose-Log**.
- Über **„Log kopieren“** kannst du den genauen Ablauf (Ordneranlage, `messages.import`, Tag-Sync, eventuelle Server-Fehler) direkt für Bug-Reports kopieren.
