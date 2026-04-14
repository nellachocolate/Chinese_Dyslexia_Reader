# 中文阅读助手 — Chinese Dyslexia Reader

A browser extension that makes Chinese-language web pages more accessible for readers with dyslexia or other reading difficulties.

![Version](https://img.shields.io/badge/version-1.0.0-blue)
![Manifest](https://img.shields.io/badge/manifest-v3-green)
![License](https://img.shields.io/badge/license-MIT-orange)
![Platform](https://img.shields.io/badge/platform-Chrome%20%7C%20Edge-lightgrey)

---

## Features

| Feature | Description |
|---|---|
| 🔊 **Click-to-Read** | Click any Chinese character to hear it read aloud, with real-time highlighting |
| 📢 **Full-Page TTS** | Read the entire page from top to bottom with adjustable playback speed |
| 〰️ **Word Segmentation** | Automatically adds spacing between words to make boundaries clear |
| ㄅ **Pinyin Annotation** | Displays pinyin pronunciation above every Chinese character |
| 🔠 **Large Text Mode** | Scales body text up to 150% (adjustable) for easier reading |
| 📖 **Hover Dictionary** | Hover over any word or character for instant Chinese definitions and pinyin |
| ✨ **AI Simplification** | Rewrites complex sentences into simpler Chinese (requires your own OpenAI API key) |

---

## Installation

### From the Web Store (recommended)

- **Chrome**: [Chrome Web Store](#) *(link coming soon)*
- **Edge**: [Microsoft Edge Add-ons](#) *(link coming soon)*

### Manual Installation (Developer Mode)

1. Clone or download this repository
2. Install [Node.js](https://nodejs.org) if you don't have it
3. Open a terminal in the project folder and run:

```powershell
node setup.js
```

This downloads and builds the dictionary files into the `vendor/` folder. It takes a few minutes on first run.

4. Open Chrome and go to `chrome://extensions`
5. Enable **Developer mode** (toggle in the top right)
6. Click **Load unpacked** and select the `ChineseDyslexiaReader` folder
7. The extension icon will appear in your toolbar

---

## Setup

The extension bundles two dictionaries that are downloaded during setup:

| File | Source | Size | Purpose |
|---|---|---|---|
| `vendor/zhdict.json` | [mapull/chinese-dictionary](https://github.com/mapull/chinese-dictionary) | ~28 MB | Chinese-language word definitions |
| `vendor/cedict.json` | [CC-CEDICT](https://cc-cedict.org) | ~10 MB | Pinyin + English fallback definitions |
| `vendor/pinyin-pro.js` | [pinyin-pro](https://github.com/zh-lx/pinyin-pro) | — | Pinyin generation library |

Run `node setup.js` once to generate these files. They are not included in the repository because of their size.

---

## Usage

Click the extension icon in your toolbar to open the control panel. Each feature can be toggled on or off independently. Settings are saved automatically and persist across browser sessions.

### Click-to-Read

Turn on the toggle, then click any Chinese character on the page. The character and surrounding text will be read aloud with a highlight following along. Click the stop button or turn off the toggle to stop.

### Full-Page TTS

Turn on the toggle to start reading the entire page from the top. Use the pause/stop buttons in the popup to control playback. Adjust the speed slider while audio is playing and it takes effect immediately.

### Word Segmentation

Adds subtle spacing between segmented words. Uses dictionary-based greedy forward matching against a 300,000-word vocabulary.

### Pinyin Annotation

Displays pinyin above every character in a small orange font. Spacing between lines adjusts automatically when pinyin is active to prevent overlap.

### Large Text Mode

Scales all body text by a configurable percentage (default 150%). Heading and display text is left at its original size. Line spacing scales with text size automatically.

### Hover Dictionary

Hover over any Chinese word or character for 300ms to see a tooltip with the word, pinyin, and Chinese definition. The tooltip stays visible while you read it and disappears shortly after your mouse moves away. Hover lookup works across word segmentation boundaries — hovering over part of a segmented word still finds the correct dictionary entry.

### AI Simplification

Enter your OpenAI API key in the extension's Options page (right-click the icon > Options). When the feature is active, select any text on the page and click the simplify button that appears. The selected passage is rewritten in simpler Chinese and displayed inline.

---

## Privacy

All features run entirely in your browser using bundled local dictionaries. The extension does not collect, store, or transmit any personal data.

The only external network call is to `api.openai.com` when you use the AI simplification feature with your own API key. Without a key, that feature is inactive and no data leaves your device.

**[Full Privacy Policy](https://nellachocolate.github.io/Chinese_Dyslexia_Reader/privacy-policy.html)**

---

## Dictionary Credits

- **[CC-CEDICT](https://cc-cedict.org/wiki/)** — Community maintained Chinese-English dictionary, licensed under Creative Commons Attribution-Share Alike 3.0
- **[mapull/chinese-dictionary](https://github.com/mapull/chinese-dictionary)** — Chinese-language word and character dictionary with 300,000+ entries

---

## Project Structure

```
ChineseDyslexiaReader/
├── manifest.json          # Extension manifest (MV3)
├── content.js             # Core logic: all 7 features
├── content.css            # Injected styles (pipeline, tooltip, highlight)
├── shared.js              # Settings helpers (chrome.storage)
├── background.js          # Service worker (OpenAI proxy)
├── popup.html / popup.js  # Toolbar popup UI
├── options.html / options.js  # Options page (API key, etc.)
├── setup.js               # One-time dictionary download script
├── privacy-policy.html    # Hosted privacy policy
├── assets/
│   └── icons/             # Extension icons (16, 32, 48, 128px)
└── vendor/                # Generated by setup.js (not in repo)
    ├── zhdict.json
    ├── cedict.json
    └── pinyin-pro.js
```

---

## License

MIT License. See [LICENSE](LICENSE) for details.
