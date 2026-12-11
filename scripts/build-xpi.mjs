#!/usr/bin/env node
/**
 * Packages IMAP StickyNote into a ready-to-install Thunderbird `.xpi` archive.
 */

import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const manifest = JSON.parse(readFileSync(path.join(rootDir, "manifest.json"), "utf8"));
const distDir = path.join(rootDir, "dist");
const outFile = path.join(distDir, `imap-stickynote-${manifest.version}.xpi`);

mkdirSync(distDir, { recursive: true });
rmSync(outFile, { force: true });

execFileSync("zip", ["-r", "-q", outFile, "manifest.json", "_locales", "icons", "src"], {
  cwd: rootDir,
  stdio: "inherit"
});

console.log(`Built Thunderbird add-on package: ${outFile}`);
