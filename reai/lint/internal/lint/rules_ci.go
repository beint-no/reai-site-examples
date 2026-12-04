package lint

import (
	"fmt"
	"regexp"
	"strconv"
	"strings"
)

var (
	actionUsesRe     = regexp.MustCompile(`(?m)^\s*-?\s*uses:\s*([^\s#]+)`)
	hexSHARe         = regexp.MustCompile(`^[0-9a-f]{40}$`)
	wranglerAtRe     = regexp.MustCompile(`wrangler@([^\s'"` + "`" + `]+)`)
	nodeVersionRe    = regexp.MustCompile(`(?m)^\s*node-version:\s*["']?(\d+)`)
	onInlineEventsRe = regexp.MustCompile(`(?m)^on:\s*\[([^\]]+)\]`)
	onSingleEventRe  = regexp.MustCompile(`(?m)^on:\s*([a-zA-Z0-9_-]+)\s*$`)
)

// Public customer repositories have free GitHub Actions minutes and may use
// automatic PR preview (pull_request_target) and deploy-on-merge (push) triggers.
var publicAutoActionsRepos = map[string]bool{
	"evensensolution-as-modchronos": true,
	"new-movements":                 true,
}

func isPublicAutoActionsRepo(repo *RepoContext) bool {
	if publicAutoActionsRepos[repo.Name] {
		return true
	}
	if repo.Package != nil && (repo.Package.Name == "new-movements" || repo.Package.Name == "modchronos") {
		return true
	}
	for _, w := range repo.Wranglers {
		if w.Name == "modchronos" || w.Name == "newmovements-storefront" {
			return true
		}
	}
	return false
}

