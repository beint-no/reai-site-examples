package lint

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

var nodeMajorRe = regexp.MustCompile(`(\d+)`)

func packageRules() []Rule {
	return []Rule{
		{
			ID:          "pkg/zero-runtime-deps",
			Severity:    SeverityError,
			Description: "Customer sites and starter repos should avoid runtime npm dependencies",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				if repo.Package == nil || repo.Package.ParseErr != nil {
					return nil
				}
				if len(repo.Package.Dependencies) > 0 {
					var names []string
					for k := range repo.Package.Dependencies {
						names = append(names, k)
					}
					return []Finding{{
						Rule:     "pkg/zero-runtime-deps",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  fmt.Sprintf("unexpected runtime dependencies: %s", strings.Join(names, ", ")),
					}}
				}
				return nil
			},
		},
		{
			ID:          "pkg/wrangler-version",
			Severity:    SeverityError,
			Description: "devDependencies.wrangler must be pinned to the fleet baseline version",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				if repo.Package == nil || repo.Package.ParseErr != nil {
					return nil
				}
				got, ok := repo.Package.DevDependencies["wrangler"]
				if !ok {
					return []Finding{{
						Rule:     "pkg/wrangler-version",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  "missing wrangler in devDependencies",
					}}
				}
				if got != hub.Policy.WranglerVersion {
					return []Finding{{
						Rule:     "pkg/wrangler-version",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  fmt.Sprintf("wrangler is %q, expected exact pin %q", got, hub.Policy.WranglerVersion),
					}}
				}
				return nil
			},
		},
		{
			ID:          "pkg/workers-types-version",
			Severity:    SeverityWarn,
			Description: "@cloudflare/workers-types (when present) should match the fleet baseline version",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				if repo.Package == nil || repo.Package.ParseErr != nil {
					return nil
				}
				got, ok := repo.Package.DevDependencies["@cloudflare/workers-types"]
				if !ok {
					return nil
				}
				trimmed := strings.TrimPrefix(got, "^")
				if trimmed != hub.Policy.WorkersTypesVersion {
					return []Finding{{
						Rule:     "pkg/workers-types-version",
						Severity: SeverityWarn,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  fmt.Sprintf("@cloudflare/workers-types is %q, expected %q", got, hub.Policy.WorkersTypesVersion),
					}}
				}
				return nil
			},
		},
		{
			ID:          "pkg/node-engine",
			Severity:    SeverityError,
			Description: "package.json engines.node must declare Node >=26",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				if repo.Package == nil || repo.Package.ParseErr != nil {
					return nil
				}
				eng := repo.Package.Engines["node"]
				if eng == "" {
					return []Finding{{
						Rule:     "pkg/node-engine",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  fmt.Sprintf("missing engines.node (expected >=%d)", hub.Policy.MinNodeMajor),
					}}
				}
				m := nodeMajorRe.FindStringSubmatch(eng)
				if len(m) < 2 {
					return []Finding{{
						Rule:     "pkg/node-engine",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  fmt.Sprintf("unparseable engines.node %q", eng),
					}}
				}
				major, _ := strconv.Atoi(m[1])
				if major < hub.Policy.MinNodeMajor {
					return []Finding{{
						Rule:     "pkg/node-engine",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  fmt.Sprintf("engines.node is %q, expected >=%d", eng, hub.Policy.MinNodeMajor),
					}}
				}
				return nil
			},
		},
		{
			ID:          "pkg/allow-scripts-workerd",
			Severity:    SeverityWarn,
			Description: "If allowScripts is configured, workerd version should match the current Wrangler runtime",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				if repo.Package == nil || repo.Package.ParseErr != nil || len(repo.Package.AllowScripts) == 0 {
					return nil
				}
				var out []Finding
				hasExpected := false
				expectedKey := "workerd@" + hub.Policy.ExpectedWorkerd
				for k := range repo.Package.AllowScripts {
					if k == expectedKey {
						hasExpected = true
					} else if strings.HasPrefix(k, "workerd@") {
						out = append(out, Finding{
							Rule:     "pkg/allow-scripts-workerd",
							Severity: SeverityWarn,
							Repo:     repo.Name,
							File:     repo.Package.RelPath,
							Message:  fmt.Sprintf("stale allowScripts entry %q (expected %q)", k, expectedKey),
						})
					}
				}
				if !hasExpected {
					out = append(out, Finding{
						Rule:     "pkg/allow-scripts-workerd",
						Severity: SeverityWarn,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  fmt.Sprintf("allowScripts is missing %q", expectedKey),
					})
				}
				return out
			},
		},
		{
			ID:          "pkg/no-license-field",
			Severity:    SeverityError,
			Description: "Prohibit unused \"license\" field in private site package.json files",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				if repo.Package == nil || repo.Package.ParseErr != nil || repo.Package.License == "" {
					return nil
				}
				return []Finding{{
					Rule:     "pkg/no-license-field",
					Severity: SeverityError,
					Repo:     repo.Name,
					File:     repo.Package.RelPath,
					Message:  fmt.Sprintf("package.json declares unused \"license\": %q", repo.Package.License),
					Hint:     "remove the \"license\" field from package.json",
				}}
			},
		},
		{
			ID:          "pkg/private-and-esm",
			Severity:    SeverityError,
			Description: "Site repositories must declare \"private\": true and \"type\": \"module\" in package.json",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				if repo.AbsPath == "" || repo.Package == nil || repo.Package.ParseErr != nil {
					return nil
				}
				var out []Finding
				if !repo.Package.Private {
					out = append(out, Finding{
						Rule:     "pkg/private-and-esm",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  `package.json is missing "private": true`,
					})
				}
				if repo.Package.Type != "module" {
					out = append(out, Finding{
						Rule:     "pkg/private-and-esm",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  `package.json is missing "type": "module"`,
						Hint:     `set "type": "module" so all site scripts and Workers run as standard ESM`,
					})
				}
				return out
			},
		},
		{
			ID:          "pkg/lint-script",
			Severity:    SeverityError,
			Description: "Every site repository must ship tools/lint.mjs, declare a \"lint\" script, and invoke lint inside \"check\"",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				if repo.AbsPath == "" || repo.Package == nil || repo.Package.ParseErr != nil {
					return nil
				}
				var out []Finding
				if !repo.HasLintRunner {
					out = append(out, Finding{
						Rule:     "pkg/lint-script",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     "tools/lint.mjs",
						Message:  "missing tools/lint.mjs runner",
						Hint:     "copy tools/lint.mjs from beint-no/reai-site-examples",
					})
				}
				lintScript := strings.TrimSpace(repo.Package.Scripts["lint"])
				if lintScript == "" {
					out = append(out, Finding{
						Rule:     "pkg/lint-script",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  `package.json scripts is missing "lint": "node tools/lint.mjs"`,
					})
				}
				checkScript := strings.TrimSpace(repo.Package.Scripts["check"])
				if checkScript == "" || !strings.Contains(checkScript, "lint") {
					out = append(out, Finding{
						Rule:     "pkg/lint-script",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Package.RelPath,
						Message:  `package.json "check" script must invoke lint (e.g. "npm run lint && ...")`,
					})
				}
				return out
			},
		},
	}
}
