/**
 * Lightweight persistent diagnostic ring-buffer logger for IMAP StickyNote.
 * Persists the last 80 trace lines in `browser.storage.local` so troubleshooting
 * real IMAP server quirks works even when a popup closes or the event page unloads.
 */

export const DEBUG_LOG_STORAGE_KEY = "imapStickyNoteDebugLog_v1";
const MAX_LOG_ENTRIES = 80;

/**
 * Safely turn any Error, WebExtension ExtensionError object (`{ message }`),
 * or primitive into a readable string.
 * @param {unknown} err
 * @returns {string}
 */
export function formatError(err) {
  if (!err) return "Unbekannter Fehler";
  if (typeof err === "string") return err;
  if (typeof err === "object") {
    const name = typeof err.name === "string" && err.name !== "Error" ? `${err.name}: ` : "";
    if (typeof err.message === "string" && err.message.trim()) {
      return `${name}${err.message.trim()}`;
    }
    if (typeof err.result === "number") {
      return `${name}XPCOM Result 0x${(err.result >>> 0).toString(16)}`;
    }
    try {
      const json = JSON.stringify(err);
      if (json && json !== "{}") return `${name}${json}`;
    } catch {
      // ignore circular
    }
  }
  return String(err);
}

/**
 * Append a timestamped diagnostic entry to console and storage.local.
 * Never throws.
 *
 * @param {"INFO" | "WARN" | "ERROR"} level
 * @param {string} step
 * @param {unknown} [detail]
 * @param {typeof browser.storage.local} [storageArea]
 */
export async function appendDebugLog(
  level,
  step,
  detail = "",
  storageArea = globalThis.browser?.storage?.local
) {
  const ts = new Date().toISOString().slice(11, 23);
  const detailStr =
    detail === undefined || detail === null || detail === ""
      ? ""
      : typeof detail === "string"
        ? detail
        : detail instanceof Error || (typeof detail === "object" && "message" in detail)
          ? formatError(detail)
          : safeStringify(detail);

  const line = `[${ts}] [${level}] ${step}${detailStr ? ` :: ${detailStr}` : ""}`;

  if (level === "ERROR") {
    console.error("[IMAP StickyNote]", line);
  } else if (level === "WARN") {
    console.warn("[IMAP StickyNote]", line);
  } else {
    console.info("[IMAP StickyNote]", line);
  }

  if (!storageArea) return;
  try {
    const stored = await storageArea.get(DEBUG_LOG_STORAGE_KEY);
    const list = Array.isArray(stored?.[DEBUG_LOG_STORAGE_KEY])
      ? stored[DEBUG_LOG_STORAGE_KEY]
      : [];
    list.push(line);
    const trimmed = list.length > MAX_LOG_ENTRIES ? list.slice(-MAX_LOG_ENTRIES) : list;
    await storageArea.set({ [DEBUG_LOG_STORAGE_KEY]: trimmed });
  } catch {
    // Logging must never break main execution
  }
}

export async function getDebugLogs(storageArea = globalThis.browser?.storage?.local) {
  if (!storageArea) return [];
  try {
    const stored = await storageArea.get(DEBUG_LOG_STORAGE_KEY);
    return Array.isArray(stored?.[DEBUG_LOG_STORAGE_KEY])
      ? stored[DEBUG_LOG_STORAGE_KEY]
      : [];
  } catch {
    return [];
  }
}

export async function clearDebugLogs(storageArea = globalThis.browser?.storage?.local) {
  if (!storageArea) return;
  try {
    await storageArea.set({ [DEBUG_LOG_STORAGE_KEY]: [] });
  } catch {
    // ignore
  }
}

function safeStringify(obj) {
  try {
    return JSON.stringify(obj);
  } catch {
    return String(obj);
  }
}
