#!/usr/bin/env node
/**
 * Static verification script for IMAP StickyNote:
 * - Validates manifest.json & package.json JSON syntax and version parity
 * - Ensures all manifest-referenced files exist
 * - Runs `node --check` on every .js and .mjs file in src/, scripts/, and tests/
 */

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");

const manifest = JSON.parse(readFileSync(path.join(rootDir, "manifest.json"), "utf8"));
const pkg = JSON.parse(readFileSync(path.join(rootDir, "package.json"), "utf8"));

if (manifest.manifest_version !== 3) {
  throw new Error(`Expected manifest_version 3, got ${manifest.manifest_version}`);
}
if (manifest.version !== pkg.version) {
  throw new Error(
    `Version mismatch: manifest.json (${manifest.version}) !== package.json (${pkg.version})`
  );
}

const referencedPaths = [
  ...Object.values(manifest.icons || {}),
  ...(manifest.background?.scripts || []),
  ...Object.values(manifest.message_display_action?.default_icon || {}),
  manifest.message_display_action?.default_popup,
  manifest.options_ui?.page
].filter(Boolean);

for (const relPath of referencedPaths) {
  const fullPath = path.join(rootDir, relPath);
  if (!existsSync(fullPath)) {
    throw new Error(`Manifest references missing file: ${relPath}`);
  }
}

function collectJsFiles(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    const stat = statSync(full);
    if (stat.isDirectory()) {
      out.push(...collectJsFiles(full));
    } else if (entry.endsWith(".js") || entry.endsWith(".mjs")) {
      out.push(full);
    }
  }
  return out;
}

const jsFiles = [
  ...collectJsFiles(path.join(rootDir, "src")),
  ...collectJsFiles(path.join(rootDir, "scripts")),
  ...collectJsFiles(path.join(rootDir, "tests"))
];

for (const file of jsFiles) {
  execFileSync(process.execPath, ["--check", file], { stdio: "inherit" });
}

console.log(
  `Check passed: manifest v${manifest.version}, ${referencedPaths.length} manifest assets, ${jsFiles.length} JS/MJS files syntax-valid.`
);
