"use strict";

const { spawn } = require("child_process");

function getSwiftOCRPath() {
  return process.env.SWIFTOCR_PATH || "swiftocr";
}

function buildArgs(opts = {}) {
  const args = [];
  if (opts.fast) args.push("--fast");
  if (opts.languages && Array.isArray(opts.languages) && opts.languages.length) {
    args.push("--languages", opts.languages.join(","));
  }
  if (opts.correction) args.push("--correction");
  if (opts.customWords && Array.isArray(opts.customWords) && opts.customWords.length) {
    args.push("--custom-words", opts.customWords.join(","));
  }
  if (opts.customWordsFile) {
    args.push("--custom-words-file", opts.customWordsFile);
  }
  return args;
}

async function isAvailable() {
  return new Promise((resolve) => {
    const proc = spawn(getSwiftOCRPath(), ["--help"], { stdio: ["ignore", "ignore", "ignore"] });
    proc.on("error", () => resolve(false));
    proc.on("close", (code) => resolve(code === 0 || code === 1));
  });
}

function parseOutput(stdout) {
  try {
    const json = JSON.parse(stdout);
    if (Array.isArray(json)) return json;
    // Some tools may return an object with results
    if (json && Array.isArray(json.results)) return json.results;
  } catch (_) {}
  // Fallback: plain text
  return [{ text: String(stdout || "").trim(), confidence: null, boundingBox: null }];
}

function extractText(results) {
  try {
    return results.map(r => (r && r.text ? String(r.text) : "")).filter(Boolean).join("\n").trim();
  } catch (_) {
    return "";
  }
}

async function runOnFile(imagePath, opts = {}) {
  if (!imagePath) throw new Error("imagePath is required");
  const args = [imagePath, ...buildArgs(opts)];
  const bin = getSwiftOCRPath();
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    let err = "";
    proc.stdout.on("data", d => (out += d.toString()));
    proc.stderr.on("data", d => (err += d.toString()));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code !== 0 && !out.trim()) return reject(new Error(err || `swiftocr exited ${code}`));
      const results = parseOutput(out);
      resolve({ results, text: extractText(results), raw: out });
    });
  });
}

async function runOnBuffer(buffer, opts = {}) {
  const args = ["-", ...buildArgs(opts)];
  const bin = getSwiftOCRPath();
  return new Promise((resolve, reject) => {
    const proc = spawn(bin, args, { stdio: ["pipe", "pipe", "pipe"] });
    let out = "";
    let err = "";
    proc.stdout.on("data", d => (out += d.toString()));
    proc.stderr.on("data", d => (err += d.toString()));
    proc.on("error", reject);
    proc.on("close", (code) => {
      if (code !== 0 && !out.trim()) return reject(new Error(err || `swiftocr exited ${code}`));
      const results = parseOutput(out);
      resolve({ results, text: extractText(results), raw: out });
    });
    proc.stdin.end(buffer);
  });
}

module.exports = {
  isAvailable,
  runOnFile,
  runOnBuffer,
  extractText,
  // Fallback generic CLI: `ocr --img <path>`
  runOcrCli: async function(imagePath) {
    if (!imagePath) throw new Error('imagePath is required');
    const bin = process.env.OCR_CLI || 'ocr';
    return new Promise((resolve, reject) => {
      // Use 'ignore' for stdout to prevent JSON from being printed to terminal
      const proc = spawn(bin, ['--img', imagePath], { stdio: ['ignore', 'pipe', 'pipe'] });
      let out = '';
      let err = '';
      proc.stdout.on('data', d => (out += d.toString()));
      proc.stderr.on('data', d => (err += d.toString()));
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code !== 0 && !out.trim()) return reject(new Error(err || `${bin} exited ${code}`));
        const results = parseOutput(out);
        resolve({ results, text: extractText(results), raw: out });
      });
    });
  },

  // Normalize + clean raw OCR results to useful text and lines
  postProcess,
  cleanResults,
  normalizeResults,
};

// ---------------- Post-processing helpers ----------------

