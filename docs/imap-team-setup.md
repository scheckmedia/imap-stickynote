# Team IMAP Sync Setup & Troubleshooting

This guide explains how multiple users sharing an IMAP mailbox (or shared IMAP folders via ACLs) collaborate with **IMAP StickyNote** in real time.

## 1. Requirements

- **Thunderbird 128 ESR or newer** (tested through 160+) on Windows, macOS, or Linux
- **IMAP StickyNote** installed on every participating Thunderbird client
- **Read/write access** to the shared IMAP mailbox (e.g., `info@company.com`, `team@company.com`) or shared folder

## 2. Create Your First Note

1. Open any email in the shared IMAP account.
2. Click the **IMAP StickyNote** button in the message header and post a first comment.
3. The extension automatically creates the **`StickyNotes`** folder (or **`INBOX → StickyNotes`** on `INBOX.`-namespace servers) on your IMAP server.

> **Important:** Every team member must use the same **IMAP notes folder name** in Settings (default: `StickyNotes`).

## 3. Enable Automatic Background Sync (Important!)

By default, Thunderbird often checks only the **Inbox** automatically for new IMAP messages. To have teammate comments show up automatically without clicking refresh, configure each client once:

### Option A: Per-Folder Setting (Recommended)
1. Right-click the **`StickyNotes`** folder in the folder pane (possibly under `Inbox`).
2. Open **Properties**.
3. Check **"When getting new messages for this account, always check this folder"**.
4. Click **OK**.

### Option B: Global Setting for All IMAP Folders
1. Open **Settings → General → Config Editor…** (`about:config`).
2. Search for `mail.server.default.check_all_folders_for_new` and set it to `true`.

Also ensure **Account Settings → Server Settings → Allow immediate server notifications when new messages arrive (IMAP IDLE)** is enabled.

## 4. Personal Display Name for Shared Mailboxes

When multiple people connect to the same shared mailbox (`team@company.com`), they often share the same Thunderbird identity name. To make comment authorship clear:

1. Open **Settings (⚙)** from any sticky note.
2. Enter your name under **Display name for your comments** (e.g., `Anna Miller`).
3. Click **Save settings**.

## 5. Making Message-List Indicators (`📌`) Visible

- **Cards View:** Color-coded tags like `📌 StickyNote` or `📌 Urgent` appear automatically on each message card.
- **Table View:** Click the small **column picker icon** at the far right of the message list header (next to *Date*) and enable **Tags**. Thunderbird also tints the entire message row in the tag color.
- **Quick Filter:** Press `Ctrl + Shift + K` → click **Tags** → filter by `📌 Urgent` or `📌 StickyNote` to view all commented emails at once.

## 6. Troubleshooting

### Teammates only see new notes after clicking `↻`
- Verify Step 3 (*"When getting new messages for this account, always check this folder"* on `StickyNotes`).
- Check that **Auto-refresh interval** in Settings is `> 0` (default: `2` minutes).

### Message-list tags are missing on one client
- Open **Settings (⚙)** and click **"Reconcile message-list tags across all accounts now"**.
- Ensure **"Automatically mark emails with notes in the message list"** is enabled.

### Debugging IMAP Server Quirks
- Open **Settings (⚙)** and scroll to the **Diagnostic Log** at the bottom.
- Click **Copy log** to grab the exact step-by-step trace (`folders.create`, `messages.import`, tag sync, and any server errors) for bug reports.
