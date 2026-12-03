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
      `# ReAI Storefront\n\nStandalone Cloudflare Worker storefront exported from \`beint-no/reai-site-examples\` (${name}).\n\n## Local workflow & checks\n\nRun \`npm install\` once and commit \`package-lock.json\` (use \`npm ci\` afterward). Copy \`.dev.vars.example\` to ignored \`.dev.vars\` for local development. Run \`npm run check\` before publishing (runs the pinned \`reai-site-lint\` Go binary via \`tools/lint.mjs\`, tests, and \`wrangler deploy --dry-run\`). Never edit \`packages/reai-site-sdk/\` directly—upgrade with \`npm run sync:sdk -- --version X.Y.Z\`.\n\nUse SDK primitives instead of ad-hoc boilerplate: \`handlePublicAssetRoutes(request, env, routes)\` for unauthenticated public assets before auth gates, and \`<template>\`, \`el()\`/\`mount()\`, \`createElement()\`, \`textContent\`, and \`replaceChildren()\` instead of \`innerHTML\`.\n\n## ReAI APIs (Site API + Public API)\n\n\`createReaiClients(env)\` from \`packages/reai-site-sdk/index.mjs\` shares \`REAI_API_BASE_URL\` (\`https://app.reai.no\`) across two strictly separated server-only tiers:\n\n- **Site API (\`/site/v1/*\`, \`REAI_SITE_CREDENTIAL\`)**: storefront catalog, collections, filters, live stock, checkout, newsletter, and analytics. Safe to cache catalog/site reads with \`createIsolatedSiteCache\` (never cache live availability).\n- **Public API (\`/api/*\`, \`REAI_API_TOKEN\`, optional)**: privileged tenant API for custom backend features (subscriptions, invoices, bookings, customer portals; see \`https://app.reai.no/openapi/public/ui\`). Provisioned with zero scopes by default on managed storefronts—grant only the scopes needed in ReAI Settings. Keep \`REAI_API_TOKEN\` strictly in the Worker, never cache \`/api/*\` in \`caches.default\`, and gate every Public API route behind Worker-side auth.\n\n## Launch checklist\n\n- Replace the Worker name in \`wrangler.jsonc\`, register active/preview domains on the Site in ReAI, and fill in merchant copy/policies in \`src/store-content.js\`.\n- Configure a Cloudflare Turnstile widget for newsletter/stock forms (\`turnstileSiteKey\` in \`src/store-content.js\` + Worker secret \`TURNSTILE_SECRET_KEY\`, plus optional \`NEWSLETTER_RATE_LIMIT\`).\n- Return redirects never prove payment or clear the cart; ReAI's order/payment state is authoritative.\n\n## Deploy & previews\n\nGitHub Actions workflows are manual-only; use \`npm run deploy:local\`, \`npm run preview:deploy -- <name>\`, and \`npm run preview:remove -- <name>\` (with \`--dry-run\` to verify) for normal work, or manually dispatch the PR preview workflow with the PR number (and again after closing the PR to clean up). Previews are always read-only and \`noindex\`.\n\nGuide: https://github.com/beint-no/reai-site-examples\n`,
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
