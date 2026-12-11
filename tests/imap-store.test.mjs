import test from "node:test";
import assert from "node:assert/strict";
import {
  ImapNoteStore,
  STICKY_TAG_KEY,
  STICKY_TAG_RESOLVED_KEY,
  getTagSpecForThread
} from "../src/background/imap-store.js";

/**
 * Create a realistic in-memory IMAP server shared between two Thunderbird clients
 * (User A and User B), each with their own local extension storage & cache.
 */
function createSharedImapEnvironment({ forbidRootFolderCreate = false } = {}) {
  let nextMsgId = 100;
  let nextFolderId = 1;

  const inboxFolder = {
    id: "acc1://INBOX",
    accountId: "acc1",
    name: "INBOX",
    type: "inbox",
    path: "/INBOX",
    subFolders: []
  };

  const rootFolder = {
    id: "acc1://",
    accountId: "acc1",
    name: "",
    path: "/",
    subFolders: [inboxFolder]
  };

  /** @type {Map<string, object>} */
  const foldersById = new Map([
    [rootFolder.id, rootFolder],
    [inboxFolder.id, inboxFolder]
  ]);

  /** @type {Map<number, { id: number, folderId: string, rawText: string, headerMessageId: string, tags: string[], read: boolean }>} */
  const messagesById = new Map();

  // Seed one original email in INBOX
  const originalEmailId = 1;
  messagesById.set(originalEmailId, {
    id: originalEmailId,
    folderId: inboxFolder.id,
    headerMessageId: "invoice-2026@partner.de",
    rawText: "Subject: Rechnung 2026\r\n\r\nHallo",
    tags: [],
    read: true
  });

  function createClientApi({ identityName, identityEmail, isolateLocalTags = false }) {
    const localStorageBacking = {};
    const tags = [];
    const localMessageTags = new Map();
    let getRawCalls = 0;

    function getTagsForMsg(m) {
      if (!isolateLocalTags) return [...m.tags];
      return [...(localMessageTags.get(m.id) || [])];
    }

    function setTagsForMsg(m, nextTags) {
      if (!isolateLocalTags) {
        m.tags = [...nextTags];
      } else {
        localMessageTags.set(m.id, [...nextTags]);
      }
    }

    const account = {
      id: "acc1",
      name: "Shared Team Mailbox",
      type: "imap",
      identities: [{ name: identityName, email: identityEmail }],
      rootFolder
    };

    return {
      getRawCallCount: () => getRawCalls,
      getCreatedTags: () => [...tags],
      getLocalTagsForMessage: (msgId) => {
        const m = messagesById.get(msgId);
        return m ? getTagsForMsg(m) : [];
      },
      api: {
        storage: {
          local: {
            async get(key) {
              return { [key]: localStorageBacking[key] };
            },
            async set(obj) {
              Object.assign(localStorageBacking, structuredClone(obj));
            }
          }
        },
        accounts: {
          async list() {
            return [account];
          },
          async get(id) {
            return id === account.id ? account : null;
          }
        },
        folders: {
          async create(parent, childName) {
            const parentId = typeof parent === "string" ? parent : parent.id;
            if (forbidRootFolderCreate && parentId === rootFolder.id) {
              throw new Error("IMAP server requires folders under INBOX");
            }
            const parentFolder = foldersById.get(parentId);
            if (!parentFolder) throw new Error(`Unknown parent folder ${parentId}`);
            const folder = {
              id: `acc1://folder-${nextFolderId++}/${childName}`,
              accountId: "acc1",
              name: childName,
              path: `${parentFolder.path}/${childName}`,
              subFolders: []
            };
            parentFolder.subFolders.push(folder);
            foldersById.set(folder.id, folder);
            return folder;
          }
        },
        messages: {
          async list(folderId) {
            const msgs = Array.from(messagesById.values())
              .filter((m) => m.folderId === folderId)
              .map((m) => ({
                id: m.id,
                folder: foldersById.get(m.folderId),
                headerMessageId: m.headerMessageId,
                tags: getTagsForMsg(m),
                read: m.read
              }));
            return { id: null, messages: msgs };
          },
          async query(queryInfo = {}) {
            const matches = Array.from(messagesById.values())
              .filter((m) => {
                const folder = foldersById.get(m.folderId);
                if (queryInfo.accountId && folder?.accountId !== queryInfo.accountId) {
                  return false;
                }
                if (queryInfo.headerMessageId && m.headerMessageId !== queryInfo.headerMessageId) {
                  return false;
                }
                if (queryInfo.tags?.mode === "any" && queryInfo.tags.tags) {
                  const wanted = Object.keys(queryInfo.tags.tags).filter(
                    (k) => queryInfo.tags.tags[k]
                  );
                  const msgTags = getTagsForMsg(m);
                  if (!wanted.some((k) => msgTags.includes(k))) {
                    return false;
                  }
                }
                return true;
              })
              .map((m) => ({
                id: m.id,
                folder: foldersById.get(m.folderId),
                headerMessageId: m.headerMessageId,
                tags: getTagsForMsg(m),
                read: m.read
              }));
            return { id: null, messages: matches };
          },
          async get(msgId) {
            const m = messagesById.get(msgId);
            return m
              ? {
                  id: m.id,
                  folder: foldersById.get(m.folderId),
                  headerMessageId: m.headerMessageId,
                  tags: getTagsForMsg(m),
                  read: m.read
                }
              : null;
          },
          async getRaw(msgId) {
            getRawCalls += 1;
            const m = messagesById.get(msgId);
            if (!m) throw new Error("Not found");
            return new File([m.rawText], `${msgId}.eml`, { type: "message/rfc822" });
          },
          async import(fileObj, destinationFolderId, properties = {}) {
            const rawText = await fileObj.text();
            const midMatch = rawText.match(/^Message-ID:\s*<([^>]+)>/im);
            const headerMessageId = midMatch ? midMatch[1] : `gen-${nextMsgId}`;

            // Enforce Thunderbird's real duplicate Message-ID rejection per folder
            for (const existing of messagesById.values()) {
              if (
                existing.folderId === destinationFolderId &&
                existing.headerMessageId === headerMessageId
              ) {
                throw new Error("Duplicate Message-ID in destination folder");
              }
            }

            const id = nextMsgId++;
            const rec = {
              id,
              folderId: destinationFolderId,
              rawText,
              headerMessageId,
              tags: [],
              read: Boolean(properties.read)
            };
            messagesById.set(id, rec);
            return { id, headerMessageId, read: rec.read };
          },
          async delete(ids, options) {
            assert.equal(options?.deletePermanently, true);
            for (const id of ids) {
              messagesById.delete(id);
            }
          },
          async update(msgId, props) {
            const m = messagesById.get(msgId);
            if (m && Array.isArray(props.tags)) {
              setTagsForMsg(m, props.tags);
            }
          },
          tags: {
            async list() {
              return [...tags];
            },
            async create(key, tag, color) {
              tags.push({ key, tag, color });
            }
          }
        }
      }
    };
  }

  return {
    originalEmailId,
    targetMessageId: "invoice-2026@partner.de",
    messagesById,
    inboxFolder,
    createClientApi
  };
}

