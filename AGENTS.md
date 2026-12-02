# ReAI test store and Site API guide

One public source repository and one deployed demo Worker. Real client sites live
in independent customer repositories. The operator hub checks this repo out under
resources/ for convenience; clients have no runtime dependency on either repo.

## What lives here

- demo/content/: bilingual platform lessons and original UX concepts with source links.
- demo/src/: server-rendered demo storefront, static explanations, public API
  explorer and bounded same-origin hosted checkout startup.
- demo/public/: reusable design, CSS, browser-local carts and illustrations;
  explicitly licensed Famme test photography is documented in ASSETS.md.
- demo/seed/: product definitions for explicit operator-managed seeding.
- packages/: generated Site client (`reai-site-client`), composable runtime SDK (`reai-site-sdk`), and legacy `reai-cloudflare-storefront` reference for older custom sites.
- tools/reai-site-lint/: single zero-dependency Go linter (distributed as prebuilt GitHub Release binaries and invoked via `tools/lint.mjs` / `npm run lint`).
- starter/ and templates/storefront/: the complete standalone export used to refresh
  the separate public reai-storefront-starter provisioning repository.
- docs/: focused API/integration guides. Each directory's AGENTS.md is for humans
  and agents alike; keep one document per directory instead of parallel READMEs.

## Work locally

Use Node/npm versions in package.json. Work in a dedicated Git worktree under
~/.r-worktrees, keep the primary checkout on main, and use reviewed squash PRs.

```sh
npm ci
npm run demo       # explicit fictional offline preview; checkout disabled
npm run dev        # real Worker, with ignored .dev.vars / Site credential
npm run check      # types, security boundaries, tests, docs, bundle and contract
npm run export -- storefront /absolute/path/to/new-private-repo
```

The exporter refuses existing destinations and excludes the demo catalog/server.
Edit generic exported designs here, then refresh and validate the public template.
Existing client repositories do not change when either source/template changes.

## Data and publishing

Products, prices, translations, images, collections and availability belong in
ReAI. Deployed code never falls back to fictional fixtures on upstream errors.
Requests use packages/reai-site-client; keep delivery credentials server-side.
Never commit tokens, private customer data, or raw tenant/catalog exports.

wrangler.jsonc targets only reai-demo-store at https://nettbutikk.reai.no.
npm run deploy checks and deploys production locally; CI also creates read-only PR previews.
Set REAI_SITE_CREDENTIAL as a Worker secret. The published field guide at /features/
explains payments, B2B/EHF, shipping/pickup, discounts, catalog, markets and
integration; /api/ exercises public delivery reads; hosted and merchant checkout, newsletter and back-in-stock are documented separately.
/ux/ links research-informed concepts, learning paths and a printable manual test plan to the designs.
Search, Comparison and Product labs use original fictional catalogs. The Product lab demonstrates decision facts, policy placement, contextual accessories and scoped discounts. Size measurements and delivery dates are explicitly illustrative.
Public education has unique bilingual metadata, reciprocal locale URLs and a curated sitemap.
Keep fictional catalog, lab, worksheet, API and transaction routes noindex; robots must allow crawling to observe that rule.
CRO plans are suggestions; no analytics, experiment assignment or measured conversion gains are provided.
/ux/lab/checkout/ is an isolated browser simulation, never a real payment test.
Use public research only; do not copy premium guidelines or claim certification.
Shipping and inventory bundles are documented capabilities, not fulfillment
promises for this digital catalog. The published demo uses Adyen LIVE
and clearly labels real payments and the configured recipient. Offline preview
always disables checkout. Checkout requires an explicit enabled binding, a
verified payment mode and a named merchant for live payments. A preview, Site
credential environment or test tenant name does not prove Adyen is in TEST mode.
Never claim a return redirect proves payment; never charge a real card as a test.
Invoice checkout creates real unpaid orders; merchant invoice issuance and EHF
delivery happen later. Do not submit orders or send invoices just to test the UI.
Better Integration receives payments as ReAI’s nonprofit development partner.
Donation to ReAI is voluntary development support, without goods or service credit.
ReAI gift cards are real, manually fulfilled credit for ReAI: the buyer forwards
the order confirmation to post@reai.no. There is no automatic balance or code.
Verify settled payment before redemption, record applied amounts against the
purchase, and never redeem the same amount twice. Percentage discounts exclude
gift cards. No tax-deductibility claims are made.

## Guides

- [Start and configure the demo](docs/quickstart.md)
- [Static sites, Site API and data flow](docs/concepts.md)
- [Management/publication](docs/management.md)
- [Authentication](docs/authentication.md)
- [Market and language](docs/markets-and-localization.md)
- [Catalog/images/availability](docs/catalog-and-images.md)
- [Checkout](docs/checkout.md)
- [Architecture](docs/architecture.md)
- [Demo tenant setup](docs/demo-setup.md): catalog, credentials and explicit B2B/pickup setup.
- [Cloudflare deployment](docs/cloudflare-deployment.md)
- [Client repos and provisioning](docs/repositories.md)
- [Troubleshooting](docs/troubleshooting.md)

Canonical contracts: [delivery](https://app.reai.no/openapi/site/ui) and
[management](https://app.reai.no/openapi/public/ui). Original generic assets
are documented in ASSETS.md. Famme photographs are a specifically authorized design-test
exception, owned by Famme and not reusable template assets. Other customer assets must never be added
to this public repo without explicit permission.

## Manual GitHub Actions

Checks, deployment and PR previews run only when explicitly dispatched. Pushes,
pull requests and merges do not start workflows. Use the repository's local check,
deployment and preview commands for normal work. A manual PR preview must be
dispatched again after changes, and after closing a PR to remove it. Preview
credentials stay in the trusted controller; previews remain read-only and noindex.
