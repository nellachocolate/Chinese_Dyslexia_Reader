/* ================================================================
   options.js  -  Chinese Dyslexia Reader  -  Settings Page Logic
   ================================================================ */

(async function () {
  "use strict";

  const shared = globalThis.ChineseDyslexiaShared;
  if (!shared) return;

  // DOM refs
  const apiKeyInput    = document.getElementById("apiKey");
  const aiModelInput   = document.getElementById("aiModel");
  const ttsRateInput   = document.getElementById("ttsRate");
  const ttsRateDisplay = document.getElementById("ttsRateDisplay");
  const voiceSelect    = document.getElementById("voiceSelect");
  const form           = document.getElementById("settingsForm");
  const saveMsg        = document.getElementById("saveMsg");

  // Load current settings
  const settings = await shared.getStoredSettings();
  apiKeyInput.value = settings.openAiApiKey;
  aiModelInput.value = settings.aiModel;
  ttsRateInput.value = settings.ttsRate;
  ttsRateDisplay.textContent = settings.ttsRate.toFixed(1) + "x";

  // Populate voices
  function populateVoices() {
    const voices = window.speechSynthesis.getVoices();
    // Filter to Chinese voices first, then show all
    const zhVoices = voices.filter(v => v.lang.startsWith("zh") || v.lang.startsWith("cmn"));
    const otherVoices = voices.filter(v => !v.lang.startsWith("zh") && !v.lang.startsWith("cmn"));

    voiceSelect.innerHTML = '<option value="">系统默认 (中文)</option>';

    if (zhVoices.length) {
      const zhGroup = document.createElement("optgroup");
      zhGroup.label = "中文语音";
      for (const v of zhVoices) {
        const opt = document.createElement("option");
        opt.value = v.name;
        opt.textContent = `${v.name} (${v.lang})`;
        if (v.name === settings.ttsVoice) opt.selected = true;
        zhGroup.appendChild(opt);
      }
      voiceSelect.appendChild(zhGroup);
    }

    if (otherVoices.length) {
      const otherGroup = document.createElement("optgroup");
      otherGroup.label = "其他语音";
      for (const v of otherVoices) {
        const opt = document.createElement("option");
        opt.value = v.name;
        opt.textContent = `${v.name} (${v.lang})`;
        if (v.name === settings.ttsVoice) opt.selected = true;
        otherGroup.appendChild(opt);
      }
      voiceSelect.appendChild(otherGroup);
    }
  }

  // Voices may load asynchronously
  populateVoices();
  window.speechSynthesis.addEventListener("voiceschanged", populateVoices);

  // Wait a bit for voices on some systems
  setTimeout(populateVoices, 800);

  // TTS rate display
  ttsRateInput.addEventListener("input", () => {
    ttsRateDisplay.textContent = Number(ttsRateInput.value).toFixed(1) + "x";
  });

  // Save
  form.addEventListener("submit", async (e) => {
    e.preventDefault();

    await shared.saveSettings({
      openAiApiKey: apiKeyInput.value.trim(),
      aiModel: aiModelInput.value.trim() || "gpt-4o-mini",
      ttsRate: Number(ttsRateInput.value),
      ttsVoice: voiceSelect.value,
    });

    saveMsg.textContent = "设置已保存!";
    setTimeout(() => { saveMsg.textContent = ""; }, 1600);
  });
})();
