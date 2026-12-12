import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCommentSummary,
  buildNoteEntryEml,
  getTargetKeyFromMessageHeader,
  mergeEntriesToThread,
  normalizeMessageId,
  parseFullMessageNoteEntry,
  parseRawNoteEntry
} from "../src/shared/note-format.js";

test("normalizeMessageId strips surrounding angle brackets and whitespace", () => {
  assert.equal(normalizeMessageId("  <abc123@example.com>  "), "abc123@example.com");
  assert.equal(normalizeMessageId("<<nested@example.com>>"), "nested@example.com");
  assert.equal(normalizeMessageId("plain@example.com"), "plain@example.com");
  assert.equal(normalizeMessageId(""), "");
  assert.equal(normalizeMessageId(null), "");
});

test("getTargetKeyFromMessageHeader prefers headerMessageId and falls back deterministically", () => {
  assert.equal(
    getTargetKeyFromMessageHeader({ headerMessageId: "<msg-1@firma.de>" }),
    "msg-1@firma.de"
  );

  const fallbackA = getTargetKeyFromMessageHeader({
    headerMessageId: "",
    date: "2026-12-11T08:00:00.000Z",
    author: "Max <max@firma.de>",
    subject: "Rechnung 42"
  });
  const fallbackB = getTargetKeyFromMessageHeader({
    headerMessageId: "",
    date: "2026-12-11T08:00:00.000Z",
    author: "max <max@firma.de>",
    subject: "rechnung 42"
  });
  assert.ok(fallbackA.startsWith("fallback:2026-12-11T08:00:00.000Z:"));
  assert.equal(fallbackA, fallbackB);
});

test("buildNoteEntryEml + parseRawNoteEntry round-trips UTF-8, emojis, umlauts, and multiline text", () => {
  const body =
    "Bitte bis Freitag prüfen! 🚀\n\nÄnderungen:\n- Größe anpassen\n- Rückruf bei Herr Weiß";
  const built = buildNoteEntryEml({
    kind: "comment",
    targetMessageId: "<angebot-99@kunde.de>",
    targetSubject: "Angebot für Straße & Größe",
    commentId: "c-100",
    author: { name: "Jürgen Weiß", email: "juergen@firma.de" },
    body,
    createdAt: "2026-12-11T07:00:00.000Z",
    updatedAt: "2026-12-11T07:05:00.000Z"
  });

  assert.match(built.eml, /^From: =\?UTF-8\?B\?.*<juergen@firma\.de>\r\n/m);
  assert.match(built.eml, /^X-StickyNote-Version: 1\r\n/m);
  assert.match(built.eml, /^X-StickyNote-Target-Id: <angebot-99@kunde\.de>\r\n/m);
  assert.match(built.eml, /^Content-Transfer-Encoding: base64\r\n/m);

  const parsed = parseRawNoteEntry(built.eml);
  assert.ok(parsed);
  assert.equal(parsed.kind, "comment");
  assert.equal(parsed.targetMessageId, "angebot-99@kunde.de");
  assert.equal(parsed.commentId, "c-100");
  assert.equal(parsed.author.name, "Jürgen Weiß");
  assert.equal(parsed.author.email, "juergen@firma.de");
  assert.equal(parsed.body, body);
  assert.equal(parsed.createdAt, "2026-12-11T07:00:00.000Z");
  assert.equal(parsed.updatedAt, "2026-12-11T07:05:00.000Z");
});

test("parseRawNoteEntry ignores non-StickyNote emails", () => {
  const normalEmail =
    "From: alice@example.com\r\nTo: bob@example.com\r\nSubject: Hi\r\n\r\nHello world!";
  assert.equal(parseRawNoteEntry(normalEmail), null);
});

test("parseFullMessageNoteEntry parses Thunderbird getFull structure", () => {
  const built = buildNoteEntryEml({
    kind: "thread-state",
    targetMessageId: "msg-55@firma.de",
    resolved: true,
    resolvedBy: { name: "Anna", email: "anna@firma.de" },
    updatedAt: "2026-12-11T09:00:00.000Z"
  });

  const fullMsg = {
    headers: {
      "x-stickynote-version": ["1"],
      "x-stickynote-target-id": ["<msg-55@firma.de>"],
      "x-stickynote-kind": ["thread-state"]
    },
    parts: [
      {
        contentType: "application/json",
        body: JSON.stringify(built.payload)
      }
    ]
  };

  const parsed = parseFullMessageNoteEntry(fullMsg);
  assert.ok(parsed);
  assert.equal(parsed.kind, "thread-state");
  assert.equal(parsed.resolved, true);
  assert.equal(parsed.resolvedBy.name, "Anna");
});

