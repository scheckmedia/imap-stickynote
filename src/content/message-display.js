/**
 * Message-display content script injected into Thunderbird email panes.
 * Mounts the shared yellow StickyNote Discussion UI inside an isolated Shadow DOM
 * so arbitrary HTML email stylesheets never interfere with our UI.
 */
(function initMessageDisplayStickyNote() {
  "use strict";

  const HOST_ID = "imap-stickynote-shadow-host";
  if (document.getElementById(HOST_ID)) {
    return;
  }

  const ui = globalThis.ImapStickyNoteUI;
  if (!ui) {
    console.warn("[IMAP StickyNote] StickyNote UI core not loaded.");
    return;
  }

  function mount() {
    if (!document.body || document.getElementById(HOST_ID)) return;

    const host = document.createElement("div");
    host.id = HOST_ID;
    host.setAttribute("data-imap-stickynote", "true");
    document.body.prepend(host);

    const shadow = host.attachShadow({ mode: "open" });
    const styleEl = document.createElement("style");
    styleEl.textContent = ui.STICKY_CSS;
    shadow.appendChild(styleEl);

    const widget = ui.createStickyNoteWidget({
      container: shadow,
      mode: "inline",
      sendRpc: (payload) => browser.runtime.sendMessage(payload)
    });

    // Receive live updates from background (popup edits, settings changes, incoming IMAP notes)
    browser.runtime.onMessage.addListener((msg) => {
      if (msg?.type === "STICKY_CONTEXT_UPDATED" && msg.context) {
        widget.setContext(msg.context);
      }
    });

    // Fetch initial discussion thread for this displayed email
    browser.runtime
      .sendMessage({ type: "GET_DISPLAYED_THREAD" })
      .then((res) => {
        if (res?.ok && res.context) {
          widget.setContext(res.context);
        }
      })
      .catch((err) => {
        console.warn("[IMAP StickyNote] Initial thread fetch failed:", err);
      });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount, { once: true });
  } else {
    mount();
  }
})();
