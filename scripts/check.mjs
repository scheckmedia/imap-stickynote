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
if (!manifest.default_locale) {
  throw new Error("manifest.json must declare default_locale");
}

// Validate _locales directory & 100% key parity across all locales
const localesDir = path.join(rootDir, "_locales");
if (!existsSync(localesDir)) {
  throw new Error("Missing _locales directory");
}
const localeNames = readdirSync(localesDir).filter((name) =>
  statSync(path.join(localesDir, name)).isDirectory()
);
if (!localeNames.includes(manifest.default_locale)) {
  throw new Error(`Default locale "${manifest.default_locale}" missing in _locales/`);
}

const localeCatalogs = new Map();
for (const loc of localeNames) {
  const msgPath = path.join(localesDir, loc, "messages.json");
  if (!existsSync(msgPath)) {
    throw new Error(`Missing messages.json for locale "${loc}"`);
  }
  const parsed = JSON.parse(readFileSync(msgPath, "utf8"));
  for (const [key, entry] of Object.entries(parsed)) {
    if (!entry || typeof entry.message !== "string" || !entry.message.trim()) {
      throw new Error(`Locale "${loc}" key "${key}" has an empty or invalid message`);
    }
  }
  localeCatalogs.set(loc, parsed);
}

const defaultKeys = Object.keys(localeCatalogs.get(manifest.default_locale)).sort();
for (const [loc, catalog] of localeCatalogs.entries()) {
  const locKeys = Object.keys(catalog).sort();
  const missing = defaultKeys.filter((k) => !(k in catalog));
  const extra = locKeys.filter((k) => !(k in localeCatalogs.get(manifest.default_locale)));
  if (missing.length > 0 || extra.length > 0) {
    throw new Error(
      `Locale "${loc}" key mismatch vs "${manifest.default_locale}": missing=[${missing.join(", ")}] extra=[${extra.join(", ")}]`
    );
  }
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
  `Check passed: manifest v${manifest.version}, ${localeNames.length} locales (${localeNames.join(", ")}, ${defaultKeys.length} keys each), ${referencedPaths.length} manifest assets, ${jsFiles.length} JS/MJS files syntax-valid.`
);
