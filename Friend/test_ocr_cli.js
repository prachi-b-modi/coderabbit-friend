#!/usr/bin/env node
"use strict";

const fs = require("fs");
const { spawn } = require("child_process");

// Simple function to run OCR and get only clean text
async function getOcrText(imagePath) {
  return new Promise((resolve, reject) => {
    // Use jq to extract just the 'texts' field from OCR JSON output
    const proc = spawn('sh', ['-c', `ocr --img "${imagePath}" 2>/dev/null | jq -r '.texts // empty'`]);
    
    let out = '';
    let err = '';
    
    proc.stdout.on('data', d => (out += d.toString()));
    proc.stderr.on('data', d => (err += d.toString()));
    
    proc.on('error', reject);
    proc.on('close', (code) => {
      if (code !== 0) {
        return reject(new Error(err || `OCR command failed with code ${code}`));
      }
      resolve(out.trim());
    });
  });
}

async function main() {
  const imagePath = process.argv[2];
  if (!imagePath) {
    console.error("Usage: node Friend/test_ocr_cli.js <image-path>");
    process.exit(1);
  }
  if (!fs.existsSync(imagePath)) {
    console.error("File not found:", imagePath);
    process.exit(1);
  }

  try {
    const text = await getOcrText(imagePath);
    console.log(text);
  } catch (e) {
    console.error("OCR error:", e.message || e);
    process.exit(1);
  }
}

main();
