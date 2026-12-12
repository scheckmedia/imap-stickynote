/**
 * Shared settings schema, defaults, color/category definitions, and storage helpers
 * for IMAP StickyNote.
 */

import { t } from "./i18n.js";

export const SETTINGS_STORAGE_KEY = "imapStickyNoteSettings";
export const DISMISSED_SYNC_HINT_KEY = "imapStickyNoteDismissedSyncHint";

export const VALID_NOTE_COLORS = Object.freeze([
  "yellow",
  "red",
  "orange",
  "blue",
  "green",
  "purple"
]);

export const NOTE_COLOR_META = Object.freeze({
  yellow: { labelKey: "colorYellow", label: "Yellow", badgeBg: "#b45309", tagColor: "#eab308", swatch: "#facc15" },
  red: { labelKey: "colorRed", label: "Red", badgeBg: "#dc2626", tagColor: "#ef4444", swatch: "#f87171" },
  orange: { labelKey: "colorOrange", label: "Orange", badgeBg: "#ea580c", tagColor: "#f97316", swatch: "#fb923c" },
  blue: { labelKey: "colorBlue", label: "Blue", badgeBg: "#0284c7", tagColor: "#3b82f6", swatch: "#60a5fa" },
  green: { labelKey: "colorGreen", label: "Green", badgeBg: "#16a34a", tagColor: "#22c55e", swatch: "#4ade80" },
  purple: { labelKey: "colorPurple", label: "Purple", badgeBg: "#9333ea", tagColor: "#a855f7", swatch: "#c084fc" }
});

export function getColorLabel(colorKey) {
  const meta = NOTE_COLOR_META[colorKey] || NOTE_COLOR_META.yellow;
  return t(meta.labelKey);
}

export function getDefaultCategories() {
  return [
    { id: "urgent", label: t("catUrgent"), color: "red" },
    { id: "important", label: t("catImportant"), color: "orange" },
    { id: "todo", label: t("catTodo"), color: "yellow" },
    { id: "waiting", label: t("catWaiting"), color: "blue" },
    { id: "approved", label: t("catApproved"), color: "green" },
    { id: "idea", label: t("catIdea"), color: "purple" }
  ];
}

export const DEFAULT_CATEGORIES = Object.freeze(
  getDefaultCategories().map((c) => Object.freeze({ ...c }))
);

export const DEFAULT_SETTINGS = Object.freeze({
  // "both" | "inline" | "popup"
  displayMode: "both",
  // "auto" (follows Thunderbird dark/light) | "paper" (soft pastel sticky card)
  cardTheme: "auto",
  // "when-notes" | "always" | "collapsed"
  inlineBehavior: "when-notes",
  // "top" | "floating"
  inlinePosition: "top",
  // IMAP folder name created per account
  folderName: "StickyNotes",
  // Optional author name override (empty = use Thunderbird account identity)
  authorName: "",
  // Default color for newly created sticky notes
  defaultColor: "yellow",
  // Available categories with their suggested color
  categories: DEFAULT_CATEGORIES.map((c) => ({ ...c })),
  // Apply color-coded Thunderbird/IMAP tag to emails with active notes
  autoTag: true,
  // Keep a green "✓ Notiz erledigt" tag on emails whose discussion is resolved
  tagResolved: false,
  // Show a compact 1-line indicator banner inside emails with notes even in popup-only mode
  showNoticeInPopupMode: true,
  // Start resolved discussions collapsed in inline mode
  collapseResolved: true,
  // Periodic background refresh interval in minutes (0 = disabled)
  syncIntervalMinutes: 2
});

const VALID_DISPLAY_MODES = new Set(["both", "inline", "popup"]);
const VALID_CARD_THEMES = new Set(["auto", "paper"]);
const VALID_INLINE_BEHAVIORS = new Set(["when-notes", "always", "collapsed"]);
const VALID_INLINE_POSITIONS = new Set(["top", "floating"]);
const VALID_COLOR_SET = new Set(VALID_NOTE_COLORS);

/**
 * Normalize a note color key, defaulting to "yellow".
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeNoteColor(value) {
  if (typeof value === "string") {
    const clean = value.trim().toLowerCase();
    if (VALID_COLOR_SET.has(clean)) {
      return clean;
    }
  }
  return "yellow";
}

/**
 * Sanitize user-configured categories list.
 * @param {unknown} rawCategories
 * @returns {Array<{ id: string, label: string, color: string }>}
 */
