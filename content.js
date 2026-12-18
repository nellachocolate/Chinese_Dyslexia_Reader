/* ================================================================
   content.js  -  Chinese Dyslexia Reader  -  Content Script
   ================================================================
   Features:
   1. 逐字高亮朗读   (Click-to-read with character highlighting)
   2. 词语拆分断句    (Word segmentation with visual spacing)
   3. 大字模式/高对比度 (Large text / high contrast modes)
   4. 多音字拼音标注   (Pinyin annotation above characters)
   5. 简化句式替换难词  (AI text simplification)
   6. 鼠标悬停解释     (Hover word explanation)
   7. 语音朗读整个网页  (Full page TTS)
   8. 聚焦当前行       (Line focus: dims everything except the current line)
   9. 字源演变         (Character origin card on hover, see evolution.js)
   ================================================================ */

(function () {
  "use strict";

  // ========== Guard ==========
  if (!document.documentElement || !document.body) return;

  const shared = globalThis.ChineseDyslexiaShared;
  if (!shared) {
    console.error("[CDR] shared.js not loaded");
    return;
  }

  // ========== Constants ==========
  const CHINESE_CHAR_RE = /[\u4e00-\u9fff\u3400-\u4dbf]/;
  const CHINESE_PUNCT_RE = /[。！？，、；：""''（）【】《》「」『』—…·\u3000]/;
  const SENTENCE_END_RE = /[。！？\n]/;
  // Pictograph origin data from evolution.js (loaded before this script)
  const EVOLUTION = globalThis.CDR_EVOLUTION || {};

  const SKIP_TAGS = new Set([
    "SCRIPT", "STYLE", "NOSCRIPT", "IFRAME", "OBJECT", "EMBED",
    "SVG", "CANVAS", "VIDEO", "AUDIO", "CODE", "PRE", "TEXTAREA", "INPUT",
  ]);

  // ========== State ==========
  const state = {
    settings: null,
    pageEnabled: false,

    // Click-to-read (overlay-based, non-destructive)
    readingOverlays: [],       // array of overlay divs
    readingCharData: null,     // [{ char, overlay, range }] for live scroll-sync
    readingReflowRaf: 0,       // rAF handle for debounced scroll/resize updates
    readingId: 0,              // incremented to cancel stale readings
    readingActive: false,      // true while a read-aloud is in progress
    readingFocusIdx: -1,       // charData index of the token being spoken (line focus follows it)

    // Line focus (聚焦当前行)
    lastMouseX: -1,            // last pointer position over the page, viewport coords
    lastMouseY: -1,
    focusRaf: 0,               // rAF handle for debounced band updates
    focusVisible: false,

    // Hover explain
    hoverTimer: null,
    hoverToken: 0,

    // Unified word pipeline (shared by segmentation, pinyin, hover)
    pipelineNodes: [],         // { original, replacement } for teardown
    pipelineObserver: null,
    pipelineActive: false,
    performingPipelineMutation: false,
    pipelineBuiltWithPinyin: false,
    tooltipDismissTimer: null,

    // Full-page TTS
    fullPagePlaying: false,
    fullPageUtterance: null,
    fullPageChunks: null,
    fullPageChunkIdx: 0,

    // AI simplify
    simplifyBusy: false,
    lastSelectionText: "",
    lastSelectionRect: null,

    // Readability
    readabilityObserver: null,
    appliedTextScale: 100,
    appliedLineSpacing: 100,

    // Speech
    speechRequestId: 0,

    // Dictionaries
    zhDict: null,          // Chinese-Chinese (from zhdict.json)
    cedictDict: null,      // CC-CEDICT English fallback (from cedict.json)
  };

  // ========== UI Root ==========
  const root = document.createElement("div");
  root.id = "cdr-root";
  document.body.appendChild(root);

  // -- Tooltip (hover explain) --
  const tooltip = document.createElement("div");
  tooltip.className = "cdr-tooltip cdr-hidden";
  root.appendChild(tooltip);

  // -- Line-focus band: everything outside it is dimmed by its box-shadow --
  const focusBand = document.createElement("div");
  focusBand.className = "cdr-focus-band cdr-hidden";
  root.appendChild(focusBand);

  // -- Simplify button --
  const simplifyBtn = document.createElement("button");
  simplifyBtn.className = "cdr-simplify-btn cdr-hidden";
  simplifyBtn.textContent = "AI 简化";
  root.appendChild(simplifyBtn);

  // -- Simplify result panel --
  const simplifyPanel = document.createElement("div");
  simplifyPanel.className = "cdr-simplify-panel cdr-hidden";
  root.appendChild(simplifyPanel);

  // -- Full-page TTS controls --
  const ttsBar = document.createElement("div");
  ttsBar.className = "cdr-tts-bar cdr-hidden";
  ttsBar.innerHTML = `
    <button class="cdr-tts-play" title="朗读/暂停">&#9654; 朗读网页</button>
    <button class="cdr-tts-stop" title="停止">&#9632; 停止</button>
    <span class="cdr-tts-status"></span>
  `;
  root.appendChild(ttsBar);

  // ========== Init ==========
  async function init() {
    state.settings = await shared.getStoredSettings();
    loadDictionaries(); // start loading dictionaries in background
    applyPageState();
    bindEvents();
  }

  /** Load dictionaries from extension bundle. */
  async function loadDictionaries() {
    // Load Chinese-Chinese dictionary (primary, for Chinese kids)
    try {
      const zhUrl = chrome.runtime.getURL("vendor/zhdict.json");
      const zhResp = await fetch(zhUrl);
      if (zhResp.ok) {
        state.zhDict = await zhResp.json();
        console.log("[CDR] Chinese dict loaded:", Object.keys(state.zhDict).length, "entries");
      }
    } catch (e) {
      console.warn("[CDR] Could not load zhdict.json. Run: node setup.js");
    }

    // Load CC-CEDICT (fallback English + pinyin supplement)
    try {
      const ceUrl = chrome.runtime.getURL("vendor/cedict.json");
      const ceResp = await fetch(ceUrl);
      if (ceResp.ok) {
        state.cedictDict = await ceResp.json();
        console.log("[CDR] CC-CEDICT loaded:", Object.keys(state.cedictDict).length, "entries");
      }
    } catch (e) {
      console.warn("[CDR] Could not load cedict.json. Run: node setup.js");
    }

    // If pipeline features were enabled before dictionaries loaded, re-apply now
    if (state.pageEnabled && needsPipeline() && !state.pipelineActive) {
      enablePipeline();
      updatePipelineCSS();
    }
  }

  /** Look up a word in the local dictionaries.
   *  Tries longest match first (4, 3, 2, 1 chars).
   *  Prefers Chinese definitions; falls back to CC-CEDICT English. */
  function lookupWord(text, offset) {
    // Try longest match first
    for (let len = 4; len >= 1; len--) {
      const result = tryLookup(text, offset, len);
      if (result) return result;
      // Also try starting one character earlier (we might be mid-word)
      if (offset > 0 && len >= 2) {
        const result2 = tryLookup(text, offset - 1, len);
        if (result2) return result2;
      }
    }
    return null;
  }

  function tryLookup(text, start, len) {
    const word = text.slice(start, start + len);
    if (word.length !== len) return null;

    // Try Chinese dictionary first
    if (state.zhDict && state.zhDict[word]) {
      const entry = state.zhDict[word];
      // Supplement pinyin from CC-CEDICT if zhDict doesn't have it
      let pinyin = entry.p || "";
      if (!pinyin && state.cedictDict && state.cedictDict[word]) {
        pinyin = state.cedictDict[word].p || "";
      }
      return { word, pinyin, definition: entry.d || "", lang: "zh" };
    }

    // Fall back to CC-CEDICT (English) but still mark as fallback
    if (state.cedictDict && state.cedictDict[word]) {
      const entry = state.cedictDict[word];
      return { word, pinyin: entry.p || "", definition: entry.e || "", lang: "en" };
    }

    return null;
  }

  // ========== Apply All Feature States ==========
  function applyPageState() {
    const s = state.settings;
    if (!state.pageEnabled) {
      teardownAll();
      return;
    }

    // High contrast mode
    applyHighContrast(s.highContrastMode);

    // Large text / readability
    // Auto-scale line spacing with text size; add extra when pinyin is on
    let textScale = s.largeTextMode ? 150 : s.textScale;
    let lineSpacing = s.largeTextMode ? 150 : s.lineSpacing;
    if (textScale > 100) {
      const autoSpacing = 100 + (textScale - 100) * 1.5;
      lineSpacing = Math.max(lineSpacing, autoSpacing);
    }
    if (s.pinyinAnnotation) {
      // Pinyin needs roughly 60% extra line height, scaled with text size
      const pinyinSpacing = 100 + textScale * 0.6;
      lineSpacing = Math.max(lineSpacing, pinyinSpacing);
    }
    applyReadability(textScale, lineSpacing);

    // Line focus: dim everything except the current line
    if (s.lineFocus) {
      scheduleFocusUpdate();
    } else {
      hideFocusBand();
    }

    // Unified word pipeline (segmentation + pinyin + hover all share this)
    // Must rebuild if pinyin toggle changed (DOM structure differs with/without <rt>)
    if (needsPipeline()) {
      const wantsPinyin = s.pinyinAnnotation && !!globalThis.pinyinPro;
      const pipelineHasPinyin = state.pipelineBuiltWithPinyin || false;
      if (state.pipelineActive && wantsPinyin !== pipelineHasPinyin) {
        disablePipeline(); // tear down and rebuild with new pinyin state
      }
      state.pipelineBuiltWithPinyin = wantsPinyin;
      enablePipeline();
      updatePipelineCSS();
    } else {
      disablePipeline();
    }

    // Hide tooltip when both hover features are off
    if (!s.hoverExplain && !s.charEvolution) {
      hideTooltip();
    }

    // Click-to-read: if toggled OFF mid-reading, stop TTS and clear overlays
    if (!s.clickToRead && state.readingActive) {
      ++state.readingId;
      window.speechSynthesis.cancel();
      clearReadingOverlays();
    }

    // Full-page TTS bar
    if (s.fullPageTTS) {
      ttsBar.classList.remove("cdr-hidden");
    } else {
      ttsBar.classList.add("cdr-hidden");
      stopFullPageTTS();
    }
  }

  function teardownAll() {
    disablePipeline();
    stopFullPageTTS();
    hideTooltip();
    hideSimplifyUI();
    removeHighContrast();
    restoreReadability();
    ++state.readingId;
    window.speechSynthesis.cancel();
    clearReadingOverlays();
    hideFocusBand();
    ttsBar.classList.add("cdr-hidden");
  }

  // ========== EVENT BINDING ==========
  function bindEvents() {
    // Click: read character / sentence
    document.addEventListener("click", onDocumentClick, true);

    // Hover: word explanation
    document.addEventListener("mousemove", onMouseMove, true);

    // Auto-dismiss tooltip when mouse leaves it
    tooltip.addEventListener("mouseleave", () => {
      state.tooltipDismissTimer = setTimeout(() => hideTooltip(), 400);
    });
    tooltip.addEventListener("mouseenter", () => {
      clearTimeout(state.tooltipDismissTimer);
    });

    // Selection: show simplify button
    document.addEventListener("selectionchange", onSelectionChange, true);

    // Simplify button click
    simplifyBtn.addEventListener("click", onSimplifyClick);

    // Full-page TTS buttons
    ttsBar.querySelector(".cdr-tts-play").addEventListener("click", onTTSPlayClick);
    ttsBar.querySelector(".cdr-tts-stop").addEventListener("click", onTTSStopClick);

    // Escape to close everything
    document.addEventListener("keydown", onKeyDown, true);

    // Keep click-to-read highlight aligned with the text while the page moves
    window.addEventListener("scroll", scheduleReadingOverlayUpdate, true);
    window.addEventListener("resize", scheduleReadingOverlayUpdate, true);

    // Keep the line-focus band on the right line while the page moves
    window.addEventListener("scroll", scheduleFocusUpdate, true);
    window.addEventListener("resize", scheduleFocusUpdate, true);

    // Settings changes
    chrome.storage.onChanged.addListener(onStorageChanged);

    // Messages from popup
    chrome.runtime.onMessage.addListener(onRuntimeMessage);
  }

  // ========== FEATURE 1: Click-to-Read (逐字高亮朗读) ==========
  // Uses non-destructive overlay divs so the page DOM is never modified.

  function onDocumentClick(e) {
    if (!state.pageEnabled || !state.settings.clickToRead) return;
    if (isInsideExtUI(e.target)) return;
    if (isInteractive(e.target)) return;

    // If a reading is already in progress, just stop it.
    // This gives "click anywhere to stop" behavior.
    if (state.readingActive) {
      ++state.readingId;
      window.speechSynthesis.cancel();
      clearReadingOverlays();
      return;
    }

    // Find the text node and character position under click
    const pos = getCaretPositionFromPoint(e.clientX, e.clientY);
    if (!pos || !pos.node || pos.node.nodeType !== Node.TEXT_NODE) return;

    const text = pos.node.textContent;
    if (!text || !text.trim()) return;

    // Get the sentence around the clicked position
    const sentenceRange = getSentenceRange(pos.node, pos.offset);
    if (!sentenceRange) return;

    const sentenceText = sentenceRange.toString().trim();
    if (!sentenceText) return;

    // Highlight and read the sentence character by character
    readSentenceByChar(sentenceRange, sentenceText);
  }

  function readSentenceByChar(range, text) {
    // Always clean up any previous reading first
    clearReadingOverlays();
    window.speechSynthesis.cancel();

    // Assign a unique reading ID so stale callbacks are ignored
    const thisReadingId = ++state.readingId;
    state.readingActive = true;

    // Build overlay highlights for each character using Range rects
    // This does NOT modify the DOM at all.
    const charData = buildCharOverlays(range, text);
    if (!charData.length) {
      state.readingActive = false;
      return;
    }

    // Tokenize text into speech units:
    //   - each Chinese character = one zh-CN token
    //   - runs of English letters (with interior hyphens/apostrophes) = one en-US token
    //   - runs of digits (with interior . or ,) = one zh-CN token (read in Chinese)
    //   - everything else = skip token (highlighted briefly, not spoken)
    const tokens = tokenizeForSpeech(text);
    if (!tokens.length) {
      clearReadingOverlays();
      state.readingActive = false;
      return;
    }

    let tokenIdx = 0;

    function readNext() {
      // Check if this reading was cancelled
      if (thisReadingId !== state.readingId) return;

      if (tokenIdx >= tokens.length) {
        clearReadingOverlays();
        state.readingActive = false;
        return;
      }

      const token = tokens[tokenIdx];

      // Update highlights: dim all, light up every char in the current token
      charData.forEach((cd, i) => {
        if (cd.overlay) {
          cd.overlay.className = (i >= token.start && i <= token.end)
            ? "cdr-char-overlay cdr-char-active"
            : "cdr-char-overlay";
        }
      });

      // Line focus follows the token being spoken
      state.readingFocusIdx = token.start;
      scheduleFocusUpdate();

      if (!token.speak) {
        setTimeout(() => {
          tokenIdx++;
          readNext();
        }, 80);
        return;
      }

      const utter = new SpeechSynthesisUtterance(token.text);
      utter.lang = token.lang;
      // Read rate fresh from state.settings so slider changes apply immediately
      utter.rate = state.settings.ttsRate;

      const voice = token.lang === "zh-CN"
        ? pickChineseVoice(state.settings.ttsVoice)
        : pickEnglishVoice();
      if (voice) utter.voice = voice;

      utter.onend = () => {
        tokenIdx++;
        readNext();
      };
      utter.onerror = () => {
        tokenIdx++;
        readNext();
      };

      window.speechSynthesis.speak(utter);
    }

    readNext();
  }

  /** Split sentence text into speech tokens covering Chinese, English, and numbers. */
  function tokenizeForSpeech(text) {
    const tokens = [];
    const EN_WORD_RE = /^[A-Za-z]+(?:['\u2019\-][A-Za-z]+)*/;
    const NUM_RE = /^\d+(?:[.,]\d+)*/;

    let i = 0;
    while (i < text.length) {
      const ch = text[i];

      if (CHINESE_CHAR_RE.test(ch)) {
        tokens.push({ start: i, end: i, text: ch, lang: "zh-CN", speak: true });
        i++;
        continue;
      }

      // English word (letters, with optional interior hyphens/apostrophes)
      const wordMatch = text.slice(i).match(EN_WORD_RE);
      if (wordMatch) {
        const w = wordMatch[0];
        tokens.push({ start: i, end: i + w.length - 1, text: w, lang: "en-US", speak: true });
        i += w.length;
        continue;
      }

      // Number (digits, with optional . or , separators) — read in Chinese
      const numMatch = text.slice(i).match(NUM_RE);
      if (numMatch) {
        const n = numMatch[0];
        tokens.push({ start: i, end: i + n.length - 1, text: n, lang: "zh-CN", speak: true });
        i += n.length;
        continue;
      }

      // Punctuation / whitespace / anything else: skip, but still advance the highlight
      tokens.push({ start: i, end: i, text: ch, speak: false });
      i++;
    }

    return tokens;
  }

  /** Create viewport-positioned overlay divs for each character in the range.
   *  Overlays live inside the position:fixed #cdr-root, so we use raw
   *  rect.left/top (NOT window.scrollX/Y) and recompute on scroll/resize. */
  function buildCharOverlays(sentenceRange, text) {
    const charData = [];
    const textNode = sentenceRange.startContainer;
    const startOff = sentenceRange.startOffset;

    for (let i = 0; i < text.length; i++) {
      const ch = text[i];

      // Create a Range spanning just this one character
      try {
        const charRange = document.createRange();
        charRange.setStart(textNode, startOff + i);
        charRange.setEnd(textNode, startOff + i + 1);
        const rects = charRange.getClientRects();

        if (rects.length > 0) {
          const rect = rects[0];
          const overlay = document.createElement("div");
          overlay.className = "cdr-char-overlay";
          overlay.style.left = rect.left + "px";
          overlay.style.top = rect.top + "px";
          overlay.style.width = rect.width + "px";
          overlay.style.height = rect.height + "px";
          root.appendChild(overlay);
          state.readingOverlays.push(overlay);
          charData.push({ char: ch, overlay, range: charRange });
        } else {
          charData.push({ char: ch, overlay: null, range: charRange });
        }
      } catch (e) {
        charData.push({ char: ch, overlay: null, range: null });
      }
    }

    state.readingCharData = charData;
    return charData;
  }

  /** Recompute overlay positions from the stored Ranges. Runs on scroll/resize
   *  so the highlight follows the text as the page moves or reflows. */
  function updateReadingOverlayPositions() {
    if (!state.readingActive || !state.readingCharData) return;
    for (const cd of state.readingCharData) {
      if (!cd.overlay || !cd.range) continue;
      try {
        const rects = cd.range.getClientRects();
        if (rects.length > 0) {
          const rect = rects[0];
          cd.overlay.style.left = rect.left + "px";
          cd.overlay.style.top = rect.top + "px";
          cd.overlay.style.width = rect.width + "px";
          cd.overlay.style.height = rect.height + "px";
          cd.overlay.style.display = "";
        } else {
          cd.overlay.style.display = "none";
        }
      } catch (e) { /* range detached */ }
    }
  }

  function scheduleReadingOverlayUpdate() {
    if (!state.readingActive || state.readingReflowRaf) return;
    state.readingReflowRaf = requestAnimationFrame(() => {
      state.readingReflowRaf = 0;
      updateReadingOverlayPositions();
    });
  }

  /** Remove all overlay divs. Safe to call at any time. */
  function clearReadingOverlays() {
    for (const el of state.readingOverlays) {
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    state.readingOverlays = [];
    state.readingCharData = null;
    state.readingActive = false;
    if (state.readingReflowRaf) {
      cancelAnimationFrame(state.readingReflowRaf);
      state.readingReflowRaf = 0;
    }
    state.readingFocusIdx = -1;
    scheduleFocusUpdate(); // hand the focus band back to the pointer
  }

  // ========== FEATURE 8: Line Focus (聚焦当前行) ==========
  // A single fixed div whose oversized box-shadow dims everything outside it.
  // Idle: the clear band follows the text line under the pointer.
  // During click-to-read: it follows the line being spoken instead.

  function scheduleFocusUpdate() {
    if (state.focusRaf) return;
    state.focusRaf = requestAnimationFrame(() => {
      state.focusRaf = 0;
      updateFocusBand();
    });
  }

  function updateFocusBand() {
    if (!state.pageEnabled || !state.settings || !state.settings.lineFocus) {
      hideFocusBand();
      return;
    }

    // While reading aloud, follow the character being spoken
    if (state.readingActive && state.readingCharData && state.readingFocusIdx >= 0) {
      const cd = state.readingCharData[state.readingFocusIdx];
      if (cd && cd.range) {
        const rect = firstRect(cd.range);
        if (rect) { setFocusBand(rect); return; }
      }
    }

    // Otherwise follow the text line under the pointer
    if (state.lastMouseX < 0) return; // no pointer position yet; keep whatever is shown
    const rect = lineRectAtPoint(state.lastMouseX, state.lastMouseY);
    if (rect) setFocusBand(rect);
  }

  /** Line box of the text character under (x, y); null when the pointer is
   *  not over page text, so the band simply stays where it was. */
  function lineRectAtPoint(x, y) {
    const pos = getCaretPositionFromPoint(x, y);
    if (!pos || !pos.node || pos.node.nodeType !== Node.TEXT_NODE) return null;
    if (isInsideExtUI(pos.node.parentElement)) return null;
    const text = pos.node.textContent;
    if (!text || !text.trim()) return null;
    try {
      const off = Math.max(0, Math.min(pos.offset, text.length - 1));
      const r = document.createRange();
      r.setStart(pos.node, off);
      r.setEnd(pos.node, off + 1);
      const rect = firstRect(r);
      if (!rect) return null;
      // The caret snaps to the nearest text; ignore hits more than a line away
      const tolerance = Math.max(rect.height, 16);
      if (y < rect.top - tolerance || y > rect.bottom + tolerance) return null;
      return rect;
    } catch (e) {
      return null;
    }
  }

  function firstRect(range) {
    try {
      const rects = range.getClientRects();
      return rects.length ? rects[0] : null;
    } catch (e) {
      return null;
    }
  }

  function setFocusBand(rect) {
    const h = Math.max(1, rect.height);
    // Headroom for pinyin above the characters when annotation is on
    const padTop = state.settings.pinyinAnnotation ? h * 0.7 + 4 : 4;
    let top = rect.top - padTop;
    let bottom = rect.bottom + 4;
    const minHeight = 22;
    if (bottom - top < minHeight) {
      const extra = (minHeight - (bottom - top)) / 2;
      top -= extra;
      bottom += extra;
    }
    focusBand.style.top = top + "px";
    focusBand.style.height = (bottom - top) + "px";
    if (!state.focusVisible) {
      focusBand.classList.remove("cdr-hidden");
      state.focusVisible = true;
    }
  }

  function hideFocusBand() {
    if (state.focusRaf) {
      cancelAnimationFrame(state.focusRaf);
      state.focusRaf = 0;
    }
    if (!state.focusVisible) return;
    focusBand.classList.add("cdr-hidden");
    state.focusVisible = false;
  }

  // ========== UNIFIED WORD PIPELINE ==========
  // Shared by segmentation, pinyin, and hover. Segments text into dictionary
  // words, wraps each in a <span class="cdr-word" data-word="...">, and
  // optionally adds per-character <ruby> with pinyin inside.
  //
  // Segmentation = CSS gap between .cdr-word spans (toggle class)
  // Pinyin = <rt> visibility (toggle class)
  // Hover = reads data-word attribute from nearest .cdr-word ancestor

  /** Check if any pipeline-dependent feature is on */
  function needsPipeline() {
    const s = state.settings;
    return s && (s.wordSegmentation || s.pinyinAnnotation || s.hoverExplain);
  }

  function enablePipeline() {
    if (state.pipelineActive) return;
    if (!state.cedictDict && !state.zhDict) {
      console.warn("[CDR] Dictionaries not loaded yet, deferring pipeline.");
      return;
    }
    state.pipelineActive = true;

    processPipeline(document.body);

    state.pipelineObserver = new MutationObserver((mutations) => {
      if (state.performingPipelineMutation) return;
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE && !isInsideExtUI(node)) {
            processPipeline(node);
          }
        }
      }
    });
    state.pipelineObserver.observe(document.body, { childList: true, subtree: true });
  }

  function disablePipeline() {
    if (state.pipelineObserver) {
      state.pipelineObserver.disconnect();
      state.pipelineObserver = null;
    }
    // Restore original text nodes
    for (const { original, replacement } of state.pipelineNodes) {
      try {
        if (replacement.parentNode) {
          replacement.parentNode.replaceChild(original, replacement);
        }
      } catch (e) { /* already removed */ }
    }
    state.pipelineNodes = [];
    state.pipelineActive = false;

    // Remove pipeline CSS
    const pStyle = document.getElementById("cdr-pipeline-style");
    if (pStyle) pStyle.remove();
  }

  function processPipeline(rootEl) {
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        if (shouldSkipNode(node)) return NodeFilter.FILTER_REJECT;
        if (!CHINESE_CHAR_RE.test(node.textContent)) return NodeFilter.FILTER_REJECT;
        if (node.textContent.trim().length < 2) return NodeFilter.FILTER_REJECT;
        if (node.parentElement && node.parentElement.closest(".cdr-word-container")) return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    const textNodes = [];
    while (walker.nextNode()) textNodes.push(walker.currentNode);

    const hasPinyin = globalThis.pinyinPro && state.settings.pinyinAnnotation;

    state.performingPipelineMutation = true;
    for (const node of textNodes) {
      if (!node.parentNode) continue;
      try {
        const originalText = node.textContent;
        const container = buildWordContainer(originalText, hasPinyin);
        if (!container) continue;

        // Store original text for cross-boundary hover lookups
        container.dataset.originalText = originalText;

        const original = node.cloneNode(true);
        node.parentNode.replaceChild(container, node);
        state.pipelineNodes.push({ original, replacement: container });
      } catch (e) { /* skip */ }
    }
    state.performingPipelineMutation = false;
  }

  /**
   * Segment text into words and build DOM:
   * <span class="cdr-word-container">
   *   <span class="cdr-word" data-word="构建">
   *     <ruby class="cdr-ruby-char">构<rt>gòu</rt></ruby>
   *     <ruby class="cdr-ruby-char">建<rt>jiàn</rt></ruby>
   *   </span>
   *   <span class="cdr-word" data-word="网络">...</span>
   * </span>
   */
  function buildWordContainer(text, withPinyin) {
    const words = segmentIntoWords(text);
    if (!words || words.length === 0) return null;

    // Get pinyin for the full text (preserves polyphone context)
    let pinyinArr = null;
    if (withPinyin) {
      pinyinArr = getPinyinForText(text);
    }

    const container = document.createElement("span");
    container.className = "cdr-word-container";

    let charIndex = 0; // tracks position in the original text for pinyin alignment

    for (const word of words) {
      const hasChinese = CHINESE_CHAR_RE.test(word);

      if (!hasChinese) {
        // Non-Chinese text: just add as text node
        container.appendChild(document.createTextNode(word));
        charIndex += [...word].length;
        continue;
      }

      const wordSpan = document.createElement("span");
      wordSpan.className = "cdr-word";
      wordSpan.dataset.word = word;

      const chars = [...word];
      for (let i = 0; i < chars.length; i++) {
        const ch = chars[i];
        const py = pinyinArr ? pinyinArr[charIndex + i] : null;

        if (withPinyin && py && CHINESE_CHAR_RE.test(ch)) {
          const ruby = document.createElement("ruby");
          ruby.className = "cdr-ruby-char";
          ruby.textContent = ch;
          const rt = document.createElement("rt");
          rt.textContent = py;
          ruby.appendChild(rt);
          wordSpan.appendChild(ruby);
        } else {
          wordSpan.appendChild(document.createTextNode(ch));
        }
      }

      container.appendChild(wordSpan);
      charIndex += chars.length;
    }

    return container;
  }

  /**
   * Greedy forward maximum matching word segmentation.
   * Returns array of word strings (Chinese words + non-Chinese chunks).
   */
  function segmentIntoWords(text) {
    const MAX_WORD_LEN = 6;
    const words = [];
    let i = 0;
    const chars = [...text];

    while (i < chars.length) {
      const ch = chars[i];

      // Non-Chinese: accumulate into a single chunk
      if (!CHINESE_CHAR_RE.test(ch)) {
        let chunk = ch;
        i++;
        while (i < chars.length && !CHINESE_CHAR_RE.test(chars[i])) {
          chunk += chars[i];
          i++;
        }
        words.push(chunk);
        continue;
      }

      // Chinese: greedy longest match against dictionaries
      let matched = false;
      for (let len = Math.min(MAX_WORD_LEN, chars.length - i); len >= 2; len--) {
        const candidate = chars.slice(i, i + len).join("");
        // Verify all chars are Chinese
        let allChinese = true;
        for (let c = 0; c < len; c++) {
          if (!CHINESE_CHAR_RE.test(chars[i + c])) { allChinese = false; break; }
        }
        if (!allChinese) continue;

        if ((state.cedictDict && state.cedictDict[candidate]) ||
            (state.zhDict && state.zhDict[candidate])) {
          words.push(candidate);
          i += len;
          matched = true;
          break;
        }
      }

      if (!matched) {
        words.push(ch);
        i++;
      }
    }

    return words;
  }

  /** Update pipeline CSS based on which features are active */
  function updatePipelineCSS() {
    let css = "";
    const s = state.settings;

    // Segmentation: visible gaps between words
    if (s.wordSegmentation) {
      css += `.cdr-word { margin-right: 0.15em; }\n`;
    }

    // Pinyin: show/hide rt elements
    if (s.pinyinAnnotation) {
      css += `.cdr-word-container .cdr-ruby-char rt { display: block !important; }\n`;
      css += `.cdr-word-container { letter-spacing: 0.1em; }\n`;
    } else {
      css += `.cdr-word-container .cdr-ruby-char rt { display: none !important; }\n`;
    }

    let style = document.getElementById("cdr-pipeline-style");
    if (!style) {
      style = document.createElement("style");
      style.id = "cdr-pipeline-style";
      document.head.appendChild(style);
    }
    style.textContent = css;
  }

  // ========== FEATURE 3: Large Text / High Contrast (大字模式/高对比度) ==========
  function applyHighContrast(mode) {
    removeHighContrast();
    if (!mode || mode === "none") return;

    const colors = {
      cream: { bg: "#FFF8E7", text: "#333300", link: "#0055AA" },
      blue:  { bg: "#E6F0FF", text: "#002244", link: "#0044CC" },
      green: { bg: "#E8F5E9", text: "#1B3A1B", link: "#2E7D32" },
    };

    const c = colors[mode];
    if (!c) return;

    document.documentElement.setAttribute("data-cdr-contrast", mode);
    const style = document.createElement("style");
    style.id = "cdr-contrast-style";
    style.textContent = `
      html[data-cdr-contrast="${mode}"],
      html[data-cdr-contrast="${mode}"] body {
        background-color: ${c.bg} !important;
        color: ${c.text} !important;
      }
      html[data-cdr-contrast="${mode}"] a {
        color: ${c.link} !important;
      }
      html[data-cdr-contrast="${mode}"] * {
        border-color: ${mode === "dark" ? "#333" : "#ccc"} !important;
      }
    `;
    document.head.appendChild(style);
  }

  function removeHighContrast() {
    document.documentElement.removeAttribute("data-cdr-contrast");
    const existing = document.getElementById("cdr-contrast-style");
    if (existing) existing.remove();
  }

  // Text-bearing elements whose font-size we scale individually.
  // We skip layout-only elements (div, section, nav, header, etc.)
  // to avoid breaking grid/flex widths that inherit from font-size.
  const TEXT_TAGS = new Set([
    "P", "SPAN", "A", "LI", "TD", "TH", "H1", "H2", "H3", "H4", "H5", "H6",
    "LABEL", "STRONG", "EM", "B", "I", "U", "SMALL", "BIG", "BLOCKQUOTE",
    "FIGCAPTION", "CAPTION", "DT", "DD", "CITE", "Q", "ABBR", "TIME",
    "SUMMARY", "DETAILS", "MARK",
  ]);

  function applyReadability(textScale, lineSpacing) {
    if (textScale === state.appliedTextScale && lineSpacing === state.appliedLineSpacing) return;

    restoreReadability();

    state.appliedTextScale = textScale;
    state.appliedLineSpacing = lineSpacing;

    if (textScale === 100 && lineSpacing === 100) return;

    const scaleFactor = textScale / 100;
    const lsFactor = lineSpacing / 100;

    // Collect all target elements first (no style reads/writes yet)
    const elements = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT, {
      acceptNode(node) {
        if (SKIP_TAGS.has(node.tagName)) return NodeFilter.FILTER_REJECT;
        if (isInsideExtUI(node)) return NodeFilter.FILTER_REJECT;
        if (!TEXT_TAGS.has(node.tagName)) return NodeFilter.FILTER_SKIP;
        if (node.dataset.cdrOrigFs) return NodeFilter.FILTER_SKIP;
        if (node.classList.contains("cdr-word-container") || node.closest(".cdr-word-container")) return NodeFilter.FILTER_SKIP;
        return NodeFilter.FILTER_ACCEPT;
      },
    });
    while (walker.nextNode()) elements.push(walker.currentNode);

    // Batch READ: read all computed styles in one pass (single layout calc)
    const readings = [];
    for (const el of elements) {
      const computed = getComputedStyle(el);
      readings.push({
        el,
        fs: parseFloat(computed.fontSize),
        lh: computed.lineHeight,
      });
    }

    // Batch WRITE: apply all changes without triggering reflows between reads
    for (const { el, fs, lh } of readings) {
      if (textScale !== 100 && fs > 0) {
        el.dataset.cdrOrigFs = fs;
        el.style.setProperty("font-size", (fs * scaleFactor) + "px", "important");
      }
      if (lineSpacing !== 100 && fs > 0) {
        if (lh && lh !== "normal") {
          const lhPx = parseFloat(lh);
          if (lhPx > 0) {
            el.dataset.cdrOrigLh = lhPx;
            el.style.setProperty("line-height", (lhPx * lsFactor) + "px", "important");
          }
        } else {
          el.dataset.cdrOrigLh = "normal";
          el.style.setProperty("line-height", (fs * 1.5 * lsFactor) + "px", "important");
        }
      }
    }

    // Watch for dynamically added elements
    if (!state.readabilityObserver) {
      state.readabilityObserver = new MutationObserver((mutations) => {
        const newEls = [];
        for (const m of mutations) {
          for (const node of m.addedNodes) {
            if (node.nodeType === Node.ELEMENT_NODE && !isInsideExtUI(node)) {
              // Collect text elements inside the new node
              if (TEXT_TAGS.has(node.tagName) && !node.dataset.cdrOrigFs &&
                  !node.classList.contains("cdr-word-container") && !node.closest(".cdr-word-container")) {
                newEls.push(node);
              }
              for (const child of node.querySelectorAll([...TEXT_TAGS].map(t => t.toLowerCase()).join(","))) {
                if (!child.dataset.cdrOrigFs && !child.classList.contains("cdr-word-container") && !child.closest(".cdr-word-container")) {
                  newEls.push(child);
                }
              }
            }
          }
        }
        if (!newEls.length) return;
        const newReadings = newEls.map(el => {
          const c = getComputedStyle(el);
          return { el, fs: parseFloat(c.fontSize), lh: c.lineHeight };
        });
        for (const { el, fs, lh } of newReadings) {
          if (state.appliedTextScale !== 100 && fs > 0) {
            el.dataset.cdrOrigFs = fs;
            el.style.setProperty("font-size", (fs * (state.appliedTextScale / 100)) + "px", "important");
          }
          if (state.appliedLineSpacing !== 100 && fs > 0) {
            const lf = state.appliedLineSpacing / 100;
            if (lh && lh !== "normal") {
              const lhPx = parseFloat(lh);
              if (lhPx > 0) { el.dataset.cdrOrigLh = lhPx; el.style.setProperty("line-height", (lhPx * lf) + "px", "important"); }
            } else {
              el.dataset.cdrOrigLh = "normal"; el.style.setProperty("line-height", (fs * 1.5 * lf) + "px", "important");
            }
          }
        }
      });
      state.readabilityObserver.observe(document.body, { childList: true, subtree: true });
    }
  }

  function restoreReadability() {
    if (state.readabilityObserver) {
      state.readabilityObserver.disconnect();
      state.readabilityObserver = null;
    }
    const scaled = document.querySelectorAll("[data-cdr-orig-fs], [data-cdr-orig-lh]");
    for (const el of scaled) {
      if (el.dataset.cdrOrigFs) { el.style.removeProperty("font-size"); delete el.dataset.cdrOrigFs; }
      if (el.dataset.cdrOrigLh) { el.style.removeProperty("line-height"); delete el.dataset.cdrOrigLh; }
    }
    state.appliedTextScale = 100;
    state.appliedLineSpacing = 100;
  }

  // ========== Pinyin helper (used by pipeline) ==========
  function getPinyinForText(text) {
    const lib = globalThis.pinyinPro;
    if (!lib || !lib.pinyin) return null;
    return lib.pinyin(text, { type: "array", toneType: "symbol" });
  }

  // ========== FEATURE 5: AI Simplify (简化句式替换难词) ==========
  function onSelectionChange() {
    if (!state.pageEnabled || !state.settings.aiSimplify) {
      hideSimplifyUI();
      return;
    }

    const sel = window.getSelection();
    if (!sel || sel.isCollapsed || !sel.rangeCount) {
      // Delay hiding to allow click on button
      setTimeout(() => {
        const currentSel = window.getSelection();
        if (!currentSel || currentSel.isCollapsed) {
          hideSimplifyUI();
        }
      }, 200);
      return;
    }

    const text = sel.toString().trim();
    if (text.length < 6 || !CHINESE_CHAR_RE.test(text)) {
      hideSimplifyUI();
      return;
    }

    state.lastSelectionText = text;
    const range = sel.getRangeAt(0);
    const rect = range.getBoundingClientRect();
    state.lastSelectionRect = rect;

    // Position simplify button
    simplifyBtn.style.top = (rect.bottom + window.scrollY + 8) + "px";
    simplifyBtn.style.left = (rect.right + window.scrollX - 80) + "px";
    simplifyBtn.classList.remove("cdr-hidden");
  }

  async function onSimplifyClick(e) {
    e.preventDefault();
    e.stopPropagation();

    if (state.simplifyBusy || !state.lastSelectionText) return;
    state.simplifyBusy = true;

    simplifyBtn.classList.add("cdr-hidden");

    // Show loading panel
    simplifyPanel.innerHTML = `<div class="cdr-simplify-loading">正在简化中...</div>`;
    positionPanel(simplifyPanel, state.lastSelectionRect);
    simplifyPanel.classList.remove("cdr-hidden");

    try {
      const resp = await chrome.runtime.sendMessage({
        type: "simplify-text",
        text: state.lastSelectionText,
      });

      if (resp && resp.ok && resp.simplified) {
        simplifyPanel.innerHTML = `
          <div class="cdr-simplify-header">简化结果</div>
          <div class="cdr-simplify-text">${escapeHtml(resp.simplified)}</div>
          <div class="cdr-simplify-actions">
            <button class="cdr-simplify-copy">复制</button>
            <button class="cdr-simplify-read">朗读</button>
            <button class="cdr-simplify-close">关闭</button>
          </div>
        `;

        simplifyPanel.querySelector(".cdr-simplify-copy").addEventListener("click", () => {
          navigator.clipboard.writeText(resp.simplified);
          simplifyPanel.querySelector(".cdr-simplify-copy").textContent = "已复制!";
        });

        simplifyPanel.querySelector(".cdr-simplify-read").addEventListener("click", () => {
          speakText(resp.simplified);
        });

        simplifyPanel.querySelector(".cdr-simplify-close").addEventListener("click", () => {
          hideSimplifyUI();
        });
      } else {
        const errMsg = resp?.error || "简化失败，请检查 API Key 设置。";
        simplifyPanel.innerHTML = `
          <div class="cdr-simplify-error">${escapeHtml(errMsg)}</div>
          <button class="cdr-simplify-close" style="margin-top:8px">关闭</button>
        `;
        simplifyPanel.querySelector(".cdr-simplify-close").addEventListener("click", () => {
          hideSimplifyUI();
        });
      }
    } catch (e) {
      simplifyPanel.innerHTML = `
        <div class="cdr-simplify-error">请求失败: ${escapeHtml(e.message)}</div>
        <button class="cdr-simplify-close" style="margin-top:8px">关闭</button>
      `;
      simplifyPanel.querySelector(".cdr-simplify-close").addEventListener("click", () => {
        hideSimplifyUI();
      });
    } finally {
      state.simplifyBusy = false;
    }
  }

  function hideSimplifyUI() {
    simplifyBtn.classList.add("cdr-hidden");
    simplifyPanel.classList.add("cdr-hidden");
    state.lastSelectionText = "";
    state.lastSelectionRect = null;
  }

  // ========== FEATURE 6: Hover Explanation (鼠标悬停解释) ==========
  // Reads data-word from pipeline word spans. Falls back to raw text lookup.
  // Uses zhDict (Chinese) first, CC-CEDICT (English) as fallback, OpenAI last.

  function onMouseMove(e) {
    // Line focus tracks the pointer even when hover-explain is off
    state.lastMouseX = e.clientX;
    state.lastMouseY = e.clientY;
    if (state.pageEnabled && state.settings.lineFocus && !state.readingActive) {
      scheduleFocusUpdate();
    }

    if (!state.pageEnabled || (!state.settings.hoverExplain && !state.settings.charEvolution)) return;

    // If mouse is over the tooltip itself, keep it visible
    if (tooltip.contains(e.target)) {
      clearTimeout(state.tooltipDismissTimer);
      return;
    }

    if (isInsideExtUI(e.target)) return;

    // Start dismiss timer (hides tooltip if mouse doesn't land on something useful)
    clearTimeout(state.tooltipDismissTimer);
    state.tooltipDismissTimer = setTimeout(() => hideTooltip(), 800);

    clearTimeout(state.hoverTimer);
    const token = ++state.hoverToken;

    state.hoverTimer = setTimeout(async () => {
      if (token !== state.hoverToken) return;
      const wantDict = state.settings.hoverExplain;
      const wantEvo = state.settings.charEvolution;

      // The single character under the pointer: drives the origin card and
      // the caret-based dictionary fallback
      let caretText = "";
      let caretOffset = -1;
      let hoveredChar = "";
      const pos = getCaretPositionFromPoint(e.clientX, e.clientY);
      if (pos && pos.node && pos.node.nodeType === Node.TEXT_NODE && !isInsideExtUI(pos.node.parentElement)) {
        caretText = pos.node.textContent || "";
        // The caret only tells us the nearest boundary; pick the glyph box that
        // actually contains the pointer so the right half of 日 is not read as 月
        const idx = charIndexAtPoint(pos.node, pos.offset, e.clientX, e.clientY);
        if (idx >= 0 && CHINESE_CHAR_RE.test(caretText[idx])) {
          caretOffset = idx;
          hoveredChar = caretText[idx];
        }
      }

      // Dictionary entry: pipeline word spans first (original text, so words
      // are found across segmentation boundaries), then the caret text
      let entry = null;
      const wordSpan = e.target.closest ? e.target.closest(".cdr-word") : null;
      if (wantDict) {
        const wordContainer = e.target.closest ? e.target.closest(".cdr-word-container") : null;
        if (wordSpan && wordContainer && wordContainer.dataset.originalText) {
          const originalText = wordContainer.dataset.originalText;
          const idx = getHoveredCharFromWordSpan(wordSpan, wordContainer, e.target);
          if (idx >= 0) entry = lookupWord(originalText, idx);
          if (!entry && wordSpan.dataset.word) entry = lookupWordDirect(wordSpan.dataset.word);
        }
        if (!entry && hoveredChar) entry = lookupWord(caretText, caretOffset);
      }

      // Character origin card (pictographs only)
      const evo = (wantEvo && hoveredChar && EVOLUTION[hoveredChar]) || null;

      if (token !== state.hoverToken) return;
      if (entry || evo) {
        clearTimeout(state.tooltipDismissTimer);
        showTooltip(e.clientX, e.clientY, entry, evo, hoveredChar);
        return;
      }

      // No local match: ask OpenAI if the user has a key (dictionary only)
      if (wantDict && hoveredChar && state.settings.openAiApiKey) {
        const word = (wordSpan && wordSpan.dataset.word) ? wordSpan.dataset.word : caretText.slice(caretOffset, caretOffset + 2);
        if (!word || !CHINESE_CHAR_RE.test(word)) return;
        try {
          const resp = await chrome.runtime.sendMessage({
            type: "explain-word-zh",
            word: word,
            context: caretText.slice(Math.max(0, caretOffset - 20), caretOffset + 20),
          });
          if (token !== state.hoverToken) return;
          if (resp && resp.ok && resp.definition) {
            clearTimeout(state.tooltipDismissTimer);
            showTooltip(e.clientX, e.clientY, {
              word: word,
              pinyin: resp.pinyin || "",
              definition: resp.definition,
              lang: "zh",
            }, null, hoveredChar);
          }
        } catch (err) { /* silently fail */ }
      }
    }, 300);
  }

  /**
   * A caret position names the boundary nearest to the pointer, not the
   * character under it. Check the glyph boxes on both sides of that boundary
   * and return the index of the one containing (x, y), or -1 if neither does.
   */
  function charIndexAtPoint(node, offset, x, y) {
    const len = node.textContent.length;
    for (const i of [offset, offset - 1]) {
      if (i < 0 || i >= len) continue;
      try {
        const r = document.createRange();
        r.setStart(node, i);
        r.setEnd(node, i + 1);
        const rect = r.getClientRects()[0];
        if (rect && x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return i;
      } catch (e) { /* ignore */ }
    }
    return -1;
  }

  /**
   * Find the character index in the original text that corresponds to the
   * hovered element inside a word-container.
   */
  function getHoveredCharFromWordSpan(wordSpan, wordContainer, target) {
    // Walk all child nodes of the container in order, counting characters
    let charOffset = 0;

    for (const child of wordContainer.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        // Non-Chinese text between word spans
        charOffset += [...child.textContent].length;
        continue;
      }

      if (child.classList && child.classList.contains("cdr-word")) {
        const word = child.dataset.word || child.textContent;
        if (child === wordSpan) {
          // Found the hovered word span. Find which character within it.
          const rubyChars = child.querySelectorAll(".cdr-ruby-char");
          if (rubyChars.length > 0) {
            for (let i = 0; i < rubyChars.length; i++) {
              if (rubyChars[i].contains(target)) {
                return charOffset + i;
              }
            }
          }
          // Default: return start of this word
          return charOffset;
        }
        charOffset += [...word].length;
      }
    }

    return -1;
  }

  /** Direct word lookup (used when we already know the word from data-word) */
  function lookupWordDirect(word) {
    if (state.zhDict && state.zhDict[word]) {
      const entry = state.zhDict[word];
      let pinyin = entry.p || "";
      if (!pinyin && state.cedictDict && state.cedictDict[word]) {
        pinyin = state.cedictDict[word].p || "";
      }
      return { word, pinyin, definition: entry.d || "", lang: "zh" };
    }
    if (state.cedictDict && state.cedictDict[word]) {
      const entry = state.cedictDict[word];
      return { word, pinyin: entry.p || "", definition: entry.e || "", lang: "en" };
    }
    return null;
  }

  function showTooltip(x, y, entry, evo, ch) {
    let html = "";
    if (entry) {
      html += `<div class="cdr-tip-word">${escapeHtml(entry.word)}</div>`;
      if (entry.pinyin) {
        html += `<div class="cdr-tip-pinyin">${escapeHtml(entry.pinyin)}</div>`;
      }
      html += `<div class="cdr-tip-explain">${escapeHtml(entry.definition)}</div>`;
      if (entry.lang === "en") {
        html += `<div class="cdr-tip-lang">English</div>`;
      }
    }
    if (evo) {
      // Description on the left, the original (oracle-bone) form on the right.
      // The SVG comes from our own evolution.js, never from page content.
      html += `<div class="cdr-evo${entry ? " cdr-evo-after" : ""}">` +
        `<div class="cdr-evo-text">` +
          `<div class="cdr-evo-title">「${escapeHtml(ch)}」的由来 · ${escapeHtml(evo.meaning || "")}</div>` +
          `<div class="cdr-evo-desc">${escapeHtml(evo.text)}</div>` +
        `</div>` +
        `<div class="cdr-evo-pic">${evo.svg}<div class="cdr-evo-label">${escapeHtml(evo.script || "甲骨文")}</div></div>` +
      `</div>`;
    }
    tooltip.innerHTML = html;

    // Position
    tooltip.style.left = (x + 12) + "px";
    tooltip.style.top = (y + window.scrollY + 20) + "px";
    tooltip.classList.remove("cdr-hidden");

    // Ensure it stays on screen
    requestAnimationFrame(() => {
      const rect = tooltip.getBoundingClientRect();
      if (rect.right > window.innerWidth - 10) {
        tooltip.style.left = (window.innerWidth - rect.width - 10) + "px";
      }
      if (rect.bottom > window.innerHeight - 10) {
        tooltip.style.top = (y + window.scrollY - rect.height - 10) + "px";
      }
    });
  }

  function hideTooltip() {
    tooltip.classList.add("cdr-hidden");
    clearTimeout(state.tooltipDismissTimer);
  }

  // ========== FEATURE 7: Full Page TTS (语音朗读整个网页) ==========
  function onTTSPlayClick() {
    if (state.fullPagePlaying) {
      // Toggle pause/resume
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
        ttsBar.querySelector(".cdr-tts-play").innerHTML = "&#9646;&#9646; 暂停";
        ttsBar.querySelector(".cdr-tts-status").textContent = "朗读中...";
      } else {
        window.speechSynthesis.pause();
        ttsBar.querySelector(".cdr-tts-play").innerHTML = "&#9654; 继续";
        ttsBar.querySelector(".cdr-tts-status").textContent = "已暂停";
      }
      return;
    }

    startFullPageTTS();
  }

  function onTTSStopClick() {
    stopFullPageTTS();
    // Also toggle off the feature in settings so the bar hides
    if (state.settings.fullPageTTS) {
      shared.saveSettings({ fullPageTTS: false });
    }
  }

  function startFullPageTTS() {
    // Extract all visible text from the page
    const textContent = extractPageText(document.body);
    if (!textContent.trim()) {
      ttsBar.querySelector(".cdr-tts-status").textContent = "页面无可读文本";
      return;
    }

    state.fullPagePlaying = true;
    ttsBar.querySelector(".cdr-tts-play").innerHTML = "&#9646;&#9646; 暂停";
    ttsBar.querySelector(".cdr-tts-status").textContent = "朗读中...";

    // Split into chunks (speechSynthesis has limits on text length)
    state.fullPageChunks = splitTextIntoChunks(textContent, 200);
    state.fullPageChunkIdx = 0;
    speakChunks(state.fullPageChunks, 0);
  }

  function speakChunks(chunks, idx) {
    if (idx >= chunks.length || !state.fullPagePlaying) {
      stopFullPageTTS();
      return;
    }

    state.fullPageChunkIdx = idx;

    const utter = new SpeechSynthesisUtterance(chunks[idx]);
    utter.lang = "zh-CN";
    utter.rate = state.settings.ttsRate;
    const voice = pickChineseVoice(state.settings.ttsVoice);
    if (voice) utter.voice = voice;

    const total = chunks.length;
    ttsBar.querySelector(".cdr-tts-status").textContent =
      `朗读中... (${idx + 1}/${total})`;

    utter.onend = () => speakChunks(chunks, idx + 1);
    utter.onerror = () => speakChunks(chunks, idx + 1);

    state.fullPageUtterance = utter;
    window.speechSynthesis.speak(utter);
  }

  /** Restart current chunk with new rate (for real-time speed adjustment) */
  function restartFullPageTTSWithNewRate() {
    if (!state.fullPagePlaying || !state.fullPageChunks) return;
    window.speechSynthesis.cancel();
    // Re-speak from current chunk with updated rate
    speakChunks(state.fullPageChunks, state.fullPageChunkIdx);
  }

  function stopFullPageTTS() {
    state.fullPagePlaying = false;
    state.fullPageChunks = null;
    state.fullPageChunkIdx = 0;
    window.speechSynthesis.cancel();
    ttsBar.querySelector(".cdr-tts-play").innerHTML = "&#9654; 朗读网页";
    ttsBar.querySelector(".cdr-tts-status").textContent = "";
  }

  function extractPageText(el) {
    const parts = [];
    const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, {
      acceptNode(node) {
        // Skip script/style/etc but NOT pipeline word containers
        let parent = node.parentElement;
        while (parent) {
          if (SKIP_TAGS.has(parent.tagName)) return NodeFilter.FILTER_REJECT;
          if (parent.id === "cdr-root") return NodeFilter.FILTER_REJECT;
          parent = parent.parentElement;
        }
        if (!node.textContent.trim()) return NodeFilter.FILTER_REJECT;
        // Skip pinyin <rt> elements (don't read pinyin aloud)
        if (node.parentElement && node.parentElement.tagName === "RT") return NodeFilter.FILTER_REJECT;
        // Check visibility
        const el = node.parentElement;
        if (el) {
          const style = getComputedStyle(el);
          if (style.display === "none" || style.visibility === "hidden") {
            return NodeFilter.FILTER_REJECT;
          }
        }
        return NodeFilter.FILTER_ACCEPT;
      },
    });

    while (walker.nextNode()) {
      parts.push(walker.currentNode.textContent.trim());
    }
    return parts.join("\n");
  }

  function splitTextIntoChunks(text, maxLen) {
    const chunks = [];
    const sentences = text.split(SENTENCE_END_RE);
    let current = "";

    for (const sent of sentences) {
      if ((current + sent).length > maxLen && current) {
        chunks.push(current.trim());
        current = sent;
      } else {
        current += sent;
      }
    }
    if (current.trim()) chunks.push(current.trim());
    return chunks;
  }

  // ========== Utility Functions ==========
  function onKeyDown(e) {
    if (e.key === "Escape") {
      hideTooltip();
      hideSimplifyUI();
      // Cancel reading and clean up overlays
      ++state.readingId; // invalidate any in-progress reading callbacks
      window.speechSynthesis.cancel();
      clearReadingOverlays();
      stopFullPageTTS();
    }
  }

  function onStorageChanged(changes) {
    if (changes[shared.SETTINGS_KEY]) {
      const oldRate = state.settings ? state.settings.ttsRate : null;
      state.settings = shared.normalizeSettings(changes[shared.SETTINGS_KEY].newValue);
      applyPageState();

      // If TTS rate changed mid-speech, restart full-page TTS with new rate
      // (Click-to-read reads the rate fresh per character, so it auto-adjusts)
      if (oldRate !== null && state.settings.ttsRate !== oldRate) {
        if (state.fullPagePlaying) {
          restartFullPageTTSWithNewRate();
        }
      }
    }
  }

  function onRuntimeMessage(msg, sender, sendResponse) {
    if (msg.type === "get-page-state") {
      sendResponse({ pageEnabled: state.pageEnabled });
    } else if (msg.type === "set-page-enabled") {
      state.pageEnabled = Boolean(msg.enabled);
      applyPageState();
      sendResponse({ ok: true });
    }
    return true;
  }

  function getCaretPositionFromPoint(x, y) {
    // Standard API
    if (document.caretPositionFromPoint) {
      const pos = document.caretPositionFromPoint(x, y);
      if (pos) return { node: pos.offsetNode, offset: pos.offset };
    }
    // WebKit fallback
    if (document.caretRangeFromPoint) {
      const range = document.caretRangeFromPoint(x, y);
      if (range) return { node: range.startContainer, offset: range.startOffset };
    }
    return null;
  }

  function getSentenceRange(textNode, offset) {
    const text = textNode.textContent;
    if (!text) return null;

    // Find sentence boundaries
    let start = offset;
    while (start > 0 && !SENTENCE_END_RE.test(text[start - 1])) start--;

    let end = offset;
    while (end < text.length && !SENTENCE_END_RE.test(text[end])) end++;
    // Include the sentence-ending punctuation
    if (end < text.length && SENTENCE_END_RE.test(text[end])) end++;

    if (start >= end) return null;

    const range = document.createRange();
    range.setStart(textNode, start);
    range.setEnd(textNode, end);
    return range;
  }

  function pickChineseVoice(preferred) {
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;

    // Try preferred voice
    if (preferred) {
      const found = voices.find((v) => v.name === preferred);
      if (found) return found;
    }

    // Try Chinese voices
    const zhVoice = voices.find((v) =>
      v.lang.startsWith("zh") || v.lang.startsWith("cmn")
    );
    return zhVoice || null;
  }

  function pickEnglishVoice() {
    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) return null;
    return voices.find((v) => v.lang && v.lang.toLowerCase().startsWith("en")) || null;
  }

  function speakText(text) {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = "zh-CN";
    utter.rate = state.settings.ttsRate;
    const voice = pickChineseVoice(state.settings.ttsVoice);
    if (voice) utter.voice = voice;
    window.speechSynthesis.speak(utter);
  }

  function shouldSkipNode(node) {
    let el = node.nodeType === Node.TEXT_NODE ? node.parentElement : node;
    while (el) {
      if (SKIP_TAGS.has(el.tagName)) return true;
      if (el.id === "cdr-root") return true;
      if (el.classList && el.classList.contains("cdr-word-container")) return true;
      el = el.parentElement;
    }
    return false;
  }

  function isInsideExtUI(el) {
    return el && (el.id === "cdr-root" || el.closest("#cdr-root"));
  }

  function isInteractive(el) {
    if (!el) return false;
    // Walk up the DOM tree to catch clicks inside <a>, <button>, etc.
    let node = el;
    while (node && node !== document.body && node !== document.documentElement) {
      const tag = node.tagName;
      if (tag && ["A", "BUTTON", "INPUT", "TEXTAREA", "SELECT", "LABEL"].includes(tag)) return true;
      if (node.isContentEditable) return true;
      if (node.getAttribute && node.getAttribute("role") === "button") return true;
      if (node.getAttribute && node.getAttribute("role") === "link") return true;
      if (node.getAttribute && node.getAttribute("onclick")) return true;
      node = node.parentElement;
    }
    return false;
  }

  function positionPanel(panel, rect) {
    if (!rect) return;
    panel.style.top = (rect.bottom + window.scrollY + 10) + "px";
    panel.style.left = Math.max(10, rect.left + window.scrollX) + "px";
  }

  function escapeHtml(str) {
    const div = document.createElement("div");
    div.textContent = str;
    return div.innerHTML;
  }

  // ========== Start ==========
  init();
})();