function normalizeResults(results) {
  if (!Array.isArray(results)) return [];
  return results.map((r) => {
    const text = (r && typeof r.text === 'string') ? r.text : '';
    const conf = (r && typeof r.confidence === 'number') ? r.confidence : null;
    let bb = r && (r.boundingBox || r.bounds || r.rect || null);
    if (!bb && r && r.quad && r.quad.topLeft && r.quad.bottomRight) {
      bb = boxFromQuad(r.quad);
    }
    const x = bb && (typeof bb.x === 'number' ? bb.x : (typeof bb.left === 'number' ? bb.left : null));
    const y = bb && (typeof bb.y === 'number' ? bb.y : (typeof bb.top === 'number' ? bb.top : null));
    const w = bb && (typeof bb.width === 'number' ? bb.width : (typeof bb.w === 'number' ? bb.w : null));
    const h = bb && (typeof bb.height === 'number' ? bb.height : (typeof bb.h === 'number' ? bb.h : null));
    const cx = (x != null && w != null) ? x + w / 2 : null;
    const cy = (y != null && h != null) ? y + h / 2 : null;
    const normalized = Boolean(bb && bb.normalized);
    return { text, confidence: conf, x, y, width: w, height: h, cx, cy, normalized };
  });
}

function cleanResults(results, opts = {}) {
  const {
    minConfidence = 0.3,
    minLength = 1,
    dedupe = true,
    dropPunctuationOnly = true,
    stripLeadingBullets = true,
    minAlphaNumRatio = 0.2,
    iouDedupeThreshold = 0.75,
    dedupeByIoU = true,
    dropEdgeBands = null, // { top, bottom, left, right } in 0..1 when normalized
    dropPatterns = [],
  } = opts;

  const norm = normalizeResults(results);
  const out = [];
  const seen = new Set();
  const kept = [];

  for (const t of norm) {
    let txt = (t.text || '').replace(/[\t\r]+/g, ' ').replace(/\u00A0/g, ' ').trim();
    if (!txt) continue;

    if (stripLeadingBullets) txt = txt.replace(/^\s*[•·◦●○▷►›»\-–—]+\s*/, '');

    if (txt.length < minLength) continue;
    if (dropPunctuationOnly && !/[\p{L}\p{N}]/u.test(txt)) continue;

    const alnum = (txt.match(/[\p{L}\p{N}]/gu) || []).length;
    const ratio = alnum / Math.max(1, txt.length);
    if (ratio < minAlphaNumRatio) continue;

    if (Array.isArray(dropPatterns) && dropPatterns.length) {
      let matched = false;
      for (const re of dropPatterns) {
        try { if (re && re.test && re.test(txt)) { matched = true; break; } } catch (_) {}
      }
      if (matched) continue;
    }

    if (dropEdgeBands && t.normalized) {
      const { top = 0, bottom = 0, left = 0, right = 0 } = dropEdgeBands;
      const cx = t.cx ?? 0.5;
      const cy = t.cy ?? 0.5;
      if (cy < top || cy > 1 - bottom || cx < left || cx > 1 - right) continue;
    }

    if (t.confidence != null && t.confidence < minConfidence) continue;
    if (dedupe) {
      const key = txt.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
    }
    const candidate = { ...t, text: txt };
    if (dedupeByIoU && isFinite(candidate.x) && isFinite(candidate.y) && isFinite(candidate.width) && isFinite(candidate.height)) {
      let overlapped = false;
      for (const k of kept) {
        if (k.text.toLowerCase() !== candidate.text.toLowerCase()) continue;
        const iou = boxIoU(k, candidate);
        if (iou >= iouDedupeThreshold) { overlapped = true; break; }
      }
      if (overlapped) continue;
      kept.push(candidate);
      out.push(candidate);
    } else {
      out.push(candidate);
    }
  }
  return out;
}

function groupIntoLines(tokens, opts = {}) {
  const { lineYThreshold = 0.6 } = opts;
  if (!Array.isArray(tokens) || tokens.length === 0) return [];

  // Sort by y then x
  const items = [...tokens].sort((a, b) => {
    const ay = a.cy ?? a.y ?? 0;
    const by = b.cy ?? b.y ?? 0;
    if (ay !== by) return ay - by;
    const ax = a.x ?? 0;
    const bx = b.x ?? 0;
    return ax - bx;
  });

  const lines = [];
  let current = null;

  for (const t of items) {
    if (!current) {
      current = { tokens: [t], cy: t.cy ?? null };
      continue;
    }
    const cy = t.cy ?? t.y ?? 0;
    const currCy = current.cy ?? cy;
    // Dynamic threshold based on token height (fallback 16)
    const h = Math.min((t.height ?? 16), (current.tokens[0].height ?? 16));
    const threshold = Math.max(4, h * lineYThreshold);
    if (Math.abs(cy - currCy) <= threshold) {
      current.tokens.push(t);
      // update avg cy
      current.cy = (currCy + cy) / 2;
    } else {
      lines.push(current);
      current = { tokens: [t], cy };
    }
  }
  if (current) lines.push(current);

  // Sort tokens within each line by x and build text
  return lines.map((ln) => {
    const toks = ln.tokens.sort((a, b) => (a.x ?? 0) - (b.x ?? 0));
    const text = joinTokens(toks);
    const bbox = unionBox(toks);
    return { text, tokens: toks, boundingBox: bbox };
  });
}

