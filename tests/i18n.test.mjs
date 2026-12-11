import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getUiLocale, t } from "../src/shared/i18n.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

function loadLocale(code) {
  return JSON.parse(
    readFileSync(path.join(rootDir, "_locales", code, "messages.json"), "utf8")
  );
}

test("en and de locale catalogs have identical keys and valid non-empty messages", () => {
  const en = loadLocale("en");
  const de = loadLocale("de");

  const enKeys = Object.keys(en).sort();
  const deKeys = Object.keys(de).sort();

  assert.deepEqual(deKeys, enKeys);
  assert.ok(enKeys.length > 50);

  for (const key of enKeys) {
    assert.equal(typeof en[key].message, "string");
    assert.ok(en[key].message.trim().length > 0, `en.${key} must not be empty`);
    assert.equal(typeof de[key].message, "string");
    assert.ok(de[key].message.trim().length > 0, `de.${key} must not be empty`);

    // Placeholder keys must match between locales
    const enPlaceholders = Object.keys(en[key].placeholders || {}).sort();
    const dePlaceholders = Object.keys(de[key].placeholders || {}).sort();
    assert.deepEqual(dePlaceholders, enPlaceholders, `Placeholder mismatch on key "${key}"`);
  }
});

test("t() uses English fallback and positional substitutions outside Thunderbird", () => {
  assert.equal(t("colorYellow"), "Yellow");
  assert.equal(t("tagStickyNoteColor", "Red"), "📌 StickyNote (Red)");
  assert.equal(
    t("errFolderCreate", ["StickyNotes", "permission denied"]),
    'Could not create folder "StickyNotes": permission denied'
  );
  assert.equal(getUiLocale(), "en");
});

test("t() delegates to browser.i18n.getMessage when available", () => {
  const prevBrowser = globalThis.browser;
  try {
    globalThis.browser = {
      i18n: {
        getUILanguage: () => "de-DE",
        getMessage: (key, subs) => {
          if (key === "tagStickyNoteColor") return `📌 StickyNote (${subs[0]})`;
          if (key === "colorRed") return "Rot";
          return "";
        }
      }
    };

    assert.equal(getUiLocale(), "de-DE");
    assert.equal(t("colorRed"), "Rot");
    assert.equal(t("tagStickyNoteColor", "Rot"), "📌 StickyNote (Rot)");
  } finally {
    globalThis.browser = prevBrowser;
  }
});
