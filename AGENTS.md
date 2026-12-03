# ReAI Site Examples

Public reference repository for building websites and storefronts on ReAI: the live demo at [nettbutikk.reai.no](https://nettbutikk.reai.no), the Site API client, `@reai/site-sdk`, `reai-site-lint`, and the standalone storefront starter.

## Structure

- `demo/`: live demo Worker (`nettbutikk.reai.no`), interactive showcases, and offline seed fixtures.
- `packages/reai-site-client/`: typed ESM client for `/site/v1/*` (checked against generated OpenAPI types).
- `packages/reai-site-sdk/`: zero-dependency runtime helpers for Cloudflare Workers and browsers.
- `tools/reai-site-lint/`: zero-dependency Go linter distributed via GitHub Releases (`lint-v*`) and invoked by `tools/lint.mjs`.
- `starter/` & `templates/storefront/`: source for the standalone `reai-storefront-starter` template export.
- `docs/`: focused integration guides for humans and agents.

## Local workflow

```sh
npm ci
npm run demo     # offline preview with fictional fixtures; checkout disabled
npm run dev      # local Worker using ignored .dev.vars
npm run check    # lint, typecheck, tests, docs, dry-run bundle, OpenAPI check
npm run export -- storefront /absolute/path/to/new-repo
```

## Boundaries

- **ReAI owns commerce data**: products, prices, translations, images, collections, availability, and checkout live in ReAI. Deployed code never falls back to local fixtures on upstream errors.
- **Credentials stay server-side**: keep `REAI_SITE_CREDENTIAL` and `REAI_API_TOKEN` in Cloudflare Worker secrets (or ignored `.dev.vars` locally). Never commit tokens or customer data.
- **Demo assets are not template assets**: demo photography in `demo/public/assets/` is demo-only and excluded from starter exports.
- **Checkout safety**: live checkout on `nettbutikk.reai.no` uses real Adyen LIVE payments—never charge a real card or submit unpaid invoice orders to test UI. Return redirects never prove payment.
- **Manual Actions**: GitHub workflows run only via manual dispatch; run `npm run check` and deploy commands locally for normal work.

## Guides

- [Quickstart](docs/quickstart.md)
- [How ReAI Sites work](docs/concepts.md)
- [Authentication & Worker bindings](docs/authentication.md)
- [Catalog, images & availability](docs/catalog-and-images.md)
- [Checkout, shipping & B2B/EHF](docs/checkout.md)
- [Markets & localization](docs/markets-and-localization.md)
- [Site management API](docs/management.md)
- [Cloudflare deployment](docs/cloudflare-deployment.md)
- [Troubleshooting](docs/troubleshooting.md)
- [`@reai/site-sdk`](packages/reai-site-sdk/README.md) · [`reai-site-lint`](tools/reai-site-lint/README.md)

OpenAPI explorers: [Site delivery API](https://app.reai.no/openapi/site/ui) · [Public management API](https://app.reai.no/openapi/public/ui)
