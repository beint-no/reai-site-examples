import { cp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { build, root } from "./examples.mjs";

export async function exportStorefront(name, destination) {
  if (!destination || !path.isAbsolute(destination))
    throw new Error("Destination must be an absolute path to a new directory.");
  const example = await build(name);
  // mkdir without recursive prevents overwriting any existing checkout or files.
  await mkdir(destination);
  try {
    await cp(path.join(root, "starter/src"), path.join(destination, "src"), {
      recursive: true,
    });
    const filters = await readFile(
      path.join(root, "demo/src/catalog-filters.mjs"),
      "utf8",
    );
    await writeFile(path.join(destination, "src/catalog-filters.mjs"), filters);
    await cp(path.join(example, "public"), path.join(destination, "public"), {
      recursive: true,
    });
    await rm(path.join(destination, "public/assets/demo"), {
      recursive: true,
      force: true,
    });
    await mkdir(path.join(destination, "packages"));
    await cp(
      path.join(root, "packages/reai-site-client"),
      path.join(destination, "packages/reai-site-client"),
      { recursive: true },
    );
    await cp(
      path.join(root, "packages/reai-site-sdk"),
      path.join(destination, "packages/reai-site-sdk"),
      { recursive: true },
    );
    const entrypoint = path.join(destination, "src/worker.js");
    const worker = await readFile(entrypoint, "utf8");
    await writeFile(
      entrypoint,
      worker
        .replace(
          "../../packages/reai-site-client/client.mjs",
          "../packages/reai-site-client/client.mjs",
        )
        .replaceAll("../../packages/reai-site-sdk/", "../packages/reai-site-sdk/")
        .replace("../../demo/src/catalog-filters.mjs", "./catalog-filters.mjs"),
    );
    const turnstilePath = path.join(destination, "src/turnstile.js");
    const turnstileSrc = await readFile(turnstilePath, "utf8");
    await writeFile(
      turnstilePath,
      turnstileSrc.replaceAll("../../packages/reai-site-sdk/", "../packages/reai-site-sdk/"),
    );
    await cp(
      path.join(root, "starter/.dev.vars.example"),
      path.join(destination, ".dev.vars.example"),
    );
    await mkdir(path.join(destination, "tools"));
    await cp(path.join(root, "starter/github/worker.mjs"), path.join(destination, "tools/worker.mjs"));
    await cp(path.join(root, "tools/lint.mjs"), path.join(destination, "tools/lint.mjs"));
    await cp(path.join(root, "tools/sync-sdk.mjs"), path.join(destination, "tools/sync-sdk.mjs"));
    await writeFile(path.join(destination, "tools/worker-sites.json"), JSON.stringify([{ id: "storefront", config: "wrangler.jsonc", credentialBinding: "REAI_SITE_CREDENTIAL", checks: ["check"] }], null, 2) + "\n");
    await mkdir(path.join(destination, ".github/workflows"), { recursive: true });
    await mkdir(path.join(destination, ".github/preview"), { recursive: true });
    await cp(path.join(root, "starter/github/preview.yml"), path.join(destination, ".github/workflows/preview.yml"));
    await cp(path.join(root, "starter/github/preview.mjs"), path.join(destination, ".github/preview/preview.mjs"));
    await writeFile(
      path.join(destination, ".github/dependabot.yml"),
      `version: 2\nupdates:\n- package-ecosystem: npm\n  directory: /\n  schedule:\n    interval: cron\n    cronjob: 0 4 1 1,7 *\n  groups:\n    npm-development:\n      patterns:\n      - '*'\n  open-pull-requests-limit: 5\n- package-ecosystem: github-actions\n  directory: /\n  schedule:\n    interval: cron\n    cronjob: 0 4 1 1,7 *\n  groups:\n    github-actions:\n      patterns:\n      - '*'\n  open-pull-requests-limit: 5\n`,
    );
    await writeFile(
      path.join(destination, ".gitignore"),
      "node_modules/\n.dev.vars\n.wrangler/\n.preview/\n.DS_Store\n",
    );
    await writeFile(
      path.join(destination, "package.json"),
      JSON.stringify(
        {
          name: "private-reai-storefront",
          private: true,
          type: "module",
          engines: { node: ">=26" },
          allowScripts: {
            "esbuild@0.28.2": true,
            "fsevents@2.3.3": true,
            "workerd@1.20261127.1": true,
          },
          scripts: {
            lint: "node tools/lint.mjs",
            predev: "npm run lint",
            dev: "wrangler dev",
            check:
              "npm run lint && node --check src/worker.js && node --check public/store.js && node --check public/assets/catalog-filters.js && node --check public/assets/catalog-context.js && node --check public/assets/cart-controls.js && node --test src/*.test.js packages/reai-site-client/*.test.mjs packages/reai-site-sdk/*.test.mjs && wrangler deploy --dry-run",
            deploy: "npm run check && wrangler deploy",
            "deploy:local": "node tools/worker.mjs deploy",
            "preview:deploy": "node tools/worker.mjs preview",
            "preview:remove": "node tools/worker.mjs remove",
            "sync:sdk": "node tools/sync-sdk.mjs",
          },
          devDependencies: { wrangler: "4.169.1" },
          overrides: { sharp: "0.35.6" },
        },
        null,
        2,
      ) + "\n",
    );
    await writeFile(
      path.join(destination, "wrangler.jsonc"),
      JSON.stringify(
        {
          $schema: "https://unpkg.com/wrangler/config-schema.json",
          name: `test-reai-${name}`,
          main: "./src/worker.js",
          compatibility_date: "2026-12-01",
          workers_dev: true,
          observability: { enabled: true },
          build: { command: "node tools/lint.mjs" },
          assets: {
            directory: "./public",
            binding: "ASSETS",
            run_worker_first: true,
          },
          vars: { REAI_API_BASE_URL: "https://app.reai.no" },
          previews: { vars: { REAI_API_BASE_URL: "https://app.reai.no", REAI_MANAGED_PREVIEWS: "true", REAI_PREVIEW_API_BASE_URL: "https://app.reai.no", CHECKOUT_ENABLED: "false" } },
        },
        null,
        2,
      ) + "\n",
    );
    await writeFile(
      path.join(destination, "AGENTS.md"),
      `# Private ReAI storefront\n\nExported from the public ${name} design. This is a standalone source tree; no hub or public repository checkout is required at runtime.\n\n## Workflow & checks\n\nRun npm install once and commit package-lock.json; subsequent installs use npm ci. Run npm run check before changes are published (it runs the pinned \`reai-site-lint\` Go binary via \`tools/lint.mjs\`, syntax checks, tests, and a Wrangler dry-run; \`wrangler.jsonc\` \`build.command\` also runs the linter automatically before local \`wrangler dev\` and \`wrangler deploy\`). Never silence a lint rule without fixing the root cause. Keep \`packages/reai-site-sdk/\` unmodified (upgrade via \`npm run sync:sdk -- --version X.Y.Z\`). Use SDK primitives instead of ad-hoc Worker/DOM boilerplate: \`handlePublicAssetRoutes(request, env, routes)\` for unauthenticated public assets (e.g. email logos or verification files served with 24h \`Cache-Control\` before any password/auth gate), and \`<template>\`, \`el()\`/\`mount()\` from \`@reai/site-sdk\`, \`createElement()\`, \`textContent\`, and \`replaceChildren()\` instead of \`innerHTML\`. Copy .dev.vars.example to the ignored .dev.vars for local Worker development.\n\n## ReAI APIs (Site API + Backend Public API)\n\nEvery Worker shares \`REAI_API_BASE_URL\` (\`https://app.reai.no\`) and uses \`createReaiClients(env)\` from \`packages/reai-site-sdk/index.mjs\` for two strictly separated server-only API tiers:\n\n- **Site API (\`/site/v1/*\`, \`REAI_SITE_CREDENTIAL\`)**: Least-privilege storefront API for catalog, collections, filters, live stock, checkout, newsletter, and analytics. Always call via \`ReaiSiteClient\`; safe to cache catalog/site metadata with \`createIsolatedSiteCache\` (never cache live availability).\n- **Backend Public API (\`/api/*\`, \`REAI_API_TOKEN\`, optional)**: Privileged merchant API for custom backend features (memberships, subscriptions, invoices, payment links, customers, bookings). Read \`https://app.reai.no/openapi/public\` for available endpoints. Provisioned with zero scopes by default (or unset)—enable only the minimal scopes needed in ReAI without rotating Worker secrets. Always call via \`ReaiPublicApiClient\` / \`createReaiClients(env).publicApi\` (enforces \`redirect: "manual"\`, origin locking, and timeouts). **Security**: keep \`REAI_API_TOKEN\` strictly inside the Worker (never in browser JS), never cache \`/api/*\` responses in \`caches.default\`, and gate every Public API route behind Worker-side authentication/authorization.\n\n## Storefront & launch rules\n\nReplace the test Worker name, configure the Site preview/active domains, and fill in approved merchant details and policies in src/store-content.js before launch. Deploy only with authorized account credentials. Catalog, collection membership, filter attributes/options, variant prices, images and availability come from ReAI. The starter includes search/filter/sort, variant selection, a cart drawer plus a cart page, hosted checkout, newsletter consent and practical information pages. Mobile filters support apply/cancel; cart quantities update automatically with undo after removal. It preserves the Site market/language. A return redirect does not confirm payment or clear the cart.\n\nNewsletter signup is enabled by default and records explicit consent; a welcome email requires a configured ReAI flow. Optional stockNotificationsEnabled defaults to false: enable only with an active ReAI back-in-stock flow and approved privacy text. Stock alerts use separate consent and do not subscribe someone to the newsletter. Browser bundles never contain any ReAI credential.\n\nSignup forms email the typed address, so bots use them for subscription bombing, which damages the shared sending reputation. Before launch, create a Cloudflare Turnstile widget for the store domain, set its public key as turnstileSiteKey in src/store-content.js and its secret as the Worker secret TURNSTILE_SECRET_KEY; the Worker then rejects signups without a valid token for this hostname and form action. An optional NEWSLETTER_RATE_LIMIT rate-limit binding throttles repeated signups.\n\n## Deploy & previews\n\nGitHub Actions checks, deployment and PR previews are manual-only. Pushes, PRs and merges do not start workflows. Use the local deployment and preview commands for normal work. The preview build runs without deployment credentials; the deploy job uses reviewed default-branch tooling. Signed GitHub Actions OIDC requests the trusted preview workflow in beint-no/reai-site-examples; customer repositories never receive Cloudflare credentials. The server supplies a PREVIEW credential with only site:read, commerce:catalog:read and commerce:availability:read. New module-created repositories are recognized automatically; independently created repositories must be registered for previews. Previews are noindex and reject orders, payments and form submissions. Manually dispatch PR previews with a pull request number; dispatch again after changes and after closing the PR to remove its preview.\n\nKeep the operator primary checkout on main, work in a dedicated worktree, and use pull requests and squash merges. Record approved business facts, content rules and launch constraints here; do not create a duplicate README.\n\nDirect Cloudflare access: npm run deploy:local, npm run preview:deploy -- design, and npm run preview:remove -- design work without GitHub Actions. Use --dry-run to validate without publishing. Authenticate with Wrangler login or CLOUDFLARE_API_TOKEN; set CLOUDFLARE_ACCOUNT_ID for previews. For catalog previews, set REAI_PREVIEW_CREDENTIAL_FILE to a token outside Git with only site:read, commerce:catalog:read and commerce:availability:read. Local previews use a local- namespace separate from manually dispatched PR previews.\n\nIntegration guide: https://github.com/beint-no/reai-site-examples\n`,
    );
    return destination;
  } catch (error) {
    // Only clean up the new directory created by this invocation.
    await rm(destination, { recursive: true, force: true });
    throw error;
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [name, destination] = process.argv.slice(2);
  console.log(await exportStorefront(name, destination));
}
