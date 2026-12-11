/**
 * Toolbar popup controller for IMAP StickyNote (messageDisplayAction).
 */

import { getUiLocale, t, translateDom } from "../shared/i18n.js";

const ui = globalThis.ImapStickyNoteUI;
const mountPoint = document.getElementById("popup-root");

async function initPopup() {
  document.documentElement.lang = getUiLocale();
  translateDom(document);

  if (!ui || !mountPoint) return;

  // Inject the shared sticky-note stylesheet once into popup document
  const styleEl = document.createElement("style");
  styleEl.textContent = ui.STICKY_CSS;
  document.head.appendChild(styleEl);

  const tabs = await browser.tabs.query({ active: true, currentWindow: true });
  const activeTabId = tabs[0]?.id ?? null;

  const sendRpc = (payload) =>
    browser.runtime.sendMessage({
      ...payload,
      tabId: activeTabId
    });

  mountPoint.textContent = "";
  const widget = ui.createStickyNoteWidget({
    container: mountPoint,
    mode: "popup",
    sendRpc,
    onClose: () => window.close()
  });

  try {
    const res = await sendRpc({ type: "GET_DISPLAYED_THREAD" });
    if (res?.ok && res.context) {
      widget.setContext(res.context);
    } else {
      mountPoint.textContent = res?.error || t("uiLoadError");
    }
  } catch (err) {
    mountPoint.textContent = err?.message || t("uiConnectionError");
  }
}

initPopup();