function unionBox(tokens) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const t of tokens) {
    const x = t.x ?? 0;
    const y = t.y ?? 0;
    const w = t.width ?? 0;
    const h = t.height ?? 0;
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  }
  if (!isFinite(minX) || !isFinite(minY) || !isFinite(maxX) || !isFinite(maxY)) return null;
  return { x: Math.round(minX), y: Math.round(minY), width: Math.round(maxX - minX), height: Math.round(maxY - minY) };
}

function joinTokens(toks) {
  const parts = [];
  for (let i = 0; i < toks.length; i++) {
    const t = toks[i];
    const prev = i > 0 ? toks[i - 1] : null;
    const curr = String(t.text || '');
    if (!prev) {
      parts.push(curr);
      continue;
    }
    // If curr is punctuation that should stick, no extra space
    if (/^[,.;:!?)]$/.test(curr)) {
      parts.push(curr);
    } else if (/^[)]$/.test(curr)) {
      parts.push(curr);
    } else if (/[($]$/.test(String(prev.text || ''))) {
      // previous is an opening paren or $-like; stick
      parts.push(curr);
    } else {
      parts.push(' ' + curr);
    }
  }
  // Hyphenation fix across lines is handled by postProcess when joining lines
  return parts.join('');
}

function postProcess(results, opts = {}) {
  const cleaned = cleanResults(results, opts);
  if (cleaned.length === 0) return { text: '', lines: [], items: [] };
  const lines = groupIntoLines(cleaned, opts).filter(l => (l.text || '').trim().length > 0);
  // Join lines; if a line ends with hyphen, join with next without adding space
  const composed = [];
  for (let i = 0; i < lines.length; i++) {
    const curr = lines[i].text.trim();
    if (!curr) continue;
    if (curr.endsWith('-') && i + 1 < lines.length) {
      const next = lines[i + 1].text.trim().replace(/^\s+/, '');
      composed.push(curr.slice(0, -1) + next);
      i++; // skip next, merged
    } else {
      composed.push(curr);
    }
  }
  const text = composed.join('\n');
  return { text, lines, items: cleaned };
}

// ---------------- Geometry helpers ----------------

function boxFromQuad(quad) {
  try {
    const xs = [quad.topLeft.x, quad.topRight.x, quad.bottomLeft.x, quad.bottomRight.x];
    const ys = [quad.topLeft.y, quad.topRight.y, quad.bottomLeft.y, quad.bottomRight.y];
    const minX = Math.min(...xs);
    const minY = Math.min(...ys);
    const maxX = Math.max(...xs);
    const maxY = Math.max(...ys);
    return { x: minX, y: minY, width: maxX - minX, height: maxY - minY, normalized: true };
  } catch (_) {
    return null;
  }
}

function boxIoU(a, b) {
  const ax1 = a.x, ay1 = a.y, ax2 = (a.x ?? 0) + (a.width ?? 0), ay2 = (a.y ?? 0) + (a.height ?? 0);
  const bx1 = b.x, by1 = b.y, bx2 = (b.x ?? 0) + (b.width ?? 0), by2 = (b.y ?? 0) + (b.height ?? 0);
  const ix = Math.max(0, Math.min(ax2, bx2) - Math.max(ax1, bx1));
  const iy = Math.max(0, Math.min(ay2, by2) - Math.max(ay1, by1));
  const inter = ix * iy;
  if (inter <= 0) return 0;
  const areaA = Math.max(0, (a.width ?? 0)) * Math.max(0, (a.height ?? 0));
  const areaB = Math.max(0, (b.width ?? 0)) * Math.max(0, (b.height ?? 0));
  const union = areaA + areaB - inter;
  return union > 0 ? inter / union : 0;
}
