#!/usr/bin/env node
/**
 * Builds an immutable, checksum-verified release bundle for GitHub Releases
 * containing packages/reai-site-sdk/, packages/reai-site-client/, and packages/reai-site-lint/.
 * Zero external dependencies.
 */

import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { SDK_PACKAGE, SDK_VERSION } from "../packages/reai-site-sdk/version.mjs";

const rootDir = path.resolve(import.meta.dirname, "..");
const outDir = path.join(rootDir, "dist", "sdk-release");
const includedDirs = [
  "packages/reai-site-sdk",
  "packages/reai-site-client",
  "packages/reai-site-lint",
];

/** @param {string} dir @param {string[]} out */
function collectFiles(dir, out) {
  for (const entry of readdirSync(dir).sort()) {
    if (entry.startsWith(".") || entry === "sdk-manifest.json" || entry.endsWith(".test.mjs") || entry.endsWith(".type-test.mjs")) {
      continue;
    }
    const abs = path.join(dir, entry);
    const st = statSync(abs);
    if (st.isDirectory()) {
      collectFiles(abs, out);
    } else if (st.isFile()) {
      out.push(path.relative(rootDir, abs).split(path.sep).join("/"));
    }
  }
}

/** @type {string[]} */
const files = [];
for (const dir of includedDirs) {
  collectFiles(path.join(rootDir, dir), files);
}

/** @type {Record<string, string>} */
const sha256 = {};
for (const rel of files) {
  const bytes = readFileSync(path.join(rootDir, rel));
  sha256[rel] = createHash("sha256").update(bytes).digest("hex");
}

mkdirSync(outDir, { recursive: true });
const manifestPath = path.join(rootDir, "packages", "reai-site-sdk", "sdk-manifest.json");
const manifest = {
  package: SDK_PACKAGE,
  version: SDK_VERSION,
  files: sha256,
};
writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);

const tarballName = `reai-site-sdk-v${SDK_VERSION}.tar.gz`;
const tarballPath = path.join(outDir, tarballName);
execFileSync("tar", [
  "-czf",
  tarballPath,
  "-C",
  rootDir,
  ...files,
  "packages/reai-site-sdk/sdk-manifest.json",
]);

const tarballSha = createHash("sha256").update(readFileSync(tarballPath)).digest("hex");
writeFileSync(path.join(outDir, `${tarballName}.sha256`), `${tarballSha}  ${tarballName}\n`);
process.stdout.write(`Built ${tarballPath} (${files.length} files, sha256=${tarballSha})\n`);
