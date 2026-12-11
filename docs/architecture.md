# Architektur – IMAP StickyNote

Dieses Dokument beschreibt den technischen Aufbau der Thunderbird-Erweiterung **IMAP StickyNote** (Manifest V3, Thunderbird 128–160+).

## Überblick

```mermaid
flowchart LR
  subgraph TB["Thunderbird Client (Nutzer A / B)"]
    MD["E-Mail-Ansicht\n(Shadow DOM Content Script)"]
    PU["Toolbar-Popup\n(message_display_action)"]
    OP["Einstellungen\n(options_ui)"]
    BG["Background Event Page\n(background.js)"]
    ST["ImapNoteStore\n(imap-store.js)"]
    CACHE["storage.local\n(Settings, Index-Cache, Debug-Log)"]

    MD <-->|runtime.sendMessage /\ntabs.sendMessage| BG
    PU <-->|runtime.sendMessage| BG
    OP <-->|runtime.sendMessage| BG
    BG --> ST
    ST <--> CACHE
  end

  subgraph IMAP["IMAP-Mailserver"]
    INBOX["Posteingang / beliebige Ordner\n(Original-E-Mails bleiben unverändert)"]
    NOTES["StickyNotes\n(oder INBOX/StickyNotes)"]
  end

  ST <-->|"folders.create / messages.list\nmessages.import / messages.delete\nmessages.getRaw"| NOTES
  ST -.->|"messages.query / messages.update\n(Schlagwörter 📌)"| INBOX
```

## 1. Warum Original-E-Mails unverändert bleiben

Im IMAP-Protokoll sind Nachrichten **unveränderlich (immutable)**. Das nachträgliche Ändern einer Original-E-Mail würde UIDs, Zeitstempel und kryptografische DKIM-/S/MIME-/PGP-Signaturen zerstören.

Stattdessen speichert IMAP StickyNote Notizen getrennt im IMAP-Ordner `StickyNotes` (bzw. automatisch unter `INBOX/StickyNotes` auf Servern mit `INBOX.`-Namespace) und verknüpft sie über die normalisierte **`Message-ID`** der Original-E-Mail. Dadurch bleiben Notizen auch dann erhalten, wenn E-Mails zwischen Ordnern (z. B. Posteingang → Archiv) verschoben werden.

## 2. Speicherformat auf dem IMAP-Server (`.eml`)

Jeder Kommentar und jede Metadaten-Änderung (Farbe, Kategorie, Erledigt-Status) wird per `browser.messages.import()` als gültige RFC-5322-Nachricht (`read: true`, damit keine Ungelesen-Zähler entstehen) im Notizordner abgelegt:

```http
From: =?UTF-8?B?QW5uYSBNZWllcg==?= <anna@example.com>
To: <stickynotes@imap-stickynote.local>
Date: Fri, 11 Dec 2026 12:21:39 GMT
Subject: =?UTF-8?B?W1N0aWNreU5vdGVdIFJlOiBBbmdlYm90?=
Message-ID: <sn-7e193058-f6a6-4be6-87ab-c665f47ce5e9@imap-stickynote.local>
MIME-Version: 1.0
X-StickyNote-Version: 1
X-StickyNote-Target-Id: <original-message-id@example.com>
X-StickyNote-Kind: comment
X-StickyNote-Item-Id: 5f2c4e12-3b11-48f0-b4fd-24d1a0bb9e71
Content-Type: application/json; charset=UTF-8
Content-Transfer-Encoding: base64

ewogICJzY2hlbWEiOiAxLAogICJraW5kIjogImNvbW1lbnQiLAogIC4uLgp9
```

- **Base64-kodiertes UTF-8-JSON** stellt sicher, dass Umlaute, Emojis, lange Zeilen und Zeilenumbrüche über jeden IMAP-Server verlustfrei übertragen werden.
- Jede importierte Nachricht bekommt eine **einzigartige `Message-ID`** (`sn-<uuid>@imap-stickynote.local`), da `messages.import()` doppelte Message-IDs im selben Ordner ablehnt.

### JSON-Payload-Typen

1. **`kind: "comment"`** – einzelner Diskussionsbeitrag (`commentId`, `author`, `body`, `createdAt`, `updatedAt`).
2. **`kind: "thread-state"`** – Thread-Metadaten (`resolved`, `resolvedBy`, `color`, `category`, `updatedAt`).