func ciRules() []Rule {
	return []Rule{
		{
			ID:          "ci/manual-only",
			Severity:    SeverityError,
			Description: "Private customer-site GitHub Actions workflows must trigger only on workflow_dispatch or repository_dispatch (no push/pull_request/schedule)",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				if !repo.IsCustomer || isPublicAutoActionsRepo(repo) {
					return nil
				}
				var out []Finding
				for _, wf := range repo.Workflows {
					triggers := parseWorkflowTriggers(wf.Content)
					for _, t := range triggers {
						if t != "workflow_dispatch" && t != "repository_dispatch" {
							out = append(out, Finding{
								Rule:     "ci/manual-only",
								Severity: SeverityError,
								Repo:     repo.Name,
								File:     wf.RelPath,
								Message:  fmt.Sprintf("automatic trigger %q violates manual-only Actions policy", t),
								Hint:     "change `on:` to `workflow_dispatch:` (or `repository_dispatch:` for ReAI-managed deploys); private customer repos must not trigger automatically on push, pull_request, or schedule",
							})
						}
					}
				}
				return out
			},
		},
		{
			ID:          "ci/pinned-actions",
			Severity:    SeverityError,
			Description: "All GitHub Actions uses: references must be pinned to a full 40-char commit SHA",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				var out []Finding
				for _, wf := range repo.Workflows {
					for _, m := range actionUsesRe.FindAllStringSubmatch(wf.Content, -1) {
						ref := strings.Trim(m[1], "\"'")
						if strings.HasPrefix(ref, "./") || strings.HasPrefix(ref, "docker://") {
							continue
						}
						_, sha, ok := strings.Cut(ref, "@")
						if !ok || !hexSHARe.MatchString(sha) {
							out = append(out, Finding{
								Rule:     "ci/pinned-actions",
								Severity: SeverityError,
								Repo:     repo.Name,
								File:     wf.RelPath,
								Message:  fmt.Sprintf("action %q is not pinned to a 40-char commit SHA", ref),
								Hint:     "pin every `uses:` to its full 40-char commit SHA with a version comment (e.g. `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1`)",
							})
						}
					}
				}
				return out
			},
		},
		{
			ID:          "ci/pinned-wrangler",
			Severity:    SeverityError,
			Description: "Workflows must pin wrangler to the fleet version (never wrangler@latest or stale versions)",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				var out []Finding
				for _, wf := range repo.Workflows {
					for _, m := range wranglerAtRe.FindAllStringSubmatch(wf.Content, -1) {
						ver := m[1]
						if ver != hub.Policy.WranglerVersion {
							out = append(out, Finding{
								Rule:     "ci/pinned-wrangler",
								Severity: SeverityError,
								Repo:     repo.Name,
								File:     wf.RelPath,
								Message:  fmt.Sprintf("uses wrangler@%s, expected wrangler@%s", ver, hub.Policy.WranglerVersion),
								Hint:     fmt.Sprintf("replace `wrangler@%s` with `wrangler@%s` to match the fleet pin", ver, hub.Policy.WranglerVersion),
							})
						}
					}
				}
				return out
			},
		},
		{
			ID:          "ci/node-version",
			Severity:    SeverityError,
			Description: "Workflow node-version must be >= fleet Node major version",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				var out []Finding
				for _, wf := range repo.Workflows {
					for _, m := range nodeVersionRe.FindAllStringSubmatch(wf.Content, -1) {
						major, _ := strconv.Atoi(m[1])
						if major < hub.Policy.MinNodeMajor {
							out = append(out, Finding{
								Rule:     "ci/node-version",
								Severity: SeverityError,
								Repo:     repo.Name,
								File:     wf.RelPath,
								Message:  fmt.Sprintf("workflow uses node-version %d, expected >=%d", major, hub.Policy.MinNodeMajor),
								Hint:     fmt.Sprintf("set `node-version: \"%d\"` in actions/setup-node to match package.json engines.node", hub.Policy.MinNodeMajor),
							})
						}
					}
				}
				return out
			},
		},
		{
			ID:          "ci/dependabot-policy",
			Severity:    SeverityError,
			Description: "Repos must configure grouped Dependabot twice a year (0 4 1 1,7 *) covering all npm dependencies",
			RunRepo: func(hub *HubContext, repo *RepoContext) []Finding {
				if repo.Dependabot == nil {
					return []Finding{{
						Rule:     "ci/dependabot-policy",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     ".github/dependabot.yml",
						Message:  "missing .github/dependabot.yml",
						Hint:     fmt.Sprintf("copy .github/dependabot.yml from beint-no/reai-storefront-starter (cron schedule %q)", hub.Policy.DependabotCron),
					}}
				}
				c := repo.Dependabot.Content
				var out []Finding
				if !strings.Contains(c, hub.Policy.DependabotCron) {
					out = append(out, Finding{
						Rule:     "ci/dependabot-policy",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Dependabot.RelPath,
						Message:  fmt.Sprintf("missing twice-yearly cron schedule %q", hub.Policy.DependabotCron),
						Hint:     fmt.Sprintf("set `schedule: { interval: cron, cronjob: %q }` in .github/dependabot.yml", hub.Policy.DependabotCron),
					})
				}
				if strings.Contains(c, "dependency-type: development") || strings.Contains(c, `dependency-type: "development"`) {
					out = append(out, Finding{
						Rule:     "ci/dependabot-policy",
						Severity: SeverityError,
						Repo:     repo.Name,
						File:     repo.Dependabot.RelPath,
						Message:  "Dependabot npm group restricts to development dependencies only",
						Hint:     "replace `dependency-type: development` with `patterns: ['*']` so all npm dependencies stay updated",
					})
				}
				if len(repo.Workflows) == 0 && strings.Contains(c, "package-ecosystem: github-actions") {
					out = append(out, Finding{
						Rule:     "ci/dependabot-policy",
						Severity: SeverityWarn,
						Repo:     repo.Name,
						File:     repo.Dependabot.RelPath,
						Message:  "watches github-actions ecosystem despite having no .github/workflows/ directory",
						Hint:     "remove the unused `package-ecosystem: github-actions` entry from .github/dependabot.yml",
					})
				}
				return out
			},
		},
	}
}

func parseWorkflowTriggers(yaml string) []string {
	if m := onInlineEventsRe.FindStringSubmatch(yaml); len(m) == 2 {
		parts := strings.Split(m[1], ",")
		var out []string
		for _, p := range parts {
			if t := strings.TrimSpace(p); t != "" {
				out = append(out, t)
			}
		}
		return out
	}
	if m := onSingleEventRe.FindStringSubmatch(yaml); len(m) == 2 {
		return []string{strings.TrimSpace(m[1])}
	}

	var triggers []string
	lines := strings.Split(yaml, "\n")
	inOn := false
	childIndent := -1
	for _, raw := range lines {
		trimmed := strings.TrimSpace(raw)
		if trimmed == "" || strings.HasPrefix(trimmed, "#") {
			continue
		}
		indent := len(raw) - len(strings.TrimLeft(raw, " "))
		if !inOn {
			if indent == 0 && (trimmed == "on:" || trimmed == `"on":`) {
				inOn = true
			}
			continue
		}
		if indent == 0 {
			break
		}
		if childIndent == -1 {
			childIndent = indent
		}
		if indent == childIndent {
			if key, _, ok := strings.Cut(trimmed, ":"); ok {
				key = strings.TrimSpace(strings.TrimPrefix(key, "-"))
				if key != "" {
					triggers = append(triggers, key)
				}
			}
		}
	}
	return triggers
}
