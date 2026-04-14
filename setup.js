#!/usr/bin/env node
/* ================================================================
   setup.js  -  Chinese Dyslexia Reader  -  One-time setup script
   ================================================================
   Run this once to download dependencies:
     node setup.js

   This will:
   1. Install & bundle pinyin-pro (client-side pinyin library)
   2. Download CC-CEDICT dictionary and build a compact JSON lookup
   ================================================================ */

const fs = require("fs");
const path = require("path");
const https = require("https");
const zlib = require("zlib");
const { execSync } = require("child_process");

const ROOT_DIR = __dirname;
const VENDOR_DIR = path.join(ROOT_DIR, "vendor");
const TMP_DIR = path.join(VENDOR_DIR, "_tmp");

async function main() {
  console.log("=== Chinese Dyslexia Reader Setup ===\n");

  if (!fs.existsSync(VENDOR_DIR)) fs.mkdirSync(VENDOR_DIR, { recursive: true });

  await bundlePinyinPro();
  await downloadChineseDict();
  await downloadCCCEDICT();

  // Clean up temp directory
  rmDir(TMP_DIR);

  console.log("\n=== Setup complete! You can now load the extension in Chrome. ===");
}

// ---------- 1. Install & bundle pinyin-pro ----------
async function bundlePinyinPro() {
  console.log("[1/3] Setting up pinyin-pro...");

  const outPath = path.join(VENDOR_DIR, "pinyin-pro.js");

  if (fs.existsSync(outPath)) {
    console.log("  Already exists, skipping. (Delete vendor/pinyin-pro.js to re-download)");
    return;
  }

  // Create temp working directory
  if (!fs.existsSync(TMP_DIR)) fs.mkdirSync(TMP_DIR, { recursive: true });
  fs.writeFileSync(path.join(TMP_DIR, "package.json"), '{"private":true}');

  // Install pinyin-pro via npm
  console.log("  Installing pinyin-pro via npm...");
  try {
    execSync("npm install pinyin-pro", { cwd: TMP_DIR, stdio: "pipe" });
  } catch (e) {
    throw new Error("npm install failed. Make sure Node.js and npm are installed.\n" + e.stderr?.toString().slice(0, 300));
  }

  // Install esbuild for bundling (turns the ESM/CJS module into a plain browser script)
  console.log("  Installing esbuild for bundling...");
  try {
    execSync("npm install esbuild", { cwd: TMP_DIR, stdio: "pipe" });
  } catch (e) {
    throw new Error("Failed to install esbuild.\n" + e.stderr?.toString().slice(0, 300));
  }

  // Create entry file that re-exports pinyin-pro onto globalThis
  const entryPath = path.join(TMP_DIR, "entry.js");
  fs.writeFileSync(entryPath, `
    import * as pinyinPro from 'pinyin-pro';
    globalThis.pinyinPro = pinyinPro;
  `);

  // Bundle with esbuild into a self-contained IIFE for browser use
  console.log("  Bundling for browser...");
  const esbuildBin = path.join(TMP_DIR, "node_modules", ".bin", "esbuild");
  try {
    execSync(
      `"${esbuildBin}" "${entryPath}" --bundle --format=iife --platform=browser --target=chrome100 --outfile="${outPath}"`,
      { cwd: TMP_DIR, stdio: "pipe", shell: true }
    );
  } catch (e) {
    throw new Error("esbuild bundling failed.\n" + e.stderr?.toString().slice(0, 500));
  }

  const size = (fs.statSync(outPath).size / 1024).toFixed(0);
  console.log(`  Saved to vendor/pinyin-pro.js (${size} KB)`);
}