## 3. Konfliktfreies Merging im Team

```mermaid
sequenceDiagram
  participant A as Nutzer A
  participant S as IMAP StickyNotes
  participant B as Nutzer B

  A->>S: APPEND comment c-1 (14:00)
  B->>S: APPEND comment c-2 (14:00)
  Note over S: Beide .eml-Einträge existieren parallel – kein Überschreiben!
  A->>S: LIST + getRaw(c-2)
  B->>S: LIST + getRaw(c-1)
  Note over A,B: Beide sehen [c-1, c-2] chronologisch sortiert
```

- **Gleichzeitige Kommentare:** Unterschiedliche `commentId`s → beide bleiben erhalten und werden nach `createdAt` sortiert.
- **Bearbeiten:** Schreibt zuerst eine neue Revision (gleiche `commentId`, strikt größeres `updatedAt`, neue `Message-ID`) und löscht danach die alten Nachrichten dauerhaft (`deletePermanently: true`). Falls bei Parallelzugriffen kurzzeitig mehrere Revisionen existieren, gewinnt deterministisch die neueste `updatedAt`-Revision.
- **Löschen (einzeln oder kompletter Thread):** Entfernt alle zugehörigen Nachrichten-IDs dauerhaft aus dem IMAP-Ordner.

## 4. Inkrementeller Cache & `INBOX.`-Namespace-Erkennung

- **Cache in `storage.local` (`imapStickyNoteIndex_v1`):** Da IMAP-Nachrichten unveränderlich sind, speichert `ImapNoteStore` geparste Einträge anhand ihrer Thunderbird-Nachrichten-ID. Bei einem Sync wird per `messages.list()` nur verglichen, welche IDs neu hinzugekommen oder verschwunden sind – nur wirklich neue Kommentare werden via `messages.getRaw()` geladen.
- **`INBOX.`-Namespace-Erkennung:** Viele europäische IMAP-Server (Dovecot mit `INBOX.`-Prefix, Cyrus, Courier, Ionos, Strato u. a.) erlauben Benutzerordner nur unterhalb von `INBOX`, während `folders.create(rootFolder.id, ...)` in Thunderbird hängen bleibt. `ImapNoteStore` erkennt automatisch, ob Spezialordner (*Sent, Drafts, Trash*) unterhalb von `INBOX` liegen, und legt `StickyNotes` in diesem Fall sofort unter `INBOX` an (mit 5-Sekunden-Fallback-Timeout für andere Server).

## 5. Nachrichtenlisten-Markierungen (Tag-Abgleich)

Da Thunderbird (Stand TB 128–160+) noch keine native MV3-API für benutzerdefinierte Tabellenspalten anbietet, nutzt IMAP StickyNote native **Thunderbird-Schlagwörter** (`messages.tags` + `messages.update`):

- Pro Kategorie/Farbe wird automatisch ein farbiges Schlagwort angelegt (z. B. `📌 Dringend` in `#ef4444` oder `📌 StickyNote` in `#eab308`).
- `reconcileAccountTags()` gleicht alle Notizen im IMAP-Ordner über `messages.query({ accountId, headerMessageId })` mit den Original-E-Mails ab und bereinigt veraltete Tags über `messages.query({ accountId, tags: { mode: "any", ... } })`.
- Dadurch erscheinen farbige Markierungen auch bei Kollegen, deren IMAP-Server keine Custom-IMAP-Keywords synchronisiert.

## 6. UI-Isolation & Sicherheit

- **Shadow DOM (`message-display.js`):** Der Inline-Zettel wird in einem isolierten Shadow Root (`all: initial`) gerendert, sodass E-Mail-Stylesheets die Notiz nicht verzerren und unsere Styles nicht in die E-Mail auslaufen.
- **XSS-Schutz:** Sämtliche Benutzerinhalte (Kommentare, Autoren, Kategorien, Betreffs) werden ausschließlich per `textContent` gerendert – niemals über `innerHTML`.
- **Thunderbird-Formular-Sandbox:** Da Thunderbird in der E-Mail-Ansicht HTML-`<form>`-Submits aus Phishing-Schutzgründen blockiert, lösen Submit-Buttons und IME-sicheres `Enter` die Speicher-Handler direkt per `click`/`keydown` aus.
