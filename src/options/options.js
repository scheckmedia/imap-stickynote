/**
 * Options page controller for IMAP StickyNote.
 */

import {
  DEFAULT_SETTINGS,
  NOTE_COLOR_META,
  VALID_NOTE_COLORS,
  normalizeCategories,
  normalizeSettings
} from "../shared/settings.js";

const form = document.getElementById("settings-form");
const statusEl = document.getElementById("status");
const resetBtn = document.getElementById("resetBtn");
const displayModeSelect = document.getElementById("displayMode");
const inlineBehaviorField = document.getElementById("inlineBehaviorField");
const inlinePositionField = document.getElementById("inlinePositionField");
const popupNoticeField = document.getElementById("popupNoticeField");
const autoTagCheckbox = document.getElementById("autoTag");
const tagResolvedField = document.getElementById("tagResolvedField");
const reconcileTagsBtn = document.getElementById("reconcileTagsBtn");
const categoriesListEl = document.getElementById("categoriesList");
const addCategoryBtn = document.getElementById("addCategoryBtn");
const debugLogOutput = document.getElementById("debugLogOutput");
const refreshLogsBtn = document.getElementById("refreshLogsBtn");
const copyLogsBtn = document.getElementById("copyLogsBtn");
const clearLogsBtn = document.getElementById("clearLogsBtn");

let statusTimer = null;

function showStatus(text) {
  statusEl.textContent = text;
  if (statusTimer) clearTimeout(statusTimer);
  statusTimer = setTimeout(() => {
    statusEl.textContent = "";
  }, 3000);
}

function updateInlineFieldState() {
  const popupOnly = displayModeSelect.value === "popup";
  for (const field of [inlineBehaviorField, inlinePositionField]) {
    field.classList.toggle("is-disabled", popupOnly);
    const control = field.querySelector("select, input");
    if (control) control.disabled = popupOnly;
  }
  if (popupNoticeField) {
    popupNoticeField.classList.toggle("is-disabled", !popupOnly);
    const noticeInput = popupNoticeField.querySelector("input");
    if (noticeInput) noticeInput.disabled = !popupOnly;
  }
  if (tagResolvedField && autoTagCheckbox) {
    const tagOff = !autoTagCheckbox.checked;
    tagResolvedField.classList.toggle("is-disabled", tagOff);
    const resInput = tagResolvedField.querySelector("input");
    if (resInput) resInput.disabled = tagOff;
  }
}

function createCategoryRow(category) {
  const row = document.createElement("div");
  row.className = "category-row";
  row.dataset.catId = category.id || "";

  const swatch = document.createElement("span");
  swatch.className = "category-swatch";
  swatch.setAttribute("aria-hidden", "true");
  swatch.style.backgroundColor =
    NOTE_COLOR_META[category.color]?.swatch || NOTE_COLOR_META.yellow.swatch;

  const input = document.createElement("input");
  input.type = "text";
  input.value = category.label || "";
  input.placeholder = "Kategoriename (z. B. Dringend)";
  input.maxLength = 40;
  input.setAttribute("aria-label", "Kategoriename");

  const colorSelect = document.createElement("select");
  colorSelect.setAttribute("aria-label", "Kategoriefarbe");
  for (const colorKey of VALID_NOTE_COLORS) {
    const opt = document.createElement("option");
    opt.value = colorKey;
    opt.textContent = NOTE_COLOR_META[colorKey].label;
    colorSelect.appendChild(opt);
  }
  colorSelect.value = category.color || "yellow";
  colorSelect.addEventListener("change", () => {
    swatch.style.backgroundColor =
      NOTE_COLOR_META[colorSelect.value]?.swatch || NOTE_COLOR_META.yellow.swatch;
  });

  const removeBtn = document.createElement("button");
  removeBtn.type = "button";
  removeBtn.className = "category-remove-btn";
  removeBtn.title = "Kategorie entfernen";
  removeBtn.setAttribute("aria-label", "Kategorie entfernen");
  removeBtn.textContent = "×";
  removeBtn.addEventListener("click", () => {
    row.remove();
  });

  row.append(swatch, input, colorSelect, removeBtn);
  return row;
}

function renderCategories(categories) {
  categoriesListEl.textContent = "";
  for (const cat of categories) {
    categoriesListEl.appendChild(createCategoryRow(cat));
  }
}

function readCategoriesFromDom() {
  const rows = Array.from(categoriesListEl.querySelectorAll(".category-row"));
  const raw = rows.map((row) => ({
    id: row.dataset.catId || "",
    label: row.querySelector('input[type="text"]')?.value || "",
    color: row.querySelector("select")?.value || "yellow"
  }));
  return normalizeCategories(raw);
}