test("Multi-user IMAP sync: User A and User B collaborate on a sticky note discussion", async () => {
  const env = createSharedImapEnvironment();
  const clientA = env.createClientApi({ identityName: "Tobi", identityEmail: "tobi@firma.de" });
  const clientB = env.createClientApi({ identityName: "Anna", identityEmail: "anna@firma.de" });

  const storeA = new ImapNoteStore(clientA.api);
  const storeB = new ImapNoteStore(clientB.api);

  // 1. User A adds the first comment -> lazily creates StickyNotes folder & tags email
  const threadA1 = await storeA.addComment({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    body: "Bitte Betrag mit Bestellung #4711 abgleichen.",
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });

  assert.equal(threadA1.comments.length, 1);
  assert.equal(threadA1.comments[0].author.name, "Tobi");
  assert.equal(threadA1.resolved, false);
  assert.ok(env.messagesById.get(env.originalEmailId).tags.includes(STICKY_TAG_KEY));

  // 2. User B opens the same email and immediately sees Tobi's comment via IMAP
  const threadB1 = await storeB.getThread({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    folderName: "StickyNotes"
  });
  assert.equal(threadB1.comments.length, 1);
  assert.equal(threadB1.comments[0].body, "Bitte Betrag mit Bestellung #4711 abgleichen.");
  assert.equal(clientB.getRawCallCount(), 1);

  // Reading again uses incremental cache -> 0 additional getRaw calls!
  await storeB.getThread({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    folderName: "StickyNotes"
  });
  assert.equal(clientB.getRawCallCount(), 1);

  // 3. User B replies to the discussion
  const threadB2 = await storeB.addComment({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    body: "Stimmt genau, habe es freigegeben.",
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });
  assert.equal(threadB2.comments.length, 2);
  assert.equal(threadB2.comments[1].author.name, "Anna");

  // 4. User A edits their comment and marks discussion resolved -> tag removed
  const commentAId = threadA1.comments[0].commentId;
  const threadA2 = await storeA.editComment({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    commentId: commentAId,
    body: "Bitte Betrag mit Bestellung #4711 abgleichen (erledigt!).",
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });
  assert.equal(threadA2.comments.length, 2);
  assert.equal(threadA2.comments[0].edited, true);
  assert.match(threadA2.comments[0].body, /erledigt!/);

  const threadResolved = await storeA.setThreadResolved({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    resolved: true,
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });
  assert.equal(threadResolved.resolved, true);
  assert.equal(threadResolved.resolvedBy.name, "Tobi");
  assert.ok(!env.messagesById.get(env.originalEmailId).tags.includes(STICKY_TAG_KEY));

  // 5. User B posts a new comment on the resolved thread -> auto-reopens & re-tags email!
  const threadReopened = await storeB.addComment({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    body: "Noch eine Rückfrage zur MwSt.",
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });
  assert.equal(threadReopened.resolved, false);
  assert.equal(threadReopened.comments.length, 3);
  assert.ok(env.messagesById.get(env.originalEmailId).tags.includes(STICKY_TAG_KEY));

  // 6. Deleting all comments cleans up thread-state entries and removes tag
  for (const c of threadReopened.comments) {
    await storeA.deleteComment({
      accountId: "acc1",
      targetMessageId: env.targetMessageId,
      commentId: c.commentId,
      folderName: "StickyNotes",
      originalMessageId: env.originalEmailId,
      autoTag: true
    });
  }
  const finalThread = await storeB.getThread({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    folderName: "StickyNotes"
  });
  assert.equal(finalThread.comments.length, 0);
  assert.equal(finalThread.threadStateMessageIds.length, 0);
  assert.ok(!env.messagesById.get(env.originalEmailId).tags.includes(STICKY_TAG_KEY));
});

