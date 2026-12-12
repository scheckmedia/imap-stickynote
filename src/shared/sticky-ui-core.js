/**
 * Shared StickyNote Discussion UI — sleek, compact, dark/light-adaptive design.
 * Loaded both as a classic script in Thunderbird's messageDisplay content script
 * (mounted in an isolated Shadow DOM) and via <script> in popup.html.
 */
(function initStickyUiCore(global) {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";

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
    uiRefreshMenu: "Refresh from IMAP",
    uiSettingsMenu: "Settings",
    uiDeleteMenu: "Delete entire note",
    uiMoreTitle: "More actions",
    uiColorCategoryTitle: "Change color & category",
    uiSendTitle: "Send (Enter · Shift+Enter for newline)",
    uiSummaryMoreOlder: "+$1 older",
    uiSummaryClickHint: "Click to expand & reply",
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
    uiStorageMessageNotice:
      "This is an internal IMAP StickyNote storage message. Select a regular email to view notes.",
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
    uiSyncHint:
      'Sync tip: Right-click IMAP folder "$1" → Properties → enable "When getting new messages for this account, always check this folder" so teammate comments appear automatically.',
    uiDismissHintTitle: "Dismiss tip",
    uiEmptyPrompt:
      "No comments on this email yet. Click the color dot to tag priority or write a note below.",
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
    { key: "yellow", labelKey: "colorYellow", swatch: "#eab308", border: "#a16207" },
    { key: "red", labelKey: "colorRed", swatch: "#ef4444", border: "#b91c1c" },
    { key: "orange", labelKey: "colorOrange", swatch: "#f97316", border: "#c2410c" },
    { key: "blue", labelKey: "colorBlue", swatch: "#38bdf8", border: "#0369a1" },
    { key: "green", labelKey: "colorGreen", swatch: "#22c55e", border: "#15803d" },
    { key: "purple", labelKey: "colorPurple", swatch: "#a855f7", border: "#7e22ce" }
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

  /**
   * Build crisp 1.75px-stroke Lucide-style SVG icons using DOM APIs (no innerHTML).
   */
  const ICON_PATHS = {
    check: [["path", { d: "M20 6 9 17l-5-5" }]],
    rotateCcw: [
      ["path", { d: "M3 12a9 9 0 1 0 3-6.7L3 8" }],
      ["path", { d: "M3 3v5h5" }]
    ],
    more: [
      ["circle", { cx: "12", cy: "12", r: "1.4", fill: "currentColor", stroke: "none" }],
      ["circle", { cx: "19", cy: "12", r: "1.4", fill: "currentColor", stroke: "none" }],
      ["circle", { cx: "5", cy: "12", r: "1.4", fill: "currentColor", stroke: "none" }]
    ],
    refresh: [
      ["path", { d: "M21 12a9 9 0 1 1-2.64-6.36L21 8" }],
      ["path", { d: "M21 3v5h-5" }]
    ],
    settings: [
      ["circle", { cx: "12", cy: "12", r: "3" }],
      [
        "path",
        {
          d: "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.85 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        }
      ]
    ],
    trash: [
      ["path", { d: "M3 6h18" }],
      ["path", { d: "M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6" }],
      ["path", { d: "M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" }]
    ],
    pencil: [
      ["path", { d: "M17 3a2.83 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z" }]
    ],
    chevronUp: [["path", { d: "m18 15-6-6-6 6" }]],
    chevronDown: [["path", { d: "m6 9 6 6 6-6" }]],
    x: [
      ["path", { d: "M18 6 6 18" }],
      ["path", { d: "m6 6 12 12" }]
    ],
    send: [
      ["path", { d: "m5 12 7-7 7 7" }],
      ["path", { d: "M12 19V5" }]
    ]
  };

  function createIcon(name, size = 14) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.9");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");

    const shapes = ICON_PATHS[name] || [];
    for (const [tag, attrs] of shapes) {
      const el = document.createElementNS(SVG_NS, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, v);
      }
      svg.appendChild(el);
    }
    return svg;
  }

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
      const rtf = new Intl.RelativeTimeFormat(getUiLocale(), {
        numeric: "auto",
        style: "short"
      });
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

  /**
   * Position a native popover near its trigger button when CSS anchor positioning
   * (`position-area`) is not supported (e.g., Thunderbird 128–146 or Firefox).
   */
  function attachPopoverFallbackPosition(triggerBtn, popoverEl, align = "left", maxWidth = 240) {
    const supportsAnchor =
      typeof CSS !== "undefined" &&
      typeof CSS.supports === "function" &&
      CSS.supports("position-area", "block-end");
    if (supportsAnchor) return;

    popoverEl.addEventListener("beforetoggle", (ev) => {
      if (ev.newState !== "open") return;
      const rect = triggerBtn.getBoundingClientRect();
      const top = Math.min(window.innerHeight - 24, rect.bottom + 6);
      popoverEl.style.position = "fixed";
      popoverEl.style.margin = "0";
      popoverEl.style.top = `${Math.max(8, top)}px`;
      popoverEl.style.bottom = "auto";
      if (align === "right") {
        const rightOffset = Math.max(8, window.innerWidth - rect.right);
        popoverEl.style.left = "auto";
        popoverEl.style.right = `${rightOffset}px`;
      } else {
        const left = Math.min(window.innerWidth - maxWidth - 12, Math.max(8, rect.left));
        popoverEl.style.left = `${Math.max(8, left)}px`;
        popoverEl.style.right = "auto";
      }
    });
  }

  /**
   * Zero-dependency Interest Invokers fallback for browsers without native `interestfor`
   * (Firefox/Thunderbird). Opens `popover="hint"` on hover/focus with gentle intent delays,
   * keeps it open while hovering the card itself, dismisses on Escape, and never moves focus.
   */
  function attachHovercardFallback(triggerEl, hovercardEl) {
    if ("interestForElement" in HTMLButtonElement.prototype) {
      return;
    }

    let openTimer = null;
    let closeTimer = null;

    const clearTimers = () => {
      if (openTimer) {
        clearTimeout(openTimer);
        openTimer = null;
      }
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
    };

    const show = () => {
      try {
        if (!hovercardEl.matches(":popover-open")) {
          hovercardEl.showPopover?.();
        }
      } catch {
        // Ignore if detached
      }
    };

    const hide = () => {
      try {
        if (hovercardEl.matches(":popover-open")) {
          hovercardEl.hidePopover?.();
        }
      } catch {
        // Ignore if detached
      }
    };

    const scheduleOpen = () => {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
      if (openTimer || hovercardEl.matches?.(":popover-open")) return;
      openTimer = setTimeout(() => {
        openTimer = null;
        show();
      }, 180);
    };

    const scheduleClose = () => {
      if (openTimer) {
        clearTimeout(openTimer);
        openTimer = null;
      }
      if (closeTimer) return;
      closeTimer = setTimeout(() => {
        closeTimer = null;
        hide();
      }, 140);
    };

    triggerEl.addEventListener("pointerenter", scheduleOpen);
    triggerEl.addEventListener("pointerleave", scheduleClose);
    triggerEl.addEventListener("focus", scheduleOpen);
    triggerEl.addEventListener("blur", scheduleClose);
    triggerEl.addEventListener("click", () => {
      clearTimers();
      hide();
    });
    triggerEl.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        clearTimers();
        hide();
      }
    });

    hovercardEl.addEventListener("pointerenter", () => {
      if (closeTimer) {
        clearTimeout(closeTimer);
        closeTimer = null;
      }
    });
    hovercardEl.addEventListener("pointerleave", scheduleClose);
  }

  let uidCounter = 0;

  const STICKY_CSS = `
    :host {
      all: initial;
      display: block;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      font-size: 13px;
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

    /* =====================================================================
       Adaptive Theme (default: matches Thunderbird dark/light mode seamlessly)
       ===================================================================== */
    .sn-card {
      --sn-bg-l: #fffdf4;
      --sn-bg-d: #23211a;
      --sn-surface-l: #f8f3df;
      --sn-surface-d: #2d291f;
      --sn-popover-l: #ffffff;
      --sn-popover-d: #26252c;
      --sn-border-l: #e7dcba;
      --sn-border-d: #3c3626;
      --sn-divider-l: rgba(120, 95, 25, 0.14);
      --sn-divider-d: rgba(255, 240, 190, 0.09);
      --sn-stripe: #eab308;
      --sn-ink-l: #1e1a0e;
      --sn-ink-d: #f3f1ea;
      --sn-muted-l: #6e644b;
      --sn-muted-d: #a69f8c;
      --sn-accent-l: #b45309;
      --sn-accent-d: #facc15;
      --sn-hover-l: rgba(0, 0, 0, 0.06);
      --sn-hover-d: rgba(255, 255, 255, 0.08);
      --sn-cat-bg-l: rgba(217, 155, 7, 0.16);
      --sn-cat-bg-d: rgba(234, 179, 8, 0.18);
      --sn-cat-fg-l: #854d0e;
      --sn-cat-fg-d: #fde047;
      --sn-send-bg: #d97706;
      --sn-send-fg: #ffffff;

      --sn-bg: var(--sn-bg-l);
      --sn-surface: var(--sn-surface-l);
      --sn-popover: var(--sn-popover-l);
      --sn-border: var(--sn-border-l);
      --sn-divider: var(--sn-divider-l);
      --sn-ink: var(--sn-ink-l);
      --sn-muted: var(--sn-muted-l);
      --sn-accent: var(--sn-accent-l);
      --sn-hover: var(--sn-hover-l);
      --sn-cat-bg: var(--sn-cat-bg-l);
      --sn-cat-fg: var(--sn-cat-fg-l);

      color-scheme: light dark;
      background: var(--sn-bg);
      color: var(--sn-ink);
      accent-color: var(--sn-accent);
      border: 1px solid var(--sn-border);
      border-left: 3px solid var(--sn-stripe);
      border-radius: 10px;
      box-shadow: 0 1px 4px rgba(0, 0, 0, 0.08);
      overflow: hidden;
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      font-size: 13px;
      line-height: 1.45;
    }

    @media (prefers-color-scheme: dark) {
      .sn-card[data-theme="auto"] {
        --sn-bg: var(--sn-bg-d);
        --sn-surface: var(--sn-surface-d);
        --sn-popover: var(--sn-popover-d);
        --sn-border: var(--sn-border-d);
        --sn-divider: var(--sn-divider-d);
        --sn-ink: var(--sn-ink-d);
        --sn-muted: var(--sn-muted-d);
        --sn-accent: var(--sn-accent-d);
        --sn-hover: var(--sn-hover-d);
        --sn-cat-bg: var(--sn-cat-bg-d);
        --sn-cat-fg: var(--sn-cat-fg-d);
        box-shadow: 0 2px 10px rgba(0, 0, 0, 0.28);
      }
    }

    @supports (color: light-dark(white, black)) {
      .sn-card[data-theme="auto"] {
        --sn-bg: light-dark(var(--sn-bg-l), var(--sn-bg-d));
        --sn-surface: light-dark(var(--sn-surface-l), var(--sn-surface-d));
        --sn-popover: light-dark(var(--sn-popover-l), var(--sn-popover-d));
        --sn-border: light-dark(var(--sn-border-l), var(--sn-border-d));
        --sn-divider: light-dark(var(--sn-divider-l), var(--sn-divider-d));
        --sn-ink: light-dark(var(--sn-ink-l), var(--sn-ink-d));
        --sn-muted: light-dark(var(--sn-muted-l), var(--sn-muted-d));
        --sn-accent: light-dark(var(--sn-accent-l), var(--sn-accent-d));
        --sn-hover: light-dark(var(--sn-hover-l), var(--sn-hover-d));
        --sn-cat-bg: light-dark(var(--sn-cat-bg-l), var(--sn-cat-bg-d));
        --sn-cat-fg: light-dark(var(--sn-cat-fg-l), var(--sn-cat-fg-d));
      }
    }

    /* Soft Pastel Paper mode: explicitly forced light color-scheme with explicit bg/ink/accent */
    .sn-card[data-theme="paper"] {
      color-scheme: only light;
      --sn-bg-l: #fefae3;
      --sn-surface-l: #f6eed0;
      --sn-border-l: #e5d6a7;
      --sn-bg: var(--sn-bg-l);
      --sn-surface: var(--sn-surface-l);
      --sn-popover: #ffffff;
      --sn-border: var(--sn-border-l);
      --sn-divider: var(--sn-divider-l);
      --sn-ink: var(--sn-ink-l);
      --sn-muted: var(--sn-muted-l);
      --sn-accent: var(--sn-accent-l);
      --sn-hover: var(--sn-hover-l);
      --sn-cat-bg: var(--sn-cat-bg-l);
      --sn-cat-fg: var(--sn-cat-fg-l);
      background: var(--sn-bg);
      color: var(--sn-ink);
      accent-color: var(--sn-accent);
    }

    /* Per-color palettes (refined, calm, high-contrast in both light & dark) */
    .sn-card[data-color="red"] {
      --sn-bg-l: #fff6f7;
      --sn-bg-d: #271b1e;
      --sn-surface-l: #fdecef;
      --sn-surface-d: #332126;
      --sn-border-l: #f2ccd2;
      --sn-border-d: #4c2a31;
      --sn-divider-l: rgba(185, 28, 28, 0.12);
      --sn-divider-d: rgba(254, 202, 202, 0.09);
      --sn-stripe: #ef4444;
      --sn-accent-l: #dc2626;
      --sn-accent-d: #f87171;
      --sn-cat-bg-l: rgba(220, 38, 38, 0.12);
      --sn-cat-bg-d: rgba(239, 68, 68, 0.2);
      --sn-cat-fg-l: #b91c1c;
      --sn-cat-fg-d: #fca5a5;
      --sn-send-bg: #dc2626;
    }

    .sn-card[data-color="orange"] {
      --sn-bg-l: #fff8f2;
      --sn-bg-d: #271f18;
      --sn-surface-l: #fceee1;
      --sn-surface-d: #33271d;
      --sn-border-l: #f1d4ba;
      --sn-border-d: #4c3624;
      --sn-divider-l: rgba(194, 65, 12, 0.12);
      --sn-divider-d: rgba(254, 215, 170, 0.09);
      --sn-stripe: #f97316;
      --sn-accent-l: #ea580c;
      --sn-accent-d: #fb923c;
      --sn-cat-bg-l: rgba(234, 88, 12, 0.13);
      --sn-cat-bg-d: rgba(249, 115, 22, 0.2);
      --sn-cat-fg-l: #c2410c;
      --sn-cat-fg-d: #fdba74;
      --sn-send-bg: #ea580c;
    }

    .sn-card[data-color="blue"] {
      --sn-bg-l: #f5faff;
      --sn-bg-d: #17212b;
      --sn-surface-l: #e7f3fe;
      --sn-surface-d: #1f2d3b;
      --sn-border-l: #c4dff7;
      --sn-border-d: #294157;
      --sn-divider-l: rgba(2, 132, 199, 0.13);
      --sn-divider-d: rgba(186, 230, 253, 0.09);
      --sn-stripe: #38bdf8;
      --sn-accent-l: #0284c7;
      --sn-accent-d: #38bdf8;
      --sn-cat-bg-l: rgba(2, 132, 199, 0.12);
      --sn-cat-bg-d: rgba(56, 189, 248, 0.18);
      --sn-cat-fg-l: #0369a1;
      --sn-cat-fg-d: #7dd3fc;
      --sn-send-bg: #0284c7;
    }

    .sn-card[data-color="green"] {
      --sn-bg-l: #f4fcf6;
      --sn-bg-d: #17241d;
      --sn-surface-l: #e5f7eb;
      --sn-surface-d: #1f3127;
      --sn-border-l: #c0e6cd;
      --sn-border-d: #294736;
      --sn-divider-l: rgba(22, 163, 74, 0.13);
      --sn-divider-d: rgba(187, 247, 208, 0.09);
      --sn-stripe: #22c55e;
      --sn-accent-l: #16a34a;
      --sn-accent-d: #4ade80;
      --sn-cat-bg-l: rgba(22, 163, 74, 0.13);
      --sn-cat-bg-d: rgba(34, 197, 94, 0.18);
      --sn-cat-fg-l: #15803d;
      --sn-cat-fg-d: #86efac;
      --sn-send-bg: #16a34a;
    }

    .sn-card[data-color="purple"] {
      --sn-bg-l: #faf6ff;
      --sn-bg-d: #211b2a;
      --sn-surface-l: #f1e8fd;
      --sn-surface-d: #2c2339;
      --sn-border-l: #dccbf5;
      --sn-border-d: #403057;
      --sn-divider-l: rgba(147, 51, 234, 0.12);
      --sn-divider-d: rgba(233, 213, 255, 0.09);
      --sn-stripe: #a855f7;
      --sn-accent-l: #9333ea;
      --sn-accent-d: #c084fc;
      --sn-cat-bg-l: rgba(147, 51, 234, 0.12);
      --sn-cat-bg-d: rgba(168, 85, 247, 0.2);
      --sn-cat-fg-l: #7e22ce;
      --sn-cat-fg-d: #d8b4fe;
      --sn-send-bg: #9333ea;
    }

    .sn-card.sn-resolved {
      --sn-bg-l: #f5f9f6;
      --sn-bg-d: #1a231e;
      --sn-border-l: #c6decb;
      --sn-border-d: #2c4034;
      --sn-stripe: #22c55e;
      --sn-accent-l: #16a34a;
      --sn-accent-d: #4ade80;
    }

    .sn-card.sn-mode-inline {
      margin: 8px 12px 10px 12px;
      max-width: 720px;
    }

    .sn-card.sn-mode-floating {
      position: fixed;
      top: 10px;
      right: 12px;
      width: min(350px, calc(100vw - 24px));
      max-height: calc(100vh - 24px);
      display: flex;
      flex-direction: column;
      z-index: 2147483000;
      box-shadow: 0 10px 30px rgba(0, 0, 0, 0.32);
    }

    .sn-card.sn-mode-popup {
      border-radius: 0;
      border: none;
      border-left: 3px solid var(--sn-stripe);
      box-shadow: none;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
    }

    /* Compact launcher chip when inline mode has 0 comments and popup is disabled */
    .sn-launcher-wrap {
      display: flex;
      justify-content: flex-end;
      padding: 6px 12px 2px;
    }

    .sn-launcher-btn {
      color-scheme: light dark;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 4px 10px;
      border-radius: 999px;
      border: 1px solid rgba(234, 179, 8, 0.45);
      background: rgba(234, 179, 8, 0.14);
      color: inherit;
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: background-color 140ms ease, scale 120ms ease;
    }

    .sn-launcher-btn:hover {
      background: rgba(234, 179, 8, 0.24);
    }

    .sn-launcher-btn:active {
      scale: 0.97;
    }

    /* =====================================================================
       Single Compact Header Bar
       ===================================================================== */
    .sn-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 8px 6px 10px;
      border-bottom: 1px solid var(--sn-divider);
      flex-shrink: 0;
      min-height: 36px;
    }

    .sn-card.sn-is-collapsed .sn-header {
      border-bottom: none;
    }

    .sn-header-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
      flex: 1 1 auto;
    }

    .sn-meta-trigger {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      padding: 3px 8px 3px 6px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--sn-ink);
      font: inherit;
      font-size: 12.5px;
      font-weight: 600;
      cursor: pointer;
      white-space: nowrap;
      transition: background-color 140ms ease, scale 120ms ease;
    }

    .sn-meta-trigger:hover {
      background: var(--sn-hover);
    }

    .sn-meta-trigger:active {
      scale: 0.97;
    }

    .sn-meta-trigger.has-category {
      background: var(--sn-cat-bg);
      color: var(--sn-cat-fg);
    }

    .sn-meta-trigger.has-category:hover {
      filter: brightness(0.95);
    }

    .sn-status-dot {
      width: 9px;
      height: 9px;
      border-radius: 999px;
      background: var(--sn-stripe);
      flex-shrink: 0;
    }

    .sn-count-pill {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 20px;
      height: 18px;
      padding: 0 6px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      font-variant-numeric: tabular-nums;
      background: var(--sn-hover);
      color: var(--sn-muted);
      flex-shrink: 0;
    }

    .sn-pill-resolved {
      display: inline-flex;
      align-items: center;
      padding: 1px 7px;
      border-radius: 999px;
      font-size: 11px;
      font-weight: 600;
      background: rgba(34, 197, 94, 0.18);
      color: #16a34a;
      flex-shrink: 0;
    }

    @media (prefers-color-scheme: dark) {
      .sn-card[data-theme="auto"] .sn-pill-resolved {
        color: #86efac;
      }
    }

    .sn-collapsed-preview {
      font-size: 12px;
      color: var(--sn-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }

    .sn-preview-trigger {
      display: inline-flex;
      align-items: center;
      flex: 1 1 auto;
      min-width: 0;
      padding: 3px 6px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--sn-muted);
      font: inherit;
      font-size: 12px;
      text-align: left;
      cursor: pointer;
      interest-delay: 0.18s 0.14s;
      transition: background-color 140ms ease, color 140ms ease;
    }

    .sn-preview-trigger:hover {
      background: var(--sn-hover);
      color: var(--sn-ink);
    }

    .sn-preview-trigger > span {
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }

    /* =====================================================================
       Comment Summary Hovercard (popover="hint")
       ===================================================================== */
    .sn-hovercard {
      width: min(360px, calc(100vw - 24px));
      padding: 10px 12px;
      border-radius: 10px;
      border: 1px solid var(--sn-border);
      border-left: 3px solid var(--sn-stripe);
      background: var(--sn-popover);
      color: var(--sn-ink);
      box-shadow: 0 12px 30px rgba(0, 0, 0, 0.28);
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      font-size: 12.5px;
      line-height: 1.4;
      opacity: 0;
      transform-origin: top left;
    }

    @supports (position-area: block-end) {
      .sn-hovercard {
        inset: auto;
        margin: 6px 0 0 0;
        position-area: block-end span-inline-end;
        position-try-fallbacks: flip-block, flip-inline, flip-block flip-inline;
      }
    }

    .sn-hovercard:is(:popover-open, .\\:popover-open) {
      opacity: 1;
      transform: translateY(0) scale(1);
    }

    @starting-style {
      .sn-hovercard:is(:popover-open, .\\:popover-open) {
        opacity: 0;
        transform: translateY(-6px) scale(0.97);
      }
    }

    @media (prefers-reduced-motion: no-preference) {
      .sn-hovercard {
        transition: opacity, transform, display, overlay;
        transition-duration: 160ms;
        transition-behavior: allow-discrete;
      }
    }

    .sn-hc-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-bottom: 6px;
      margin-bottom: 6px;
      border-bottom: 1px solid var(--sn-divider);
      font-size: 12px;
      font-weight: 600;
    }

    .sn-hc-head-left {
      display: flex;
      align-items: center;
      gap: 6px;
      min-width: 0;
    }

    .sn-hc-older {
      font-size: 11px;
      color: var(--sn-muted);
      margin-bottom: 4px;
    }

    .sn-hc-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .sn-hc-item {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .sn-hc-item + .sn-hc-item {
      padding-top: 6px;
      border-top: 1px solid var(--sn-divider);
    }

    .sn-hc-meta {
      display: flex;
      align-items: center;
      gap: 6px;
      font-size: 11.5px;
    }

    .sn-hc-avatar {
      width: 17px;
      height: 17px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 8.5px;
      font-weight: 700;
      flex-shrink: 0;
    }

    .sn-hc-author {
      font-weight: 600;
      color: var(--sn-ink);
    }

    .sn-hc-time {
      color: var(--sn-muted);
      font-size: 11px;
    }

    .sn-hc-body {
      padding-left: 23px;
      color: var(--sn-ink);
      font-size: 12.5px;
      display: -webkit-box;
      -webkit-line-clamp: 2;
      -webkit-box-orient: vertical;
      overflow: hidden;
      word-break: break-word;
    }

    .sn-hc-foot {
      margin-top: 7px;
      padding-top: 6px;
      border-top: 1px solid var(--sn-divider);
      font-size: 11px;
      color: var(--sn-muted);
    }

    .sn-header-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
    }

    .sn-icon-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      padding: 0;
      border-radius: 6px;
      border: 1px solid transparent;
      background: transparent;
      color: var(--sn-muted);
      font: inherit;
      cursor: pointer;
      transition: background-color 140ms ease, color 140ms ease, scale 120ms ease;
    }

    .sn-icon-btn:hover {
      background: var(--sn-hover);
      color: var(--sn-ink);
    }

    .sn-icon-btn:active {
      scale: 0.94;
    }

    .sn-icon-btn.is-active {
      color: #16a34a;
      background: rgba(34, 197, 94, 0.14);
    }

    .sn-icon-btn.sn-danger-icon:hover {
      background: rgba(239, 68, 68, 0.14);
      color: #ef4444;
    }

    .sn-icon-btn:disabled {
      opacity: 0.45;
      cursor: wait;
    }

    :where(button, textarea, input):focus-visible {
      outline: 2px solid var(--sn-accent);
      outline-offset: 2px;
    }

    .sn-subject-bar {
      padding: 4px 12px;
      font-size: 11.5px;
      color: var(--sn-muted);
      border-bottom: 1px solid var(--sn-divider);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      flex-shrink: 0;
    }

    /* =====================================================================
       Native Popover Menus (Color/Category picker & Overflow menu)
       ===================================================================== */
    .sn-popover {
      padding: 8px;
      border-radius: 10px;
      border: 1px solid var(--sn-border);
      background: var(--sn-popover);
      color: var(--sn-ink);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.26);
      font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
      font-size: 12.5px;
    }

    .sn-popover-left {
      transform-origin: top left;
      width: 236px;
    }

    .sn-popover-right {
      transform-origin: top right;
      min-width: 185px;
      padding: 4px;
    }

    @supports (position-area: block-end) {
      .sn-popover {
        inset: auto;
        margin: 4px 0 0 0;
      }

      .sn-popover-left {
        position-area: block-end span-inline-end;
        position-try-fallbacks: flip-block, flip-inline;
      }

      .sn-popover-right {
        position-area: block-end span-inline-start;
        position-try-fallbacks: flip-block, flip-inline;
      }
    }

    .sn-popover:is(:popover-open, .\\:popover-open) {
      animation: sn-fade-in 140ms ease-out both;
    }

    @media (prefers-reduced-motion: no-preference) {
      .sn-popover:is(:popover-open, .\\:popover-open) {
        animation: sn-pop-grow 180ms ease-out both, sn-fade-in 140ms ease-out both;
      }
    }

    @keyframes sn-pop-grow {
      from {
        scale: 0.94;
      }
    }

    @keyframes sn-fade-in {
      from {
        opacity: 0;
      }
    }

    .sn-pop-section-label {
      font-size: 11px;
      font-weight: 600;
      color: var(--sn-muted);
      margin: 2px 2px 6px;
      text-transform: uppercase;
      letter-spacing: 0.04em;
    }

    .sn-color-group {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 2px 2px 8px;
      border-bottom: 1px solid var(--sn-divider);
      margin-bottom: 8px;
    }

    .sn-color-dot {
      width: 20px;
      height: 20px;
      padding: 0;
      border-radius: 999px;
      border: 2px solid transparent;
      background: var(--dot-bg, #eab308);
      cursor: pointer;
      transition: transform 130ms ease, box-shadow 130ms ease;
    }

    .sn-color-dot:hover {
      transform: scale(1.14);
    }

    .sn-color-dot[aria-pressed="true"] {
      transform: scale(1.1);
      box-shadow: 0 0 0 2px var(--sn-popover), 0 0 0 4px var(--dot-bg, #eab308);
    }

    .sn-cat-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 5px;
    }

    .sn-cat-chip {
      display: inline-flex;
      align-items: center;
      gap: 5px;
      padding: 4px 8px;
      border-radius: 6px;
      border: 1px solid var(--sn-border);
      background: transparent;
      color: var(--sn-ink);
      font: inherit;
      font-size: 12px;
      font-weight: 500;
      cursor: pointer;
      transition: background-color 120ms ease, border-color 120ms ease;
    }

    .sn-cat-chip:hover {
      background: var(--sn-hover);
    }

    .sn-cat-chip[aria-pressed="true"] {
      background: var(--sn-cat-bg);
      border-color: var(--sn-stripe);
      color: var(--sn-cat-fg);
      font-weight: 600;
    }

    .sn-cat-chip-dot {
      width: 7px;
      height: 7px;
      border-radius: 999px;
      flex-shrink: 0;
    }

    .sn-menu-item {
      display: flex;
      align-items: center;
      gap: 8px;
      width: 100%;
      padding: 7px 9px;
      border: none;
      border-radius: 6px;
      background: transparent;
      color: var(--sn-ink);
      font: inherit;
      font-size: 12.5px;
      font-weight: 500;
      text-align: left;
      cursor: pointer;
      transition: background-color 120ms ease;
    }

    .sn-menu-item:hover {
      background: var(--sn-hover);
    }

    .sn-menu-item.sn-menu-danger {
      color: #ef4444;
    }

    .sn-menu-item.sn-menu-danger:hover {
      background: rgba(239, 68, 68, 0.12);
    }

    .sn-menu-sep {
      height: 1px;
      background: var(--sn-divider);
      margin: 4px 2px;
    }

    /* =====================================================================
       Body & Flat Comment Timeline (zero box-in-box clutter)
       ===================================================================== */
    .sn-body {
      padding: 6px 12px 10px;
      display: flex;
      flex-direction: column;
      gap: 6px;
      overflow-y: auto;
      flex: 1 1 auto;
    }

    .sn-error {
      padding: 6px 10px;
      border-radius: 6px;
      background: rgba(239, 68, 68, 0.14);
      border: 1px solid rgba(239, 68, 68, 0.45);
      color: #ef4444;
      font-size: 12px;
    }

    .sn-delete-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      flex-wrap: wrap;
      padding: 7px 10px;
      border-radius: 7px;
      background: rgba(239, 68, 68, 0.12);
      border: 1px solid rgba(239, 68, 68, 0.4);
      color: var(--sn-ink);
      font-size: 12px;
    }

    .sn-hint {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 8px;
      padding: 6px 9px;
      border-radius: 6px;
      background: var(--sn-surface);
      color: var(--sn-muted);
      font-size: 11.5px;
    }

    .sn-hint-dismiss {
      border: none;
      background: transparent;
      color: var(--sn-muted);
      cursor: pointer;
      padding: 0 3px;
      line-height: 1;
      flex-shrink: 0;
    }

    .sn-hint-dismiss:hover {
      color: var(--sn-ink);
    }

    .sn-resolved-banner {
      padding: 4px 8px;
      border-radius: 6px;
      background: rgba(34, 197, 94, 0.12);
      color: var(--sn-muted);
      font-size: 11.5px;
    }

    .sn-empty {
      padding: 4px 2px 2px;
      color: var(--sn-muted);
      font-size: 12.5px;
    }

    .sn-comments {
      display: flex;
      flex-direction: column;
    }

    .sn-comment {
      padding: 7px 0;
      display: flex;
      flex-direction: column;
      gap: 2px;
    }

    .sn-comment + .sn-comment {
      border-top: 1px solid var(--sn-divider);
    }

    .sn-comment-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      min-height: 22px;
    }

    .sn-comment-author-wrap {
      display: flex;
      align-items: center;
      gap: 7px;
      min-width: 0;
    }

    .sn-avatar {
      width: 20px;
      height: 20px;
      border-radius: 999px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      font-size: 9.5px;
      font-weight: 700;
      flex-shrink: 0;
      letter-spacing: 0.02em;
    }

    .sn-author-meta {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 5px;
      min-width: 0;
    }

    .sn-author-name {
      font-weight: 600;
      font-size: 12.5px;
      color: var(--sn-ink);
    }

    .sn-timestamp {
      font-size: 11.5px;
      color: var(--sn-muted);
    }

    .sn-edited-tag {
      font-size: 11px;
      color: var(--sn-muted);
      opacity: 0.85;
    }

    /* Hover + focus-within reveal per natural-interactions */
    .sn-comment-actions {
      display: flex;
      align-items: center;
      gap: 2px;
      flex-shrink: 0;
      opacity: 0;
      transition: opacity 130ms ease;
    }

    .sn-comment:hover .sn-comment-actions,
    .sn-comment:focus-within .sn-comment-actions,
    .sn-comment-actions.is-pinned {
      opacity: 1;
    }

    @media (hover: none) {
      .sn-comment-actions {
        opacity: 1;
      }
    }

    .sn-comment-text {
      white-space: pre-wrap;
      word-break: break-word;
      color: var(--sn-ink);
      padding-left: 27px;
      font-size: 13px;
      line-height: 1.45;
    }

    .sn-confirm-row {
      display: flex;
      align-items: center;
      gap: 5px;
      font-size: 11.5px;
      color: #ef4444;
    }

    /* =====================================================================
       Lean 1-Line Inline Composer Pill & Inline Edit Form
       ===================================================================== */
    .sn-form {
      display: flex;
      flex-direction: column;
      gap: 6px;
    }

    .sn-composer {
      padding-top: 6px;
      border-top: 1px solid var(--sn-divider);
    }

    .sn-composer-pill {
      display: flex;
      align-items: flex-end;
      gap: 6px;
      padding: 5px 5px 5px 10px;
      border-radius: 8px;
      border: 1px solid var(--sn-border);
      background: var(--sn-surface);
      transition: border-color 140ms ease, box-shadow 140ms ease;
    }

    .sn-composer-pill:focus-within {
      border-color: var(--sn-stripe);
      box-shadow: 0 0 0 2px color-mix(in srgb, var(--sn-stripe) 22%, transparent);
    }

    .sn-composer-input {
      field-sizing: content;
      width: 100%;
      height: auto;
      min-block-size: 1.45lh;
      max-block-size: 7lh;
      padding: 2px 0;
      border: none;
      background: transparent;
      color: var(--sn-ink);
      font: inherit;
      font-size: 13px;
      line-height: 1.45;
      resize: none;
    }

    .sn-composer-input:focus {
      outline: none;
    }

    .sn-composer-input::placeholder {
      color: var(--sn-muted);
      opacity: 0.85;
    }

    .sn-send-btn {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 26px;
      height: 26px;
      padding: 0;
      border-radius: 6px;
      border: none;
      background: var(--sn-send-bg);
      color: var(--sn-send-fg);
      cursor: pointer;
      flex-shrink: 0;
      transition: filter 130ms ease, scale 120ms ease, opacity 130ms ease;
    }

    .sn-send-btn:hover {
      filter: brightness(1.08);
    }

    .sn-send-btn:active {
      scale: 0.94;
    }

    .sn-send-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .sn-edit-textarea {
      field-sizing: content;
      width: calc(100% - 27px);
      height: auto;
      min-block-size: 2lh;
      max-block-size: 8lh;
      margin-left: 27px;
      padding: 6px 8px;
      border-radius: 7px;
      border: 1px solid var(--sn-border);
      background: var(--sn-surface);
      color: var(--sn-ink);
      font: inherit;
      font-size: 13px;
      line-height: 1.45;
      resize: vertical;
    }

    .sn-edit-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      padding-left: 27px;
      flex-wrap: wrap;
    }

    .sn-shortcut-hint {
      font-size: 11px;
      color: var(--sn-muted);
    }

    .sn-btn-group {
      display: flex;
      align-items: center;
      gap: 5px;
    }

    .sn-btn {
      padding: 4px 10px;
      border-radius: 6px;
      border: 1px solid transparent;
      background: var(--sn-send-bg);
      color: var(--sn-send-fg);
      font: inherit;
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
      transition: filter 120ms ease, scale 120ms ease;
    }

    .sn-btn:hover {
      filter: brightness(1.08);
    }

    .sn-btn:active {
      scale: 0.96;
    }

    .sn-btn:disabled {
      opacity: 0.5;
      cursor: not-allowed;
    }

    .sn-btn-secondary {
      background: var(--sn-surface);
      border-color: var(--sn-border);
      color: var(--sn-ink);
    }

    .sn-btn-danger {
      background: #dc2626;
      color: #ffffff;
    }

    .sn-btn-sm {
      padding: 3px 8px;
      font-size: 11.5px;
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
    const instanceId = ++uidCounter;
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

      const cardTheme = ctx.settings?.cardTheme === "paper" ? "paper" : "auto";

      if (!ctx.hasMessage) {
        if (mode === "popup") {
          const card = document.createElement("section");
          card.className = "sn-card sn-mode-popup";
          card.dataset.theme = cardTheme;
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
          card.dataset.theme = cardTheme;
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
      card.dataset.theme = cardTheme;
      card.dataset.color = activeColor;
      const modeClass =
        mode === "popup"
          ? "sn-mode-popup"
          : settings.inlinePosition === "floating"
            ? "sn-mode-floating"
            : "sn-mode-inline";
      card.className = `sn-card ${modeClass}${thread.resolved ? " sn-resolved" : ""}${
        isCollapsed ? " sn-is-collapsed" : ""
      }`;

      // --- Single Compact Header Bar ---
      const header = document.createElement("header");
      header.className = "sn-header";

      const left = document.createElement("div");
      left.className = "sn-header-left";

      // Clickable Color + Category trigger -> opens native popover
      const metaPopoverId = `sn-meta-pop-${mode}-${instanceId}`;
      const metaTrigger = document.createElement("button");
      metaTrigger.type = "button";
      metaTrigger.className = `sn-meta-trigger${activeCategory ? " has-category" : ""}`;
      metaTrigger.setAttribute("popovertarget", metaPopoverId);
      metaTrigger.title = t("uiColorCategoryTitle");
      metaTrigger.disabled = state.busy;

      const dot = document.createElement("span");
      dot.className = "sn-status-dot";
      dot.setAttribute("aria-hidden", "true");

      const triggerLabel = document.createElement("span");
      triggerLabel.textContent = activeCategory || t("uiTitle");

      metaTrigger.append(dot, triggerLabel);
      left.appendChild(metaTrigger);

      const metaPopover = renderMetaPopover(
        metaPopoverId,
        ctx,
        hasComments,
        activeColor,
        activeCategory
      );
      attachPopoverFallbackPosition(metaTrigger, metaPopover, "left");

      if (hasComments) {
        const countPill = document.createElement("span");
        countPill.className = "sn-count-pill";
        countPill.title =
          thread.comments.length === 1
            ? t("uiCommentSingular")
            : t("uiCommentPlural", String(thread.comments.length));
        countPill.textContent = String(thread.comments.length);
        left.appendChild(countPill);
      }

      if (thread.resolved) {
        const resPill = document.createElement("span");
        resPill.className = "sn-pill-resolved";
        resPill.textContent = t("uiResolvedBadge");
        left.appendChild(resPill);
      }

      let summaryHovercard = null;
      if (isCollapsed && hasComments) {
        const latest = thread.comments[thread.comments.length - 1];
        const hovercardId = `sn-summary-hc-${mode}-${instanceId}`;
        const previewBtn = document.createElement("button");
        previewBtn.type = "button";
        previewBtn.className = "sn-preview-trigger";
        previewBtn.setAttribute("interestfor", hovercardId);
        previewBtn.setAttribute("aria-describedby", hovercardId);
        previewBtn.title = t("uiExpandTitle");

        const previewSpan = document.createElement("span");
        previewSpan.textContent = `${latest.author.name}: ${latest.body}`;
        previewBtn.appendChild(previewSpan);
        previewBtn.addEventListener("click", () => {
          state.collapsed = false;
          render();
        });
        left.appendChild(previewBtn);

        summaryHovercard = renderSummaryHovercard(
          hovercardId,
          thread,
          activeCategory
        );
        attachPopoverFallbackPosition(previewBtn, summaryHovercard, "left", 360);
        attachHovercardFallback(previewBtn, summaryHovercard);
      }

      const actions = document.createElement("div");
      actions.className = "sn-header-actions";

      if (hasComments) {
        const resolveBtn = document.createElement("button");
        resolveBtn.type = "button";
        resolveBtn.className = `sn-icon-btn${thread.resolved ? " is-active" : ""}`;
        resolveBtn.disabled = state.busy;
        resolveBtn.title = thread.resolved ? t("uiReopenTitle") : t("uiResolveTitle");
        resolveBtn.setAttribute(
          "aria-label",
          thread.resolved ? t("uiReopenTitle") : t("uiResolveTitle")
        );
        resolveBtn.appendChild(createIcon(thread.resolved ? "rotateCcw" : "check", 14));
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
      }

      // Overflow menu (Refresh, Settings, Delete thread)
      const menuPopoverId = `sn-more-pop-${mode}-${instanceId}`;
      const moreBtn = document.createElement("button");
      moreBtn.type = "button";
      moreBtn.className = "sn-icon-btn";
      moreBtn.setAttribute("popovertarget", menuPopoverId);
      moreBtn.title = t("uiMoreTitle");
      moreBtn.setAttribute("aria-label", t("uiMoreTitle"));
      moreBtn.disabled = state.busy;
      moreBtn.appendChild(createIcon("more", 15));
      actions.appendChild(moreBtn);

      const menuPopover = renderOverflowPopover(menuPopoverId, hasComments, isCollapsed);
      attachPopoverFallbackPosition(moreBtn, menuPopover, "right");

      if (mode === "inline") {
        const toggleBtn = document.createElement("button");
        toggleBtn.type = "button";
        toggleBtn.className = "sn-icon-btn";
        toggleBtn.setAttribute("aria-expanded", String(!isCollapsed));
        toggleBtn.title = isCollapsed ? t("uiExpandTitle") : t("uiCollapseTitle");
        toggleBtn.setAttribute(
          "aria-label",
          isCollapsed ? t("uiExpandTitle") : t("uiCollapseTitle")
        );
        toggleBtn.appendChild(createIcon(isCollapsed ? "chevronDown" : "chevronUp", 14));
        toggleBtn.addEventListener("click", () => {
          state.collapsed = !isCollapsed;
          render();
        });
        actions.appendChild(toggleBtn);
      }

      const closeBtn = document.createElement("button");
      closeBtn.type = "button";
      closeBtn.className = "sn-icon-btn sn-danger-icon";
      closeBtn.title = t("uiCloseTitle");
      closeBtn.setAttribute("aria-label", t("uiCloseAria"));
      closeBtn.appendChild(createIcon("x", 14));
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
      card.append(header, metaPopover, menuPopover);
      if (summaryHovercard) {
        card.appendChild(summaryHovercard);
      }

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
        resBanner.textContent = t("uiResolvedBy", [
          thread.resolvedBy.name,
          formatRelativeTime(thread.resolvedAt)
        ]);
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
        dismissBtn.setAttribute("aria-label", t("uiDismissHintTitle"));
        dismissBtn.appendChild(createIcon("x", 12));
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

    function renderMetaPopover(id, ctx, hasComments, activeColor, activeCategory) {
      const pop = document.createElement("div");
      pop.id = id;
      pop.className = "sn-popover sn-popover-left";
      pop.setAttribute("popover", "auto");

      const colorHeading = document.createElement("div");
      colorHeading.className = "sn-pop-section-label";
      colorHeading.textContent = t("uiColorGroupAria");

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
        dot.title = t("uiColorTooltip", colorName);
        dot.setAttribute("aria-label", t("uiColorAria", colorName));
        dot.setAttribute("aria-pressed", String(activeColor === opt.key));
        dot.addEventListener("click", () => {
          pop.hidePopover?.();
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

      const catHeading = document.createElement("div");
      catHeading.className = "sn-pop-section-label";
      catHeading.textContent = t("uiCategoryLabel").replace(/:$/, "");

      const chips = document.createElement("div");
      chips.className = "sn-cat-chips";

      const configuredCategories = Array.isArray(ctx.settings?.categories)
        ? ctx.settings.categories
        : [];

      const chipItems = [{ label: "", display: t("uiNoCategory"), color: null }];
      let foundActive = activeCategory === "";
      for (const cat of configuredCategories) {
        chipItems.push({ label: cat.label, display: cat.label, color: cat.color });
        if (cat.label === activeCategory) foundActive = true;
      }
      if (!foundActive && activeCategory) {
        chipItems.push({
          label: activeCategory,
          display: t("uiTeamCategorySuffix", activeCategory),
          color: activeColor
        });
      }

      for (const item of chipItems) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.className = "sn-cat-chip";
        chip.setAttribute("aria-pressed", String(item.label === activeCategory));

        if (item.color) {
          const optColor = COLOR_OPTIONS.find((c) => c.key === item.color);
          const cDot = document.createElement("span");
          cDot.className = "sn-cat-chip-dot";
          cDot.style.backgroundColor = optColor?.swatch || "#eab308";
          chip.appendChild(cDot);
        }

        const labelSpan = document.createElement("span");
        labelSpan.textContent = item.display;
        chip.appendChild(labelSpan);

        chip.addEventListener("click", () => {
          pop.hidePopover?.();
          const nextCategory = item.label;
          const nextColor = item.color || activeColor;
          if (!hasComments) {
            state.draftCategory = nextCategory;
            if (item.color) state.draftColor = nextColor;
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

        chips.appendChild(chip);
      }

      pop.append(colorHeading, colorGroup, catHeading, chips);
      return pop;
    }

    function renderSummaryHovercard(id, thread, activeCategory) {
      const card = document.createElement("div");
      card.id = id;
      card.className = "sn-hovercard";
      card.setAttribute("popover", "hint");
      card.setAttribute("role", "tooltip");

      const head = document.createElement("div");
      head.className = "sn-hc-head";

      const headLeft = document.createElement("div");
      headLeft.className = "sn-hc-head-left";
      const dot = document.createElement("span");
      dot.className = "sn-status-dot";
      dot.setAttribute("aria-hidden", "true");
      const title = document.createElement("span");
      title.textContent = activeCategory || t("uiTitle");
      headLeft.append(dot, title);

      if (thread.resolved) {
        const resPill = document.createElement("span");
        resPill.className = "sn-pill-resolved";
        resPill.textContent = t("uiResolvedBadge");
        headLeft.appendChild(resPill);
      }

      const countEl = document.createElement("span");
      countEl.className = "sn-count-pill";
      countEl.textContent =
        thread.comments.length === 1
          ? t("uiCommentSingular")
          : t("uiCommentPlural", String(thread.comments.length));

      head.append(headLeft, countEl);
      card.appendChild(head);

      const maxShown = 4;
      const omitted = Math.max(0, thread.comments.length - maxShown);
      if (omitted > 0) {
        const older = document.createElement("div");
        older.className = "sn-hc-older";
        older.textContent = t("uiSummaryMoreOlder", String(omitted));
        card.appendChild(older);
      }

      const list = document.createElement("div");
      list.className = "sn-hc-list";
      const recent = thread.comments.slice(-maxShown);
      for (const comment of recent) {
        const row = document.createElement("div");
        row.className = "sn-hc-item";

        const meta = document.createElement("div");
        meta.className = "sn-hc-meta";

        const av = document.createElement("span");
        av.className = "sn-hc-avatar";
        av.setAttribute("aria-hidden", "true");
        const pal = getAuthorColor(comment.author.email || comment.author.name);
        av.style.backgroundColor = pal.bg;
        av.style.color = pal.fg;
        av.textContent = getAuthorInitials(comment.author.name, comment.author.email);

        const author = document.createElement("span");
        author.className = "sn-hc-author";
        author.textContent = comment.author.name;

        const time = document.createElement("span");
        time.className = "sn-hc-time";
        time.textContent = formatRelativeTime(comment.createdAt);

        meta.append(av, author, time);

        const body = document.createElement("div");
        body.className = "sn-hc-body";
        body.textContent = comment.body;

        row.append(meta, body);
        list.appendChild(row);
      }

      const foot = document.createElement("div");
      foot.className = "sn-hc-foot";
      foot.textContent = t("uiSummaryClickHint");

      card.append(list, foot);
      return card;
    }

    function renderOverflowPopover(id, hasComments, isCollapsed) {
      const pop = document.createElement("div");
      pop.id = id;
      pop.className = "sn-popover sn-popover-right";
      pop.setAttribute("popover", "auto");
      pop.setAttribute("role", "menu");

      const refreshItem = document.createElement("button");
      refreshItem.type = "button";
      refreshItem.className = "sn-menu-item";
      refreshItem.setAttribute("role", "menuitem");
      refreshItem.append(createIcon("refresh", 14), document.createTextNode(t("uiRefreshMenu")));
      refreshItem.addEventListener("click", () => {
        pop.hidePopover?.();
        runAction({ type: "REFRESH_THREAD" });
      });

      const settingsItem = document.createElement("button");
      settingsItem.type = "button";
      settingsItem.className = "sn-menu-item";
      settingsItem.setAttribute("role", "menuitem");
      settingsItem.append(createIcon("settings", 14), document.createTextNode(t("uiSettingsMenu")));
      settingsItem.addEventListener("click", () => {
        pop.hidePopover?.();
        sendRpc({ type: "OPEN_OPTIONS" });
      });

      pop.append(refreshItem, settingsItem);

      if (hasComments) {
        const sep = document.createElement("div");
        sep.className = "sn-menu-sep";
        sep.setAttribute("role", "separator");

        const deleteItem = document.createElement("button");
        deleteItem.type = "button";
        deleteItem.className = "sn-menu-item sn-menu-danger";
        deleteItem.setAttribute("role", "menuitem");
        deleteItem.append(createIcon("trash", 14), document.createTextNode(t("uiDeleteMenu")));
        deleteItem.addEventListener("click", () => {
          pop.hidePopover?.();
          state.confirmDeleteThread = true;
          state.confirmDeleteId = null;
          state.editingCommentId = null;
          if (isCollapsed) state.collapsed = false;
          render();
        });

        pop.append(sep, deleteItem);
      }

      return pop;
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

      const isConfirming = state.confirmDeleteId === comment.commentId;
      const actions = document.createElement("div");
      actions.className = `sn-comment-actions${isConfirming ? " is-pinned" : ""}`;

      if (isConfirming) {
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
        editBtn.setAttribute("aria-label", t("uiEditCommentTitle"));
        editBtn.disabled = state.busy;
        editBtn.appendChild(createIcon("pencil", 13));
        editBtn.addEventListener("click", () => {
          state.editingCommentId = comment.commentId;
          state.confirmDeleteId = null;
          render();
        });

        const delBtn = document.createElement("button");
        delBtn.type = "button";
        delBtn.className = "sn-icon-btn sn-danger-icon";
        delBtn.title = t("uiDeleteCommentTitle");
        delBtn.setAttribute("aria-label", t("uiDeleteCommentTitle"));
        delBtn.disabled = state.busy;
        delBtn.appendChild(createIcon("trash", 13));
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
        textarea.className = "sn-edit-textarea";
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
        footer.className = "sn-edit-footer";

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

      const inputId = `sn-new-comment-${mode}-${instanceId}`;
      const label = document.createElement("label");
      label.className = "sr-only";
      label.htmlFor = inputId;
      label.textContent = hasComments ? t("uiComposerReplyAria") : t("uiComposerNewAria");

      const pill = document.createElement("div");
      pill.className = "sn-composer-pill";

      const textarea = document.createElement("textarea");
      textarea.id = inputId;
      textarea.rows = 1;
      textarea.className = "sn-composer-input";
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

      const submitBtn = document.createElement("button");
      submitBtn.type = "submit";
      submitBtn.className = "sn-send-btn";
      submitBtn.disabled = state.busy;
      submitBtn.title = t("uiSendTitle");
      submitBtn.setAttribute(
        "aria-label",
        hasComments ? t("uiReplyBtn") : t("uiCommentBtn")
      );
      submitBtn.appendChild(createIcon("send", 14));
      submitBtn.addEventListener("click", (ev) => {
        ev.preventDefault();
        submitComposer();
      });

      pill.append(textarea, submitBtn);
      form.append(label, pill);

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