function populateForm(settings) {
  form.elements.displayMode.value = settings.displayMode;
  form.elements.inlineBehavior.value = settings.inlineBehavior;
  form.elements.inlinePosition.value = settings.inlinePosition;
  form.elements.defaultColor.value = settings.defaultColor;
  form.elements.folderName.value = settings.folderName;
  form.elements.authorName.value = settings.authorName;
  form.elements.syncIntervalMinutes.value = String(settings.syncIntervalMinutes);
  form.elements.autoTag.checked = Boolean(settings.autoTag);
  form.elements.tagResolved.checked = Boolean(settings.tagResolved);
  form.elements.showNoticeInPopupMode.checked = Boolean(settings.showNoticeInPopupMode);
  form.elements.collapseResolved.checked = Boolean(settings.collapseResolved);
  renderCategories(settings.categories);
  updateInlineFieldState();
}

function readForm() {
  return normalizeSettings({
    displayMode: form.elements.displayMode.value,
    inlineBehavior: form.elements.inlineBehavior.value,
    inlinePosition: form.elements.inlinePosition.value,
    defaultColor: form.elements.defaultColor.value,
    categories: readCategoriesFromDom(),
    folderName: form.elements.folderName.value,
    authorName: form.elements.authorName.value,
    syncIntervalMinutes: Number(form.elements.syncIntervalMinutes.value),
    autoTag: form.elements.autoTag.checked,
    tagResolved: form.elements.tagResolved.checked,
    showNoticeInPopupMode: form.elements.showNoticeInPopupMode.checked,
    collapseResolved: form.elements.collapseResolved.checked
  });
}

displayModeSelect.addEventListener("change", updateInlineFieldState);
autoTagCheckbox?.addEventListener("change", updateInlineFieldState);

reconcileTagsBtn?.addEventListener("click", async () => {
  reconcileTagsBtn.disabled = true;
  showStatus("Gleiche Markierungen ab…");
  try {
    const res = await browser.runtime.sendMessage({ type: "RECONCILE_ALL_TAGS" });
    if (res?.ok && res.summary) {
      const { taggedCount, clearedCount, threadCount } = res.summary;
      showStatus(
        `Abgleich fertig: ${taggedCount} markiert, ${clearedCount} bereinigt (${threadCount} Notiz-Threads).`
      );
    } else {
      showStatus(res?.error || "Abgleich fehlgeschlagen.");
    }
  } finally {
    reconcileTagsBtn.disabled = false;
  }
});

addCategoryBtn.addEventListener("click", () => {
  const row = createCategoryRow({ id: "", label: "", color: "yellow" });
  categoriesListEl.appendChild(row);
  row.querySelector('input[type="text"]')?.focus();
});

form.addEventListener("submit", async (event) => {
  event.preventDefault();
  const nextSettings = readForm();
  const res = await browser.runtime.sendMessage({
    type: "SAVE_SETTINGS",
    settings: nextSettings
  });
  if (res?.ok && res.settings) {
    populateForm(res.settings);
    showStatus("Einstellungen gespeichert.");
  } else {
    showStatus(res?.error || "Fehler beim Speichern.");
  }
});

resetBtn.addEventListener("click", async () => {
  const res = await browser.runtime.sendMessage({
    type: "SAVE_SETTINGS",
    settings: normalizeSettings(DEFAULT_SETTINGS)
  });
  if (res?.ok && res.settings) {
    populateForm(res.settings);
    showStatus("Auf Standardwerte zurückgesetzt.");
  }
});

async function loadDebugLogs() {
  if (!debugLogOutput) return;
  try {
    const res = await browser.runtime.sendMessage({ type: "GET_DEBUG_LOGS" });
    const lines = Array.isArray(res?.logs) ? res.logs : [];
    debugLogOutput.textContent =
      lines.length > 0 ? lines.join("\n") : "(Noch keine Diagnose-Einträge vorhanden)";
  } catch (err) {
    debugLogOutput.textContent = `Fehler beim Laden der Logs: ${err?.message || err}`;
  }
}

refreshLogsBtn?.addEventListener("click", loadDebugLogs);

copyLogsBtn?.addEventListener("click", async () => {
  const text = debugLogOutput?.textContent || "";
  try {
    await navigator.clipboard.writeText(text);
    showStatus("Diagnose-Log in die Zwischenablage kopiert.");
  } catch {
    showStatus("Bitte den Log-Text manuell markieren und kopieren.");
  }
});

clearLogsBtn?.addEventListener("click", async () => {
  await browser.runtime.sendMessage({ type: "CLEAR_DEBUG_LOGS" });
  await loadDebugLogs();
  showStatus("Diagnose-Log geleert.");
});

async function initOptions() {
  const res = await browser.runtime.sendMessage({ type: "GET_SETTINGS" });
  populateForm(res?.ok && res.settings ? res.settings : normalizeSettings(DEFAULT_SETTINGS));
  await loadDebugLogs();
}

initOptions();