export function normalizeCategories(rawCategories) {
  if (!Array.isArray(rawCategories)) {
    return getDefaultCategories();
  }

  const seenLabels = new Set();
  const result = [];
  for (let i = 0; i < rawCategories.length; i += 1) {
    const item = rawCategories[i];
    if (!item || typeof item !== "object") continue;
    const label = String(item.label ?? "")
      .replace(/[\r\n]+/g, " ")
      .trim()
      .slice(0, 40);
    if (!label) continue;
    const lower = label.toLowerCase();
    if (seenLabels.has(lower)) continue;
    seenLabels.add(lower);

    const rawId = typeof item.id === "string" ? item.id.trim() : "";
    const slug = label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const id = rawId || slug || `cat-${i + 1}`;
    const color = normalizeNoteColor(item.color);
    result.push({ id, label, color });
    if (result.length >= 20) break;
  }

  return result;
}

/**
 * Sanitize and merge raw user settings with defaults.
 * @param {Record<string, unknown> | null | undefined} raw
 * @returns {typeof DEFAULT_SETTINGS}
 */
export function normalizeSettings(raw) {
  const input = raw && typeof raw === "object" ? raw : {};

  const displayMode = VALID_DISPLAY_MODES.has(input.displayMode)
    ? input.displayMode
    : DEFAULT_SETTINGS.displayMode;

  const cardTheme = VALID_CARD_THEMES.has(input.cardTheme)
    ? input.cardTheme
    : DEFAULT_SETTINGS.cardTheme;

  const inlineBehavior = VALID_INLINE_BEHAVIORS.has(input.inlineBehavior)
    ? input.inlineBehavior
    : DEFAULT_SETTINGS.inlineBehavior;

  const inlinePosition = VALID_INLINE_POSITIONS.has(input.inlinePosition)
    ? input.inlinePosition
    : DEFAULT_SETTINGS.inlinePosition;

  let folderName =
    typeof input.folderName === "string" ? input.folderName.trim() : "";
  folderName = folderName.replace(/[\r\n\t/\\]/g, "").trim();
  if (!folderName) {
    folderName = DEFAULT_SETTINGS.folderName;
  }

  const authorName =
    typeof input.authorName === "string"
      ? input.authorName.replace(/[\r\n]/g, " ").trim().slice(0, 80)
      : DEFAULT_SETTINGS.authorName;

  const defaultColor = normalizeNoteColor(input.defaultColor);

  const categories =
    "categories" in input
      ? normalizeCategories(input.categories)
      : getDefaultCategories();

  const autoTag =
    typeof input.autoTag === "boolean" ? input.autoTag : DEFAULT_SETTINGS.autoTag;

  const tagResolved =
    typeof input.tagResolved === "boolean"
      ? input.tagResolved
      : DEFAULT_SETTINGS.tagResolved;

  const showNoticeInPopupMode =
    typeof input.showNoticeInPopupMode === "boolean"
      ? input.showNoticeInPopupMode
      : DEFAULT_SETTINGS.showNoticeInPopupMode;

  const collapseResolved =
    typeof input.collapseResolved === "boolean"
      ? input.collapseResolved
      : DEFAULT_SETTINGS.collapseResolved;

  let syncIntervalMinutes = Number(input.syncIntervalMinutes);
  if (!Number.isFinite(syncIntervalMinutes) || syncIntervalMinutes < 0) {
    syncIntervalMinutes = DEFAULT_SETTINGS.syncIntervalMinutes;
  } else {
    syncIntervalMinutes = Math.min(60, Math.round(syncIntervalMinutes));
  }

  return {
    displayMode,
    cardTheme,
    inlineBehavior,
    inlinePosition,
    folderName,
    authorName,
    defaultColor,
    categories,
    autoTag,
    tagResolved,
    showNoticeInPopupMode,
    collapseResolved,
    syncIntervalMinutes
  };
}

/**
 * Load normalized settings from extension storage.
 * @param {typeof browser.storage.local} storageArea
 */
export async function loadSettings(storageArea = globalThis.browser?.storage?.local) {
  if (!storageArea) {
    return normalizeSettings(null);
  }
  const stored = await storageArea.get(SETTINGS_STORAGE_KEY);
  return normalizeSettings(stored?.[SETTINGS_STORAGE_KEY]);
}

/**
 * Persist normalized settings into extension storage.
 * @param {Partial<typeof DEFAULT_SETTINGS>} partial
 * @param {typeof browser.storage.local} storageArea
 */
export async function saveSettings(partial, storageArea = globalThis.browser?.storage?.local) {
  const current = await loadSettings(storageArea);
  const merged = normalizeSettings({ ...current, ...partial });
  if (storageArea) {
    await storageArea.set({ [SETTINGS_STORAGE_KEY]: merged });
  }
  return merged;
}
