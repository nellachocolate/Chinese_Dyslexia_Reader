/* ================================================================
   popup.js  -  Chinese Dyslexia Reader  -  Popup Controller
   ================================================================ */

(async function () {
  "use strict";

  const shared = globalThis.ChineseDyslexiaShared;
  if (!shared) return;

  // ---------- DOM refs ----------
  const pageToggle       = document.getElementById("pageToggle");
  const largeTextToggle  = document.getElementById("largeTextToggle");
  const textScaleSlider  = document.getElementById("textScaleSlider");
  const textScaleVal     = document.getElementById("textScaleVal");
  const lineSpacingSlider = document.getElementById("lineSpacingSlider");
  const lineSpacingVal   = document.getElementById("lineSpacingVal");
  const contrastSelect   = document.getElementById("contrastSelect");
  const lineFocusToggle  = document.getElementById("lineFocusToggle");
  const clickToReadToggle = document.getElementById("clickToReadToggle");
  const segmentToggle    = document.getElementById("segmentToggle");
  const pinyinToggle     = document.getElementById("pinyinToggle");
  const hoverToggle      = document.getElementById("hoverToggle");
  const evolutionToggle  = document.getElementById("evolutionToggle");
  const simplifyToggle   = document.getElementById("simplifyToggle");
  const fullTTSToggle    = document.getElementById("fullTTSToggle");
  const ttsRateSlider    = document.getElementById("ttsRateSlider");
  const ttsRateVal       = document.getElementById("ttsRateVal");
  const statusMsg        = document.getElementById("statusMsg");
  const openSettings     = document.getElementById("openSettings");

  // ---------- Load current settings ----------
  const settings = await shared.getStoredSettings();

  // Populate UI
  largeTextToggle.checked = settings.largeTextMode;
  textScaleSlider.value = settings.textScale;
  textScaleVal.textContent = settings.textScale + "%";
  lineSpacingSlider.value = settings.lineSpacing;
  lineSpacingVal.textContent = settings.lineSpacing + "%";
  contrastSelect.value = settings.highContrastMode;
  lineFocusToggle.checked = settings.lineFocus;
  clickToReadToggle.checked = settings.clickToRead;
  segmentToggle.checked = settings.wordSegmentation;
  pinyinToggle.checked = settings.pinyinAnnotation;
  hoverToggle.checked = settings.hoverExplain;
  evolutionToggle.checked = settings.charEvolution;
  simplifyToggle.checked = settings.aiSimplify;
  fullTTSToggle.checked = settings.fullPageTTS;
  ttsRateSlider.value = settings.ttsRate;
  ttsRateVal.textContent = settings.ttsRate.toFixed(1) + "x";

  // Get page state from content script
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab?.id) {
      const resp = await chrome.tabs.sendMessage(tab.id, { type: "get-page-state" });
      if (resp) pageToggle.checked = resp.pageEnabled;
    }
  } catch (e) {
    // content script not loaded on this page
    pageToggle.checked = false;
  }

  // Update status
  updateStatus();

  // ---------- Event handlers ----------

  // Master toggle
  pageToggle.addEventListener("change", async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (tab?.id) {
        await chrome.tabs.sendMessage(tab.id, {
          type: "set-page-enabled",
          enabled: pageToggle.checked,
        });
      }
    } catch (e) { /* ignore */ }
    updateStatus();
  });

  // Display settings
  largeTextToggle.addEventListener("change", () => save({ largeTextMode: largeTextToggle.checked }));

  textScaleSlider.addEventListener("input", () => {
    textScaleVal.textContent = textScaleSlider.value + "%";
    save(withLargeTextOverride({ textScale: Number(textScaleSlider.value) }));
  });

  lineSpacingSlider.addEventListener("input", () => {
    lineSpacingVal.textContent = lineSpacingSlider.value + "%";
    save(withLargeTextOverride({ lineSpacing: Number(lineSpacingSlider.value) }));
  });

  // If Large Text Mode is on and the user moves a size/spacing slider,
  // turn Large Text Mode off so the slider values take effect directly.
  function withLargeTextOverride(update) {
    if (largeTextToggle.checked) {
      largeTextToggle.checked = false;
      update.largeTextMode = false;
    }
    return update;
  }

  contrastSelect.addEventListener("change", () => {
    save({ highContrastMode: contrastSelect.value });
  });

  lineFocusToggle.addEventListener("change", () => save({ lineFocus: lineFocusToggle.checked }));

  // Feature toggles
  clickToReadToggle.addEventListener("change", () => save({ clickToRead: clickToReadToggle.checked }));
  segmentToggle.addEventListener("change", () => save({ wordSegmentation: segmentToggle.checked }));
  pinyinToggle.addEventListener("change", () => save({ pinyinAnnotation: pinyinToggle.checked }));
  hoverToggle.addEventListener("change", () => save({ hoverExplain: hoverToggle.checked }));
  evolutionToggle.addEventListener("change", () => save({ charEvolution: evolutionToggle.checked }));
  simplifyToggle.addEventListener("change", () => save({ aiSimplify: simplifyToggle.checked }));
  fullTTSToggle.addEventListener("change", () => save({ fullPageTTS: fullTTSToggle.checked }));

  // TTS rate
  ttsRateSlider.addEventListener("input", () => {
    ttsRateVal.textContent = Number(ttsRateSlider.value).toFixed(1) + "x";
    save({ ttsRate: Number(ttsRateSlider.value) });
  });

  // Open settings page
  openSettings.addEventListener("click", () => {
    chrome.runtime.openOptionsPage();
  });

  // ---------- Helpers ----------
  async function save(partial) {
    await shared.saveSettings(partial);
    updateStatus();
  }

  function updateStatus() {
    const hasKey = Boolean(settings.openAiApiKey);
    if (!pageToggle.checked) {
      statusMsg.textContent = "此页面已关闭辅助功能";
      statusMsg.style.color = "#999";
    } else if (!hasKey) {
      statusMsg.textContent = "AI 功能需要设置 OpenAI API Key";
      statusMsg.style.color = "#E65100";
    } else {
      statusMsg.textContent = "辅助功能已开启";
      statusMsg.style.color = "#4CAF50";
    }
  }
})();