test("INBOX-namespace fallback: creates StickyNotes under INBOX when IMAP server forbids root folders", async () => {
  const env = createSharedImapEnvironment({ forbidRootFolderCreate: true });
  const client = env.createClientApi({ identityName: "Tobi", identityEmail: "tobi@firma.de" });
  const store = new ImapNoteStore(client.api);

  const thread = await store.addComment({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    body: "Fallback-Test unter INBOX",
    folderName: "StickyNotes"
  });

  assert.equal(thread.comments.length, 1);
  assert.equal(env.inboxFolder.subFolders.length, 1);
  assert.equal(env.inboxFolder.subFolders[0].name, "StickyNotes");
});

test("Multi-user IMAP sync: colors, categories, and color-coded message list tags stay in sync", async () => {
  const env = createSharedImapEnvironment();
  const clientA = env.createClientApi({ identityName: "Tobi", identityEmail: "tobi@firma.de" });
  const clientB = env.createClientApi({ identityName: "Anna", identityEmail: "anna@firma.de" });

  const storeA = new ImapNoteStore(clientA.api);
  const storeB = new ImapNoteStore(clientB.api);

  // User A creates an urgent red note
  const t1 = await storeA.addComment({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    body: "Fällig heute!",
    color: "red",
    category: "Dringend",
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });

  assert.equal(t1.color, "red");
  assert.equal(t1.category, "Dringend");
  const expectedRedSpec = getTagSpecForThread(t1);
  assert.equal(expectedRedSpec.label, "📌 Dringend");
  assert.deepEqual(env.messagesById.get(env.originalEmailId).tags, [expectedRedSpec.key]);

  // User B sees red + "Dringend" via IMAP
  const tB1 = await storeB.getThread({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    folderName: "StickyNotes"
  });
  assert.equal(tB1.color, "red");
  assert.equal(tB1.category, "Dringend");

  // User B updates category & color to blue ("Rückfrage") -> swaps message list tag cleanly
  const tB2 = await storeB.updateThreadMeta({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    color: "blue",
    category: "Rückfrage",
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });
  assert.equal(tB2.color, "blue");
  assert.equal(tB2.category, "Rückfrage");
  const expectedBlueSpec = getTagSpecForThread(tB2);
  assert.equal(expectedBlueSpec.label, "📌 Rückfrage");
  assert.deepEqual(env.messagesById.get(env.originalEmailId).tags, [expectedBlueSpec.key]);

  // User A marks discussion resolved -> preserves color & category while clearing active tag
  const tA2 = await storeA.setThreadResolved({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    resolved: true,
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });
  assert.equal(tA2.resolved, true);
  assert.equal(tA2.color, "blue");
  assert.equal(tA2.category, "Rückfrage");
  assert.deepEqual(env.messagesById.get(env.originalEmailId).tags, []);

  // Reopening restores the blue category tag
  const tA3 = await storeA.setThreadResolved({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    resolved: false,
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });
  assert.equal(tA3.resolved, false);
  assert.equal(tA3.color, "blue");
  assert.equal(tA3.category, "Rückfrage");
  assert.deepEqual(env.messagesById.get(env.originalEmailId).tags, [expectedBlueSpec.key]);
});

