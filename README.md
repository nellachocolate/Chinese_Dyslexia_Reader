# 中文阅读助手 | Chinese Dyslexia Reader

**Version 1.0.3** · Chrome and Microsoft Edge · Manifest V3

中文阅读助手可以为网页上的中文标注拼音、分词、逐字朗读，还能让你跟着当前行阅读。打开扩展，先选 **在此页面启用**，再选择需要的工具。

Read Chinese web pages with pinyin, word spacing and read-aloud highlighting. Each new page starts with the tools off. The controls are in Simplified Chinese.

[Install from the Chrome Web Store](https://chromewebstore.google.com/detail/chinese-dyslexia-reader/pdnhfcbceccnkblenafonjggjiacapnp) · [中文使用说明](https://nellachocolate.github.io/Chinese_Dyslexia_Reader/#zh) · [Reading guide](https://nellachocolate.github.io/Chinese_Dyslexia_Reader/) · [隐私政策](https://nellachocolate.github.io/Chinese_Dyslexia_Reader/privacy-policy.html#zh) · [Privacy policy](https://nellachocolate.github.io/Chinese_Dyslexia_Reader/privacy-policy.html)

## Try it on a page

1. Open a Chinese article in Chrome or Edge. If the article was open during installation, reload it.
2. Open the extension and turn on **在此页面启用**. Your feature preferences carry over to other pages when you enable them.
3. Try **拼音标注** and **词语拆分** together. For example, 今天我们去公园 becomes 今天 我们 去 公园 with pinyin above the characters.
4. Turn on **聚焦当前行** to follow the pointer. With **逐字高亮朗读** enabled, click a sentence to follow the voice. Press **Esc** to stop reading.

### Controls

| Popup label | What it does |
| --- | --- |
| 字体大小 / 行间距 | Adjust text size from 80% to 250% and line spacing from 100% to 300%. Spacing may increase automatically for larger text or pinyin. |
| 大字模式 / 背景色模式 | Apply a 150% large-text preset or choose a cream, pale blue or pale green background. Moving either slider leaves the preset. |
| 聚焦当前行 | Dim the rest of the page while following the pointer or the sentence being read. |
| 逐字高亮朗读 | Click a sentence to hear it with a moving highlight. Click the text again or press **Esc** to stop. |
| 语音朗读网页 / 朗读速度 | Show the on-page player. Use its play, pause and stop controls. Adjust speed from 0.5x to 2x. |
| 词语拆分 / 拼音标注 | Add space between words and show pinyin above characters. Both run locally. |
| 悬停释义 | Pause on a word for a Chinese definition or an English fallback. With a saved API key, a missed lookup can use OpenAI automatically. |
| 字源演变 | Hover over one of 24 characters, such as 日, 月 or 山, to see its origin and a simplified drawing of its oracle-bone form. |
| AI 简化句式 | Select at least six characters including Chinese text, then click **AI 简化** to request a simpler version. Read, copy or close the result on the page. |
| 打开设置 | Choose a voice, set the speaking rate, or manage an optional OpenAI API key and model. |

## Privacy and choices

**使用本地词典无需 API 密钥。** 如果保存了密钥，开启悬停释义后，本地未命中的查询可能会自动把词语及附近文字发送给 OpenAI，即使已关闭 AI 简化句式。要只用本地词典，请清空密钥并点击 **保存设置**。在线语音也可能将朗读内容发送给语音服务商。

The extension stores preferences and any API key in the browser's local extension storage. It uses bundled dictionaries and requires no account for its local tools.

- **Hover Dictionary** can automatically send an unmatched word and up to about 40 nearby characters to OpenAI when a key is saved. Turning off AI Simplification alone leaves this fallback available. Keep the key empty for local-only lookups, or disable Hover Dictionary if you want to use the key only for simplification.
- **AI Simplification** sends up to the first 1,000 characters of the selected passage to OpenAI when you click **AI 简化** with a key configured. Both types of OpenAI requests use your chosen model and API key and may incur charges.
- **Speech** uses browser voices. Online voices may send the text to a speech provider. Choose a known offline voice or leave speech off for sensitive text.

Read the [full policy in English](https://nellachocolate.github.io/Chinese_Dyslexia_Reader/privacy-policy.html) or [简体中文](https://nellachocolate.github.io/Chinese_Dyslexia_Reader/privacy-policy.html#zh) for page access, data retention and removal instructions.

## Load the source locally

1. Clone this repository or extract the [source ZIP](https://github.com/nellachocolate/Chinese_Dyslexia_Reader/archive/refs/heads/main.zip).
2. Open `chrome://extensions` or `edge://extensions` and enable **Developer mode**.
3. Choose **Load unpacked** and select the folder containing `manifest.json`.
4. Reload any open article and enable the extension on that page. Browser settings and store pages restrict extensions.

The dictionaries are included. No build or API key is required to load the extension.

## Source and credits

- [content.js](content.js) and [content.css](content.css) apply the reading tools. [evolution.js](evolution.js) contains the 24 illustrated character entries.
- [popup.js](popup.js), [options.js](options.js) and [shared.js](shared.js) handle controls and settings. [background.js](background.js) handles OpenAI requests.
- [setup.js](setup.js) is an optional maintainer tool. Running `node setup.js` with Node.js and npm downloads and builds missing dependencies. It skips existing files.
- [mapull/chinese-dictionary](https://github.com/mapull/chinese-dictionary) supplies the Chinese definitions in `vendor/zhdict.json` ([MIT](https://github.com/mapull/chinese-dictionary/blob/main/LICENSE)).
- [CC-CEDICT contributors](https://cc-cedict.org/wiki/) supply pinyin and English definitions. The [MDBG export](https://www.mdbg.net/chinese/dictionary?page=cc-cedict) is condensed into `vendor/cedict.json` by simplified headword, keeping up to three glosses. See the [current upstream attribution and share-alike terms](https://creativecommons.org/licenses/by-sa/4.0/).
- [pinyin-pro](https://github.com/zh-lx/pinyin-pro) by zh-lx provides local pinyin annotation ([MIT](https://github.com/zh-lx/pinyin-pro/blob/master/LICENSE)).

The extension code uses the [MIT License](https://opensource.org/license/mit). Bundled data and libraries retain their own terms.

For help, [open an issue](https://github.com/nellachocolate/Chinese_Dyslexia_Reader/issues) with a reproducible example. Issues are public. Omit API keys, private text and personal details.