// ---------- 2. Download Chinese-Chinese dictionary (mapull/chinese-dictionary) ----------
async function downloadChineseDict() {
  console.log("[2/3] Downloading Chinese-Chinese dictionary...");

  const jsonPath = path.join(VENDOR_DIR, "zhdict.json");
  if (fs.existsSync(jsonPath)) {
    console.log("  Already exists, skipping. (Delete vendor/zhdict.json to re-download)");
    return;
  }

  // Download word.json (320k+ words with Chinese definitions)
  const wordUrl = "https://raw.githubusercontent.com/mapull/chinese-dictionary/main/word/word.json";
  const wordPath = path.join(VENDOR_DIR, "word_raw.json");
  await downloadFile(wordUrl, wordPath);
  console.log("  Downloaded word.json, building lookup...");

  // Download character definitions (single-char Chinese definitions)
  // Try full char_detail.json first (20k+), fall back to char_common_detail.json (3500 common chars)
  const charPath = path.join(VENDOR_DIR, "char_raw.json");
  let charDownloaded = fs.existsSync(charPath) && fs.statSync(charPath).size > 100;

  if (charDownloaded) {
    console.log("  Found existing char_raw.json, using it for single-character definitions.");
  }

  // Try downloading if not already present
  if (!charDownloaded) {
    try {
      const charUrl = "https://raw.githubusercontent.com/mapull/chinese-dictionary/main/character/char_detail.json";
      await downloadFile(charUrl, charPath);
      console.log("  Downloaded char_detail.json (full, 20k+ characters)");
      charDownloaded = true;
    } catch (e) {
      console.warn("  char_detail.json download failed, trying smaller char_common_detail.json...");
    }
  }

  // Fallback to common chars (much smaller file, more reliable)
  if (!charDownloaded) {
    try {
      const commonUrl = "https://raw.githubusercontent.com/mapull/chinese-dictionary/main/character/common/char_common_detail.json";
      await downloadFile(commonUrl, charPath);
      console.log("  Downloaded char_common_detail.json (3500 common characters)");
      charDownloaded = true;
    } catch (e) {
      console.warn("  WARNING: Could not download any character dictionary.");
      console.warn("  Single characters will fall back to English (CC-CEDICT) definitions.");
      console.warn("  You can manually download char_detail.json from:");
      console.warn("  https://github.com/mapull/chinese-dictionary/blob/main/character/char_detail.json");
      console.warn("  Save it as vendor/char_raw.json, delete vendor/zhdict.json, and re-run setup.");
    }
  }

  // Parse and build a compact lookup: word -> { p: pinyin, d: definition }
  const dict = {};
  let count = 0;

  // Process word.json
  try {
    const wordData = JSON.parse(fs.readFileSync(wordPath, "utf8"));
    const words = Array.isArray(wordData) ? wordData : [];
    for (const entry of words) {
      const w = entry.word || entry.ci || entry.title;
      if (!w || dict[w]) continue;
      const py = entry.pinyin || entry.py || "";
      const def = entry.explanation || entry.definition || entry.content || entry.释义 || "";
      if (def) {
        // Keep definition concise: first 100 chars
        dict[w] = { p: py, d: def.slice(0, 100) };
        count++;
      }
    }
  } catch (e) {
    console.warn("  Error parsing word.json:", e.message);
  }

  // Process char_detail.json (individual characters)
  // Format: { "char": "年", "pronunciations": [{ "pinyin": "nián",
  //   "explanations": [{ "content": "...", "speech": "名", ... }] }] }
  if (fs.existsSync(charPath) && fs.statSync(charPath).size > 100) {
    try {
      const raw = fs.readFileSync(charPath, "utf8");
      const charData = JSON.parse(raw);

      // Handle both array format and object-of-objects format
      let chars;
      if (Array.isArray(charData)) {
        chars = charData;
      } else if (typeof charData === "object") {
        chars = Object.values(charData);
      } else {
        chars = [];
      }

      console.log(`  Character data loaded: ${chars.length} entries, parsing...`);

      // Debug: show structure of first entry
      if (chars.length > 0) {
        const sample = chars[0];
        console.log(`  Sample entry keys: ${Object.keys(sample).join(", ")}`);
        if (sample.pronunciations) {
          console.log(`  Has pronunciations array: ${Array.isArray(sample.pronunciations)}, length: ${sample.pronunciations.length}`);
        }
      }

      let charCount = 0;
      let skippedExisting = 0;
      let skippedNoDef = 0;

      for (const entry of chars) {
        const ch = entry.char || entry.character || entry.word || entry.title;
        if (!ch || [...ch].length !== 1) continue;
        if (dict[ch]) { skippedExisting++; continue; }

        // Extract pinyin and definitions from nested pronunciations structure
        let py = "";
        let defs = [];

        if (Array.isArray(entry.pronunciations)) {
          for (const pron of entry.pronunciations) {
            if (!py && pron.pinyin) py = pron.pinyin;
            if (Array.isArray(pron.explanations)) {
              for (const expl of pron.explanations) {
                if (expl.content && typeof expl.content === "string") {
                  defs.push(expl.content);
                }
              }
            }
          }
        }

        // Fallback: try flat fields (in case format varies)
        if (!defs.length) {
          if (typeof entry.explanation === "string") defs.push(entry.explanation);
          else if (typeof entry.content === "string") defs.push(entry.content);
          else if (typeof entry.definition === "string") defs.push(entry.definition);
        }
        if (!py) py = entry.pinyin || entry.py || "";

        if (defs.length) {
          const def = defs.slice(0, 3).join("; ").slice(0, 200);
          dict[ch] = { p: py, d: def };
          charCount++;
          count++;
        } else {
          skippedNoDef++;
        }
      }
      console.log(`  Single-char results: ${charCount} added, ${skippedExisting} already in word dict, ${skippedNoDef} had no definition`);
    } catch (e) {
      console.warn("  Error parsing character data:", e.message);
      console.warn("  Stack:", e.stack ? e.stack.split("\n")[1] : "");
    }
  } else {
    console.warn("  No character dictionary file found. Single chars will use English definitions.");
  }

  fs.writeFileSync(jsonPath, JSON.stringify(dict), "utf8");

  // Clean up raw downloads
  try { fs.unlinkSync(wordPath); } catch (e) { /* ok */ }
  try { fs.unlinkSync(charPath); } catch (e) { /* ok */ }

  const size = (fs.statSync(jsonPath).size / (1024 * 1024)).toFixed(1);
  console.log(`  Parsed ${count} entries, saved to vendor/zhdict.json (${size} MB)`);
}

