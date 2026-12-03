# reai-site-lint

Single, zero-dependency Go linter for all ReAI customer sites, templates, and the `customer-sites` operator hub.

- **Single source of truth** (109 rules): HTML5, CSS, JS, asset budgets/AVIF/kebab-case filenames, Cloudflare Worker security/caching/Turnstile, `wrangler.jsonc`, `package.json`, GitHub Actions CI, `@reai/site-sdk` SHA-256 integrity, hub submodule checks, and optional `-live` HTTP probes.
- **Fast**: direct binary `.git/index` parser and zero-alloc single-pass HTML/CSS/JS scanners (~25 ms across 34 repos; <2 ms per repo).
- **Prebuilt binaries**: distributed via `beint-no/reai-site-examples` GitHub Releases (`lint-v*`) and invoked automatically by `tools/lint.mjs` (`npm run lint`) with SHA-256 verification and local caching—no Go toolchain needed in customer repos.

## Usage

Single repository (standalone):

```sh
reai-site-lint -dir .
# Or via the repo's zero-dep wrapper:
npm run lint
```

Entire `customer-sites` fleet (from `~/r/reai/customer-sites` or passing `-root`):

```sh
go -C tools/reai-site-lint run . -root /path/to/customer-sites
```

Flags:

- `-dir <path>`: lint one standalone repository without requiring the hub
- `-rendered-html <path>`: add offline Worker-rendered HTML snapshots when linting with `-dir`
- `-root <path>`: path to `customer-sites` hub root (auto-detected when omitted)
- `-repo <name>`: filter to a single repository in hub mode (e.g. `-repo budmates`)
- `-rule <prefix>`: filter rules by prefix (e.g. `-rule html/`, `-rule worker/hsts`, `-rule live/`)
- `-live`: also run live HTTP checks against deployed custom domains and `*.workers.dev` URLs
- `-json`: emit machine-readable JSON findings
- `-fail-on-warn`: exit non-zero on warnings as well as errors
- `-list-rules`: print all registered rules and exit
- `-version`: print binary version and exit

The linter recognizes ReAI Apps from `web/package.json`. It checks the Worker and the built
`web/public` output, including browser assets, and checks repository-level configuration. The same
registry runs in both projects. The public native application releases and license follow their own
repository requirements, and Site API checks apply when the site uses the Site API.

## Developing and releasing

```sh
go -C tools/reai-site-lint test -race ./...
go -C tools/reai-site-lint test -bench=. -benchmem ./internal/lint
go -C tools/reai-site-lint test -fuzz=FuzzHTMLScanner -fuzztime=10s ./internal/lint

# Cross-compile static binaries + SHA256SUMS for GitHub Releases:
npm run build:lint-release -- --version 1.0.0
```
