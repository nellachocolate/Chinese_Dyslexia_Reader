/* ================================================================
   shared.js  -  Chinese Dyslexia Reader  -  Shared Settings Store
   ================================================================ */

(function () {
  "use strict";

  const SETTINGS_KEY = "chineseDyslexiaReaderSettings";

  const DEFAULT_SETTINGS = Object.freeze({
    // Feature toggles (all off by default; user enables per-tab)
    clickToRead: false,         // 逐字高亮朗读
    wordSegmentation: false,    // 词语拆分断句
    pinyinAnnotation: false,    // 多音字拼音标注
    hoverExplain: false,        // 鼠标悬停解释
    charEvolution: false,       // 字源演变 (character origin card on hover)
    aiSimplify: false,          // 简化句式替换难词
    fullPageTTS: false,         // 语音朗读整个网页

    // Display settings
    largeTextMode: false,       // 大字模式
    lineFocus: false,           // 聚焦当前行 (dim everything except the current line)
    highContrastMode: "none",   // "none" | "cream" | "blue" | "green" | "dark"
    textScale: 100,             // 80-250%
    lineSpacing: 100,           // 100-300%
    wordSpacing: 100,           // 100-200% (for segmented text gaps)

    // TTS settings
    ttsRate: 0.9,               // 0.5-1.5x
    ttsVoice: "",               // preferred voice name

    // AI settings
    openAiApiKey: "",
    aiModel: "gpt-4o-mini",
  });

  function clamp(val, min, max) {
    return Math.min(max, Math.max(min, val));
  }

  function normalizeSettings(raw) {
    const s = Object.assign({}, DEFAULT_SETTINGS);
    if (!raw || typeof raw !== "object") return s;

    // Booleans
    for (const key of [
      "clickToRead", "wordSegmentation", "pinyinAnnotation",
      "hoverExplain", "aiSimplify", "fullPageTTS", "largeTextMode", "lineFocus", "charEvolution"
    ]) {
      if (key in raw) s[key] = Boolean(raw[key]);
    }

    // Enum: highContrastMode
    const validModes = ["none", "cream", "blue", "green"];
    if (raw.highContrastMode && validModes.includes(raw.highContrastMode)) {
      s.highContrastMode = raw.highContrastMode;
    }

    // Numbers with ranges
    if ("textScale" in raw) s.textScale = clamp(Number(raw.textScale) || 100, 80, 250);
    if ("lineSpacing" in raw) s.lineSpacing = clamp(Number(raw.lineSpacing) || 100, 100, 300);
    if ("wordSpacing" in raw) s.wordSpacing = clamp(Number(raw.wordSpacing) || 100, 100, 200);
    if ("ttsRate" in raw) s.ttsRate = clamp(Number(raw.ttsRate) || 0.9, 0.5, 2.0);

    // Strings
    if (typeof raw.ttsVoice === "string") s.ttsVoice = raw.ttsVoice.trim();
    if (typeof raw.openAiApiKey === "string") s.openAiApiKey = raw.openAiApiKey.trim();
    if (typeof raw.aiModel === "string" && raw.aiModel.trim()) s.aiModel = raw.aiModel.trim();

    return s;
  }

  async function getStoredSettings() {
    try {
      const result = await chrome.storage.local.get(SETTINGS_KEY);
      return normalizeSettings(result[SETTINGS_KEY]);
    } catch (e) {
      console.warn("[CDR] Failed to load settings:", e);
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  async function saveSettings(partial) {
    const current = await getStoredSettings();
    const merged = normalizeSettings(Object.assign({}, current, partial));
    await chrome.storage.local.set({ [SETTINGS_KEY]: merged });
    return merged;
  }

  globalThis.ChineseDyslexiaShared = {
    SETTINGS_KEY,
    DEFAULT_SETTINGS,
    getStoredSettings,
    saveSettings,
    normalizeSettings,
  };
})();
