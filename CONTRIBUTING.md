# Mitwirken an IMAP StickyNote

Pull Requests, Bug-Reports und Verbesserungsvorschläge sind herzlich willkommen!

## Lokale Entwicklung

Voraussetzungen: **Node.js ≥ 20**, `zip` und **Thunderbird 128+**.

```bash
git clone git@github.com:scheckmedia/imap-stickynote.git
cd imap-stickynote
npm run check
npm test
npm run build
```

### Add-on in Thunderbird testen
1. Öffne in Thunderbird **Extras → Entwickler-Werkzeuge → Add-ons debuggen** (`about:debugging`).
2. Klicke auf **Temporäres Add-on laden…** und wähle die Datei `manifest.json`.
3. Nach Code-Änderungen einfach auf **Neu laden** klicken (oder per `npm run build` eine `.xpi` in `dist/` bauen).

## Code-Richtlinien

- **Zero Runtime Dependencies:** Das Add-on kommt komplett ohne externe Laufzeit-Pakete oder Bundler aus – reines ES-Modul-JavaScript + Vanilla HTML/CSS.
- **Sicherheit:** Niemals `innerHTML` mit Benutzerdaten verwenden (immer `textContent`).
- **Tests:** Neue Logik in `src/shared/` oder `src/background/` bitte mit Unit-Tests in `tests/` absichern (`npm test`).
- **Versionierung:** Bei Releases die Version synchron in `manifest.json` und `package.json` aktualisieren (`npm run check` prüft dies automatisch).

## Release erstellen

Das GitHub-Actions-Release-Workflow (`.github/workflows/release.yml`) baut und veröffentlicht automatisch eine neue GitHub Release mit `.xpi` und `SHA256SUMS.txt`, sobald ein Version-Tag gepusht wird:

```bash
git tag v1.3.0
git push origin main --tags
```
