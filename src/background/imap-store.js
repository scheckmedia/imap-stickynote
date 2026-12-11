/**
 * IMAP-backed StickyNote storage engine for Thunderbird MV3 WebExtensions.
 *
 * All Thunderbolt/browser APIs are injected via the `api` parameter (defaulting to
 * `globalThis.browser`) so the entire store can be unit-tested cleanly without mocks
 * leaking into global scope.
 */

import {
  buildNoteEntryEml,
  generateId,
  normalizeMessageId,
  parseFullMessageNoteEntry,
  parseRawNoteEntry,
  mergeEntriesToThread
} from "../shared/note-format.js";
import { NOTE_COLOR_META, normalizeNoteColor } from "../shared/settings.js";
import { appendDebugLog, formatError } from "../shared/debug-log.js";

const IMAP_OP_TIMEOUT_MS = 20000;
const FOLDER_CREATE_TIMEOUT_MS = 5000;

function withTimeout(promise, ms, label) {
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new Error(
          `Zeitüberschreitung nach ${Math.round(ms / 1000)}s bei "${label}". Prüfe die IMAP-Verbindung oder den Diagnose-Log in den Einstellungen.`
        )
      );
    }, ms);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export const INDEX_STORAGE_KEY = "imapStickyNoteIndex_v1";
export const STICKY_TAG_KEY = "imap_stickynote";
export const STICKY_TAG_RESOLVED_KEY = "imap_stickynote_resolved";
export const STICKY_TAG_LABEL = "📌 StickyNote";
export const STICKY_TAG_COLOR = "#eab308";

