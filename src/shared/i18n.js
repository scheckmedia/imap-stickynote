/**
 * Localization helper wrapping `browser.i18n` with graceful English fallbacks
 * for Node.js unit tests and non-extension contexts.
 */

const EN_FALLBACK = {
  actionTitleAdd: "IMAP StickyNote – Add note",
  actionTitleResolved: "IMAP StickyNote – $1Resolved ($2 comments)",
  actionTitleOneComment: "IMAP StickyNote – $11 comment",
  actionTitleManyComments: "IMAP StickyNote – $1$2 comments",
  colorYellow: "Yellow",
  colorRed: "Red",
  colorOrange: "Orange",
  colorBlue: "Blue",
  colorGreen: "Green",
  colorPurple: "Purple",
  catUrgent: "Urgent",
  catImportant: "Important",
  catTodo: "To-Do",
  catWaiting: "Question",
  catApproved: "Approved / OK",
  catIdea: "Note / Idea",
  tagStickyNote: "📌 StickyNote",
  tagStickyNoteColor: "📌 StickyNote ($1)",
  tagResolved: "✓ Note resolved",
  uiUnknownAuthor: "Unknown",
  uiNoSubject: "(No subject)",
  uiSummaryMoreOlder: "+$1 older",
  uiSummaryClickHint: "Click to expand & reply",
  errEmptyComment: "Comment cannot be empty.",
  errCommentNotFound: "Comment was not found (it may have already been deleted).",
  errAccountNotFound: 'Account "$1" was not found.',
  errFolderCreate: 'Could not create folder "$1": $2',
  errImapImport: "IMAP import failed: $1",
  errTimeout: 'Timed out after $1s during "$2". Check your IMAP connection or the Diagnostic Log in Settings.',
  errUnknown: "Unknown error."
};

/**
 * Translate a message key using `browser.i18n.getMessage`, falling back to English.
 * @param {string} key
 * @param {string | string[]} [substitutions]
 * @returns {string}
 */
export function t(key, substitutions) {
  const subs =
    substitutions === undefined
      ? undefined
      : Array.isArray(substitutions)
        ? substitutions.map((v) => String(v ?? ""))
        : [String(substitutions ?? "")];

  try {
    const msg = globalThis.browser?.i18n?.getMessage?.(key, subs);
    if (msg) return msg;
  } catch {
    // Fallback below
  }

  let fallback = EN_FALLBACK[key] || key;
  if (subs) {
    subs.forEach((val, idx) => {
      fallback = fallback.replaceAll(`$${idx + 1}`, val);
    });
  }
  return fallback;
}

/**
 * Return the active Thunderbird UI locale (e.g., "en-US", "de-DE").
 * @returns {string}
 */
export function getUiLocale() {
  try {
    return globalThis.browser?.i18n?.getUILanguage?.() || "en";
  } catch {
    return "en";
  }
}

/**
 * Translate all DOM elements annotated with `data-i18n*` attributes.
 * @param {ParentNode} [root]
 */
export function translateDom(root = document) {
  if (!root || typeof root.querySelectorAll !== "function") return;

  for (const el of root.querySelectorAll("[data-i18n]")) {
    const key = el.getAttribute("data-i18n");
    if (key) el.textContent = t(key);
  }
  for (const el of root.querySelectorAll("[data-i18n-placeholder]")) {
    const key = el.getAttribute("data-i18n-placeholder");
    if (key) el.setAttribute("placeholder", t(key));
  }
  for (const el of root.querySelectorAll("[data-i18n-title]")) {
    const key = el.getAttribute("data-i18n-title");
    if (key) el.setAttribute("title", t(key));
  }
  for (const el of root.querySelectorAll("[data-i18n-aria]")) {
    const key = el.getAttribute("data-i18n-aria");
    if (key) el.setAttribute("aria-label", t(key));
  }
}
