# Contributing to IMAP StickyNote

Pull requests, bug reports, translations, and feature suggestions are very welcome!

## Local Development

Requirements: **Node.js ≥ 20**, `zip`, and **Thunderbird 128+**.

```bash
git clone git@github.com:scheckmedia/imap-stickynote.git
cd imap-stickynote
npm run check
npm test
npm run build
```

### Testing in Thunderbird
1. Open **Tools → Developer Tools → Debug Add-ons** (`about:debugging`) in Thunderbird.
2. Click **Load Temporary Add-on…** and choose `manifest.json`.
3. After making edits, click **Reload** (or build a packaged `.xpi` via `npm run build`).

## Guidelines

- **Zero Runtime Dependencies:** Keep the extension dependency-free (standard ES modules + vanilla HTML/CSS/JS).
- **Security:** Never inject user content via `innerHTML`; always use `textContent`.
- **Localization:** Add new UI strings to both `_locales/en/messages.json` and `_locales/de/messages.json` (`npm run check` enforces 100% key parity across all locales).
- **Tests:** Add unit tests in `tests/` for storage, parsing, settings, or sync behavior (`npm test`).
- **Versioning:** Keep `manifest.json` and `package.json` versions in sync (`npm run check` verifies this).

## Creating a Release

Pushing a version tag matching `v*` triggers `.github/workflows/release.yml`, which automatically verifies tests, builds the `.xpi` + `SHA256SUMS.txt`, and publishes a GitHub Release:

```bash
git tag -a v1.4.0 -m "Release v1.4.0"
git push origin main v1.4.0
```
