#!/usr/bin/env node
"use strict";

const fs = require("fs");
const path = require("path");
const { isAvailable, runOnFile } = require("./src/ocr");

async function main() {
  const imagePath = process.argv[2];
  if (!imagePath) {
    console.error("Usage: node Friend/test_ocr.js <image-path>");
    process.exit(1);
  }
  if (!fs.existsSync(imagePath)) {
    console.error("File not found:", imagePath);
    process.exit(1);
  }

  const ok = await isAvailable();
  if (!ok) {
    console.error("swiftocr not found. Ensure it is installed or set SWIFTOCR_PATH.");
    process.exit(1);
  }

  try {
    const res = await runOnFile(imagePath, { languages: ["en"], fast: true });
    console.log("=== OCR TEXT ===\n" + res.text + "\n");
    console.log("=== RAW RESULTS (first 3) ===");
    console.log(JSON.stringify(res.results.slice(0, 3), null, 2));
  } catch (e) {
    console.error("OCR error:", e.message || e);
    process.exit(1);
  }
}

main();

