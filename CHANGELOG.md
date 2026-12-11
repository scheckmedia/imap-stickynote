# Changelog

Alle nennenswerten Änderungen an **IMAP StickyNote** werden hier dokumentiert.

## [1.3.0] - 2026-12-11
### Added
- **„Löschen“-Button im Sticky-Note-Header** mit 2-Stufen-Bestätigung, um eine gesamte Notiz-Diskussion (alle Kommentare, Status-Einträge & Schlagwort) dauerhaft aus IMAP zu entfernen.

## [1.2.6] - 2026-12-11
### Fixed
- **Antworten / Bearbeiten direkt in der E-Mail-Ansicht:** Umgeht Thunderbirds Phishing-Schutz für HTML-`<form>`-Submits im Nachrichtenfenster durch direkte `click`-/`keydown`-Handler.

## [1.2.5] - 2026-12-11
### Fixed
- Fehlende Manifest-V3-Permission `"messagesTagsList"` ergänzt, sodass farbige `📌 StickyNote`-/`📌 <Kategorie>`-Schlagwörter zuverlässig angelegt, aktualisiert und angezeigt werden.

## [1.2.4] - 2026-12-11
### Fixed
- **Automatische `INBOX.`-Namespace-Erkennung:** Erkennt IMAP-Konten mit Spezialordnern unterhalb von `INBOX` automatisch und legt `StickyNotes` ohne Wartezeit direkt unter `INBOX` an (inkl. 5-Sekunden-Fallback-Timeout).

## [1.2.3] - 2026-12-11
### Fixed
- Race Condition beim gleichzeitigen Registrieren des `messageDisplay`-Scripts beim Thunderbird-Start (`onStartup` + Event-Page-Wakeup) behoben.

## [1.2.2] - 2026-12-11
### Added
- Persistentes **Diagnose-Log** in den Einstellungen (mit Kopieren/Leeren-Buttons).
- Timeouts und Fallbacks für `folders.create` und `messages.import` sowie non-blocking Tab-Broadcasts nach dem Speichern.

## [1.2.1] - 2026-12-11
### Added
- Schließen-Button (`×`) im Header des Sticky-Note-Fensters (schließt das Popup bzw. blendet den Inline-Zettel für die aktuelle E-Mail aus).

## [1.2.0] - 2026-12-11
### Added
- Kategorie-spezifische, farbige Schlagwörter (`📌 Dringend`, `📌 StickyNote`, optional `✓ Notiz erledigt`).
- Automatischer konto-weiter Markierungsabgleich (`reconcileAccountTags`) auch für IMAP-Server ohne Custom-Keyword-Sync.
- Optionale 1-Zeilen-Hinweis-Leiste im reinen Popup-Modus.

## [1.1.0] - 2026-12-11
### Added
- 6 Sticky-Note-Farben (Gelb, Rot, Orange, Blau, Grün, Lila) und anpassbare Prioritäts-Kategorien mit IMAP-Synchronisation, farblich passenden Badges und Einstellungen.

## [1.0.0] - 2026-12-11
### Added
- Erste Version: Plattformunabhängige Thunderbird-MV3-Erweiterung für gelbe Sticky-Note-Diskussionen mit konfliktfreiem IMAP-Sync, Shadow-DOM-Inline-Ansicht, Toolbar-Popup und Einstellungsseite.
