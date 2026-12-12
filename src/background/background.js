/**
 * Thunderbird Manifest V3 Event Page for IMAP StickyNote.
 *
 * Responsibilities:
 * - Register the inline message-display content script (via scripting.messageDisplay).
 * - Track displayed emails, update messageDisplayAction badges, and broadcast live updates.
 * - Route RPC messages from inline scripts and the toolbar popup to ImapNoteStore.
 * - Listen for incoming/deleted IMAP messages in StickyNotes folders and periodic alarms.
 */

import {
  DISMISSED_SYNC_HINT_KEY,
  NOTE_COLOR_META,
  SETTINGS_STORAGE_KEY,
  loadSettings,
  saveSettings
} from "../shared/settings.js";
import {
  buildCommentSummary,
  getTargetKeyFromMessageHeader
} from "../shared/note-format.js";
import { t } from "../shared/i18n.js";
import {
  appendDebugLog,
  clearDebugLogs,
  formatError,
  getDebugLogs
} from "../shared/debug-log.js";
import { ImapNoteStore } from "./imap-store.js";

const INLINE_SCRIPT_ID = "imap-stickynote-inline-v1";
const SYNC_ALARM_NAME = "imap-stickynote-periodic-sync";

const store = new ImapNoteStore(browser);

/**
 * Safely retrieve the currently displayed MessageHeader for a tab (MV3 compatible).
 * @param {number} [tabId]
 */