function slugifyTagKey(label) {
  const ascii = String(label || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 24);

  let hash = 2166136261;
  for (let i = 0; i < label.length; i += 1) {
    hash ^= label.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const suffix = (hash >>> 0).toString(36).slice(0, 5);
  return ascii ? `${ascii}_${suffix}` : suffix;
}

export function getTagSpecForColor(color) {
  const normalized = normalizeNoteColor(color);
  const meta = NOTE_COLOR_META[normalized] || NOTE_COLOR_META.yellow;
  if (normalized === "yellow") {
    return {
      key: STICKY_TAG_KEY,
      label: STICKY_TAG_LABEL,
      color: meta.tagColor
    };
  }
  return {
    key: `${STICKY_TAG_KEY}_${normalized}`,
    label: `📌 StickyNote (${meta.label})`,
    color: meta.tagColor
  };
}

/**
 * Determine the Thunderbird message-list tag specification for a sticky-note thread.
 * Uses the category name (e.g. "📌 Dringend") when present so priority is visible
 * directly in Thunderbird's Cards View & Table View.
 *
 * @param {object} thread
 * @param {{ tagResolved?: boolean }} [options]
 * @returns {{ key: string, label: string, color: string } | null}
 */
export function getTagSpecForThread(thread, { tagResolved = false } = {}) {
  if (!thread || !Array.isArray(thread.comments) || thread.comments.length === 0) {
    return null;
  }
  if (thread.resolved) {
    if (!tagResolved) return null;
    return {
      key: STICKY_TAG_RESOLVED_KEY,
      label: "✓ Notiz erledigt",
      color: "#2e7d32"
    };
  }

  const normalizedColor = normalizeNoteColor(thread.color);
  const meta = NOTE_COLOR_META[normalizedColor] || NOTE_COLOR_META.yellow;
  const category = String(thread.category || "").trim();
  if (category) {
    return {
      key: `${STICKY_TAG_KEY}_c_${slugifyTagKey(category)}_${normalizedColor}`,
      label: `📌 ${category}`,
      color: meta.tagColor
    };
  }
  return getTagSpecForColor(normalizedColor);
}

export function isStickyTagKey(key) {
  return key === STICKY_TAG_KEY || key.startsWith(`${STICKY_TAG_KEY}_`);
}

/**
 * Recursively flatten a MailFolder tree.
 * @param {Array<object>} folders
 * @returns {Array<object>}
 */
function flattenFolders(folders) {
  const out = [];
  if (!Array.isArray(folders)) return out;
  for (const folder of folders) {
    if (!folder) continue;
    out.push(folder);
    if (Array.isArray(folder.subFolders) && folder.subFolders.length > 0) {
      out.push(...flattenFolders(folder.subFolders));
    }
  }
  return out;
}

/**
 * Check if a MailFolder represents an account's Inbox.
 * @param {object} folder
 */
/**
 * Detect IMAP servers that use an `INBOX.` namespace (where user folders like Sent/Drafts/Trash
 * live as subfolders of INBOX, and creating a folder at root hangs or fails).
 */
function prefersInboxParent(account, topFolders, inbox) {
  if (!inbox || account?.type !== "imap") return false;
  const inboxChildren = Array.isArray(inbox.subFolders) ? inbox.subFolders : [];
  const hasSpecialInsideInbox = inboxChildren.some((f) => {
    const type = f?.type || "";
    const uses = Array.isArray(f?.specialUse) ? f.specialUse : [];
    return (
      ["sent", "drafts", "trash", "junk", "archives"].includes(type) ||
      uses.some((u) => ["sent", "drafts", "trash", "junk", "archives"].includes(u))
    );
  });
  if (hasSpecialInsideInbox) return true;

  // If INBOX is the only top-level folder and already has subfolders, create under INBOX first
  if (topFolders.length === 1 && inboxChildren.length > 0) return true;
  return false;
}
function isInboxFolder(folder) {
  if (!folder) return false;
  if (folder.type === "inbox") return true;
  if (Array.isArray(folder.specialUse) && folder.specialUse.includes("inbox")) {
    return true;
  }
  return typeof folder.name === "string" && folder.name.toLowerCase() === "inbox";
}

/**
 * Iterate over all MessageHeaders in a Thunderbird folder using pagination.
 * @param {object} api
 * @param {string} folderId
 */
async function listAllMessages(api, folderId) {
  const all = [];
  let page = await api.messages.list(folderId);
  if (Array.isArray(page?.messages)) {
    all.push(...page.messages);
  }
  while (page?.id) {
    page = await api.messages.continueList(page.id);
    if (Array.isArray(page?.messages)) {
      all.push(...page.messages);
    }
  }
  return all;
}

/**
 * Iterate over all MessageHeaders matching a Thunderbird `messages.query()` filter.
 * @param {object} api
 * @param {object} queryInfo
 */
async function queryAllMessages(api, queryInfo) {
  if (typeof api.messages?.query !== "function") return [];
  const all = [];
  let page = await api.messages.query(queryInfo);
  if (Array.isArray(page?.messages)) {
    all.push(...page.messages);
  }
  while (page?.id) {
    page = await api.messages.continueList(page.id);
    if (Array.isArray(page?.messages)) {
      all.push(...page.messages);
    }
  }
  return all;
}

export class ImapNoteStore {
  /**
   * @param {typeof browser} [api]
   */
  constructor(api = globalThis.browser) {
    this.api = api;
    /**
     * Persisted index shape:
     * {
     *   [folderId]: {
     *     entries: { [numericMsgId]: ParsedEntry | null }
     *   }
     * }
     */
    this._index = null;
    /** @type {Map<string, Promise<object>>} */
    this._syncLocks = new Map();
    /** @type {Set<string>} */
    this._ensuredTagKeys = new Set();
    /**
     * Optimistic in-memory fallback entries when an IMAP server doesn't return
     * an immediate importedHeader.id (e.g., servers without UIDPLUS).
     * Map<folderKey, Map<entryMessageId, object>>
     */
    this._optimisticEntries = new Map();
  }

  _log(level, step, detail = "") {
    return appendDebugLog(level, step, detail, this.api?.storage?.local);
  }

  /**
   * Load persisted cache from storage.local (once per event-page lifetime).
   */
  async _loadIndex() {
    if (this._index) return this._index;
    try {
      const stored = await this.api.storage.local.get(INDEX_STORAGE_KEY);
      const data = stored?.[INDEX_STORAGE_KEY];
      this._index = data && typeof data === "object" ? data : {};
    } catch {
      this._index = {};
    }
    return this._index;
  }

  async _persistIndex() {
    if (!this._index) return;
    try {
      await this.api.storage.local.set({ [INDEX_STORAGE_KEY]: this._index });
    } catch (err) {
      console.warn("[IMAP StickyNote] Failed to persist index:", err);
    }
  }

  /**
   * Retrieve a MailAccount by ID with subfolders populated.
   * @param {string} accountId
   */
  async getAccount(accountId) {
    if (!accountId) return null;
    if (typeof this.api.accounts.get === "function") {
      try {
        const acc = await this.api.accounts.get(accountId, true);
        if (acc) return acc;
      } catch {
        // Fallback to accounts.list below
      }
    }
    const accounts = await this.api.accounts.list(true);
    return accounts.find((a) => a.id === accountId) || null;
  }

  /**
   * Collect all folders for an account, handling both `account.rootFolder.subFolders`
   * and legacy `account.folders`.
   * @param {object} account
   */
  async _getAccountFolders(account) {
    if (!account) return [];
    let topFolders = [];
    if (Array.isArray(account.rootFolder?.subFolders) && account.rootFolder.subFolders.length > 0) {
      topFolders = account.rootFolder.subFolders;
    } else if (Array.isArray(account.folders) && account.folders.length > 0) {
      topFolders = account.folders;
    } else if (account.rootFolder?.id && typeof this.api.folders?.getSubFolders === "function") {
      try {
        topFolders = await this.api.folders.getSubFolders(account.rootFolder.id, true);
      } catch {
        topFolders = [];
      }
    }
    return flattenFolders(topFolders);
  }

  /**
   * Find an existing StickyNotes folder in the given account without creating it.
   * Searches top-level folders first, then subfolders (e.g. INBOX/StickyNotes).
   *
   * @param {string} accountId
   * @param {string} folderName
   */
  async findNotesFolder(accountId, folderName) {
    const account = await this.getAccount(accountId);
    if (!account) return null;

    const targetLower = folderName.toLowerCase();
    const allFolders = await this._getAccountFolders(account);

    // Prefer exact case match, then case-insensitive match
    const exact = allFolders.find((f) => f.name === folderName);
    if (exact) return exact;
    return allFolders.find((f) => typeof f.name === "string" && f.name.toLowerCase() === targetLower) || null;
  }

  /**
   * Find or lazily create the StickyNotes folder in the given account.
   * Tries account root first; if the IMAP server enforces an INBOX namespace,
   * falls back to creating a subfolder under INBOX.
   *
   * @param {string} accountId
   * @param {string} folderName
   */
  async ensureNotesFolder(accountId, folderName) {
    const existing = await this.findNotesFolder(accountId, folderName);
    if (existing) {
      await this._log("INFO", "ensureNotesFolder:found", {
        accountId,
        folderId: existing.id,
        path: existing.path
      });
      return existing;
    }

    const account = await this.getAccount(accountId);
    if (!account) {
      throw new Error(`Konto "${accountId}" wurde nicht gefunden.`);
    }

    const rootTarget = account.rootFolder?.id || account.rootFolder || account;
    const topFolders = Array.isArray(account.rootFolder?.subFolders)
      ? account.rootFolder.subFolders
      : Array.isArray(account.folders)
        ? account.folders
        : [];
    const allFolders = await this._getAccountFolders(account);
    const inbox = allFolders.find(isInboxFolder) || null;
    const tryInboxFirst = prefersInboxParent(account, topFolders, inbox);

    const attempts = tryInboxFirst
      ? [
          {
            label: "createUnderInbox",
            target: inbox.id || inbox,
            timeoutLabel: `folders.create(INBOX/${folderName})`
          },
          {
            label: "createRoot",
            target: rootTarget,
            timeoutLabel: `folders.create(${folderName})`
          }
        ]
      : [
          {
            label: "createRoot",
            target: rootTarget,
            timeoutLabel: `folders.create(${folderName})`
          },
          ...(inbox
            ? [
                {
                  label: "createUnderInbox",
                  target: inbox.id || inbox,
                  timeoutLabel: `folders.create(INBOX/${folderName})`
                }
              ]
            : [])
        ];

    let lastErr = null;
    for (const attempt of attempts) {
      await this._log("INFO", `ensureNotesFolder:${attempt.label}`, {
        accountId,
        accountType: account.type,
        target: typeof attempt.target === "string" ? attempt.target : attempt.target?.id,
        folderName
      });
      try {
        const created = await withTimeout(
          this.api.folders.create(attempt.target, folderName),
          FOLDER_CREATE_TIMEOUT_MS,
          attempt.timeoutLabel
        );
        await this._log("INFO", `ensureNotesFolder:created:${attempt.label}`, {
          folderId: created?.id,
          path: created?.path
        });
        return created;
      } catch (err) {
        lastErr = err;
        await this._log("WARN", `ensureNotesFolder:${attempt.label}Failed`, err);
      }
    }

    throw new Error(
      `Ordner "${folderName}" konnte nicht angelegt werden: ${formatError(lastErr)}`
    );
  }

  /**
   * Resolve the author name & email from settings override or Thunderbird account identity.
   * @param {string} accountId
   * @param {string} [authorNameOverride]
   */
  async resolveAuthor(accountId, authorNameOverride = "") {
    const account = await this.getAccount(accountId);
    const identity = Array.isArray(account?.identities) ? account.identities[0] : null;
    const email = identity?.email || "stickynote@imap-stickynote.local";
    const name =
      (authorNameOverride || "").trim() ||
      (identity?.name || "").trim() ||
      (email.includes("@") ? email.split("@")[0] : "") ||
      account?.name ||
      "Unbekannt";
    return { name, email };
  }

  /**
   * Synchronize and incrementally update the local cache for a notes folder.
   * Only fetches/parses message bodies for newly seen Thunderbird message IDs.
   *
   * @param {string} accountId
   * @param {string} folderName
   * @returns {Promise<{ folder: object | null, records: Array<{ imapMessageId: number, entry: object }> }>}
   */
  async syncNotesFolder(accountId, folderName) {
    const lockKey = `${accountId}::${folderName.toLowerCase()}`;
    if (this._syncLocks.has(lockKey)) {
      return this._syncLocks.get(lockKey);
    }

    const run = this._doSyncNotesFolder(accountId, folderName).finally(() => {
      this._syncLocks.delete(lockKey);
    });
    this._syncLocks.set(lockKey, run);
    return run;
  }

  async _doSyncNotesFolder(accountId, folderName) {
    const folder = await this.findNotesFolder(accountId, folderName);
    if (!folder) {
      return { folder: null, records: [] };
    }

    const index = await this._loadIndex();
    const folderKey = folder.id || `${accountId}:${folder.path}`;
    if (!index[folderKey] || typeof index[folderKey].entries !== "object") {
      index[folderKey] = { entries: {} };
    }
    const cachedEntries = index[folderKey].entries;

    const headers = await listAllMessages(this.api, folder.id);
    const activeIds = new Set();
    let changed = false;

    for (const msgHeader of headers) {
      const idStr = String(msgHeader.id);
      activeIds.add(idStr);

      if (!(idStr in cachedEntries)) {
        const parsed = await this._readAndParseNoteMessage(msgHeader.id);
        cachedEntries[idStr] = parsed; // null for non-StickyNote messages so we don't re-read them
        changed = true;
      }
    }

    // Prune messages that were deleted (locally or via IMAP by another client)
    for (const cachedId of Object.keys(cachedEntries)) {
      if (!activeIds.has(cachedId)) {
        delete cachedEntries[cachedId];
        changed = true;
      }
    }

    if (changed) {
      await this._persistIndex();
    }

    const records = [];
    const seenCommentIds = new Set();
    for (const [idStr, entry] of Object.entries(cachedEntries)) {
      if (entry) {
        records.push({ imapMessageId: Number(idStr), entry });
        if (entry.commentId) seenCommentIds.add(entry.commentId);
      }
    }

    // Merge any optimistic entries (for IMAP servers where import returns null until folder sync)
    const optimisticMap = this._optimisticEntries.get(folderKey);
    if (optimisticMap) {
      for (const [entryMsgId, entry] of optimisticMap.entries()) {
        if (entry.commentId && seenCommentIds.has(entry.commentId)) {
          optimisticMap.delete(entryMsgId);
        } else {
          records.push({ imapMessageId: -1, entry });
        }
      }
    }

    return { folder, records };
  }

  /**
   * Read and parse a single Thunderbird message inside the StickyNotes folder.
   * @param {number} messageId
   */
  async _readAndParseNoteMessage(messageId) {
    // Prefer getRaw because it preserves exact RFC 5322 headers & UTF-8 base64 payload
    if (typeof this.api.messages.getRaw === "function") {
      try {
        const raw = await this.api.messages.getRaw(messageId);
        const rawText =
          typeof raw === "string"
            ? raw
            : raw && typeof raw.text === "function"
              ? await raw.text()
              : "";
        if (rawText) {
          const parsed = parseRawNoteEntry(rawText);
          if (parsed) return parsed;
        }
      } catch (err) {
        console.warn(`[IMAP StickyNote] getRaw failed for message ${messageId}:`, err);
      }
    }

    // Fallback to getFull
    if (typeof this.api.messages.getFull === "function") {
      try {
        const full = await this.api.messages.getFull(messageId);
        return parseFullMessageNoteEntry(full);
      } catch (err) {
        console.warn(`[IMAP StickyNote] getFull failed for message ${messageId}:`, err);
      }
    }

    return null;
  }

  /**
   * Get the merged discussion thread for a specific email.
   * @param {{ accountId: string, targetMessageId: string, folderName: string }} params
   */
  async getThread({ accountId, targetMessageId, folderName }) {
    const normalized = normalizeMessageId(targetMessageId);
    if (!accountId || !normalized) {
      return mergeEntriesToThread(normalized, []);
    }
    const { folder, records } = await this.syncNotesFolder(accountId, folderName);
    const thread = mergeEntriesToThread(normalized, records);
    const account = await this.getAccount(accountId);
    return {
      ...thread,
      accountType: account?.type || "unknown",
      folderExists: Boolean(folder),
      folderName
    };
  }

  /**
   * Import an `.eml` string into the account's StickyNotes folder and update cache.
   */
  async _importEntryEml(folder, eml, entryMessageId, parsedPayload) {
    const safeSlug = String(entryMessageId).replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 64);
    const fileName = `stickynote-${safeSlug}.eml`;
    const fileObj =
      typeof File === "function"
        ? new File([eml], fileName, { type: "message/rfc822" })
        : new Blob([eml], { type: "message/rfc822" });

    await this._log("INFO", "messages.import:start", {
      folderId: folder.id,
      fileName,
      bytes: eml.length,
      kind: parsedPayload?.kind
    });

    let importedHeader = null;
    try {
      importedHeader = await withTimeout(
        this.api.messages.import(fileObj, folder.id, { read: true }),
        IMAP_OP_TIMEOUT_MS,
        "messages.import"
      );
    } catch (importErr) {
      await this._log("WARN", "messages.import:withPropertiesFailed", importErr);
      // Retry without optional properties in case the Thunderbird build/IMAP server rejects { read: true }
      if (String(formatError(importErr)).includes("Zeitüberschreitung")) {
        throw importErr;
      }
      try {
        importedHeader = await withTimeout(
          this.api.messages.import(fileObj, folder.id),
          IMAP_OP_TIMEOUT_MS,
          "messages.import(fallback)"
        );
        if (importedHeader?.id != null && typeof this.api.messages.update === "function") {
          try {
            await this.api.messages.update(importedHeader.id, { read: true });
          } catch {
            // Non-critical
          }
        }
      } catch (fallbackErr) {
        await this._log("ERROR", "messages.import:fallbackFailed", fallbackErr);
        throw new Error(`IMAP-Import fehlgeschlagen: ${formatError(fallbackErr)}`);
      }
    }

    await this._log("INFO", "messages.import:done", {
      importedId: importedHeader?.id ?? null,
      headerMessageId: importedHeader?.headerMessageId ?? null
    });

    const folderKey = folder.id || `${folder.accountId}:${folder.path}`;
    if (importedHeader?.id != null) {
      const index = await this._loadIndex();
      if (!index[folderKey]) index[folderKey] = { entries: {} };
      index[folderKey].entries[String(importedHeader.id)] = parsedPayload;
      await this._persistIndex();
    } else {
      // Some IMAP servers without UIDPLUS don't return a MessageHeader immediately
      if (!this._optimisticEntries.has(folderKey)) {
        this._optimisticEntries.set(folderKey, new Map());
      }
      this._optimisticEntries.get(folderKey).set(entryMessageId, parsedPayload);
    }

    return importedHeader;
  }

  /**
   * Permanently delete old revision messages from the StickyNotes folder.
   * @param {object} folder
   * @param {number[]} messageIds
   */
  async _deleteEntriesPermanently(folder, messageIds) {
    const validIds = (messageIds || []).filter((id) => Number.isFinite(id) && id > 0);
    if (validIds.length === 0) return;

    try {
      await this.api.messages.delete(validIds, { deletePermanently: true });
    } catch {
      // Fallback for older Thunderbird signatures that took a boolean second argument
      await this.api.messages.delete(validIds, true);
    }

    const index = await this._loadIndex();
    const folderKey = folder.id || `${folder.accountId}:${folder.path}`;
    if (index[folderKey]?.entries) {
      for (const id of validIds) {
        delete index[folderKey].entries[String(id)];
      }
      await this._persistIndex();
    }
  }

  /**
   * Add a new comment to an email's sticky note discussion.
   */
  async addComment({
    accountId,
    targetMessageId,
    targetSubject = "",
    body,
    color = undefined,
    category = undefined,
    authorNameOverride = "",
    folderName,
    originalMessageId = null,
    autoTag = true,
    tagResolved = false
  }) {
    const trimmed = String(body ?? "").trim();
    if (!trimmed) {
      throw new Error("Kommentar darf nicht leer sein.");
    }

    const folder = await this.ensureNotesFolder(accountId, folderName);
    const author = await this.resolveAuthor(accountId, authorNameOverride);
    const nowIso = new Date().toISOString();
    const commentId = generateId();

    const { eml, entryMessageId, payload } = buildNoteEntryEml({
      kind: "comment",
      targetMessageId,
      targetSubject,
      commentId,
      author,
      body: trimmed,
      createdAt: nowIso,
      updatedAt: nowIso
    });

    await this._importEntryEml(folder, eml, entryMessageId, payload);

    const thread = await this.getThread({ accountId, targetMessageId, folderName });

    const wantsMetaUpdate =
      thread.resolved ||
      (color !== undefined && normalizeNoteColor(color) !== thread.color) ||
      (category !== undefined && String(category).trim() !== thread.category);

    if (wantsMetaUpdate) {
      return this.updateThreadMeta({
        accountId,
        targetMessageId,
        targetSubject,
        resolved: false,
        color: color !== undefined ? color : thread.color,
        category: category !== undefined ? category : thread.category,
        authorNameOverride,
        folderName,
        originalMessageId,
        autoTag,
        tagResolved
      });
    }

    if (autoTag && originalMessageId != null) {
      await this.syncMessageTag(originalMessageId, thread, { tagResolved });
    }
    return thread;
  }

  /**
   * Edit an existing comment (creates a new revision with newer `updatedAt` and deletes old copy).
   */
  async editComment({
    accountId,
    targetMessageId,
    targetSubject = "",
    commentId,
    body,
    authorNameOverride = "",
    folderName,
    originalMessageId = null,
    autoTag = true,
    tagResolved = false
  }) {
    const trimmed = String(body ?? "").trim();
    if (!trimmed) {
      throw new Error("Kommentar darf nicht leer sein.");
    }

    const folder = await this.ensureNotesFolder(accountId, folderName);
    const currentThread = await this.getThread({ accountId, targetMessageId, folderName });
    const existing = currentThread.comments.find((c) => c.commentId === commentId);
    if (!existing) {
      throw new Error("Der Kommentar wurde nicht gefunden (evtl. bereits gelöscht).");
    }

    const author = existing.author?.name
      ? existing.author
      : await this.resolveAuthor(accountId, authorNameOverride);

    // Ensure strictly greater updatedAt than previous revision even within same millisecond
    const prevTime = Date.parse(existing.updatedAt) || 0;
    const nextTime = Math.max(Date.now(), prevTime + 1);
    const updatedAt = new Date(nextTime).toISOString();

    const { eml, entryMessageId, payload } = buildNoteEntryEml({
      kind: "comment",
      targetMessageId,
      targetSubject,
      commentId: existing.commentId,
      author,
      body: trimmed,
      createdAt: existing.createdAt,
      updatedAt
    });

    // Import new revision BEFORE deleting old one so no data is lost if network fails
    await this._importEntryEml(folder, eml, entryMessageId, payload);
    await this._deleteEntriesPermanently(folder, existing.imapMessageIds);

    const updatedThread = await this.getThread({ accountId, targetMessageId, folderName });
    if (autoTag && originalMessageId != null) {
      await this.syncMessageTag(originalMessageId, updatedThread, { tagResolved });
    }
    return updatedThread;
  }

  /**
   * Delete a comment permanently from the IMAP StickyNotes folder.
   */
  async deleteComment({
    accountId,
    targetMessageId,
    commentId,
    folderName,
    originalMessageId = null,
    autoTag = true,
    tagResolved = false
  }) {
    const folder = await this.findNotesFolder(accountId, folderName);
    if (!folder) {
      return this.getThread({ accountId, targetMessageId, folderName });
    }

    const currentThread = await this.getThread({ accountId, targetMessageId, folderName });
    const existing = currentThread.comments.find((c) => c.commentId === commentId);
    if (existing) {
      await this._deleteEntriesPermanently(folder, existing.imapMessageIds);
    }

    const updatedThread = await this.getThread({ accountId, targetMessageId, folderName });

    // Clean up leftover thread-state entry if no comments remain
    if (updatedThread.comments.length === 0 && updatedThread.threadStateMessageIds.length > 0) {
      await this._deleteEntriesPermanently(folder, updatedThread.threadStateMessageIds);
      const cleanThread = await this.getThread({ accountId, targetMessageId, folderName });
      if (autoTag && originalMessageId != null) {
        await this.syncMessageTag(originalMessageId, cleanThread, { tagResolved });
      }
      return cleanThread;
    }

    if (autoTag && originalMessageId != null) {
      await this.syncMessageTag(originalMessageId, updatedThread, { tagResolved });
    }
    return updatedThread;
  }

  /**
   * Delete an entire sticky note thread (all comments + thread-state metadata) permanently from IMAP.
   */
  async deleteThread({
    accountId,
    targetMessageId,
    folderName,
    originalMessageId = null,
    autoTag = true,
    tagResolved = false
  }) {
    const folder = await this.findNotesFolder(accountId, folderName);
    if (!folder) {
      return this.getThread({ accountId, targetMessageId, folderName });
    }

    const currentThread = await this.getThread({ accountId, targetMessageId, folderName });
    const allIds = [];
    for (const c of currentThread.comments) {
      if (Array.isArray(c.imapMessageIds)) {
        allIds.push(...c.imapMessageIds);
      }
    }
    if (Array.isArray(currentThread.threadStateMessageIds)) {
      allIds.push(...currentThread.threadStateMessageIds);
    }

    if (allIds.length > 0) {
      await this._deleteEntriesPermanently(folder, allIds);
    }

    // Clear any matching optimistic entries as well
    const folderKey = folder.id || `${folder.accountId}:${folder.path}`;
    const optimisticMap = this._optimisticEntries.get(folderKey);
    if (optimisticMap) {
      const normalizedTarget = normalizeMessageId(targetMessageId);
      for (const [key, entry] of optimisticMap.entries()) {
        if (normalizeMessageId(entry?.targetMessageId) === normalizedTarget) {
          optimisticMap.delete(key);
        }
      }
    }

    const cleanThread = await this.getThread({ accountId, targetMessageId, folderName });
    if (autoTag && originalMessageId != null) {
      await this.syncMessageTag(originalMessageId, cleanThread, { tagResolved });
    }
    return cleanThread;
  }

  /**
   * Update thread-level metadata (resolved status, sticky color, category) in IMAP.
   * Preserves any unspecified fields from the existing thread state.
   */
  async updateThreadMeta({
    accountId,
    targetMessageId,
    targetSubject = "",
    resolved = undefined,
    color = undefined,
    category = undefined,
    authorNameOverride = "",
    folderName,
    originalMessageId = null,
    autoTag = true,
    tagResolved = false
  }) {
    const folder = await this.ensureNotesFolder(accountId, folderName);
    const currentThread = await this.getThread({ accountId, targetMessageId, folderName });
    const author = await this.resolveAuthor(accountId, authorNameOverride);

    const prevTime = Date.parse(currentThread.metaUpdatedAt || currentThread.resolvedAt || "") || 0;
    const updatedAt = new Date(Math.max(Date.now(), prevTime + 1)).toISOString();

    const nextResolved = resolved !== undefined ? Boolean(resolved) : currentThread.resolved;
    const nextColor = color !== undefined ? normalizeNoteColor(color) : currentThread.color;
    const nextCategory =
      category !== undefined
        ? String(category ?? "")
            .replace(/[\r\n]+/g, " ")
            .trim()
            .slice(0, 40)
        : currentThread.category;

    const { eml, entryMessageId, payload } = buildNoteEntryEml({
      kind: "thread-state",
      targetMessageId,
      targetSubject,
      resolved: nextResolved,
      resolvedBy: author,
      color: nextColor,
      category: nextCategory,
      updatedAt
    });

    await this._importEntryEml(folder, eml, entryMessageId, payload);
    if (currentThread.threadStateMessageIds.length > 0) {
      await this._deleteEntriesPermanently(folder, currentThread.threadStateMessageIds);
    }

    const updatedThread = await this.getThread({ accountId, targetMessageId, folderName });
    if (autoTag && originalMessageId != null) {
      await this.syncMessageTag(originalMessageId, updatedThread, { tagResolved });
    }
    return updatedThread;
  }

  /**
   * Mark a sticky note discussion as resolved or reopen it (Google Docs style).
   */
  async setThreadResolved({
    accountId,
    targetMessageId,
    targetSubject = "",
    resolved,
    authorNameOverride = "",
    folderName,
    originalMessageId = null,
    autoTag = true,
    tagResolved = false
  }) {
    return this.updateThreadMeta({
      accountId,
      targetMessageId,
      targetSubject,
      resolved: Boolean(resolved),
      authorNameOverride,
      folderName,
      originalMessageId,
      autoTag,
      tagResolved
    });
  }

  /**
   * Apply or remove a specific tagSpec on a MessageHeader object if needed.
   * Returns `"tagged"`, `"cleared"`, or `"unchanged"`.
   */
  async _applyTagSpecToMessage(msg, tagSpec) {
    if (!msg || msg.id == null) return "unchanged";
    const currentTags = Array.isArray(msg.tags) ? [...msg.tags] : [];

    if (tagSpec) {
      await this._ensureStickyTagExists(tagSpec);
    }

    const nonStickyTags = currentTags.filter((t) => !isStickyTagKey(t));
    const nextTags = tagSpec ? [...nonStickyTags, tagSpec.key] : nonStickyTags;

    const changed =
      nextTags.length !== currentTags.length ||
      nextTags.some((t, idx) => t !== currentTags[idx]);

    if (!changed) return "unchanged";

    await this.api.messages.update(msg.id, { tags: nextTags });
    await this._log("INFO", "syncMessageTag:updated", {
      msgId: msg.id,
      tagKey: tagSpec?.key || null,
      tagLabel: tagSpec?.label || null
    });
    return tagSpec ? "tagged" : "cleared";
  }

  /**
   * Ensure the category/color-coded StickyNote tag exists in Thunderbird and apply/remove it on the email.
   */
  async syncMessageTag(originalMessageId, thread, { tagResolved = false } = {}) {
    if (originalMessageId == null) return;
    if (!this.api.messages?.update || !this.api.messages?.get) return;

    try {
      const msg = await this.api.messages.get(originalMessageId);
      if (!msg) return;
      const tagSpec = getTagSpecForThread(thread, { tagResolved });
      await this._applyTagSpecToMessage(msg, tagSpec);
    } catch (err) {
      // Tagging is a nice-to-have; some IMAP servers restrict custom keywords.
      await this._log("WARN", "syncMessageTag:failed", err);
    }
  }

  /**
   * Reconcile message-list tags across an entire account so emails with synced IMAP notes
   * from teammates automatically show colored StickyNote tags in Thunderbird's message list,
   * even if the IMAP server does not sync custom keywords.
   */
  async reconcileAccountTags({
    accountId,
    folderName,
    autoTag = true,
    tagResolved = false
  }) {
    if (!accountId || !this.api.messages?.update) {
      return { taggedCount: 0, clearedCount: 0, threadCount: 0 };
    }

    const { records } = await this.syncNotesFolder(accountId, folderName);

    /** @type {Map<string, Array<{ imapMessageId: number, entry: object }>>} */
    const byTarget = new Map();
    for (const rec of records) {
      const targetId = normalizeMessageId(rec.entry?.targetMessageId);
      if (!targetId) continue;
      if (!byTarget.has(targetId)) {
        byTarget.set(targetId, []);
      }
      byTarget.get(targetId).push(rec);
    }

    /** @type {Map<string, { key: string, label: string, color: string } | null>} */
    const desiredByTarget = new Map();
    let activeThreadCount = 0;

    for (const [targetId, targetRecords] of byTarget.entries()) {
      const thread = mergeEntriesToThread(targetId, targetRecords);
      if (thread.comments.length > 0) {
        activeThreadCount += 1;
      }
      const spec = autoTag ? getTagSpecForThread(thread, { tagResolved }) : null;
      desiredByTarget.set(targetId, spec);
    }

    let taggedCount = 0;
    let clearedCount = 0;
    const processedMsgIds = new Set();

    // 1. Apply desired tags to all original emails that have notes in StickyNotes
    if (autoTag && typeof this.api.messages?.query === "function") {
      for (const [targetId, tagSpec] of desiredByTarget.entries()) {
        if (!tagSpec || targetId.startsWith("fallback:")) continue;
        try {
          const matches = await queryAllMessages(this.api, {
            accountId,
            headerMessageId: targetId
          });
          for (const msg of matches) {
            if (this.isNotesFolder(msg.folder, folderName)) continue;
            processedMsgIds.add(msg.id);
            const outcome = await this._applyTagSpecToMessage(msg, tagSpec);
            if (outcome === "tagged") taggedCount += 1;
            else if (outcome === "cleared") clearedCount += 1;
          }
        } catch (err) {
          console.warn(`[IMAP StickyNote] Reconcile query failed for ${targetId}:`, err);
        }
      }
    }

    // 2. Clean up stale sticky tags on messages whose notes were deleted/resolved
    if (
      typeof this.api.messages?.query === "function" &&
      typeof this.api.messages?.tags?.list === "function"
    ) {
      try {
        const allTags = await this.api.messages.tags.list();
        const stickyKeys = (allTags || [])
          .map((t) => t.key)
          .filter((key) => isStickyTagKey(key));

        if (stickyKeys.length > 0) {
          const tagFilterMap = {};
          for (const key of stickyKeys) {
            tagFilterMap[key] = true;
          }
          const taggedMessages = await queryAllMessages(this.api, {
            accountId,
            tags: { mode: "any", tags: tagFilterMap }
          });

          for (const msg of taggedMessages) {
            if (processedMsgIds.has(msg.id)) continue;
            if (this.isNotesFolder(msg.folder, folderName)) continue;
            const targetId = normalizeMessageId(msg.headerMessageId);
            const desiredSpec = desiredByTarget.get(targetId) || null;
            const outcome = await this._applyTagSpecToMessage(msg, desiredSpec);
            if (outcome === "tagged") taggedCount += 1;
            else if (outcome === "cleared") clearedCount += 1;
          }
        }
      } catch (err) {
        console.warn("[IMAP StickyNote] Stale tag cleanup failed:", err);
      }
    }

    return { taggedCount, clearedCount, threadCount: activeThreadCount };
  }

  /**
   * Reconcile message-list tags across all configured accounts.
   */
  async reconcileAllAccountsTags({ folderName, autoTag = true, tagResolved = false }) {
    let taggedCount = 0;
    let clearedCount = 0;
    let threadCount = 0;

    try {
      const accounts = await this.api.accounts.list(false);
      for (const account of accounts || []) {
        const folder = await this.findNotesFolder(account.id, folderName);
        if (!folder && autoTag) {
          continue;
        }
        const res = await this.reconcileAccountTags({
          accountId: account.id,
          folderName,
          autoTag,
          tagResolved
        });
        taggedCount += res.taggedCount;
        clearedCount += res.clearedCount;
        threadCount += res.threadCount;
      }
    } catch (err) {
      console.warn("[IMAP StickyNote] reconcileAllAccountsTags failed:", err);
    }

    return { taggedCount, clearedCount, threadCount };
  }

  async _ensureStickyTagExists(tagSpec) {
    if (this._ensuredTagKeys.has(tagSpec.key)) return;
    if (!this.api.messages?.tags) return;
    try {
      let existing = null;
      if (typeof this.api.messages.tags.list === "function") {
        const tags = await this.api.messages.tags.list();
        existing = Array.isArray(tags) ? tags.find((t) => t.key === tagSpec.key) : null;
      }

      if (!existing && typeof this.api.messages.tags.create === "function") {
        try {
          await this.api.messages.tags.create(tagSpec.key, tagSpec.label, tagSpec.color);
          await this._log("INFO", "tags:created", tagSpec);
        } catch (createErr) {
          // Ignore if tag already existed when list() wasn't available
          if (!String(formatError(createErr)).toLowerCase().includes("already")) {
            throw createErr;
          }
        }
      } else if (
        existing &&
        (existing.tag !== tagSpec.label || existing.color !== tagSpec.color) &&
        typeof this.api.messages.tags.update === "function"
      ) {
        await this.api.messages.tags.update(tagSpec.key, {
          tag: tagSpec.label,
          color: tagSpec.color
        });
        await this._log("INFO", "tags:updated", tagSpec);
      }

      this._ensuredTagKeys.add(tagSpec.key);
    } catch (err) {
      await this._log("WARN", "tags:ensureFailed", err);
    }
  }

  /**
   * Check whether a MailFolder is a StickyNotes folder matching the configured name.
   * @param {object} folder
   * @param {string} folderName
   */
  isNotesFolder(folder, folderName) {
    if (!folder?.name || !folderName) return false;
    return folder.name.toLowerCase() === folderName.toLowerCase();
  }
}
