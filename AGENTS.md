# Agent Guidelines – IMAP StickyNote

## Project Overview

- **Type:** Thunderbird MailExtension (Manifest V3, `strict_min_version: 128.0`)
- **Dependencies:** Zero runtime dependencies (vanilla ES modules, HTML, CSS)
- **Locales:** `_locales/en/messages.json` (default) and `_locales/de/messages.json`

## Verification Commands

Always run before committing:

```bash
npm run check   # Validates manifest.json, version parity, locale parity, assets & JS syntax
npm test        # Runs Node unit, i18n, and multi-user IMAP sync tests
npm run build   # Builds dist/imap-stickynote-<version>.xpi
```

## Code & Thunderbird Conventions

- **XSS safety:** Never render untrusted content with `innerHTML`; always use `textContent`.
- **Localization:** Add every new UI string to both `_locales/en/messages.json` and `_locales/de/messages.json` with identical keys and placeholders.
- **Email display sandbox:** Thunderbird blocks HTML `<form>` submit events inside rendered emails; invoke submit handlers directly via `click` and IME-safe `keydown`.
- **IMAP compatibility:** Preserve `INBOX.`-namespace auto-detection (`prefersInboxParent`) and never modify original email bodies/headers.
- **Versioning:** Keep `manifest.json` and `package.json` versions identical.

## Git Commit Guidelines (Chris Beams)

When generating git commit messages, you MUST strictly follow the "Seven Rules of a Great Git Commit Message" from https://cbea.ms/git-commit/:

1. **Separate subject from body with a blank line.**
2. **Limit the subject line to 50 characters.**
3. **Capitalize the subject line.**
4. **Do not end the subject line with a period.**
5. **Use the imperative mood in the subject line** (e.g., "Fix bug" not "Fixed bug" or "Fixes bug").
6. **Wrap the body at 72 characters.**
7. **Use the body to explain what and why vs. how.**
8. **Never use "Co-Authored-By:" in commit messages.**
