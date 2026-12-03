#!/usr/bin/env node
/**
 * Zero-dependency runner for the single Go `reai-site-lint` binary.
 *
 * Resolution order:
 *   1. REAI_SITE_LINT_BIN env var (explicit binary override)
 *   2. Local Go source at tools/reai-site-lint/main.go (when inside reai-site-examples)
 *   3. Cached SHA-256-verified static binary in ~/.cache/reai-site-lint/v<version>/
 *   4. Auto-download pinned binary from beint-no/reai-site-examples GitHub Releases (SHA-256 verified)
 *
 * No Go toolchain or vendored linter code is required in customer site repos.
 */

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

const LINT_VERSION = "1.0.2";
const LINT_REPO = "beint-no/reai-site-examples";

/** @type {Record<string, { asset: string, sha256: string }>} */
const TARGETS = {
  "darwin-arm64": {
    asset: "reai-site-lint-darwin-arm64",
    sha256: "372c116c869e01f600cbbd3a34278a030a81aca3ed0147e919fd7a061764c1c7",
  },
  "darwin-x64": {
    asset: "reai-site-lint-darwin-amd64",
    sha256: "288c0fb189349b4c9d94ca6f9edf5d2f99ac8050827ddae985e1284fd6ff0966",
  },
  "linux-x64": {
    asset: "reai-site-lint-linux-amd64",
    sha256: "f639f7ef1bf61c7c8b4ecd15d508588f634d5584cd25d374191a63e32ecf0c06",
  },
  "linux-arm64": {
    asset: "reai-site-lint-linux-arm64",
    sha256: "11fc445898fdc6ec1972520ce403f377b709c6c7b2851744d5faa1f1fd391c99",
  },
  "win32-x64": {
    asset: "reai-site-lint-windows-amd64.exe",
    sha256: "1b89b78a9b835a8ab97634dd3294022af1c7179ac238bcf8191bad4e56b74d3e",
  },
};

const userArgs = process.argv.slice(2);
const hasTargetFlag = userArgs.some((a) =>
  a === "-dir" || a === "--dir" || a.startsWith("-dir=") || a.startsWith("--dir=") ||
  a === "-root" || a === "--root" || a.startsWith("-root=") || a.startsWith("--root=") ||
  a === "-list-rules" || a === "--list-rules" || a === "-version" || a === "--version" || a === "-h" || a === "--help",
);
const lintArgs = hasTargetFlag ? userArgs : ["-dir", process.cwd(), ...userArgs];

/** @param {string} cmd @param {string[]} args */
function execAndExit(cmd, args) {
  const res = spawnSync(cmd, args, { stdio: "inherit" });
  if (res.error) throw res.error;
  process.exit(res.status ?? 1);
}

/** @param {Uint8Array} bytes */
function sha256(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

if (process.env.REAI_SITE_LINT_BIN) {
  execAndExit(process.env.REAI_SITE_LINT_BIN, lintArgs);
}

const repoRoot = path.resolve(import.meta.dirname, "..");
const localGoDir = path.join(repoRoot, "tools", "reai-site-lint");
if (existsSync(path.join(localGoDir, "main.go"))) {
  const goArgs = lintArgs.map((a, i, arr) => {
    const prev = arr[i - 1];
    if (prev === "-dir" || prev === "--dir" || prev === "-root" || prev === "--root") {
      return path.resolve(a);
    }
    return a;
  });
  const res = spawnSync("go", ["-C", localGoDir, "run", ".", ...goArgs], { stdio: "inherit" });
  if (!res.error) process.exit(res.status ?? 1);
}

const platformKey = `${process.platform}-${process.arch}`;
const target = TARGETS[platformKey];
if (!target) {
  process.stderr.write(`reai-site-lint: unsupported platform ${platformKey} (set REAI_SITE_LINT_BIN or install Go)\n`);
  process.exit(2);
}

const cacheBase = process.env.XDG_CACHE_HOME || path.join(os.homedir(), ".cache");
const cacheDir = path.join(cacheBase, "reai-site-lint", `v${LINT_VERSION}`);
const binPath = path.join(cacheDir, target.asset);

let ready = false;
if (existsSync(binPath)) {
  if (sha256(readFileSync(binPath)) === target.sha256) {
    ready = true;
  }
}

if (!ready) {
  const url = `https://github.com/${LINT_REPO}/releases/download/lint-v${LINT_VERSION}/${target.asset}`;
  const response = await fetch(url, { signal: AbortSignal.timeout(30_000) });
  if (!response.ok) {
    throw new Error(`Failed to download ${url}: HTTP ${response.status}`);
  }
  const bytes = new Uint8Array(await response.arrayBuffer());
  const actualSha = sha256(bytes);
  if (actualSha !== target.sha256) {
    throw new Error(`SHA-256 mismatch for ${target.asset}: expected ${target.sha256}, got ${actualSha}`);
  }
  mkdirSync(cacheDir, { recursive: true });
  const tmpPath = `${binPath}.${process.pid}.tmp`;
  writeFileSync(tmpPath, bytes);
  if (process.platform !== "win32") chmodSync(tmpPath, 0o755);
  renameSync(tmpPath, binPath);
}

execAndExit(binPath, lintArgs);
