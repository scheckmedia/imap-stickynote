# 📌 IMAP StickyNote for Thunderbird

[![CI](https://github.com/scheckmedia/imap-stickynote/actions/workflows/ci.yml/badge.svg)](https://github.com/scheckmedia/imap-stickynote/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/scheckmedia/imap-stickynote?display_name=tag)](https://github.com/scheckmedia/imap-stickynote/releases)
[![Thunderbird](https://img.shields.io/badge/Thunderbird-128%20%E2%80%93%20160%2B-0a84ff?logo=thunderbird&logoColor=white)](https://www.thunderbird.net/)
[![Manifest V3](https://img.shields.io/badge/Manifest-V3-22c55e)](https://webextension-api.thunderbird.net/)
[![Locales](https://img.shields.io/badge/Locales-en%20%7C%20de-6366f1)](_locales)
[![License: MIT](https://img.shields.io/badge/License-MIT-eab308.svg)](LICENSE)

**Color-coded sticky notes with Google-Docs-style comment discussions attached to emails in Thunderbird — cross-platform and natively synchronized via IMAP.**

No external sync server, no cloud file share, and no modification of original emails: all comments, colors, and priority categories are stored as lightweight `.eml` entries inside a dedicated IMAP folder (`StickyNotes`) and linked via the email's `Message-ID`.

<p align="center">
  <img src="docs/images/preview.svg" alt="IMAP StickyNote preview in Thunderbird" width="100%" />
</p>

---

## ✨ Features

- **💬 Threaded Sticky Note Discussions:** Multiple comments per email with initials avatar, author name, relative + exact timestamps, inline editing, 2-step delete confirmation, **✓ Resolve / Reopen**, and **Delete** for the entire note thread.
- **🔄 Conflict-Free IMAP Team Sync:** Every comment is stored as its own immutable `.eml` entry — concurrent comments from teammates never overwrite each other, and notes stay attached even when emails are moved across folders.
- **🎨 6 Colors & Customizable Priority Categories:** *Yellow, Red, Orange, Blue, Green, Purple* plus customizable categories (defaults: *Urgent, Important, To-Do, Question, Approved / OK, Note / Idea*) — synced directly via IMAP.
- **📌 Visual Indicators in the Message List:** Automatic color-coded Thunderbird tags (`📌 StickyNote`, `📌 Urgent`, optional `✓ Note resolved`) with account-wide reconciliation — works even on IMAP servers that do not sync custom IMAP keywords.
- **🧩 Flexible Display Modes:** Inline inside the email (top banner or floating top-right card), toolbar button with color-coded counter badge, or both combined. Rendered inside an isolated **Shadow DOM** so arbitrary email CSS never breaks the UI.
- **🌍 Cross-Platform & Localized (`en`, `de`):** Pure Manifest V3 MailExtension with zero runtime dependencies for Windows, macOS, and Linux (Thunderbird 128 ESR – 160+). Automatically detects `INBOX.`-namespace IMAP servers (Dovecot, Cyrus, Courier, Ionos, Strato, etc.) and follows Thunderbird's UI language (`en` / `de`).

---

## 📦 Installation

### Option 1: Prebuilt `.xpi` Package (Recommended)
1. Download the latest `.xpi` from [GitHub Releases](https://github.com/scheckmedia/imap-stickynote/releases).
2. In Thunderbird, go to **Tools → Add-ons and Themes** → gear icon → **Install Add-on From File…**
3. Select `imap-stickynote-<version>.xpi` and confirm the requested permissions.

### Option 2: Build From Source
Requirements: **Node.js ≥ 20** and `zip`.

```bash
git clone git@github.com:scheckmedia/imap-stickynote.git
cd imap-stickynote
npm run check
npm test
npm run build
```

The built package will be written to `dist/imap-stickynote-<version>.xpi`.

### Option 3: Load Unpacked for Development
1. Open **Tools → Developer Tools → Debug Add-ons** (`about:debugging`) in Thunderbird.
2. Click **Load Temporary Add-on…** and select `manifest.json`.

---

## 👥 Quick Start for Team IMAP Sync

1. **Post your first comment:** On the first save, the extension automatically creates the `StickyNotes` folder (or `INBOX/StickyNotes` on `INBOX.`-namespace servers) in the IMAP account.
2. **Enable background folder sync (one-time per user):**  
   Right-click the **`StickyNotes`** IMAP folder → **Properties** → enable **"When getting new messages for this account, always check this folder"**.
3. **Show the `Tags` column (optional in Table View):**  
   Click the column picker icon at the far right of the message list header and enable **Tags** to see `📌 StickyNote` / `📌 Urgent` directly in the list.
4. **Set a personal display name for shared mailboxes (`info@…`):**  
   Open extension **Settings (⚙)** and set your **Display name** so teammates can tell who posted each comment.

Full team guide & troubleshooting: **[docs/imap-team-setup.md](docs/imap-team-setup.md)**

---

## ⌨️ Keyboard Shortcuts

| Context | Shortcut | Action |
| --- | --- | --- |
| Comment / edit textarea | `Enter` | Send / save comment (IME-safe) |
| Comment / edit textarea | `Shift + Enter` | Insert newline |
| Inline comment edit | `Esc` | Cancel editing |

---

## ⚙️ Settings

Accessible via the gear icon (`⚙`) on any sticky note or through Thunderbird's Add-ons Manager:

- **Display:** *Inline + Toolbar button*, *Inline only*, or *Popup only* (with optional 1-line notice strip)
- **Inline Behavior & Position:** Auto on emails with notes / collapsed bar / always visible; top of email or floating top-right card
- **Colors & Categories:** Default sticky color and customizable categories with assigned colors
- **IMAP & Tagging:** Folder name, optional display name, automatic color-coded message-list tags (`📌 …`), resolved-note tagging, refresh interval, and one-click **Reconcile tags**
- **Diagnostic Log:** Local ring-buffer log of recent IMAP steps with 1-click copy for troubleshooting

---

## 🏗️ Architecture & Documentation

- **[docs/architecture.md](docs/architecture.md)** – IMAP `.eml` wire format, conflict-free merging, incremental cache, `INBOX.`-namespace detection, tag reconciliation & Shadow DOM security model
- **[docs/imap-team-setup.md](docs/imap-team-setup.md)** – Team setup, shared mailboxes / IMAP ACLs & troubleshooting
- **[CHANGELOG.md](CHANGELOG.md)** – Version history
- **[CONTRIBUTING.md](CONTRIBUTING.md)** – Local development, tests, locales & release workflow

### Project Structure

```text
imap-stickynote/
├── manifest.json                 # Thunderbird Manifest V3 (default_locale: "en")
├── _locales/
│   ├── en/messages.json          # English UI strings
│   └── de/messages.json          # German UI strings
├── icons/                        # SVG icons
├── src/
│   ├── shared/
│   │   ├── i18n.js               # browser.i18n wrapper with English fallbacks
│   │   ├── note-format.js        # RFC 5322 .eml serialization & thread merger
│   │   ├── settings.js           # Settings schema, colors & categories
│   │   ├── debug-log.js          # Persistent diagnostic log
│   │   └── sticky-ui-core.js     # Shared sticky-note UI (inline & popup)
│   ├── background/
│   │   ├── imap-store.js         # IMAP folder management, cache, CRUD & tags
│   │   └── background.js         # MV3 event page, badges, events & RPC router
│   ├── content/
│   │   └── message-display.js    # Shadow DOM mount inside displayed emails
│   ├── popup/                    # Toolbar popup (message_display_action)
│   └── options/                  # Settings page with category editor & log
├── scripts/
│   ├── check.mjs                 # Manifest, locale parity & JS syntax checks
│   └── build-xpi.mjs             # Packages dist/imap-stickynote-<version>.xpi
├── tests/                        # Node unit, i18n & multi-user IMAP sync tests
└── .github/workflows/            # CI & automated GitHub Releases
```

---

## 🧪 Development & Tests

```bash
npm run check   # Validates manifest.json, locale parity (en/de), assets & JS syntax
npm test        # Runs all unit, i18n & multi-user IMAP sync tests
npm run build   # Builds dist/imap-stickynote-<version>.xpi
```

## 📄 License

Released under the [MIT License](LICENSE).