test("reconcileAccountTags marks emails in User B's message list even without IMAP keyword sync", async () => {
  const env = createSharedImapEnvironment();
  // isolateLocalTags simulates an IMAP server that does NOT sync custom IMAP keywords between clients
  const clientA = env.createClientApi({
    identityName: "Tobi",
    identityEmail: "tobi@firma.de",
    isolateLocalTags: true
  });
  const clientB = env.createClientApi({
    identityName: "Anna",
    identityEmail: "anna@firma.de",
    isolateLocalTags: true
  });

  const storeA = new ImapNoteStore(clientA.api);
  const storeB = new ImapNoteStore(clientB.api);

  // User A adds a red "Dringend" sticky note
  const tA = await storeA.addComment({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    body: "Bitte sofort prüfen!",
    color: "red",
    category: "Dringend",
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });

  // Before reconciliation, User B has NO tag on the original email
  assert.deepEqual(clientB.getLocalTagsForMessage(env.originalEmailId), []);

  // User B runs account tag reconciliation -> email gets "📌 Dringend" tag automatically!
  const rec1 = await storeB.reconcileAccountTags({
    accountId: "acc1",
    folderName: "StickyNotes",
    autoTag: true,
    tagResolved: true
  });
  assert.equal(rec1.taggedCount, 1);
  assert.equal(rec1.clearedCount, 0);
  const urgentSpec = getTagSpecForThread(tA);
  assert.deepEqual(clientB.getLocalTagsForMessage(env.originalEmailId), [urgentSpec.key]);
  assert.ok(clientB.getCreatedTags().some((t) => t.tag === "📌 Dringend" && t.color === "#ef4444"));

  // User A resolves the thread -> User B reconciles with tagResolved=true -> green resolved tag!
  await storeA.setThreadResolved({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    resolved: true,
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });
  const rec2 = await storeB.reconcileAccountTags({
    accountId: "acc1",
    folderName: "StickyNotes",
    autoTag: true,
    tagResolved: true
  });
  assert.equal(rec2.taggedCount, 1);
  assert.deepEqual(clientB.getLocalTagsForMessage(env.originalEmailId), [STICKY_TAG_RESOLVED_KEY]);

  // User A deletes the note -> User B reconciles -> stale tag is cleaned up automatically!
  await storeA.deleteComment({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    commentId: tA.comments[0].commentId,
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });
  const rec3 = await storeB.reconcileAccountTags({
    accountId: "acc1",
    folderName: "StickyNotes",
    autoTag: true,
    tagResolved: true
  });
  assert.equal(rec3.clearedCount, 1);
  assert.deepEqual(clientB.getLocalTagsForMessage(env.originalEmailId), []);
});

