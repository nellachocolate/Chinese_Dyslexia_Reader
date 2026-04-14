/* ================================================================
   background.js  -  Chinese Dyslexia Reader  -  Service Worker
   ================================================================
   Only handles messages that still need the background context:
   - simplify-text (OpenAI API, needs API key)
   - segment-text  (OpenAI API, needs API key)

   Pinyin and hover dictionary are now handled locally in content.js
   using pinyin-pro and CC-CEDICT. No API calls needed for those.
   ================================================================ */

importScripts("shared.js");

const { getStoredSettings, saveSettings, DEFAULT_SETTINGS } = globalThis.ChineseDyslexiaShared;

// ---------- Install ----------
chrome.runtime.onInstalled.addListener(async () => {
  await getStoredSettings(); // ensures defaults written
  console.log("[CDR] Extension installed / updated");
});

// ---------- Message Handling ----------
chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  handleMessage(msg).then(sendResponse).catch((err) => {
    console.error("[CDR] Message error:", err);
    sendResponse({ ok: false, error: err.message || String(err) });
  });
  return true; // keep channel open for async
});

async function handleMessage(msg) {
  switch (msg.type) {
    case "simplify-text":
      return await simplifyText(msg.text);

    case "segment-text":
      return await segmentText(msg.text);

    case "explain-word-zh":
      return await explainWordChinese(msg.word, msg.context);

    default:
      return { ok: false, error: "Unknown message type: " + msg.type };
  }
}

// ---------- Word Explanation in Chinese via OpenAI ----------
async function explainWordChinese(word, context) {
  const settings = await getStoredSettings();
  if (!settings.openAiApiKey) {
    return { ok: false, error: "需要设置 OpenAI API Key。" };
  }

  const contextPart = context ? `\n上下文：「${context.slice(0, 100)}」` : "";
  const prompt = `用简单的中文解释「${word}」这个词的意思（一句话即可），并标注拼音。返回JSON：{"pinyin":"...","definition":"..."}。只返回JSON。${contextPart}`;

  try {
    const result = await callOpenAI(settings, prompt, 200);
    const parsed = JSON.parse(result);
    return { ok: true, pinyin: parsed.pinyin, definition: parsed.definition };
  } catch (e) {
    console.warn("[CDR] Word explanation failed:", e);
    return { ok: false, error: e.message };
  }
}

// ---------- Word Segmentation via OpenAI ----------
async function segmentText(text) {
  const settings = await getStoredSettings();
  if (!settings.openAiApiKey) {
    return { ok: false, error: "需要设置 OpenAI API Key 才能使用词语拆分功能。" };
  }

  const prompt = `请对以下中文文本进行分词，词与词之间用空格分隔。保留原有标点符号。只返回分词后的文本，不要其他任何解释。

文本：${text.slice(0, 1000)}`;

  try {
    const result = await callOpenAI(settings, prompt, 1500);
    return { ok: true, segmented: result.trim() };
  } catch (e) {
    console.warn("[CDR] Segmentation failed:", e);
    return { ok: false, error: "分词失败: " + e.message };
  }
}

// ---------- Text Simplification via OpenAI ----------
async function simplifyText(text) {
  const settings = await getStoredSettings();
  if (!settings.openAiApiKey) {
    return { ok: false, error: "需要设置 OpenAI API Key 才能使用简化功能。" };
  }

  const prompt = `你是一个中文阅读辅助工具。请将以下文本改写为更容易阅读的版本：
1. 把长句拆成短句
2. 把难词替换成常用词
3. 保持原意不变
4. 适当添加标点断句
只返回改写后的文本，不要解释。

原文：${text.slice(0, 1000)}`;

  try {
    const result = await callOpenAI(settings, prompt, 1500);
    return { ok: true, simplified: result.trim() };
  } catch (e) {
    console.warn("[CDR] Simplification failed:", e);
    return { ok: false, error: "简化失败: " + e.message };
  }
}

// ---------- OpenAI Helper ----------
async function callOpenAI(settings, userPrompt, maxTokens) {
  const resp = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + settings.openAiApiKey,
    },
    body: JSON.stringify({
      model: settings.aiModel || "gpt-4o-mini",
      messages: [
        {
          role: "system",
          content: "你是一个中文阅读辅助工具，专门帮助有阅读障碍的用户。请用最简洁清晰的方式回答。",
        },
        { role: "user", content: userPrompt },
      ],
      max_tokens: maxTokens || 500,
      temperature: 0.3,
    }),
  });

  if (!resp.ok) {
    const errBody = await resp.text();
    throw new Error(`OpenAI API error ${resp.status}: ${errBody.slice(0, 200)}`);
  }

  const data = await resp.json();
  const text =
    data.choices?.[0]?.message?.content ||
    data.output?.[0]?.content?.[0]?.text ||
    "";
  if (!text) throw new Error("Empty response from OpenAI");
  return text.trim();
}