test("mergeEntriesToThread combines concurrent comments, resolves duplicate edits by latest updatedAt, and tracks thread state", () => {
  const target = "thread-1@firma.de";
  const records = [
    // User B comments later
    {
      imapMessageId: 20,
      entry: {
        kind: "comment",
        targetMessageId: target,
        commentId: "c-2",
        author: { name: "Anna", email: "anna@firma.de" },
        body: "Ich übernehme den Rückruf.",
        createdAt: "2026-12-11T08:10:00.000Z",
        updatedAt: "2026-12-11T08:10:00.000Z"
      }
    },
    // User A's older revision (stale copy still on IMAP)
    {
      imapMessageId: 10,
      entry: {
        kind: "comment",
        targetMessageId: target,
        commentId: "c-1",
        author: { name: "Tobi", email: "tobi@firma.de" },
        body: "Alte Version",
        createdAt: "2026-12-11T08:00:00.000Z",
        updatedAt: "2026-12-11T08:00:00.000Z"
      }
    },
    // User A's edited revision (newer updatedAt)
    {
      imapMessageId: 11,
      entry: {
        kind: "comment",
        targetMessageId: target,
        commentId: "c-1",
        author: { name: "Tobi", email: "tobi@firma.de" },
        body: "Aktualisierte Version",
        createdAt: "2026-12-11T08:00:00.000Z",
        updatedAt: "2026-12-11T08:05:00.000Z"
      }
    },
    // Different email's comment (must be ignored)
    {
      imapMessageId: 30,
      entry: {
        kind: "comment",
        targetMessageId: "other-mail@firma.de",
        commentId: "c-other",
        author: { name: "Bob", email: "bob@firma.de" },
        body: "Andere Mail",
        createdAt: "2026-12-11T08:01:00.000Z",
        updatedAt: "2026-12-11T08:01:00.000Z"
      }
    },
    // Older thread-state (resolved)
    {
      imapMessageId: 40,
      entry: {
        kind: "thread-state",
        targetMessageId: target,
        resolved: true,
        resolvedBy: { name: "Anna", email: "anna@firma.de" },
        updatedAt: "2026-12-11T08:15:00.000Z"
      }
    },
    // Newer thread-state (reopened)
    {
      imapMessageId: 41,
      entry: {
        kind: "thread-state",
        targetMessageId: target,
        resolved: false,
        resolvedBy: { name: "Tobi", email: "tobi@firma.de" },
        updatedAt: "2026-12-11T08:20:00.000Z"
      }
    }
  ];

  const thread = mergeEntriesToThread(target, records);
  assert.equal(thread.comments.length, 2);
  assert.equal(thread.comments[0].commentId, "c-1");
  assert.equal(thread.comments[0].body, "Aktualisierte Version");
  assert.equal(thread.comments[0].edited, true);
  assert.deepEqual(thread.comments[0].imapMessageIds, [10, 11]);

  assert.equal(thread.comments[1].commentId, "c-2");
  assert.equal(thread.comments[1].edited, false);

  assert.equal(thread.resolved, false);
  assert.deepEqual(thread.threadStateMessageIds, [40, 41]);
  assert.equal(thread.color, "yellow");
  assert.equal(thread.category, "");
});

test("thread-state EML round-trips color and category metadata cleanly", () => {
  const built = buildNoteEntryEml({
    kind: "thread-state",
    targetMessageId: "<prio-1@firma.de>",
    targetSubject: "Server-Ausfall",
    resolved: false,
    resolvedBy: { name: "Tobi", email: "tobi@firma.de" },
    color: "red",
    category: "Dringend",
    updatedAt: "2026-12-11T09:15:00.000Z"
  });

  const parsed = parseRawNoteEntry(built.eml);
  assert.ok(parsed);
  assert.equal(parsed.kind, "thread-state");
  assert.equal(parsed.color, "red");
  assert.equal(parsed.category, "Dringend");
  assert.equal(parsed.resolved, false);

  const thread = mergeEntriesToThread("prio-1@firma.de", [
    { imapMessageId: 99, entry: parsed }
  ]);
  assert.equal(thread.color, "red");
  assert.equal(thread.category, "Dringend");
  assert.equal(thread.metaUpdatedAt, "2026-12-11T09:15:00.000Z");
});

test("buildCommentSummary formats latest comments, clips long bodies, and counts omitted older comments", () => {
  const thread = {
    comments: [
      { author: { name: "Alice" }, body: "First old comment" },
      { author: { name: "Bob" }, body: "Second comment\nwith   extra\nwhitespace" },
      { author: { name: "Cara" }, body: "A".repeat(80) },
      { author: { name: "Dan" }, body: "Latest reply" }
    ]
  };

  const summary = buildCommentSummary(thread, { maxComments: 3, maxBodyLength: 30 });
  assert.equal(summary.omittedCount, 1);
  assert.equal(summary.lines.length, 3);
  assert.equal(summary.lines[0], "• Bob: Second comment with extra whi…");
  assert.equal(summary.lines[1], `• Cara: ${"A".repeat(29)}…`);
  assert.equal(summary.lines[2], "• Dan: Latest reply");

  assert.deepEqual(buildCommentSummary({ comments: [] }), { lines: [], omittedCount: 0 });
});
