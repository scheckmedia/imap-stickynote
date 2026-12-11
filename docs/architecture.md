# Architecture – IMAP StickyNote

This document describes the technical architecture of **IMAP StickyNote**, a cross-platform Thunderbird MailExtension (Manifest V3, Thunderbird 128–160+).

## High-Level Overview

```mermaid
flowchart LR
  subgraph TB["Thunderbird Client (User A / User B)"]
    MD["Message Display\n(Shadow DOM Content Script)"]
    PU["Toolbar Popup\n(message_display_action)"]
    OP["Options Page\n(options_ui)"]
    BG["Background Event Page\n(background.js)"]
    ST["ImapNoteStore\n(imap-store.js)"]
    CACHE["storage.local\n(Settings, Index Cache, Debug Log)"]

    MD <-->|runtime.sendMessage /\ntabs.sendMessage| BG
    PU <-->|runtime.sendMessage| BG
    OP <-->|runtime.sendMessage| BG
    BG --> ST
    ST <--> CACHE
  end

  subgraph IMAP["IMAP Mail Server"]
    INBOX["Inbox / Any Folder\n(Original emails remain untouched)"]
    NOTES["StickyNotes\n(or INBOX/StickyNotes)"]
  end

  ST <-->|"folders.create / messages.list\nmessages.import / messages.delete\nmessages.getRaw"| NOTES
  ST -.->|"messages.query / messages.update\n(Tags 📌)"| INBOX
```

## 1. Why Original Emails Are Never Modified

In IMAP, email messages are **immutable**. Rewriting an original email to embed note headers would invalidate UIDs, timestamps, and cryptographic DKIM/S/MIME/PGP signatures.

Instead, IMAP StickyNote stores note entries separately in a dedicated IMAP folder (`StickyNotes`, or automatically `INBOX/StickyNotes` on `INBOX.`-namespace servers) and links them to the original email using its normalized **`Message-ID`**. Notes therefore survive moving emails between folders (e.g., Inbox → Archive).

## 2. IMAP `.eml` Wire Format

Each comment and each thread-metadata update (color, category, resolved state) is imported via `browser.messages.import()` as a valid RFC 5322 message (`read: true`, avoiding unread counters in the notes folder):

```http
From: =?UTF-8?B?QW5uYSBNaWxsZXI=?= <anna@example.com>
To: <stickynotes@imap-stickynote.local>
Date: Fri, 11 Dec 2026 12:21:39 GMT
Subject: =?UTF-8?B?W1N0aWNreU5vdGVdIFJlOiBRNCBQcm9wb3NhbA==?=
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

- **Base64-encoded UTF-8 JSON** guarantees lossless transport of non-ASCII characters, emojis, long lines, and newlines across all IMAP server implementations.
- Every imported `.eml` uses a **fresh unique `Message-ID`** (`sn-<uuid>@imap-stickynote.local`), because Thunderbird's `messages.import()` rejects duplicate Message-IDs within the same folder.

### JSON Payload Types

1. **`kind: "comment"`** – Individual discussion comment (`commentId`, `author`, `body`, `createdAt`, `updatedAt`).
2. **`kind: "thread-state"`** – Thread-level metadata (`resolved`, `resolvedBy`, `color`, `category`, `updatedAt`).

## 3. Conflict-Free Multi-User Merging

```mermaid
sequenceDiagram
  participant A as User A
  participant S as IMAP StickyNotes
  participant B as User B

  A->>S: APPEND comment c-1 (14:00)
  B->>S: APPEND comment c-2 (14:00)
  Note over S: Both .eml entries coexist cleanly — zero overwrites
  A->>S: LIST + getRaw(c-2)
  B->>S: LIST + getRaw(c-1)
  Note over A,B: Both clients render [c-1, c-2] sorted chronologically
```

- **Concurrent comments:** Distinct `commentId`s coexist cleanly and are sorted chronologically by `createdAt`.
- **Editing a comment:** Imports a new revision first (same `commentId`, strictly newer `updatedAt`, new `Message-ID`), then permanently deletes old revisions (`deletePermanently: true`). If concurrent edits leave multiple copies temporarily on IMAP, the merger deterministically selects the entry with the newest `updatedAt`.
- **Deleting (single comment or entire thread):** Permanently deletes all associated IMAP message IDs from the notes folder.

## 4. Incremental Cache & `INBOX.`-Namespace Detection

- **Persistent Index Cache (`storage.local`):** Because IMAP messages are immutable, `ImapNoteStore` caches parsed entries by Thunderbird's numeric message ID. Subsequent syncs run `messages.list()` and only call `messages.getRaw()` for newly discovered IDs, while pruning deleted IDs.
- **`INBOX.`-Namespace Auto-Detection:** Many IMAP servers (Dovecot with `INBOX.` prefix, Cyrus, Courier, Ionos, Strato, etc.) only allow user folders under `INBOX`, and calling `folders.create(rootFolder.id, ...)` in Thunderbird can hang indefinitely. `ImapNoteStore` detects accounts whose special folders (*Sent, Drafts, Trash*) reside inside `INBOX` and creates `StickyNotes` directly under `INBOX` first (with a 5-second fallback timeout on other servers).

## 5. Message-List Tag Reconciliation

Because Thunderbird (128–160+) does not yet expose a stable native MV3 API for custom message-list columns, IMAP StickyNote uses native **Thunderbird Message Tags** (`messages.tags` + `messages.update`):

- Tags are created per category/color (e.g., `📌 Urgent` in `#ef4444`, `📌 StickyNote` in `#eab308`, optional `✓ Note resolved` in `#2e7d32`).
- `reconcileAccountTags()` matches all synced notes in the IMAP folder against original emails via `messages.query({ accountId, headerMessageId })` and cleans up stale tags via `messages.query({ accountId, tags: { mode: "any", ... } })`.
- This ensures teammates see color-coded indicators in their message list even on IMAP servers that do not sync custom IMAP keywords.

## 6. UI Isolation, Localization & Security

- **Shadow DOM (`message-display.js`):** Inline sticky notes render inside an isolated Shadow Root (`all: initial`, forced `color-scheme: only light` on the card surface) so email stylesheets and dark-mode overrides cannot break contrast or layout.
- **XSS Prevention:** All untrusted text (comment bodies, author names, categories, subjects) is rendered exclusively via `textContent` — never `innerHTML`.
- **Thunderbird Email Form Sandbox:** Thunderbird blocks HTML `<form>` submit events inside displayed email documents for anti-phishing protection; submit buttons and IME-safe `Enter` invoke submit handlers directly via `click`/`keydown`.
- **Localization (`_locales/en`, `_locales/de`):** Uses standard WebExtension `browser.i18n` (`default_locale: "en"`) plus locale-aware `Intl.RelativeTimeFormat` and `Intl.DateTimeFormat`.
