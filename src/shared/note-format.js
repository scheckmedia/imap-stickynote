/**
 * Pure RFC 5322 (.eml) serialization/parsing and conflict-free thread merging
 * for IMAP-synchronized StickyNote discussions.
 *
 * Each comment or thread-state change is stored as an immutable RFC 5322 email
 * inside the account's dedicated IMAP folder (default: "StickyNotes").
 * Concurrent comments from multiple users have distinct commentIds and never collide.
 */

import { normalizeNoteColor } from "./settings.js";

export const STICKY_SCHEMA_VERSION = 1;
export const STICKY_HEADER_VERSION = "X-StickyNote-Version";
export const STICKY_HEADER_TARGET = "X-StickyNote-Target-Id";
export const STICKY_HEADER_KIND = "X-StickyNote-Kind";
export const STICKY_HEADER_ITEM_ID = "X-StickyNote-Item-Id";

/**
 * Generate a collision-resistant UUID v4 string.
 * @returns {string}
 */
export function generateId() {
  if (globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * Normalize an email Message-ID by trimming whitespace and stripping outer `< >`.
 * @param {string | null | undefined} rawId
 * @returns {string}
 */
export function normalizeMessageId(rawId) {
  if (!rawId || typeof rawId !== "string") {
    return "";
  }
  let id = rawId.trim();
  while (id.startsWith("<") && id.endsWith(">") && id.length > 2) {
    id = id.slice(1, -1).trim();
  }
  return id;
}

/**
 * Derive a deterministic key for an email header even if Message-ID is missing.
 * @param {{ headerMessageId?: string, subject?: string, author?: string, date?: Date | string | number }} messageHeader
 * @returns {string}
 */
export function getTargetKeyFromMessageHeader(messageHeader) {
  const normalized = normalizeMessageId(messageHeader?.headerMessageId);
  if (normalized) {
    return normalized;
  }
  const dateVal = messageHeader?.date
    ? new Date(messageHeader.date).toISOString()
    : "unknown-date";
  const author = String(messageHeader?.author || "").trim().toLowerCase();
  const subject = String(messageHeader?.subject || "").trim().toLowerCase();
  return `fallback:${dateVal}:${simpleHash(`${author}|${subject}`)}`;
}

function simpleHash(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * Encode UTF-8 string to base64 (works in browser, WebExtension, and Node.js).
 * @param {string} str
 * @returns {string}
 */
export function utf8ToBase64(str) {
  const bytes = new TextEncoder().encode(str);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

/**
 * Decode base64 string to UTF-8 (strips whitespace/newlines first).
 * @param {string} b64
 * @returns {string}
 */
export function base64ToUtf8(b64) {
  const cleaned = String(b64).replace(/\s+/g, "");
  const binary = atob(cleaned);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder("utf-8").decode(bytes);
}

/**
 * Wrap a base64 string to RFC 2045 76-character CRLF lines.
 * @param {string} b64
 * @returns {string}
 */
function wrapBase64(b64) {
  const lines = [];
  for (let i = 0; i < b64.length; i += 76) {
    lines.push(b64.slice(i, i + 76));
  }
  return lines.join("\r\n");
}

/**
 * Encode non-ASCII header text as RFC 2047 UTF-8 Base64 encoded-word(s).
 * Strips CR/LF to prevent header injection.
 * @param {string} value
 * @returns {string}
 */
export function encodeHeaderValue(value) {
  const clean = String(value ?? "").replace(/[\r\n]+/g, " ").trim();
  if (!clean) {
    return "";
  }
  // Printable ASCII only (excluding '=?' which could confuse RFC 2047 decoders)
  if (/^[\x20-\x7e]+$/.test(clean) && !clean.includes("=?")) {
    return clean;
  }
  return `=?UTF-8?B?${utf8ToBase64(clean)}?=`;
}

/**
 * Sanitize an email address for RFC 5322 From header.
 * @param {string} email
 * @returns {string}
 */
function sanitizeEmail(email) {
  const clean = String(email ?? "")
    .replace(/[\r\n<>()[\]\\,;:\s"]/g, "")
    .trim();
  return clean.includes("@") ? clean : "stickynote@imap-stickynote.local";
}

/**
 * Build a valid RFC 5322 `.eml` string representing a single StickyNote entry
 * (either a `comment` or a `thread-state`).
 *
 * @param {object} entry
 * @param {"comment" | "thread-state"} entry.kind
 * @param {string} entry.targetMessageId
 * @param {string} [entry.targetSubject]
 * @param {string} [entry.commentId]
 * @param {{ name: string, email: string }} [entry.author]
 * @param {string} [entry.body]
 * @param {string} [entry.createdAt]
 * @param {string} [entry.updatedAt]
 * @param {boolean} [entry.resolved]
 * @param {{ name: string, email: string }} [entry.resolvedBy]
 * @param {string} [entry.color]
 * @param {string} [entry.category]
 * @returns {{ eml: string, entryMessageId: string, payload: object }}
 */
export function buildNoteEntryEml(entry) {
  const nowIso = new Date().toISOString();
  const targetId = normalizeMessageId(entry.targetMessageId);
  if (!targetId) {
    throw new Error("targetMessageId is required");
  }

  const kind = entry.kind === "thread-state" ? "thread-state" : "comment";
  const itemId = kind === "comment" ? (entry.commentId || generateId()) : "thread";
  const authorObj = {
    name: String(entry.author?.name || entry.resolvedBy?.name || "Unknown")
      .replace(/[\r\n]+/g, " ")
      .trim(),
    email: sanitizeEmail(entry.author?.email || entry.resolvedBy?.email || "")
  };

  const normalizedColor = normalizeNoteColor(entry.color);
  const normalizedCategory = String(entry.category ?? "")
    .replace(/[\r\n]+/g, " ")
    .trim()
    .slice(0, 40);

  const payload =
    kind === "comment"
      ? {
          schema: STICKY_SCHEMA_VERSION,
          kind: "comment",
          targetMessageId: targetId,
          targetSubject: String(entry.targetSubject || "").slice(0, 140),
          commentId: itemId,
          author: authorObj,
          body: String(entry.body ?? ""),
          createdAt: entry.createdAt || nowIso,
          updatedAt: entry.updatedAt || nowIso
        }
      : {
          schema: STICKY_SCHEMA_VERSION,
          kind: "thread-state",
          targetMessageId: targetId,
          targetSubject: String(entry.targetSubject || "").slice(0, 140),
          resolved: Boolean(entry.resolved),
          resolvedBy: authorObj,
          color: normalizedColor,
          category: normalizedCategory,
          updatedAt: entry.updatedAt || nowIso
        };

  const entryUuid = generateId();
  const entryMessageId = `sn-${entryUuid}@imap-stickynote.local`;
  const subjectPrefix = kind === "thread-state" ? "[StickyNote Status]" : "[StickyNote]";
  const subjectSnippet = payload.targetSubject || targetId;
  const fullSubject = `${subjectPrefix} ${subjectSnippet}`.slice(0, 180);

  const fromNameEncoded = encodeHeaderValue(authorObj.name);
  const fromHeader = fromNameEncoded
    ? `${fromNameEncoded} <${authorObj.email}>`
    : `<${authorObj.email}>`;

  const dateHeader = new Date(payload.updatedAt).toUTCString();
  const bodyBase64 = wrapBase64(utf8ToBase64(JSON.stringify(payload, null, 2)));

  const headers = [
    `From: ${fromHeader}`,
    `To: <stickynotes@imap-stickynote.local>`,
    `Date: ${dateHeader}`,
    `Subject: ${encodeHeaderValue(fullSubject)}`,
    `Message-ID: <${entryMessageId}>`,
    `MIME-Version: 1.0`,
    `${STICKY_HEADER_VERSION}: ${STICKY_SCHEMA_VERSION}`,
    `${STICKY_HEADER_TARGET}: <${targetId}>`,
    `${STICKY_HEADER_KIND}: ${kind}`,
    `${STICKY_HEADER_ITEM_ID}: ${itemId}`,
    `Content-Type: application/json; charset=UTF-8`,
    `Content-Transfer-Encoding: base64`
  ];

  const eml = `${headers.join("\r\n")}\r\n\r\n${bodyBase64}\r\n`;
  return { eml, entryMessageId, payload };
}

/**
 * Parse raw RFC 5322 `.eml` text back into a structured StickyNote entry.
 * Returns `null` if the message is not a valid StickyNote entry.
 *
 * @param {string} rawText
 * @returns {object | null}
 */
export function parseRawNoteEntry(rawText) {
  if (!rawText || typeof rawText !== "string") {
    return null;
  }

  // Split headers and body (supports both CRLF and LF)
  const sepMatch = rawText.match(/\r?\n\r?\n/);
  if (!sepMatch || sepMatch.index === undefined) {
    return null;
  }

  const rawHeaderBlock = rawText.slice(0, sepMatch.index);
  const rawBody = rawText.slice(sepMatch.index + sepMatch[0].length);

  // Unfold RFC 5322 folded headers
  const unfolded = rawHeaderBlock.replace(/\r?\n[ \t]+/g, " ");
  const headers = new Map();
  for (const line of unfolded.split(/\r?\n/)) {
    const colonIdx = line.indexOf(":");
    if (colonIdx <= 0) continue;
    const key = line.slice(0, colonIdx).trim().toLowerCase();
    const val = line.slice(colonIdx + 1).trim();
    headers.set(key, val);
  }

  if (!headers.has(STICKY_HEADER_VERSION.toLowerCase())) {
    return null;
  }

  const encoding = (headers.get("content-transfer-encoding") || "").toLowerCase();
  let jsonText = rawBody.trim();
  try {
    if (encoding === "base64") {
      jsonText = base64ToUtf8(jsonText);
    } else if (encoding === "quoted-printable") {
      jsonText = decodeQuotedPrintableUtf8(jsonText);
    }
  } catch {
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    return null;
  }

  return normalizeParsedPayload(parsed, headers);
}

/**
 * Parse a Thunderbird `messages.getFull()` MessagePart object into a StickyNote entry.
 * Useful as a fast path when Thunderbird already decoded MIME parts.
 *
 * @param {object} fullMessage
 * @returns {object | null}
 */
export function parseFullMessageNoteEntry(fullMessage) {
  if (!fullMessage || typeof fullMessage !== "object") {
    return null;
  }
  const rawHeaders = fullMessage.headers || {};
  const headers = new Map();
  for (const [key, val] of Object.entries(rawHeaders)) {
    const first = Array.isArray(val) ? val[0] : val;
    if (typeof first === "string") {
      headers.set(key.toLowerCase(), first.trim());
    }
  }

  if (!headers.has(STICKY_HEADER_VERSION.toLowerCase())) {
    return null;
  }

  const bodyText = extractBodyFromParts(fullMessage);
  if (!bodyText) {
    return null;
  }

  let parsed;
  try {
    parsed = JSON.parse(bodyText);
  } catch {
    // Some Thunderbird versions may still keep base64 if content-type is application/json
    try {
      parsed = JSON.parse(base64ToUtf8(bodyText));
    } catch {
      return null;
    }
  }

  return normalizeParsedPayload(parsed, headers);
}

function extractBodyFromParts(part) {
  if (!part || typeof part !== "object") {
    return "";
  }
  if (typeof part.body === "string" && part.body.trim()) {
    return part.body.trim();
  }
  if (Array.isArray(part.parts)) {
    for (const child of part.parts) {
      const found = extractBodyFromParts(child);
      if (found) return found;
    }
  }
  return "";
}

function normalizeParsedPayload(parsed, headers) {
  if (!parsed || typeof parsed !== "object") {
    return null;
  }
  const targetMessageId = normalizeMessageId(
    parsed.targetMessageId || headers.get(STICKY_HEADER_TARGET.toLowerCase())
  );
  if (!targetMessageId) {
    return null;
  }

  const kind =
    parsed.kind === "thread-state" ||
    headers.get(STICKY_HEADER_KIND.toLowerCase()) === "thread-state"
      ? "thread-state"
      : "comment";

  if (kind === "comment") {
    const commentId = String(
      parsed.commentId || headers.get(STICKY_HEADER_ITEM_ID.toLowerCase()) || ""
    ).trim();
    if (!commentId) {
      return null;
    }
    const createdAt = parseIsoOrFallback(parsed.createdAt);
    const updatedAt = parseIsoOrFallback(parsed.updatedAt || createdAt);
    return {
      schema: Number(parsed.schema) || STICKY_SCHEMA_VERSION,
      kind: "comment",
      targetMessageId,
      targetSubject: String(parsed.targetSubject || ""),
      commentId,
      author: {
        name: String(parsed.author?.name || "Unknown"),
        email: String(parsed.author?.email || "")
      },
      body: String(parsed.body ?? ""),
      createdAt,
      updatedAt
    };
  }

  const updatedAt = parseIsoOrFallback(parsed.updatedAt);
  return {
    schema: Number(parsed.schema) || STICKY_SCHEMA_VERSION,
    kind: "thread-state",
    targetMessageId,
    targetSubject: String(parsed.targetSubject || ""),
    resolved: Boolean(parsed.resolved),
    resolvedBy: {
      name: String(parsed.resolvedBy?.name || "Unknown"),
      email: String(parsed.resolvedBy?.email || "")
    },
    color: normalizeNoteColor(parsed.color),
    category: String(parsed.category ?? "")
      .replace(/[\r\n]+/g, " ")
      .trim()
      .slice(0, 40),
    updatedAt
  };
}

function parseIsoOrFallback(value) {
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) {
    return new Date(value).toISOString();
  }
  return new Date(0).toISOString();
}

function decodeQuotedPrintableUtf8(str) {
  const unfolded = str.replace(/=\r?\n/g, "");
  const bytes = [];
  for (let i = 0; i < unfolded.length; i += 1) {
    if (unfolded[i] === "=" && /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))) {
      bytes.push(parseInt(unfolded.slice(i + 1, i + 3), 16));
      i += 2;
    } else {
      bytes.push(unfolded.charCodeAt(i) & 0xff);
    }
  }
  return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
}

/**
 * Merge a list of raw stored entry records (each with `{ imapMessageId, entry }`)
 * belonging to the same `targetMessageId` into a clean, deduplicated discussion thread.
 *
 * Conflict resolution:
 * - Comments with different `commentId`s coexist cleanly, sorted chronologically by `createdAt`.
 * - If multiple revisions of the same `commentId` exist (e.g. concurrent edit or delayed delete),
 *   the one with the newest `updatedAt` wins, and all associated `imapMessageIds` are tracked
 *   so edits/deletes clean up stale revisions automatically.
 * - Thread resolved status comes from the `thread-state` entry with the newest `updatedAt`.
 *
 * @param {string} targetMessageId
 * @param {Array<{ imapMessageId: number, entry: object }>} records
 */
export function mergeEntriesToThread(targetMessageId, records) {
  const normalizedTarget = normalizeMessageId(targetMessageId);
  /** @type {Map<string, { latest: object, imapMessageIds: number[] }>} */
  const commentsById = new Map();
  let latestThreadState = null;
  const threadStateMessageIds = [];

  for (const record of records || []) {
    const { imapMessageId, entry } = record || {};
    if (!entry || normalizeMessageId(entry.targetMessageId) !== normalizedTarget) {
      continue;
    }

    if (entry.kind === "comment") {
      const existing = commentsById.get(entry.commentId);
      if (!existing) {
        commentsById.set(entry.commentId, {
          latest: entry,
          imapMessageIds: [imapMessageId]
        });
      } else {
        existing.imapMessageIds.push(imapMessageId);
        if (compareTimestamps(entry.updatedAt, existing.latest.updatedAt) >= 0) {
          existing.latest = entry;
        }
      }
    } else if (entry.kind === "thread-state") {
      threadStateMessageIds.push(imapMessageId);
      if (
        !latestThreadState ||
        compareTimestamps(entry.updatedAt, latestThreadState.updatedAt) >= 0
      ) {
        latestThreadState = entry;
      }
    }
  }

  const comments = Array.from(commentsById.values())
    .map(({ latest, imapMessageIds }) => ({
      commentId: latest.commentId,
      author: latest.author,
      body: latest.body,
      createdAt: latest.createdAt,
      updatedAt: latest.updatedAt,
      edited: compareTimestamps(latest.updatedAt, latest.createdAt) > 0,
      imapMessageIds
    }))
    .sort((a, b) => {
      const cmp = compareTimestamps(a.createdAt, b.createdAt);
      if (cmp !== 0) return cmp;
      return a.commentId.localeCompare(b.commentId);
    });

  return {
    targetMessageId: normalizedTarget,
    comments,
    resolved: Boolean(latestThreadState?.resolved),
    resolvedBy: latestThreadState?.resolved ? latestThreadState.resolvedBy : null,
    resolvedAt: latestThreadState?.resolved ? latestThreadState.updatedAt : null,
    color: normalizeNoteColor(latestThreadState?.color),
    category: latestThreadState?.category || "",
    metaUpdatedAt: latestThreadState?.updatedAt || null,
    threadStateMessageIds
  };
}

function compareTimestamps(a, b) {
  const ta = Date.parse(a) || 0;
  const tb = Date.parse(b) || 0;
  return ta - tb;
}

/**
 * Build compact single-line summary bullets for the latest comments of a thread
 * (used in the toolbar button hover tooltip and summary previews).
 *
 * @param {object | null | undefined} thread
 * @param {{ maxComments?: number, maxBodyLength?: number }} [options]
 * @returns {{ lines: string[], omittedCount: number }}
 */
export function buildCommentSummary(
  thread,
  { maxComments = 3, maxBodyLength = 68 } = {}
) {
  const comments = Array.isArray(thread?.comments) ? thread.comments : [];
  if (comments.length === 0) {
    return { lines: [], omittedCount: 0 };
  }

  const limit = Math.max(1, maxComments);
  const omittedCount = Math.max(0, comments.length - limit);
  const recent = comments.slice(-limit);

  const lines = recent.map((c) => {
    const author = String(c?.author?.name || "Unknown").trim();
    const compactBody = String(c?.body || "")
      .replace(/\s+/g, " ")
      .trim();
    const clipped =
      compactBody.length > maxBodyLength
        ? `${compactBody.slice(0, Math.max(1, maxBodyLength - 1)).trimEnd()}…`
        : compactBody;
    return `• ${author}: ${clipped}`;
  });

  return { lines, omittedCount };
}