async function getDisplayedMessage(tabId) {
  try {
    if (typeof browser.messageDisplay?.getDisplayedMessages === "function") {
      const result =
        tabId != null
          ? await browser.messageDisplay.getDisplayedMessages(tabId)
          : await browser.messageDisplay.getDisplayedMessages();
      if (Array.isArray(result?.messages)) {
        return result.messages[0] || null;
      }
      if (Array.isArray(result)) {
        return result[0] || null;
      }
    }
    if (typeof browser.messageDisplay?.getDisplayedMessage === "function") {
      return tabId != null
        ? await browser.messageDisplay.getDisplayedMessage(tabId)
        : await browser.messageDisplay.getDisplayedMessage();
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Find the currently active Thunderbird tab.
 */
async function getActiveTab() {
  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  return tabs[0] || null;
}

/**
 * Extract the accountId for a MessageHeader.
 * @param {object} msgHeader
 */
function getAccountIdFromMessage(msgHeader) {
  return msgHeader?.folder?.accountId || null;
}

let registerScriptsPromise = null;

/**
 * Register the inline sticky-note content script for displayed emails.
 * Deduplicates concurrent calls from onInstalled/onStartup + top-level wakeup.
 */
async function ensureMessageDisplayScriptsRegistered() {
  if (!browser.scripting?.messageDisplay?.registerScripts) {
    console.warn("[IMAP StickyNote] scripting.messageDisplay API is unavailable.");
    return;
  }

  if (registerScriptsPromise) {
    return registerScriptsPromise;
  }

  registerScriptsPromise = (async () => {
    try {
      const existing = await browser.scripting.messageDisplay.getRegisteredScripts({
        ids: [INLINE_SCRIPT_ID]
      });
      if (Array.isArray(existing) && existing.length > 0) {
        return;
      }
      await browser.scripting.messageDisplay.registerScripts([
        {
          id: INLINE_SCRIPT_ID,
          js: [
            "src/shared/sticky-ui-core.js",
            "src/content/message-display.js"
          ]
        }
      ]);
    } catch (err) {
      if (String(err?.message || err).includes("already registered")) {
        return;
      }
      console.error("[IMAP StickyNote] Failed to register messageDisplay script:", err);
    } finally {
      registerScriptsPromise = null;
    }
  })();

  return registerScriptsPromise;
}

/**
 * Configure or clear the periodic background sync alarm based on settings.
 */
async function configureSyncAlarm(settings) {
  if (!browser.alarms) return;
  try {
    await browser.alarms.clear(SYNC_ALARM_NAME);
    if (settings.syncIntervalMinutes > 0) {
      browser.alarms.create(SYNC_ALARM_NAME, {
        periodInMinutes: Math.max(1, settings.syncIntervalMinutes)
      });
    }
  } catch (err) {
    console.warn("[IMAP StickyNote] Could not configure sync alarm:", err);
  }
}

/**
 * Update the messageDisplayAction button badge & visibility for a specific tab.
 * @param {number} tabId
 * @param {object | null} thread
 * @param {object} settings
 */
async function updateTabActionBadge(tabId, thread, settings) {
  if (tabId == null || !browser.messageDisplayAction) return;

  try {
    // Enable/disable toolbar action if user restricted mode to "inline" only
    if (settings.displayMode === "inline") {
      await browser.messageDisplayAction.disable(tabId);
      await browser.messageDisplayAction.setBadgeText({ tabId, text: "" });
      return;
    }

    await browser.messageDisplayAction.enable(tabId);
    if (typeof browser.messageDisplayAction.setLabel === "function") {
      await browser.messageDisplayAction.setLabel({
        tabId,
        label: t("uiTitle")
      });
    }

    if (!thread || thread.comments.length === 0) {
      await browser.messageDisplayAction.setBadgeText({ tabId, text: "" });
      await browser.messageDisplayAction.setTitle({
        tabId,
        title: t("actionTitleAdd")
      });
      return;
    }

    const catPrefix = thread.category ? `[${thread.category}] ` : "";
    const { lines: summaryLines, omittedCount } = buildCommentSummary(thread, {
      maxComments: 3,
      maxBodyLength: 64
    });
    const summaryBlock = [
      ...(omittedCount > 0 ? [`(${t("uiSummaryMoreOlder", String(omittedCount))})`] : []),
      ...summaryLines
    ].join("\n");

    if (thread.resolved) {
      await browser.messageDisplayAction.setBadgeText({ tabId, text: "✓" });
      await browser.messageDisplayAction.setBadgeBackgroundColor({
        tabId,
        color: "#2e7d32"
      });
      const header = t("actionTitleResolved", [catPrefix, String(thread.comments.length)]);
      await browser.messageDisplayAction.setTitle({
        tabId,
        title: summaryBlock ? `${header}\n${summaryBlock}` : header
      });
    } else {
      const countText =
        thread.comments.length > 99 ? "99+" : String(thread.comments.length);
      const badgeColor = NOTE_COLOR_META[thread.color]?.badgeBg || "#b45309";
      await browser.messageDisplayAction.setBadgeText({ tabId, text: countText });
      await browser.messageDisplayAction.setBadgeBackgroundColor({
        tabId,
        color: badgeColor
      });
      const header =
        thread.comments.length === 1
          ? t("actionTitleOneComment", [catPrefix])
          : t("actionTitleManyComments", [catPrefix, String(thread.comments.length)]);
      await browser.messageDisplayAction.setTitle({
        tabId,
        title: summaryBlock ? `${header}\n${summaryBlock}` : header
      });
    }
  } catch (err) {
    console.warn("[IMAP StickyNote] Failed to update badge:", err);
  }
}

/**
 * Build the complete payload sent to inline content scripts and the popup.
 * @param {number | null} tabId
 */
async function loadThreadContextForTab(tabId) {
  const settings = await loadSettings(browser.storage.local);
  const dismissedResult = await browser.storage.local.get(DISMISSED_SYNC_HINT_KEY);
  const syncHintDismissed = Boolean(dismissedResult?.[DISMISSED_SYNC_HINT_KEY]);

  const msgHeader = await getDisplayedMessage(tabId);
  if (!msgHeader) {
    return {
      hasMessage: false,
      settings,
      syncHintDismissed
    };
  }

  const accountId = getAccountIdFromMessage(msgHeader);
  const targetMessageId = getTargetKeyFromMessageHeader(msgHeader);

  // Do not attach sticky notes to StickyNote storage messages themselves!
  if (store.isNotesFolder(msgHeader.folder, settings.folderName)) {
    return {
      hasMessage: true,
      isNotesStorageMessage: true,
      settings,
      syncHintDismissed
    };
  }

  const thread = await store.getThread({
    accountId,
    targetMessageId,
    folderName: settings.folderName
  });

  if (tabId != null) {
    await updateTabActionBadge(tabId, thread, settings);
  }

  const author = await store.resolveAuthor(accountId, settings.authorName);

  return {
    hasMessage: true,
    isNotesStorageMessage: false,
    message: {
      id: msgHeader.id,
      accountId,
      targetMessageId,
      subject: msgHeader.subject || t("uiNoSubject"),
      author: msgHeader.author || ""
    },
    currentUser: author,
    thread,
    settings,
    syncHintDismissed
  };
}

/**
 * Push live thread/settings updates to all open Thunderbird tabs showing emails.
 * @param {string | null} [filterTargetMessageId]
 */
async function broadcastUpdateToTabs(filterTargetMessageId = null) {
  let tabs = [];
  try {
    tabs = await browser.tabs.query({});
  } catch {
    return;
  }

  for (const tab of tabs) {
    if (tab.id == null) continue;
    const msgHeader = await getDisplayedMessage(tab.id);
    if (!msgHeader) continue;

    const targetId = getTargetKeyFromMessageHeader(msgHeader);
    if (filterTargetMessageId && targetId !== filterTargetMessageId) {
      continue;
    }

    const context = await loadThreadContextForTab(tab.id);
    try {
      await browser.tabs.sendMessage(tab.id, {
        type: "STICKY_CONTEXT_UPDATED",
        context
      });
    } catch {
      // Tab may not have an active message-display content script (e.g., Settings tab)
    }
  }
}

// ============================================================================
// Top-level synchronous MV3 Event Listeners
// ============================================================================

browser.runtime.onInstalled.addListener(async () => {
  await ensureMessageDisplayScriptsRegistered();
  const settings = await loadSettings(browser.storage.local);
  await configureSyncAlarm(settings);
  if (settings.autoTag) {
    await store.reconcileAllAccountsTags({
      folderName: settings.folderName,
      autoTag: settings.autoTag,
      tagResolved: settings.tagResolved
    });
  }
});

browser.runtime.onStartup.addListener(async () => {
  await ensureMessageDisplayScriptsRegistered();
  const settings = await loadSettings(browser.storage.local);
  await configureSyncAlarm(settings);
  if (settings.autoTag) {
    await store.reconcileAllAccountsTags({
      folderName: settings.folderName,
      autoTag: settings.autoTag,
      tagResolved: settings.tagResolved
    });
  }
});

// Ensure script is registered when event page wakes up
ensureMessageDisplayScriptsRegistered();

if (browser.messageDisplay?.onMessagesDisplayed) {
  browser.messageDisplay.onMessagesDisplayed.addListener(async (tab, messageList) => {
    const msgHeader = messageList?.messages?.[0] || null;
    const settings = await loadSettings(browser.storage.local);
    if (!msgHeader || store.isNotesFolder(msgHeader.folder, settings.folderName)) {
      await updateTabActionBadge(tab.id, null, settings);
      return;
    }
    const accountId = getAccountIdFromMessage(msgHeader);
    const targetMessageId = getTargetKeyFromMessageHeader(msgHeader);
    const thread = await store.getThread({
      accountId,
      targetMessageId,
      folderName: settings.folderName
    });
    if (settings.autoTag) {
      await store.syncMessageTag(msgHeader.id, thread, {
        tagResolved: settings.tagResolved
      });
    }
    await updateTabActionBadge(tab.id, thread, settings);
  });
}

// React immediately when Thunderbird receives new synced notes in the StickyNotes folder
if (browser.messages?.onNewMailReceived) {
  browser.messages.onNewMailReceived.addListener(async (folder) => {
    const settings = await loadSettings(browser.storage.local);
    if (store.isNotesFolder(folder, settings.folderName)) {
      await store.reconcileAccountTags({
        accountId: folder.accountId,
        folderName: settings.folderName,
        autoTag: settings.autoTag,
        tagResolved: settings.tagResolved
      });
      await broadcastUpdateToTabs(null);
    }
  });
}

if (browser.messages?.onDeleted) {
  browser.messages.onDeleted.addListener(async (messageList) => {
    const settings = await loadSettings(browser.storage.local);
    const touchedAccounts = new Set();
    for (const msg of messageList?.messages || []) {
      if (store.isNotesFolder(msg.folder, settings.folderName)) {
        touchedAccounts.add(msg.folder.accountId);
      }
    }
    if (touchedAccounts.size > 0) {
      for (const accountId of touchedAccounts) {
        await store.reconcileAccountTags({
          accountId,
          folderName: settings.folderName,
          autoTag: settings.autoTag,
          tagResolved: settings.tagResolved
        });
      }
      await broadcastUpdateToTabs(null);
    }
  });
}

if (browser.alarms?.onAlarm) {
  browser.alarms.onAlarm.addListener(async (alarm) => {
    if (alarm.name === SYNC_ALARM_NAME) {
      const settings = await loadSettings(browser.storage.local);
      if (settings.autoTag) {
        await store.reconcileAllAccountsTags({
          folderName: settings.folderName,
          autoTag: settings.autoTag,
          tagResolved: settings.tagResolved
        });
      }
      await broadcastUpdateToTabs(null);
    }
  });
}

if (browser.storage?.onChanged) {
  browser.storage.onChanged.addListener(async (changes, areaName) => {
    if (areaName !== "local") return;
    if (changes[SETTINGS_STORAGE_KEY]) {
      const settings = await loadSettings(browser.storage.local);
      await configureSyncAlarm(settings);
      await store.reconcileAllAccountsTags({
        folderName: settings.folderName,
        autoTag: settings.autoTag,
        tagResolved: settings.tagResolved
      });
      await broadcastUpdateToTabs(null);
    }
  });
}

// ============================================================================
// Runtime Message Router (Content Script <-> Popup <-> Options <-> Background)
// ============================================================================

browser.runtime.onMessage.addListener((message, sender) => {
  return handleRuntimeMessage(message, sender).catch(async (err) => {
    const formatted = formatError(err);
    await appendDebugLog("ERROR", `rpc:${message?.type || "unknown"}`, err);
    return {
      ok: false,
      error: formatted
    };
  });
});

function scheduleBroadcast(targetMessageId = null) {
  setTimeout(() => {
    broadcastUpdateToTabs(targetMessageId).catch((err) => {
      appendDebugLog("WARN", "broadcastUpdateToTabs", err);
    });
  }, 50);
}

async function handleRuntimeMessage(message, sender) {
  const type = message?.type;
  const tabId = message?.tabId ?? sender?.tab?.id ?? (await getActiveTab())?.id ?? null;

  switch (type) {
    case "GET_DISPLAYED_THREAD": {
      const context = await loadThreadContextForTab(tabId);
      return { ok: true, context };
    }

    case "REFRESH_THREAD": {
      const context = await loadThreadContextForTab(tabId);
      if (context.hasMessage && !context.isNotesStorageMessage) {
        await broadcastUpdateToTabs(context.message.targetMessageId);
      }
      return { ok: true, context };
    }

    case "ADD_COMMENT": {
      await appendDebugLog("INFO", "rpc:ADD_COMMENT:start", {
        accountId: message.accountId,
        targetMessageId: message.targetMessageId,
        color: message.color,
        category: message.category,
        tabId
      });
      const settings = await loadSettings(browser.storage.local);
      await store.addComment({
        accountId: message.accountId,
        targetMessageId: message.targetMessageId,
        targetSubject: message.targetSubject,
        body: message.body,
        color: message.color,
        category: message.category,
        authorNameOverride: settings.authorName,
        folderName: settings.folderName,
        originalMessageId: message.originalMessageId,
        autoTag: settings.autoTag,
        tagResolved: settings.tagResolved
      });
      const context = await loadThreadContextForTab(tabId);
      await appendDebugLog("INFO", "rpc:ADD_COMMENT:ok", {
        commentsCount: context?.thread?.comments?.length ?? -1
      });
      scheduleBroadcast(message.targetMessageId);
      return { ok: true, context };
    }

    case "EDIT_COMMENT": {
      await appendDebugLog("INFO", "rpc:EDIT_COMMENT:start", {
        commentId: message.commentId
      });
      const settings = await loadSettings(browser.storage.local);
      await store.editComment({
        accountId: message.accountId,
        targetMessageId: message.targetMessageId,
        targetSubject: message.targetSubject,
        commentId: message.commentId,
        body: message.body,
        authorNameOverride: settings.authorName,
        folderName: settings.folderName,
        originalMessageId: message.originalMessageId,
        autoTag: settings.autoTag,
        tagResolved: settings.tagResolved
      });
      const context = await loadThreadContextForTab(tabId);
      scheduleBroadcast(message.targetMessageId);
      return { ok: true, context };
    }

    case "DELETE_COMMENT": {
      await appendDebugLog("INFO", "rpc:DELETE_COMMENT:start", {
        commentId: message.commentId
      });
      const settings = await loadSettings(browser.storage.local);
      await store.deleteComment({
        accountId: message.accountId,
        targetMessageId: message.targetMessageId,
        commentId: message.commentId,
        folderName: settings.folderName,
        originalMessageId: message.originalMessageId,
        autoTag: settings.autoTag,
        tagResolved: settings.tagResolved
      });
      const context = await loadThreadContextForTab(tabId);
      scheduleBroadcast(message.targetMessageId);
      return { ok: true, context };
    }

    case "DELETE_THREAD": {
      await appendDebugLog("INFO", "rpc:DELETE_THREAD:start", {
        accountId: message.accountId,
        targetMessageId: message.targetMessageId
      });
      const settings = await loadSettings(browser.storage.local);
      await store.deleteThread({
        accountId: message.accountId,
        targetMessageId: message.targetMessageId,
        folderName: settings.folderName,
        originalMessageId: message.originalMessageId,
        autoTag: settings.autoTag,
        tagResolved: settings.tagResolved
      });
      const context = await loadThreadContextForTab(tabId);
      await appendDebugLog("INFO", "rpc:DELETE_THREAD:ok", {
        commentsCount: context?.thread?.comments?.length ?? -1
      });
      scheduleBroadcast(message.targetMessageId);
      return { ok: true, context };
    }

    case "SET_RESOLVED": {
      const settings = await loadSettings(browser.storage.local);
      await store.setThreadResolved({
        accountId: message.accountId,
        targetMessageId: message.targetMessageId,
        targetSubject: message.targetSubject,
        resolved: Boolean(message.resolved),
        authorNameOverride: settings.authorName,
        folderName: settings.folderName,
        originalMessageId: message.originalMessageId,
        autoTag: settings.autoTag,
        tagResolved: settings.tagResolved
      });
      const context = await loadThreadContextForTab(tabId);
      scheduleBroadcast(message.targetMessageId);
      return { ok: true, context };
    }

    case "UPDATE_THREAD_META": {
      const settings = await loadSettings(browser.storage.local);
      await store.updateThreadMeta({
        accountId: message.accountId,
        targetMessageId: message.targetMessageId,
        targetSubject: message.targetSubject,
        resolved: message.resolved,
        color: message.color,
        category: message.category,
        authorNameOverride: settings.authorName,
        folderName: settings.folderName,
        originalMessageId: message.originalMessageId,
        autoTag: settings.autoTag,
        tagResolved: settings.tagResolved
      });
      const context = await loadThreadContextForTab(tabId);
      scheduleBroadcast(message.targetMessageId);
      return { ok: true, context };
    }

    case "GET_DEBUG_LOGS": {
      const logs = await getDebugLogs(browser.storage.local);
      return { ok: true, logs };
    }

    case "CLEAR_DEBUG_LOGS": {
      await clearDebugLogs(browser.storage.local);
      return { ok: true, logs: [] };
    }

    case "RECONCILE_ALL_TAGS": {
      const settings = await loadSettings(browser.storage.local);
      const summary = await store.reconcileAllAccountsTags({
        folderName: settings.folderName,
        autoTag: settings.autoTag,
        tagResolved: settings.tagResolved
      });
      await broadcastUpdateToTabs(null);
      return { ok: true, summary };
    }

    case "DISMISS_SYNC_HINT": {
      await browser.storage.local.set({ [DISMISSED_SYNC_HINT_KEY]: true });
      await broadcastUpdateToTabs(null);
      return { ok: true };
    }

    case "OPEN_OPTIONS": {
      await browser.runtime.openOptionsPage();
      return { ok: true };
    }

    case "GET_SETTINGS": {
      const settings = await loadSettings(browser.storage.local);
      return { ok: true, settings };
    }

    case "SAVE_SETTINGS": {
      const settings = await saveSettings(message.settings, browser.storage.local);
      await configureSyncAlarm(settings);
      await broadcastUpdateToTabs(null);
      return { ok: true, settings };
    }

    default:
      return { ok: false, error: `Unknown message type: ${String(type)}` };
  }
}
