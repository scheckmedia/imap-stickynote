import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_CATEGORIES,
  DEFAULT_SETTINGS,
  SETTINGS_STORAGE_KEY,
  loadSettings,
  normalizeCategories,
  normalizeNoteColor,
  normalizeSettings,
  saveSettings
} from "../src/shared/settings.js";

test("normalizeSettings returns defaults for empty or invalid input", () => {
  assert.deepEqual(normalizeSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(normalizeSettings(undefined), DEFAULT_SETTINGS);
  assert.deepEqual(
    normalizeSettings({
      displayMode: "invalid",
      inlineBehavior: "nope",
      inlinePosition: "bottom",
      folderName: "   ///   ",
      syncIntervalMinutes: -5
    }),
    DEFAULT_SETTINGS
  );
});

test("normalizeSettings sanitizes folderName, authorName, and clamps syncIntervalMinutes", () => {
  const result = normalizeSettings({
    displayMode: "inline",
    cardTheme: "paper",
    inlineBehavior: "collapsed",
    inlinePosition: "floating",
    folderName: "Team/Sticky\r\nNotes\\",
    authorName: "  Tobi\nMüller  ",
    autoTag: false,
    collapseResolved: false,
    syncIntervalMinutes: 120
  });

  assert.equal(result.displayMode, "inline");
  assert.equal(result.cardTheme, "paper");
  assert.equal(result.inlineBehavior, "collapsed");
  assert.equal(result.inlinePosition, "floating");
  assert.equal(result.folderName, "TeamStickyNotes");
  assert.equal(result.authorName, "Tobi Müller");
  assert.equal(result.autoTag, false);
  assert.equal(result.collapseResolved, false);
  assert.equal(result.syncIntervalMinutes, 60);
});

test("loadSettings and saveSettings persist merged state in storage area", async () => {
  const backing = {};
  const fakeStorage = {
    async get(key) {
      return { [key]: backing[key] };
    },
    async set(obj) {
      Object.assign(backing, obj);
    }
  };

  const initial = await loadSettings(fakeStorage);
  assert.deepEqual(initial, DEFAULT_SETTINGS);

  const updated = await saveSettings(
    { displayMode: "popup", authorName: "Anna" },
    fakeStorage
  );
  assert.equal(updated.displayMode, "popup");
  assert.equal(updated.authorName, "Anna");
  assert.equal(updated.folderName, DEFAULT_SETTINGS.folderName);

  const reloaded = await loadSettings(fakeStorage);
  assert.deepEqual(reloaded, updated);
  assert.deepEqual(backing[SETTINGS_STORAGE_KEY], updated);
});

test("normalizeNoteColor and normalizeCategories sanitize colors and deduplicate labels", () => {
  assert.equal(normalizeNoteColor("RED"), "red");
  assert.equal(normalizeNoteColor("unknown"), "yellow");

  assert.deepEqual(normalizeCategories(null), DEFAULT_CATEGORIES);

  const cats = normalizeCategories([
    { id: "p1", label: "  Dringend\n ", color: "red" },
    { id: "p2", label: "dringend", color: "blue" }, // duplicate label dropped
    { id: "", label: "   ", color: "green" }, // empty dropped
    { id: "", label: "Rückfrage Kunde", color: "invalid-color" }
  ]);

  assert.equal(cats.length, 2);
  assert.deepEqual(cats[0], { id: "p1", label: "Dringend", color: "red" });
  assert.equal(cats[1].label, "Rückfrage Kunde");
  assert.equal(cats[1].color, "yellow");
});
