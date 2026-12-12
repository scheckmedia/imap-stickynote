# Changelog

All notable changes to **IMAP StickyNote** are documented in this file.

## [1.6.0] - 2026-12-12
### Added
- **Collapsed-bar Comment Summary Hovercard:** Hovering or focusing the collapsed sticky note preview opens a lightweight `popover="hint"` summary showing category, status, and the latest 4 comments without expanding the card.
- **Toolbar Button Hover Summary:** Hovering the compact `Sticky Note` message-header button displays a multi-line tooltip with the latest 3 comments while keeping the button label short via `setLabel`.

## [1.5.0] - 2026-12-12
### Changed
- **Modern, compact sticky note redesign:** Single compact header row with native `popover="auto"` Color/Category picker and `⋯` overflow menu, crisp inline SVG icons, flat comment timeline with hover/focus-revealed actions, and a lean 1-line auto-growing reply composer (~45% less vertical height).
- **Adaptive Dark/Light theme (`cardTheme: "auto"` default):** Blends seamlessly into Thunderbird's dark and light themes with subtle color-tinted surfaces and a 3px accent stripe; optional **Soft pastel paper** mode available in Settings.

## [1.4.0] - 2026-12-11
### Added
- Full internationalization (`_locales/en` and `_locales/de`) using Thunderbird's native `browser.i18n` API (`default_locale: "en"`), including locale-aware relative/exact timestamps and localized default categories.
- English documentation (`README.md`, `docs/architecture.md`, `docs/imap-team-setup.md`, `CONTRIBUTING.md`) and English preview artwork.
- Automated locale parity validation in `scripts/check.mjs` and `tests/i18n.test.mjs`.

## [1.3.0] - 2026-12-11
### Added
- **Delete** button in the sticky note header with 2-step inline confirmation to permanently delete an entire note thread (all comments, metadata, and message-list tag) from IMAP.

## [1.2.6] - 2026-12-11
### Fixed
- Replying and editing comments directly inside the email display pane now work reliably by invoking submit handlers directly on `click`/`keydown` (bypassing Thunderbird's email `<form>` submit block).

## [1.2.5] - 2026-12-11
### Fixed
- Added missing MV3 `"messagesTagsList"` permission in `manifest.json` so color-coded `📌 StickyNote` / `📌 <Category>` tags are created, upgraded, and displayed reliably.

## [1.2.4] - 2026-12-11
### Fixed
- Automatic `INBOX.`-namespace detection for IMAP accounts whose special folders live inside `INBOX`, creating `StickyNotes` directly under `INBOX` without waiting on a hanging root `CREATE`.

## [1.2.3] - 2026-12-11
### Fixed
- Deduplicated concurrent `scripting.messageDisplay.registerScripts()` calls on Thunderbird startup.

## [1.2.2] - 2026-12-11
### Added
- Persistent local **Diagnostic Log** in Settings with Copy/Refresh/Clear buttons.
- Timeouts and fallbacks for `folders.create` and `messages.import`, plus non-blocking tab broadcasts after saving.

## [1.2.1] - 2026-12-11
### Added
- Close button (`×`) in the sticky note header (closes the toolbar popup or hides the inline note for the current email).

## [1.2.0] - 2026-12-11
### Added
- Category-aware color-coded message-list tags (`📌 Urgent`, `📌 StickyNote`, optional `✓ Note resolved`).
- Account-wide tag reconciliation (`reconcileAccountTags`) for IMAP servers without custom IMAP keyword sync.
- Optional 1-line notice strip inside emails when using popup-only mode.

## [1.1.0] - 2026-12-11
### Added
- 6 sticky note colors (Yellow, Red, Orange, Blue, Green, Purple) and customizable priority categories synced via IMAP.

## [1.0.0] - 2026-12-11
### Added
- Initial release: cross-platform Thunderbird MV3 MailExtension for threaded sticky note discussions synced over IMAP, with Shadow DOM inline view, toolbar popup, and settings page.