// ---------- 3. Download and parse CC-CEDICT (English fallback + pinyin) ----------
async function downloadCCCEDICT() {
  console.log("[3/3] Downloading CC-CEDICT dictionary (English fallback)...");

  const jsonPath = path.join(VENDOR_DIR, "cedict.json");
  if (fs.existsSync(jsonPath)) {
    console.log("  Already exists, skipping. (Delete vendor/cedict.json to re-download)");
    return;
  }

  const url = "https://www.mdbg.net/chinese/export/cedict/cedict_1_0_ts_utf-8_mdbg.txt.gz";
  const gzPath = path.join(VENDOR_DIR, "cedict.txt.gz");

  await downloadFile(url, gzPath);
  console.log("  Downloaded cedict.txt.gz, parsing...");

  // Decompress
  const gzBuf = fs.readFileSync(gzPath);
  const txtBuf = zlib.gunzipSync(gzBuf);
  const lines = txtBuf.toString("utf8").split("\n");

  // Parse CC-CEDICT format:
  //   traditional simplified [pinyin] /english1/english2/.../
  const dict = {};
  let count = 0;

  for (const line of lines) {
    if (line.startsWith("#") || !line.trim()) continue;

    const match = line.match(/^(\S+)\s+(\S+)\s+\[([^\]]+)\]\s+\/(.+)\/\s*$/);
    if (!match) continue;

    const simplified = match[2];
    const pinyin = match[3];
    const english = match[4].split("/").slice(0, 3).join("; "); // keep first 3 definitions

    // Store by simplified Chinese (most common use case)
    // If duplicate, keep the first (usually the most common meaning)
    if (!dict[simplified]) {
      dict[simplified] = { p: pinyin, e: english };
      count++;
    }
  }

  fs.writeFileSync(jsonPath, JSON.stringify(dict), "utf8");

  // Clean up gz file
  try { fs.unlinkSync(gzPath); } catch (e) { /* ok */ }

  const size = (fs.statSync(jsonPath).size / (1024 * 1024)).toFixed(1);
  console.log(`  Parsed ${count} entries, saved to vendor/cedict.json (${size} MB)`);
}

// ---------- Helpers ----------
function downloadFile(url, dest, retries = 3) {
  return new Promise((resolve, reject) => {
    let attempt = 0;

    const tryDownload = () => {
      attempt++;
      if (attempt > 1) console.log(`  Retry attempt ${attempt}/${retries + 1}...`);

      const file = fs.createWriteStream(dest);
      const doRequest = (urlStr) => {
        const req = https.get(urlStr, { timeout: 60000 }, (resp) => {
          // Follow redirects
          if (resp.statusCode >= 300 && resp.statusCode < 400 && resp.headers.location) {
            file.close();
            doRequest(resp.headers.location);
            return;
          }
          if (resp.statusCode !== 200) {
            file.close();
            reject(new Error(`HTTP ${resp.statusCode} for ${urlStr}`));
            return;
          }

          // Show download progress
          const totalBytes = parseInt(resp.headers["content-length"], 10) || 0;
          let downloaded = 0;
          resp.on("data", (chunk) => {
            downloaded += chunk.length;
            if (totalBytes) {
              const pct = ((downloaded / totalBytes) * 100).toFixed(0);
              const mb = (downloaded / (1024 * 1024)).toFixed(1);
              process.stdout.write(`\r  Progress: ${mb} MB (${pct}%)   `);
            } else {
              const mb = (downloaded / (1024 * 1024)).toFixed(1);
              process.stdout.write(`\r  Downloaded: ${mb} MB   `);
            }
          });

          resp.pipe(file);
          file.on("finish", () => {
            process.stdout.write("\n");
            file.close();
            resolve();
          });
        });

        req.on("error", (err) => {
          file.close();
          try { fs.unlinkSync(dest); } catch (e) { /* ok */ }
          if (attempt <= retries) {
            console.log(`  Download error: ${err.message}. Retrying in 2s...`);
            setTimeout(tryDownload, 2000);
          } else {
            reject(new Error(`${err.message} (after ${retries + 1} attempts) for ${url}`));
          }
        });

        req.on("timeout", () => {
          req.destroy();
          file.close();
          try { fs.unlinkSync(dest); } catch (e) { /* ok */ }
          if (attempt <= retries) {
            console.log("  Download timed out. Retrying in 2s...");
            setTimeout(tryDownload, 2000);
          } else {
            reject(new Error(`Timeout (after ${retries + 1} attempts) for ${url}`));
          }
        });
      };

      doRequest(url);
    };

    tryDownload();
  });
}

function rmDir(dirPath) {
  try {
    fs.rmSync(dirPath, { recursive: true, force: true });
  } catch (e) {
    // Older Node.js fallback
    try {
      execSync(process.platform === "win32"
        ? `rmdir /s /q "${dirPath}"`
        : `rm -rf "${dirPath}"`,
        { stdio: "pipe" }
      );
    } catch (e2) { /* best effort */ }
  }
}

main().catch((err) => {
  console.error("\nSetup failed:", err.message);
  process.exit(1);
});