test("INBOX-namespace auto-detection: skips hanging root create when Sent lives under INBOX", async () => {
  const env = createSharedImapEnvironment({ forbidRootFolderCreate: true });
  // Simulate an IMAP server using INBOX. namespace (Sent is inside INBOX)
  env.inboxFolder.subFolders.push({
    id: "acc1://INBOX/Sent",
    accountId: "acc1",
    name: "Sent",
    type: "sent",
    path: "/INBOX/Sent",
    subFolders: []
  });

  const client = env.createClientApi({ identityName: "Tobi", identityEmail: "tobi@firma.de" });
  const createTargets = [];
  const origCreate = client.api.folders.create;
  client.api.folders.create = async (parent, name) => {
    createTargets.push(typeof parent === "string" ? parent : parent.id);
    return origCreate(parent, name);
  };

  const store = new ImapNoteStore(client.api);
  const thread = await store.addComment({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    body: "Sofort unter INBOX angelegt",
    folderName: "StickyNotes"
  });

  assert.equal(thread.comments.length, 1);
  // Went straight to INBOX without touching rootFolder!
  assert.deepEqual(createTargets, ["acc1://INBOX"]);
});

test("deleteThread permanently deletes all comments, thread-state entries, and message tag", async () => {
  const env = createSharedImapEnvironment();
  const clientA = env.createClientApi({ identityName: "Tobi", identityEmail: "tobi@firma.de" });
  const clientB = env.createClientApi({ identityName: "Anna", identityEmail: "anna@firma.de" });
  const storeA = new ImapNoteStore(clientA.api);
  const storeB = new ImapNoteStore(clientB.api);

  await storeA.addComment({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    body: "Erster Kommentar",
    color: "orange",
    category: "Wichtig",
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });
  await storeB.addComment({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    targetSubject: "Rechnung 2026",
    body: "Zweiter Kommentar",
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });

  const before = await storeA.getThread({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    folderName: "StickyNotes"
  });
  assert.equal(before.comments.length, 2);
  assert.equal(env.messagesById.get(env.originalEmailId).tags.length, 1);

  const after = await storeA.deleteThread({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    folderName: "StickyNotes",
    originalMessageId: env.originalEmailId,
    autoTag: true
  });
  assert.equal(after.comments.length, 0);
  assert.equal(after.threadStateMessageIds.length, 0);
  assert.deepEqual(env.messagesById.get(env.originalEmailId).tags, []);

  // User B also sees the note completely gone
  const bAfter = await storeB.getThread({
    accountId: "acc1",
    targetMessageId: env.targetMessageId,
    folderName: "StickyNotes"
  });
  assert.equal(bAfter.comments.length, 0);
});
