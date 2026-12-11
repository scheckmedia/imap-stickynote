/**
 * Shared StickyNote Discussion UI (Google-Docs-style comments on a color-coded sticky note).
 * Loaded both as a classic script in Thunderbird's messageDisplay content script
 * and via <script> in popup.html so both views share identical UX and styling.
 */
(function initStickyUiCore(global) {
  "use strict";

  function getUiLocale() {
    try {
      return globalThis.browser?.i18n?.getUILanguage?.() || "en";
    } catch {
      return "en";
    }
  }

  const UI_EN_FALLBACK = {
    colorYellow: "Yellow",
    colorRed: "Red",
    colorOrange: "Orange",
    colorBlue: "Blue",
    colorGreen: "Green",
    colorPurple: "Purple",
    uiTitle: "Sticky Note",
    uiAriaLabel: "IMAP StickyNote discussion",
    uiCommentSingular: "1 comment",
    uiCommentPlural: "$1 comments",
    uiResolvedBadge: "Resolved",
    uiRefreshTitle: "Refresh from IMAP folder",
    uiReopen: "Reopen",
    uiResolve: "✓ Resolve",
    uiReopenTitle: "Reopen discussion",
    uiResolveTitle: "Mark discussion as resolved",
    uiDelete: "Delete",
    uiDeleteThreadTitle: "Permanently delete entire note and all comments",
    uiSettingsTitle: "Open settings",
    uiExpand: "Expand ▾",
    uiExpandTitle: "Expand discussion",
    uiCollapseTitle: "Collapse discussion",
    uiCloseTitle: "Close",
    uiCloseAria: "Close sticky note",
    uiEmailPrefix: "Email: $1",
    uiLauncherAdd: "+ Sticky Note",
    uiLauncherCount: "Sticky Note ($1)",
    uiSelectMessage: "Please select an email first to view or add sticky notes.",
    uiStorageMessageNotice: "This is an internal IMAP StickyNote storage message. Select a regular email to view notes.",
    uiActionFailed: "Action failed.",
    uiConnectionError: "Connection error to background service.",
    uiCategoryLabel: "Category:",
    uiNoCategory: "No category",
    uiTeamCategorySuffix: "$1 (Team)",
    uiColorGroupAria: "Choose note color",
    uiColorTooltip: "Color: $1",
    uiColorAria: "Color $1",
    uiDeleteThreadConfirmOne: "Permanently delete entire note (1 comment) from IMAP?",
    uiDeleteThreadConfirmMany: "Permanently delete entire note ($1 comments) from IMAP?",
    uiDeleteConfirmAria: "Confirm note deletion",
    uiConfirmDeleteYes: "Yes, delete",
    uiDeleting: "Deleting…",
    uiCancel: "Cancel",
    uiResolvedBy: "Resolved by $1 ($2)",
    uiSyncHint: 'Sync tip: Right-click IMAP folder "$1" → Properties → enable "When getting new messages for this account, always check this folder" so teammate comments appear automatically.',
    uiDismissHintTitle: "Dismiss tip",
    uiEmptyPrompt: "No comments on this email yet. Optionally choose a category & color and start a discussion shared via IMAP.",
    uiJustNow: "just now",
    uiEdited: "(edited)",
    uiEditedTooltip: "Edited: $1",
    uiDeletePrompt: "Delete?",
    uiYes: "Yes",
    uiNo: "No",
    uiEditCommentTitle: "Edit comment",
    uiDeleteCommentTitle: "Delete comment",
    uiEditShortcutHint: "Enter to save · Esc to cancel",
    uiSave: "Save",
    uiSaving: "Saving…",
    uiComposerReplyAria: "Add reply to discussion",
    uiComposerNewAria: "Write a new sticky note comment",
    uiComposerReplyPlaceholder: "Reply as $1…",
    uiComposerNewPlaceholder: "Write note as $1…",
    uiYou: "You",
    uiComposerShortcutHint: "Enter to send · Shift+Enter for newline",
    uiSyncing: "Syncing…",
    uiReplyBtn: "Reply",
    uiCommentBtn: "Comment"
  };

  function t(key, substitutions) {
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
    let out = UI_EN_FALLBACK[key] || key;
    if (subs) {
      subs.forEach((val, idx) => {
        out = out.replaceAll(`$${idx + 1}`, val);
      });
    }
    return out;
  }

  const COLOR_OPTIONS = [
    { key: "yellow", labelKey: "colorYellow", swatch: "#facc15", border: "#b45309" },
    { key: "red", labelKey: "colorRed", swatch: "#f87171", border: "#b91c1c" },
    { key: "orange", labelKey: "colorOrange", swatch: "#fb923c", border: "#c2410c" },
    { key: "blue", labelKey: "colorBlue", swatch: "#60a5fa", border: "#0369a1" },
    { key: "green", labelKey: "colorGreen", swatch: "#4ade80", border: "#15803d" },
    { key: "purple", labelKey: "colorPurple", swatch: "#c084fc", border: "#7e22ce" }
  ];

  const AVATAR_PALETTE = [
    { bg: "#d97706", fg: "#ffffff" },
    { bg: "#2563eb", fg: "#ffffff" },
    { bg: "#059669", fg: "#ffffff" },
    { bg: "#9333ea", fg: "#ffffff" },
    { bg: "#dc2626", fg: "#ffffff" },
    { bg: "#0891b2", fg: "#ffffff" },
    { bg: "#4f46e5", fg: "#ffffff" },
    { bg: "#b45309", fg: "#ffffff" }
  ];

  function getAuthorInitials(name, email) {
    const src = (name || email || "?").trim();
    const parts = src.split(/[\s._-]+/).filter(Boolean);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[1][0]).toUpperCase();
    }
    return src.slice(0, 2).toUpperCase();
  }

  function getAuthorColor(seed) {
    const str = String(seed || "user");
    let hash = 0;
    for (let i = 0; i < str.length; i += 1) {
      hash = (hash * 31 + str.charCodeAt(i)) | 0;
    }
    return AVATAR_PALETTE[Math.abs(hash) % AVATAR_PALETTE.length];
  }

  function formatRelativeTime(isoString) {
    const timestamp = Date.parse(isoString);
    if (Number.isNaN(timestamp)) return "";
    const diffSeconds = Math.round((timestamp - Date.now()) / 1000);
    const abs = Math.abs(diffSeconds);

    try {
      const rtf = new Intl.RelativeTimeFormat(getUiLocale(), { numeric: "auto" });
      if (abs < 45) return t("uiJustNow");
      if (abs < 3600) return rtf.format(Math.round(diffSeconds / 60), "minute");
      if (abs < 86400) return rtf.format(Math.round(diffSeconds / 3600), "hour");
      if (abs < 86400 * 14) return rtf.format(Math.round(diffSeconds / 86400), "day");
    } catch {
      // Fallback below
    }
    return formatExactTime(isoString);
  }

  function formatExactTime(isoString) {
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat(getUiLocale(), {
        dateStyle: "medium",
        timeStyle: "short"
      }).format(date);
    } catch {
      return date.toLocaleString();
    }
  }

  /**
   * Attach IME-safe Enter-to-submit on a textarea (Shift+Enter inserts a newline).
   * Calls `onSubmit()` directly because Thunderbird's email display pane blocks
   * native HTML `<form>` submit events for security reasons.
   * Follows modern-web-guidance `ime-safe-enter-submit` (isComposing + keyCode 229 fallback).
   */
  function attachImeSafeEnterSubmit(textarea, onSubmit) {
    textarea.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        if (event.isComposing || event.keyCode === 229) {
          return;
        }
        onSubmit();
      }
    });
  }

  const STICKY_CSS = `
    :host {
      all: initial;
      display: block;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      font-size: 13.5px;
      line-height: 1.45;
      box-sizing: border-box;
    }

    *, *::before, *::after {
      box-sizing: border-box;
    }

    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      padding: 0;
      margin: -1px;
      overflow: hidden;
      clip: rect(0, 0, 0, 0);
      white-space: nowrap;
      border: 0;
    }

    /* Color-coded sticky note card: explicitly light color-scheme with explicit background,
       color, and accent-color so email dark-mode styles never break readability. */
    .sn-card {
      --sn-paper: #fff9c4;
      --sn-header: #fae881;
      --sn-border: #e0c251;
      --sn-stripe: #d99b07;
      --sn-ink: #2b2108;
      --sn-muted: #665018;
      --sn-accent: #b45309;
      --sn-pill-bg: rgba(120, 74, 0, 0.14);
      --sn-pill-fg: #523600;
      --sn-cat-bg: #d99b07;
      --sn-cat-fg: #ffffff;
      --sn-btn-bg: #f5cc3b;
      --sn-btn-hover: #ecc026;
      --sn-btn-border: #c4971a;
      --sn-btn-fg: #2b2108;
      --sn-input-bg: #fffef4;
      --sn-input-border: #d4b247;
      --sn-scroll-thumb: #c9a73a;
      --sn-scroll-track: #fff5a8;

      color-scheme: only light;
      background: var(--sn-paper);
      color: var(--sn-ink);
      accent-color: var(--sn-accent);
      border: 1px solid var(--sn-border);
      border-left: 5px solid var(--sn-stripe);
      border-radius: 8px;
      box-shadow: 0 2px 10px rgba(45, 32, 4, 0.14);
      overflow: hidden;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      font-size: 13.5px;
      line-height: 1.45;
    }

    .sn-card[data-color="red"] {
      --sn-paper: #ffe4e6;
      --sn-header: #fecdd3;
      --sn-border: #f59ea7;
      --sn-stripe: #dc2626;
      --sn-ink: #450a0a;
      --sn-muted: #7f1d1d;
      --sn-accent: #dc2626;
      --sn-pill-bg: rgba(185, 28, 28, 0.14);
      --sn-pill-fg: #7f1d1d;
      --sn-cat-bg: #dc2626;
      --sn-cat-fg: #ffffff;
      --sn-btn-bg: #ef4444;
      --sn-btn-hover: #dc2626;
      --sn-btn-border: #b91c1c;
      --sn-btn-fg: #ffffff;
      --sn-input-bg: #fff7f8;
      --sn-input-border: #f08e99;
      --sn-scroll-thumb: #e57380;
      --sn-scroll-track: #ffd6db;
    }

    .sn-card[data-color="orange"] {
      --sn-paper: #ffedd5;
      --sn-header: #fed7aa;
      --sn-border: #f3b172;
      --sn-stripe: #ea580c;
      --sn-ink: #431407;
      --sn-muted: #7c2d12;
      --sn-accent: #ea580c;
      --sn-pill-bg: rgba(194, 65, 12, 0.14);
      --sn-pill-fg: #7c2d12;
      --sn-cat-bg: #ea580c;
      --sn-cat-fg: #ffffff;
      --sn-btn-bg: #f97316;
      --sn-btn-hover: #ea580c;
      --sn-btn-border: #c2410c;
      --sn-btn-fg: #ffffff;
      --sn-input-bg: #fff9f2;
      --sn-input-border: #eba868;
      --sn-scroll-thumb: #e0914a;
      --sn-scroll-track: #ffe2be;
    }

    .sn-card[data-color="blue"] {
      --sn-paper: #e0f2fe;
      --sn-header: #bae6fd;
      --sn-border: #7cc4ed;
      --sn-stripe: #0284c7;
      --sn-ink: #082f49;
      --sn-muted: #0c4a6e;
      --sn-accent: #0284c7;
      --sn-pill-bg: rgba(2, 132, 199, 0.15);
      --sn-pill-fg: #0c4a6e;
      --sn-cat-bg: #0284c7;
      --sn-cat-fg: #ffffff;
      --sn-btn-bg: #0ea5e9;
      --sn-btn-hover: #0284c7;
      --sn-btn-border: #0369a1;
      --sn-btn-fg: #ffffff;
      --sn-input-bg: #f5fbff;
      --sn-input-border: #7cc4ed;
      --sn-scroll-thumb: #59addc;
      --sn-scroll-track: #cdeafe;
    }

    .sn-card[data-color="green"] {
      --sn-paper: #dcfce7;
      --sn-header: #bbf7d0;
      --sn-border: #7fd49c;
      --sn-stripe: #16a34a;
      --sn-ink: #052e16;
      --sn-muted: #14532d;
      --sn-accent: #16a34a;
      --sn-pill-bg: rgba(22, 163, 74, 0.15);
      --sn-pill-fg: #14532d;
      --sn-cat-bg: #16a34a;
      --sn-cat-fg: #ffffff;
      --sn-btn-bg: #22c55e;
      --sn-btn-hover: #16a34a;
      --sn-btn-border: #15803d;
      --sn-btn-fg: #ffffff;
      --sn-input-bg: #f4fef7;
      --sn-input-border: #7fd49c;
      --sn-scroll-thumb: #5bbf7d;
      --sn-scroll-track: #c9f7da;
    }

    .sn-card[data-color="purple"] {
      --sn-paper: #f3e8ff;
      --sn-header: #e9d5ff;
      --sn-border: #c59cf2;
      --sn-stripe: #9333ea;
      --sn-ink: #2e1065;
      --sn-muted: #581c87;
      --sn-accent: #9333ea;
      --sn-pill-bg: rgba(147, 51, 234, 0.14);
      --sn-pill-fg: #581c87;
      --sn-cat-bg: #9333ea;
      --sn-cat-fg: #ffffff;
      --sn-btn-bg: #a855f7;
      --sn-btn-hover: #9333ea;
      --sn-btn-border: #7e22ce;
      --sn-btn-fg: #ffffff;
      --sn-input-bg: #fbf7ff;
      --sn-input-border: #c59cf2;
      --sn-scroll-thumb: #ae7be8;
      --sn-scroll-track: #ead8ff;
    }

    .sn-card.sn-resolved {
      --sn-paper: #f3f6ec;
      --sn-header: #e2eed8;
      --sn-border: #b7cc9c;
      --sn-stripe: #2e7d32;
      --sn-ink: #1b2e19;
      --sn-muted: #395537;
      --sn-accent: #2e7d32;
    }

    .sn-card.sn-mode-inline {
      margin: 8px 10px 12px 10px;
      max-width: 780px;
    }

    .sn-card.sn-mode-floating {
      position: fixed;
      top: 10px;
      right: 12px;
      width: min(370px, calc(100vw - 24px));
      max-height: calc(100vh - 24px);
      display: flex;
      flex-direction: column;
      z-index: 2147483000;
      box-shadow: 0 8px 28px rgba(45, 32, 4, 0.28);
    }

    .sn-card.sn-mode-popup {
      border-radius: 0;
      border: none;
      border-left: 5px solid var(--sn-stripe);
      box-shadow: none;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }

    /* Compact launcher chip when inline mode has 0 comments and popup is disabled */
    .sn-launcher-wrap {
      display: flex;
      justify-content: flex-end;
      padding: 6px 10px 2px 10px;
    }

    .sn-launcher-btn {
      color-scheme: only light;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid #d9b94e;
      background: #fff59d;
      color: #3e2e05;
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
    }

    .sn-launcher-btn:hover {
      background: #ffef75;
    }

    /* Header bar */
    .sn-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 8px 12px;
      background: var(--sn-header);
      border-bottom: 1px solid var(--sn-border);
      flex-shrink: 0;
    }

    .sn-header-left {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
      min-width: 0;
    }

    .sn-title {
      font-weight: 700;
      font-size: 13.5px;
      color: var(--sn-ink);
      white-space: nowrap;
    }

    .sn-pill {
      display: inline-flex;
      align-items: center;
      padding: 1px 7px;
      border-radius: 999px;
      font-size: 11.5px;
      font-weight: 600;
      background: var(--sn-pill-bg);
      color: var(--sn-pill-fg);
      white-space: nowrap;
    }

    .sn-pill-category {
      background: var(--sn-cat-bg);
      color: var(--sn-cat-fg);
      font-weight: 700;
    }

    .sn-pill-resolved {
      background: #2e7d32;
      color: #ffffff;
    }

    .sn-collapsed-preview {
      font-size: 12.5px;
      color: var(--sn-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      max-width: 280px;
    }

    .sn-header-actions {
      display: flex;
      align-items: center;
      gap: 4px;
      flex-shrink: 0;
    }

    .sn-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 4px;
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--sn-ink);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }

    .sn-icon-btn:hover {
      background: rgba(0, 0, 0, 0.08);
    }

    .sn-icon-btn:focus-visible,
    .sn-btn:focus-visible,
    .sn-textarea:focus-visible,
    .sn-select:focus-visible,
    .sn-color-dot:focus-visible,
    .sn-launcher-btn:focus-visible {
      outline: 2px solid var(--sn-accent);
      outline-offset: 1px;
    }

    .sn-icon-btn:disabled {
      opacity: 0.5;
      cursor: wait;
    }

    .sn-close-btn {
      font-size: 16px;
      line-height: 1;
      padding: 3px 7px;
    }

    .sn-close-btn:hover {
      background: rgba(185, 28, 28, 0.14);
      color: #991b1b;
    }

    .sn-subject-bar {
      padding: 5px 12px;
      font-size: 12px;
      color: var(--sn-muted);
      background: rgba(255, 255, 255, 0.45);
      border-bottom: 1px solid var(--sn-border);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex-shrink: 0;
    }

    /* Category & Color toolbar */
    .sn-meta-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      flex-wrap: wrap;
      padding: 6px 12px;
      background: rgba(255, 255, 255, 0.42);
      border-bottom: 1px solid var(--sn-border);
      flex-shrink: 0;
    }

    .sn-category-wrap {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .sn-meta-label {
      font-size: 11.5px;
      font-weight: 600;
      color: var(--sn-muted);
    }

    .sn-select {
      color-scheme: only light;
      padding: 3px 8px;
      border-radius: 6px;
      border: 1px solid var(--sn-input-border);
      background: var(--sn-input-bg);
      color: var(--sn-ink);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      max-width: 175px;
      cursor: pointer;
    }

    .sn-select:disabled {
      opacity: 0.6;
      cursor: wait;
    }

    .sn-color-group {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .sn-color-dot {
      width: 18px;
      height: 18px;
      padding: 0;
      border-radius: 999px;
      border: 2px solid var(--dot-border, #666);
      background: var(--dot-bg, #facc15);
      cursor: pointer;
      transition: transform 120ms ease, box-shadow 120ms ease;
    }

    .sn-color-dot:hover {
      transform: scale(1.14);
    }

    .sn-color-dot[aria-pressed="true"] {
      transform: scale(1.15);
      box-shadow: 0 0 0 2px #ffffff, 0 0 0 4px var(--dot-border, #333);
    }

    .sn-color-dot:disabled {
      opacity: 0.55;
      cursor: wait;
    }

    /* Body & comment stream */
    .sn-body {
      padding: 10px 12px 12px 12px;
      display: flex;
      flex-direction: column;
      gap: 10px;
      overflow-y: auto;
      flex: 1 1 auto;
      scrollbar-color: var(--sn-scroll-thumb) var(--sn-scroll-track);
    }

    .sn-error {
      padding: 7px 10px;
      border-radius: 6px;
      background: #fee2e2;
      border: 1px solid #ef4444;
      color: #7f1d1d;
      font-size: 12.5px;
    }

    .sn-hint {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding: 7px 10px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.72);
      border: 1px dashed var(--sn-border);
      color: var(--sn-muted);
      font-size: 12px;
    }

    .sn-hint-dismiss {
      border: none;
      background: transparent;
      color: var(--sn-ink);
      font-weight: 700;
      cursor: pointer;
      padding: 0 4px;
      line-height: 1.2;
      flex-shrink: 0;
    }

    .sn-delete-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding: 7px 10px;
      border-radius: 6px;
      background: #fee2e2;
      border: 1px solid #ef4444;
      color: #7f1d1d;
      font-size: 12.5px;
    }

    .sn-delete-btn:hover {
      background: rgba(185, 28, 28, 0.14);
      color: #991b1b;
    }

    .sn-resolved-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 10px;
      border-radius: 6px;
      background: #dff0d8;
      color: #1f5322;
      font-size: 12.5px;
    }

    .sn-empty {
      padding: 6px 2px;
      color: var(--sn-muted);
      font-size: 13px;
    }

    .sn-comments {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .sn-comment {
      background: rgba(255, 255, 255, 0.68);
      border: 1px solid var(--sn-border);
      border-radius: 7px;
      padding: 8px 10px;
      display: flex;
      flex-direction: column;
      gap: 5px;
    }

    .sn-comment-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }

    .sn-comment-author-wrap {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }

    .sn-avatar {
      width: 24px;
      height: 24px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 11px;
      font-weight: 700;
      flex-shrink: 0;
      letter-spacing: 0.02em;
    }

    .sn-author-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 6px;
      min-width: 0;
    }

    .sn-author-name {
      font-weight: 700;
      font-size: 13px;
      color: var(--sn-ink);
    }

    .sn-timestamp {
      font-size: 11.5px;
      color: var(--sn-muted);
    }

    .sn-edited-tag {
      font-size: 11px;
      font-style: italic;
      color: var(--sn-muted);
    }

    .sn-comment-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }

    .sn-comment-text {
      white-space: pre-wrap;
      word-break: break-word;
      color: var(--sn-ink);
      padding-left: 31px;
      font-size: 13.5px;
    }

    .sn-confirm-row {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 12px;
      color: #7f1d1d;
    }

    /* Composer & edit forms */
    .sn-form {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .sn-composer {
      padding-top: 8px;
      border-top: 1px solid var(--sn-border);
    }

    .sn-textarea {
      color-scheme: only light;
      field-sizing: content;
      width: 100%;
      height: auto;
      min-block-size: 2.6lh;
      max-block-size: 9lh;
      padding: 8px 10px;
      border-radius: 6px;
      border: 1px solid var(--sn-input-border);
      background: var(--sn-input-bg);
      color: var(--sn-ink);
      font: inherit;
      font-size: 13.5px;
      line-height: 1.45;
      resize: vertical;
    }

    .sn-textarea::placeholder {
      color: var(--sn-muted);
      opacity: 0.78;
    }

    .sn-form-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
    }

    .sn-shortcut-hint {
      font-size: 11.5px;
      color: var(--sn-muted);
    }

    .sn-btn-group {
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .sn-btn {
      padding: 5px 12px;
      border-radius: 6px;
      border: 1px solid var(--sn-btn-border);
      background: var(--sn-btn-bg);
      color: var(--sn-btn-fg);
      font: inherit;
      font-size: 12.5px;
      font-weight: 700;
      cursor: pointer;
    }

    .sn-btn:hover {
      background: var(--sn-btn-hover);
    }

    .sn-btn:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }

    .sn-btn-secondary {
      background: rgba(255, 255, 255, 0.85);
      border-color: var(--sn-border);
      color: var(--sn-ink);
      font-weight: 600;
    }

    .sn-btn-secondary:hover {
      background: #ffffff;
    }

    .sn-btn-danger {
      background: #dc2626;
      border-color: #b91c1c;
      color: #ffffff;
    }

    .sn-btn-danger:hover {
      background: #b91c1c;
    }

    .sn-btn-sm {
      padding: 3px 8px;
      font-size: 12px;
    }
  `;

  /**
   * Create and mount an interactive StickyNote Discussion widget into `container`.
   *
   * @param {object} options
   * @param {HTMLElement | ShadowRoot} options.container
   * @param {"inline" | "popup"} options.mode
   * @param {(payload: object) => Promise<object>} options.sendRpc
   * @param {() => void} [options.onClose]
   */
  function createStickyNoteWidget({ container, mode, sendRpc, onClose }) {
    const state = {
      context: null,
      collapsed: null,
      dismissed: false,
      forceOpenEmpty: false,
      editingCommentId: null,
      confirmDeleteId: null,
      confirmDeleteThread: false,
      busy: false,
      error: "",
      draftText: "",
      draftColor: null,
      draftCategory: null
    };

    const rootEl = document.createElement("div");
    container.appendChild(rootEl);

    function shouldStartCollapsed(context) {
      if (mode === "popup") return false;
      const settings = context.settings;
      const thread = context.thread;
      if (settings.displayMode === "popup") {
        return true;
      }
      if (settings.inlineBehavior === "collapsed" && thread.comments.length > 0) {
        return true;
      }
      if (settings.collapseResolved && thread.resolved) {
        return true;
      }
      return false;
    }

    function setContext(context) {
      const prevTarget = state.context?.message?.targetMessageId;
      const nextTarget = context?.message?.targetMessageId;
      if (prevTarget !== nextTarget) {
        state.collapsed = null;
        state.dismissed = false;
        state.forceOpenEmpty = false;
        state.editingCommentId = null;
        state.confirmDeleteId = null;
        state.confirmDeleteThread = false;
        state.draftText = "";
        state.draftColor = null;
        state.draftCategory = null;
        state.error = "";
      }
      state.context = context;
      render();
    }

    async function runAction(rpcPayload, onSuccess) {
      if (state.busy) return;
      state.busy = true;
      state.error = "";
      render();
      try {
        const res = await sendRpc(rpcPayload);
        if (!res || !res.ok) {
          state.error = res?.error || t("uiActionFailed");
        } else {
          if (res.context) {
            state.context = res.context;
          }
          if (typeof onSuccess === "function") {
            onSuccess(res);
          }
        }
      } catch (err) {
        state.error = err?.message || t("uiConnectionError");
      } finally {
        state.busy = false;
        render();
      }
    }

    function getEffectiveColor(ctx) {
      if (ctx.thread.comments.length > 0 || ctx.thread.metaUpdatedAt) {
        return ctx.thread.color || "yellow";
      }
      return state.draftColor || ctx.settings.defaultColor || "yellow";
    }

    function getEffectiveCategory(ctx) {
      if (ctx.thread.comments.length > 0 || ctx.thread.metaUpdatedAt) {
        return ctx.thread.category || "";
      }
      return state.draftCategory !== null ? state.draftCategory : "";
    }

    function render() {
      rootEl.textContent = "";
      const ctx = state.context;
      if (!ctx) return;

      if (!ctx.hasMessage) {
        if (mode === "popup") {
          const card = document.createElement("section");
          card.className = "sn-card sn-mode-popup";
          card.dataset.color = ctx.settings?.defaultColor || "yellow";
          const body = document.createElement("div");
          body.className = "sn-body";
          const msg = document.createElement("p");
          msg.className = "sn-empty";
          msg.textContent = t("uiSelectMessage");
          body.appendChild(msg);
          card.appendChild(body);
          rootEl.appendChild(card);
        }
        return;
      }

      if (ctx.isNotesStorageMessage) {
        if (mode === "popup") {
          const card = document.createElement("section");
          card.className = "sn-card sn-mode-popup";
          card.dataset.color = "yellow";
          const body = document.createElement("div");
          body.className = "sn-body";
          const msg = document.createElement("p");
          msg.className = "sn-empty";
          msg.textContent = t("uiStorageMessageNotice");
          body.appendChild(msg);
          card.appendChild(body);
          rootEl.appendChild(card);
        }
        return;
      }

      const settings = ctx.settings;
      const thread = ctx.thread;
      const hasComments = thread.comments.length > 0;
      const activeColor = getEffectiveColor(ctx);
      const activeCategory = getEffectiveCategory(ctx);

      // In inline mode, respect dismissed state, displayMode & inlineBehavior
      if (mode === "inline") {
        if (state.dismissed) {
          if (settings.displayMode === "inline") {
            const wrap = document.createElement("div");
            wrap.className = "sn-launcher-wrap";
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "sn-launcher-btn";
            btn.textContent = hasComments
              ? t("uiLauncherCount", String(thread.comments.length))
              : t("uiLauncherAdd");
            btn.addEventListener("click", () => {
              state.dismissed = false;
              state.forceOpenEmpty = true;
              state.collapsed = false;
              render();
            });
            wrap.appendChild(btn);
            rootEl.appendChild(wrap);
          }
          return;
        }
        if (settings.displayMode === "popup") {
          if (!hasComments || !settings.showNoticeInPopupMode) {
            return;
          }
        } else if (!hasComments && !state.forceOpenEmpty && settings.inlineBehavior !== "always") {
          if (settings.displayMode === "inline") {
            const wrap = document.createElement("div");
            wrap.className = "sn-launcher-wrap";
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = "sn-launcher-btn";
            btn.textContent = t("uiLauncherAdd");
            btn.addEventListener("click", () => {
              state.forceOpenEmpty = true;
              state.collapsed = false;
              render();
            });
            wrap.appendChild(btn);
            rootEl.appendChild(wrap);
          }
          return;
        }
      }

      const isCollapsed =
        mode === "inline"
          ? state.collapsed !== null
            ? state.collapsed
            : shouldStartCollapsed(ctx)
          : false;

      const card = document.createElement("section");
      card.setAttribute("aria-label", t("uiAriaLabel"));
      card.dataset.color = activeColor;
      const modeClass =
        mode === "popup"
          ? "sn-mode-popup"
          : settings.inlinePosition === "floating"
            ? "sn-mode-floating"
            : "sn-mode-inline";
      card.className = `sn-card ${modeClass}${thread.resolved ? " sn-resolved" : ""}`;

      // --- Header ---
      const header = document.createElement("header");
      header.className = "sn-header";

      const left = document.createElement("div");
      left.className = "sn-header-left";

      const title = document.createElement("span");
      title.className = "sn-title";
      title.textContent = t("uiTitle");
      left.appendChild(title);

      if (activeCategory) {
        const catPill = document.createElement("span");
        catPill.className = "sn-pill sn-pill-category";
        catPill.textContent = activeCategory;
        left.appendChild(catPill);
      }

      const countPill = document.createElement("span");
      countPill.className = "sn-pill";
      countPill.textContent =
        thread.comments.length === 1
          ? t("uiCommentSingular")
          : t("uiCommentPlural", String(thread.comments.length));
      left.appendChild(countPill);

      if (thread.resolved) {
        const resPill = document.createElement("span");
        resPill.className = "sn-pill sn-pill-resolved";
        resPill.textContent = t("uiResolvedBadge");
        left.appendChild(resPill);
      }

      if (isCollapsed && hasComments) {
        const latest = thread.comments[thread.comments.length - 1];
        const preview = document.createElement("span");
        preview.className = "sn-collapsed-preview";
        preview.textContent = `${latest.author.name}: ${latest.body}`;
        left.appendChild(preview);
      }

      const actions = document.createElement("div");
      actions.className = "sn-header-actions";

      const refreshBtn = document.createElement("button");
      refreshBtn.type = "button";
      refreshBtn.className = "sn-icon-btn";
      refreshBtn.title = t("uiRefreshTitle");
      refreshBtn.textContent = "↻";
      refreshBtn.disabled = state.busy;
      refreshBtn.addEventListener("click", () => {
        runAction({ type: "REFRESH_THREAD" });
      });
      actions.appendChild(refreshBtn);

      if (hasComments) {
        const resolveBtn = document.createElement("button");
        resolveBtn.type = "button";
        resolveBtn.className = "sn-icon-btn";
        resolveBtn.disabled = state.busy;
        resolveBtn.textContent = thread.resolved ? t("uiReopen") : t("uiResolve");
        resolveBtn.title = thread.resolved ? t("uiReopenTitle") : t("uiResolveTitle");
        resolveBtn.addEventListener("click", () => {
          state.confirmDeleteThread = false;
          runAction({
            type: "SET_RESOLVED",
            accountId: ctx.message.accountId,
            targetMessageId: ctx.message.targetMessageId,
            targetSubject: ctx.message.subject,
            originalMessageId: ctx.message.id,
            resolved: !thread.resolved
          });
        });
        actions.appendChild(resolveBtn);

        const deleteThreadBtn = document.createElement("button");
        deleteThreadBtn.type = "button";
        deleteThreadBtn.className = "sn-icon-btn sn-delete-btn";
        deleteThreadBtn.disabled = state.busy;
        deleteThreadBtn.textContent = t("uiDelete");
        deleteThreadBtn.title = t("uiDeleteThreadTitle");
        deleteThreadBtn.addEventListener("click", () => {
          state.confirmDeleteThread = !state.confirmDeleteThread;
          state.confirmDeleteId = null;
          state.editingCommentId = null;
          if (isCollapsed) {
            state.collapsed = false;
          }
          render();
        });
        actions.appendChild(deleteThreadBtn);
      }

      const settingsBtn = document.createElement("button");
      settingsBtn.type = "button";
      settingsBtn.className = "sn-icon-btn";
      settingsBtn.title = t("uiSettingsTitle");
      settingsBtn.textContent = "⚙";
      settingsBtn.addEventListener("click", () => {
        sendRpc({ type: "OPEN_OPTIONS" });
      });
      actions.appendChild(settingsBtn);

      if (mode === "inline") {
        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "sn-icon-btn";
        toggleBtn.setAttribute("aria-expanded", String(!isCollapsed));
        toggleBtn.textContent = isCollapsed ? t("uiExpand") : "▴";
        toggleBtn.title = isCollapsed ? t("uiExpandTitle") : t("uiCollapseTitle");
        toggleBtn.addEventListener("click", () => {
          state.collapsed = !isCollapsed;
          render();
        });
        actions.appendChild(toggleBtn);
      }

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "sn-icon-btn sn-close-btn";
      closeBtn.title = t("uiCloseTitle");
      closeBtn.setAttribute("aria-label", t("uiCloseAria"));
      closeBtn.textContent = "×";
      closeBtn.addEventListener("click", () => {
        if (mode === "popup") {
          if (typeof onClose === "function") {
            onClose();
          } else if (typeof global.close === "function") {
            global.close();
          }
        } else {
          state.dismissed = true;
          render();
        }
      });
      actions.appendChild(closeBtn);

      header.append(left, actions);
      card.appendChild(header);

      if (mode === "popup" && ctx.message?.subject) {
        const subjectBar = document.createElement("div");
        subjectBar.className = "sn-subject-bar";
        subjectBar.title = ctx.message.subject;
        subjectBar.textContent = t("uiEmailPrefix", ctx.message.subject);
        card.appendChild(subjectBar);
      }

      if (isCollapsed) {
        rootEl.appendChild(card);
        return;
      }

      // --- Category & Color Metadata Bar ---
      card.appendChild(renderMetaBar(ctx, hasComments, activeColor, activeCategory));

      // --- Body ---
      const body = document.createElement("div");
      body.className = "sn-body";

      if (state.error) {
        const errBox = document.createElement("div");
        errBox.className = "sn-error";
        errBox.setAttribute("role", "alert");
        errBox.textContent = state.error;
        body.appendChild(errBox);
      }

      if (state.confirmDeleteThread && hasComments) {
        const delBanner = document.createElement("div");
        delBanner.className = "sn-delete-banner";
        delBanner.setAttribute("role", "alertdialog");
        delBanner.setAttribute("aria-label", t("uiDeleteConfirmAria"));

        const msg = document.createElement("span");
        msg.textContent =
          thread.comments.length === 1
            ? t("uiDeleteThreadConfirmOne")
            : t("uiDeleteThreadConfirmMany", String(thread.comments.length));

        const btnGroup = document.createElement("div");
        btnGroup.className = "sn-btn-group";

        const confirmBtn = document.createElement("button");
        confirmBtn.type = "button";
        confirmBtn.className = "sn-btn sn-btn-danger sn-btn-sm";
        confirmBtn.textContent = state.busy ? t("uiDeleting") : t("uiConfirmDeleteYes");
        confirmBtn.disabled = state.busy;
        confirmBtn.addEventListener("click", () => {
          runAction(
            {
              type: "DELETE_THREAD",
              accountId: ctx.message.accountId,
              targetMessageId: ctx.message.targetMessageId,
              originalMessageId: ctx.message.id
            },
            () => {
              state.confirmDeleteThread = false;
              state.confirmDeleteId = null;
              state.editingCommentId = null;
              state.draftColor = null;
              state.draftCategory = null;
            }
          );
        });

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "sn-btn sn-btn-secondary sn-btn-sm";
        cancelBtn.textContent = t("uiCancel");
        cancelBtn.disabled = state.busy;
        cancelBtn.addEventListener("click", () => {
          state.confirmDeleteThread = false;
          render();
        });

        btnGroup.append(confirmBtn, cancelBtn);
        delBanner.append(msg, btnGroup);
        body.appendChild(delBanner);
      }

      if (thread.resolved && thread.resolvedBy) {
        const resBanner = document.createElement("div");
        resBanner.className = "sn-resolved-banner";
        const info = document.createElement("span");
        info.textContent = t("uiResolvedBy", [
          thread.resolvedBy.name,
          formatRelativeTime(thread.resolvedAt)
        ]);
        resBanner.appendChild(info);
        body.appendChild(resBanner);
      }

      if (thread.accountType === "imap" && !ctx.syncHintDismissed) {
        const hint = document.createElement("div");
        hint.className = "sn-hint";
        const hintText = document.createElement("span");
        hintText.textContent = t("uiSyncHint", thread.folderName);
        const dismissBtn = document.createElement("button");
        dismissBtn.type = "button";
        dismissBtn.className = "sn-hint-dismiss";
        dismissBtn.title = t("uiDismissHintTitle");
        dismissBtn.textContent = "×";
        dismissBtn.addEventListener("click", () => {
          runAction({ type: "DISMISS_SYNC_HINT" }, () => {
            if (state.context) state.context.syncHintDismissed = true;
          });
        });
        hint.append(hintText, dismissBtn);
        body.appendChild(hint);
      }

      if (!hasComments) {
        const empty = document.createElement("div");
        empty.className = "sn-empty";
        empty.textContent = t("uiEmptyPrompt");
        body.appendChild(empty);
      } else {
        const list = document.createElement("div");
        list.className = "sn-comments";
        for (const comment of thread.comments) {
          list.appendChild(renderCommentItem(comment, ctx));
        }
        body.appendChild(list);
      }

      body.appendChild(renderComposer(ctx, hasComments, activeColor, activeCategory));

      card.appendChild(body);
      rootEl.appendChild(card);
    }

    function renderMetaBar(ctx, hasComments, activeColor, activeCategory) {
      const bar = document.createElement("div");
      bar.className = "sn-meta-bar";

      // Category selector
      const catWrap = document.createElement("div");
      catWrap.className = "sn-category-wrap";

      const catSelectId = `sn-category-${mode}`;
      const catLabel = document.createElement("label");
      catLabel.className = "sn-meta-label";
      catLabel.htmlFor = catSelectId;
      catLabel.textContent = t("uiCategoryLabel");

      const select = document.createElement("select");
      select.id = catSelectId;
      select.className = "sn-select";
      select.disabled = state.busy;

      const noneOpt = document.createElement("option");
      noneOpt.value = "";
      noneOpt.textContent = t("uiNoCategory");
      select.appendChild(noneOpt);

      const configuredCategories = Array.isArray(ctx.settings?.categories)
        ? ctx.settings.categories
        : [];
      let foundActiveInList = activeCategory === "";

      for (const cat of configuredCategories) {
        const opt = document.createElement("option");
        opt.value = cat.label;
        opt.textContent = cat.label;
        if (cat.label === activeCategory) {
          foundActiveInList = true;
        }
        select.appendChild(opt);
      }

      // Preserve custom categories synced from teammates even if not locally configured
      if (!foundActiveInList && activeCategory) {
        const customOpt = document.createElement("option");
        customOpt.value = activeCategory;
        customOpt.textContent = t("uiTeamCategorySuffix", activeCategory);
        select.appendChild(customOpt);
      }

      select.value = activeCategory;

      select.addEventListener("change", () => {
        const nextCategory = select.value;
        const matchedCat = configuredCategories.find((c) => c.label === nextCategory);
        const nextColor = matchedCat ? matchedCat.color : activeColor;

        if (!hasComments) {
          state.draftCategory = nextCategory;
          if (matchedCat) {
            state.draftColor = nextColor;
          }
          render();
          return;
        }

        runAction({
          type: "UPDATE_THREAD_META",
          accountId: ctx.message.accountId,
          targetMessageId: ctx.message.targetMessageId,
          targetSubject: ctx.message.subject,
          originalMessageId: ctx.message.id,
          category: nextCategory,
          color: nextColor
        });
      });

      catWrap.append(catLabel, select);

      // Color swatch picker
      const colorGroup = document.createElement("div");
      colorGroup.className = "sn-color-group";
      colorGroup.setAttribute("role", "group");
      colorGroup.setAttribute("aria-label", t("uiColorGroupAria"));

      for (const opt of COLOR_OPTIONS) {
        const colorName = t(opt.labelKey);
        const dot = document.createElement("button");
        dot.type = "button";
        dot.className = "sn-color-dot";
        dot.style.setProperty("--dot-bg", opt.swatch);
        dot.style.setProperty("--dot-border", opt.border);
        dot.title = t("uiColorTooltip", colorName);
        dot.setAttribute("aria-label", t("uiColorAria", colorName));
        dot.setAttribute("aria-pressed", String(activeColor === opt.key));
        dot.disabled = state.busy;

        dot.addEventListener("click", () => {
          if (opt.key === activeColor) return;
          if (!hasComments) {
            state.draftColor = opt.key;
            render();
            return;
          }
          runAction({
            type: "UPDATE_THREAD_META",
            accountId: ctx.message.accountId,
            targetMessageId: ctx.message.targetMessageId,
            targetSubject: ctx.message.subject,
            originalMessageId: ctx.message.id,
            color: opt.key
          });
        });

        colorGroup.appendChild(dot);
      }

      bar.append(catWrap, colorGroup);
      return bar;
    }

    function renderCommentItem(comment, ctx) {
      const item = document.createElement("article");
      item.className = "sn-comment";

      const head = document.createElement("div");
      head.className = "sn-comment-head";

      const authorWrap = document.createElement("div");
      authorWrap.className = "sn-comment-author-wrap";

      const avatar = document.createElement("span");
      avatar.className = "sn-avatar";
      avatar.setAttribute("aria-hidden", "true");
      const palette = getAuthorColor(comment.author.email || comment.author.name);
      avatar.style.backgroundColor = palette.bg;
      avatar.style.color = palette.fg;
      avatar.textContent = getAuthorInitials(comment.author.name, comment.author.email);

      const meta = document.createElement("div");
      meta.className = "sn-author-meta";

      const nameEl = document.createElement("span");
      nameEl.className = "sn-author-name";
      nameEl.textContent = comment.author.name;

      const timeEl = document.createElement("time");
      timeEl.className = "sn-timestamp";
      timeEl.dateTime = comment.createdAt;
      timeEl.title = formatExactTime(comment.createdAt);
      timeEl.textContent = formatRelativeTime(comment.createdAt);

      meta.append(nameEl, timeEl);

      if (comment.edited) {
        const editedEl = document.createElement("span");
        editedEl.className = "sn-edited-tag";
        editedEl.title = t("uiEditedTooltip", formatExactTime(comment.updatedAt));
        editedEl.textContent = t("uiEdited");
        meta.appendChild(editedEl);
      }

      authorWrap.append(avatar, meta);

      const actions = document.createElement("div");
      actions.className = "sn-comment-actions";

      if (state.confirmDeleteId === comment.commentId) {
        const confirmRow = document.createElement("div");
        confirmRow.className = "sn-confirm-row";

        const label = document.createElement("span");
        label.textContent = t("uiDeletePrompt");

        const yesBtn = document.createElement("button");
        yesBtn.type = "button";
        yesBtn.className = "sn-btn sn-btn-danger sn-btn-sm";
        yesBtn.textContent = t("uiYes");
        yesBtn.disabled = state.busy;
        yesBtn.addEventListener("click", () => {
          runAction(
            {
              type: "DELETE_COMMENT",
              accountId: ctx.message.accountId,
              targetMessageId: ctx.message.targetMessageId,
              originalMessageId: ctx.message.id,
              commentId: comment.commentId
            },
            () => {
              state.confirmDeleteId = null;
            }
          );
        });

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "sn-btn sn-btn-secondary sn-btn-sm";
        cancelBtn.textContent = t("uiNo");
        cancelBtn.addEventListener("click", () => {
          state.confirmDeleteId = null;
          render();
        });

        confirmRow.append(label, yesBtn, cancelBtn);
        actions.appendChild(confirmRow);
      } else if (state.editingCommentId !== comment.commentId) {
        const editBtn = document.createElement("button");
        editBtn.type = "button";
        editBtn.className = "sn-icon-btn";
        editBtn.title = t("uiEditCommentTitle");
        editBtn.textContent = "✎";
        editBtn.disabled = state.busy;
        editBtn.addEventListener("click", () => {
          state.editingCommentId = comment.commentId;
          state.confirmDeleteId = null;
          render();
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "sn-icon-btn";
        delBtn.title = t("uiDeleteCommentTitle");
        delBtn.textContent = "🗑";
        delBtn.disabled = state.busy;
        delBtn.addEventListener("click", () => {
          state.confirmDeleteId = comment.commentId;
          state.editingCommentId = null;
          render();
        });

        actions.append(editBtn, delBtn);
      }

      head.append(authorWrap, actions);
      item.appendChild(head);

      if (state.editingCommentId === comment.commentId) {
        const editForm = document.createElement("form");
        editForm.className = "sn-form";

        const editId = `sn-edit-${comment.commentId}`;
        const label = document.createElement("label");
        label.className = "sr-only";
        label.htmlFor = editId;
        label.textContent = t("uiEditCommentTitle");

        const textarea = document.createElement("textarea");
        textarea.id = editId;
        textarea.className = "sn-textarea";
        textarea.value = comment.body;
        textarea.required = true;
        textarea.disabled = state.busy;

        const submitEdit = () => {
          const nextText = textarea.value.trim();
          if (!nextText) return;
          runAction(
            {
              type: "EDIT_COMMENT",
              accountId: ctx.message.accountId,
              targetMessageId: ctx.message.targetMessageId,
              targetSubject: ctx.message.subject,
              originalMessageId: ctx.message.id,
              commentId: comment.commentId,
              body: nextText
            },
            () => {
              state.editingCommentId = null;
            }
          );
        };

        textarea.addEventListener("keydown", (ev) => {
          if (ev.key === "Escape") {
            state.editingCommentId = null;
            render();
          }
        });
        attachImeSafeEnterSubmit(textarea, submitEdit);

        const footer = document.createElement("div");
        footer.className = "sn-form-footer";

        const hint = document.createElement("span");
        hint.className = "sn-shortcut-hint";
        hint.textContent = t("uiEditShortcutHint");

        const btnGroup = document.createElement("div");
        btnGroup.className = "sn-btn-group";

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "sn-btn sn-btn-secondary sn-btn-sm";
        cancelBtn.textContent = t("uiCancel");
        cancelBtn.addEventListener("click", () => {
          state.editingCommentId = null;
          render();
        });

        const saveBtn = document.createElement("button");
        saveBtn.type = "submit";
        saveBtn.className = "sn-btn sn-btn-sm";
        saveBtn.textContent = state.busy ? t("uiSaving") : t("uiSave");
        saveBtn.disabled = state.busy;
        saveBtn.addEventListener("click", (ev) => {
          ev.preventDefault();
          submitEdit();
        });

        btnGroup.append(cancelBtn, saveBtn);
        footer.append(hint, btnGroup);
        editForm.append(label, textarea, footer);

        editForm.addEventListener("submit", (ev) => {
          ev.preventDefault();
          submitEdit();
        });

        item.appendChild(editForm);
        queueMicrotask(() => textarea.focus());
      } else {
        const textEl = document.createElement("div");
        textEl.className = "sn-comment-text";
        textEl.textContent = comment.body;
        item.appendChild(textEl);
      }

      return item;
    }

    function renderComposer(ctx, hasComments, activeColor, activeCategory) {
      const form = document.createElement("form");
      form.className = "sn-form sn-composer";

      const inputId = `sn-new-comment-${mode}`;
      const label = document.createElement("label");
      label.className = "sr-only";
      label.htmlFor = inputId;
      label.textContent = hasComments
        ? t("uiComposerReplyAria")
        : t("uiComposerNewAria");

      const textarea = document.createElement("textarea");
      textarea.id = inputId;
      textarea.className = "sn-textarea";
      const authorLabel = ctx.currentUser?.name || t("uiYou");
      textarea.placeholder = hasComments
        ? t("uiComposerReplyPlaceholder", authorLabel)
        : t("uiComposerNewPlaceholder", authorLabel);
      textarea.value = state.draftText;
      textarea.disabled = state.busy;

      const submitComposer = () => {
        const text = textarea.value.trim();
        if (!text) {
          textarea.focus();
          return;
        }
        const payload = {
          type: "ADD_COMMENT",
          accountId: ctx.message.accountId,
          targetMessageId: ctx.message.targetMessageId,
          targetSubject: ctx.message.subject,
          originalMessageId: ctx.message.id,
          body: text
        };
        if (!hasComments) {
          payload.color = activeColor;
          payload.category = activeCategory;
        }
        runAction(payload, () => {
          state.draftText = "";
          state.draftColor = null;
          state.draftCategory = null;
          state.collapsed = false;
        });
      };

      textarea.addEventListener("input", () => {
        state.draftText = textarea.value;
      });
      attachImeSafeEnterSubmit(textarea, submitComposer);

      const footer = document.createElement("div");
      footer.className = "sn-form-footer";

      const hint = document.createElement("span");
      hint.className = "sn-shortcut-hint";
      hint.textContent = t("uiComposerShortcutHint");

      const submitBtn = document.createElement("button");
      submitBtn.type = "submit";
      submitBtn.className = "sn-btn";
      submitBtn.disabled = state.busy;
      submitBtn.textContent = state.busy
        ? t("uiSyncing")
        : hasComments
          ? t("uiReplyBtn")
          : t("uiCommentBtn");
      submitBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        submitComposer();
      });

      footer.append(hint, submitBtn);
      form.append(label, textarea, footer);

      form.addEventListener("submit", (ev) => {
        ev.preventDefault();
        submitComposer();
      });

      if (mode === "popup" && !hasComments) {
        queueMicrotask(() => textarea.focus());
      }

      return form;
    }

    return {
      setContext,
      render
    };
  }

  global.ImapStickyNoteUI = {
    STICKY_CSS,
    createStickyNoteWidget
  };
})(globalThis);
