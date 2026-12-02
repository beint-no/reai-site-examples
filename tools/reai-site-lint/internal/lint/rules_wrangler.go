package lint

import (
	"fmt"
	"os"
	"path/filepath"
	"strings"
)

func isSecretVarName(key string) bool {
	u := strings.ToUpper(key)
	switch u {
	case "REAI_SITE_CREDENTIAL", "REAI_SITE_TOKEN", "TURNSTILE_SECRET_KEY", "RESEND_API_KEY":
		return true
	}
	return strings.Contains(u, "SECRET") || strings.Contains(u, "PRIVATE_KEY") || strings.Contains(u, "PASSWORD") || strings.HasSuffix(u, "_TOKEN") || strings.HasSuffix(u, "_API_KEY")
}

func wranglerRules() []Rule {
	return []Rule{
		{
			ID:          "site-api/no-nonprod-api-url",
			Severity:    SeverityError,
			Description: "Production wrangler.jsonc vars must never point REAI_API_BASE_URL / REAI_BASE_URL at localhost, ngrok, or plain http://",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				var out []Finding
				for _, w := range repo.Wranglers {
					if w.ParseErr != nil || w.IsTemplate {
						continue
					}
					for _, key := range []string{"REAI_API_BASE_URL", "REAI_BASE_URL"} {
						val := strings.TrimSpace(w.Vars[key])
						if val == "" {
							continue
						}
						lower := strings.ToLower(val)
						if strings.HasPrefix(lower, "http://") || strings.Contains(lower, "localhost") || strings.Contains(lower, "127.0.0.1") || strings.Contains(lower, "ngrok") {
							out = append(out, Finding{
								Rule:     "site-api/no-nonprod-api-url",
								Severity: SeverityError,
								Repo:     repo.Name,
								File:     w.RelPath,
								Message:  fmt.Sprintf("vars.%s points to non-production URL %q", key, val),
								Hint:     `set "https://app.reai.no" in wrangler.jsonc vars and keep local overrides in ignored .dev.vars`,
							})
						}
					}
				}
				return out
			},
		},
		{
			ID:          "wrangler/no-hardcoded-secrets",
			Severity:    SeverityError,
			Description: "Secrets and Site API tokens must never be committed in wrangler.jsonc vars (use wrangler secret put)",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				var out []Finding
				for _, w := range repo.Wranglers {
					if w.ParseErr != nil {
						continue
					}
					for k, v := range w.Vars {
						if isSecretVarName(k) && strings.TrimSpace(v) != "" {
							out = append(out, Finding{
								Rule:     "wrangler/no-hardcoded-secrets",
								Severity: SeverityError,
								Repo:     repo.Name,
								File:     w.RelPath,
								Message:  fmt.Sprintf("vars.%s looks like a secret committed in wrangler config", k),
								Hint:     fmt.Sprintf("remove %s from wrangler.jsonc vars and set it via `npx wrangler secret put %s`", k, k),
							})
						}
					}
					for k, v := range w.PreviewVars {
						if isSecretVarName(k) && strings.TrimSpace(v) != "" {
							out = append(out, Finding{
								Rule:     "wrangler/no-hardcoded-secrets",
								Severity: SeverityError,
								Repo:     repo.Name,
								File:     w.RelPath,
								Message:  fmt.Sprintf("previews.vars.%s looks like a secret committed in wrangler config; move to Cloudflare Worker secrets", k),
							})
						}
					}
				}
				return out
			},
		},
		{
			ID:          "wrangler/valid-jsonc",
			Severity:    SeverityError,
			Description: "All wrangler*.jsonc files must parse cleanly as valid JSONC",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				var out []Finding
				for _, w := range repo.Wranglers {
					if w.ParseErr != nil {
						out = append(out, Finding{
							Rule:     "wrangler/valid-jsonc",
							Severity: SeverityError,
							Repo:     repo.Name,
							File:     w.RelPath,
							Message:  fmt.Sprintf("failed to parse JSONC: %v", w.ParseErr),
						})
					}
				}
				return out
			},
		},
		{
			ID:          "wrangler/observability",
			Severity:    SeverityError,
			Description: "Every Worker wrangler config must enable observability ({ enabled: true })",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				var out []Finding
				for _, w := range repo.Wranglers {
					if w.ParseErr != nil {
						continue
					}
					if w.Observability == nil || !*w.Observability {
						out = append(out, Finding{
							Rule:     "wrangler/observability",
							Severity: SeverityError,
							Repo:     repo.Name,
							File:     w.RelPath,
							Message:  "missing or disabled observability ({ \"enabled\": true })",
						})
					}
				}
				return out
			},
		},
		{
			ID:          "wrangler/compat-date",
			Severity:    SeverityError,
			Description: "compatibility_date must meet or exceed the fleet baseline",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				var out []Finding
				for _, w := range repo.Wranglers {
					if w.ParseErr != nil {
						continue
					}
					if w.CompatibilityDate == "" {
						out = append(out, Finding{
							Rule:     "wrangler/compat-date",
							Severity: SeverityError,
							Repo:     repo.Name,
							File:     w.RelPath,
							Message:  "missing compatibility_date",
						})
					} else if w.CompatibilityDate < hub.Policy.MinCompatDate {
						out = append(out, Finding{
							Rule:     "wrangler/compat-date",
							Severity: SeverityError,
							Repo:     repo.Name,
							File:     w.RelPath,
							Message:  fmt.Sprintf("compatibility_date %q is older than fleet baseline %q", w.CompatibilityDate, hub.Policy.MinCompatDate),
						})
					}
				}
				return out
			},
		},
		{
			ID:          "wrangler/schema",
			Severity:    SeverityWarn,
			Description: "$schema must be valid (no malformed relative URLs like ../../https://...)",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				var out []Finding
				for _, w := range repo.Wranglers {
					if w.ParseErr != nil {
						continue
					}
					if w.Schema == "" {
						out = append(out, Finding{
							Rule:     "wrangler/schema",
							Severity: SeverityWarn,
							Repo:     repo.Name,
							File:     w.RelPath,
							Message:  "missing $schema property for editor validation",
						})
						continue
					}
					if strings.Contains(w.Schema, "http://") || strings.Contains(w.Schema, "https://") {
						if !strings.HasPrefix(w.Schema, "https://") {
							out = append(out, Finding{
								Rule:     "wrangler/schema",
								Severity: SeverityError,
								Repo:     repo.Name,
								File:     w.RelPath,
								Message:  fmt.Sprintf("malformed $schema path %q", w.Schema),
							})
						}
						continue
					}
					if !strings.Contains(w.Schema, "node_modules/") {
						target := filepath.Join(filepath.Dir(w.AbsPath), filepath.FromSlash(w.Schema))
						if _, err := os.Stat(target); err != nil {
							out = append(out, Finding{
								Rule:     "wrangler/schema",
								Severity: SeverityError,
								Repo:     repo.Name,
								File:     w.RelPath,
								Message:  fmt.Sprintf("local $schema %q does not exist", w.Schema),
							})
						}
					}
				}
				return out
			},
		},
		{
			ID:          "wrangler/previews-checkout-disabled",
			Severity:    SeverityError,
			Description: "Site API wrangler configs with previews.vars must disable checkout in preview environments",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				if !repo.HasSiteAPI() {
					return nil
				}
				var out []Finding
				for _, w := range repo.Wranglers {
					if w.ParseErr != nil || !w.HasPreviews || w.IsLegacy || w.IsAlias {
						continue
					}
					disabled := strings.EqualFold(w.PreviewVars["CHECKOUT_ENABLED"], "false") ||
						strings.EqualFold(w.PreviewVars["STOREFRONT_CHECKOUT_ENABLED"], "false") ||
						strings.EqualFold(w.PreviewVars["DEMO_CHECKOUT_ENABLED"], "false") ||
						strings.EqualFold(w.Vars["STOREFRONT_CHECKOUT_ENABLED"], "false") ||
						strings.EqualFold(w.Vars["REAI_REVIEW_ONLY"], "true")
					if !disabled {
						out = append(out, Finding{
							Rule:     "wrangler/previews-checkout-disabled",
							Severity: SeverityError,
							Repo:     repo.Name,
							File:     w.RelPath,
							Message:  "previews.vars does not disable checkout (expected CHECKOUT_ENABLED=\"false\" or equivalent)",
						})
					}
				}
				return out
			},
		},
		{
			ID:          "wrangler/routes-declared",
			Severity:    SeverityWarn,
			Description: "Flag live custom-domain sites whose wrangler.jsonc relies on dashboard-only routes",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				liveNoRoutes := map[string]string{
					"budmates":  "budmates.no",
					"maetti-no": "maetti.no",
					"mihigo":    "mihigo-mat-og-smak.no",
				}
				domain, tracked := liveNoRoutes[repo.Name]
				if !tracked {
					return nil
				}
				var out []Finding
				for _, w := range repo.Wranglers {
					if w.ParseErr != nil || w.IsLegacy || w.IsAlias || w.IsTemplate {
						continue
					}
					if len(w.Routes) == 0 {
						out = append(out, Finding{
							Rule:     "wrangler/routes-declared",
							Severity: SeverityWarn,
							Repo:     repo.Name,
							File:     w.RelPath,
							Message:  fmt.Sprintf("live domain %s is configured in Cloudflare dashboard but omitted from wrangler routes", domain),
						})
					}
				}
				return out
			},
		},
	}
}
