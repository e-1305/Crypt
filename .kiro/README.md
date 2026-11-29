# CRYPT's Kiro setup: what is here and how to reuse it

This folder is how CRYPT was built with [Kiro](https://kiro.dev). The story (what worked, what surprised us, the limits) is in [docs/KIRO.md](../docs/KIRO.md). This page is the map, plus a starter kit you can copy into your own repository.

Counts (specs, steering files, hooks, agents) are kept by `npm run kiro:stats` in [docs/KIRO.md](../docs/KIRO.md), not typed here.

## Folders

| Folder | What it holds |
|---|---|
| [`specs/`](specs) | One folder per feature: `requirements.md`, `design.md` and `tasks.md`. Every feature started as a spec. |
| [`steering/`](steering) | Rules the agent reads in every session (`inclusion: always`) or when asked (`inclusion: manual`). |
| [`hooks/`](hooks) | Checks that run on an event: a file save, a tool call, a session start or the agent stopping. |
| [`agents/`](agents) | Custom agents, each with only the tools its job needs. |
| [`settings/`](settings) | `mcp.json`: CRYPT's own MCP server, so an agent can query the creature's limbs. |

## Steering

| File | Inclusion | Purpose |
|---|---|---|
| [`failsafe.md`](steering/failsafe.md) | always | Eight non-negotiable rules: on any error change nothing, never merge, the writer never verifies, ranking is deterministic code, one dependency per PR, a kill switch, an audit log. |
| [`blameless.md`](steering/blameless.md) | always | Copy never names a person in a failure; it names the system and the next step. |
| [`product.md`](steering/product.md) | always | What CRYPT is, its one story, and what not to build yet (Tier 2 and 3). |
| [`tech.md`](steering/tech.md) | always | Stack, data sources, supported lockfiles and testing rules. |
| [`sla-policy.md`](steering/sla-policy.md) | always | The deterministic ranking (malicious package, then CISA KEV, then EPSS, then CVSS) and the fix deadlines (48 hours for an exploited one). |
| [`paste-flow.md`](steering/paste-flow.md) | always | The "paste your repo" web flow: which files and hosts it may read, fail-safe errors, dry-run payloads only. |
| [`review-round-of-10s.md`](steering/review-round-of-10s.md) | manual | Review ritual: 10 personas grade the product and the five judging criteria. |
| [`review-conseil-des-7.md`](steering/review-conseil-des-7.md) | manual | Review ritual: seven seats, a blind round, one revision, a pre-mortem and a vote. A human decides. |

## Hooks

Each event hook has a twin on `PostToolUse` (`write`), because Kiro Web has no File Save trigger. The repository hooks are configured and checked in CI, but they were not observed firing in Kiro Web; one cloud hook was (see [docs/KIRO.md, Limits](../docs/KIRO.md)).

| File | Triggers | What it does |
|---|---|---|
| [`failsafe-guard-on-save.json`](hooks/failsafe-guard-on-save.json) | PostFileSave on `src/necromancer`, `src/inquisitor`, `src/mcp`; PostToolUse | Fails on a merge endpoint or command, or a token flowing into a log or audit call. |
| [`failsafe-guard-on-stop.json`](hooks/failsafe-guard-on-stop.json) | Stop | Runs the same guard over all of `src/` and `bin/` when the agent stops. |
| [`related-tests-on-save.json`](hooks/related-tests-on-save.json) | PostFileSave on `src/**/*.ts`; PostToolUse | Runs the vitest tests related to the saved file. |
| [`blameless-copy-on-save.json`](hooks/blameless-copy-on-save.json) | PostFileSave on game prose and web copy; PostToolUse | Flags copy that names a person in a failure. |
| [`attribution-on-package-save.json`](hooks/attribution-on-package-save.json) | PostFileSave on `package.json`; PostToolUse | Reminds the agent to credit every new dependency in `docs/ATTRIBUTION.md`. |
| [`trace-on-tasks-save.json`](hooks/trace-on-tasks-save.json) | PostFileSave on a spec's `tasks.md`; PostToolUse | Refreshes the task, commit and test table in `docs/KIRO.md`. |
| [`session-start-log.json`](hooks/session-start-log.json) | SessionStart | Logs one line per Kiro session, so the evidence shows which runs came from Kiro. |

## Agents

The agent that writes a fix is never the agent that verifies it (separation of privilege).

| File | Tools | Job |
|---|---|---|
| [`necromancer.json`](agents/necromancer.json) | read, write | Drafts the fix for one dependency. Never lands a PR and never verifies its own work. |
| [`inquisitor.json`](agents/inquisitor.json) | read | Verifies a Necromancer fix: code, tests and CI results. Read only. |
| [`reviewer.json`](agents/reviewer.json) | read | Runs the two review rituals and posts the result as a comment. Read only: no write, no shell. |
| [`foreman.json`](agents/foreman.json) | read, write, shell, web | Scheduled health check and a fixed-format report to an issue. |

## Copy this into your repo

Start with these three; they work for any project that lets an agent open pull requests.

1. **[`steering/failsafe.md`](steering/failsafe.md)**: keep the rules that fit (on any error change nothing; an agent never merges; the writer never verifies; one change per PR). Rewrite the CRYPT-specific lines.
2. **[`hooks/failsafe-guard-on-stop.json`](hooks/failsafe-guard-on-stop.json)** with [`scripts/ci/failsafe-guard.sh`](../scripts/ci/failsafe-guard.sh): point the guard at your own source folders and merge endpoints. Run the same script in CI, so the rule holds even when the hook does not fire.
3. **[`agents/reviewer.json`](agents/reviewer.json)** with the two `review-*.md` steering files: a read-only reviewer that grades a change against your own criteria and leaves the decision to a person.

Then write your first spec: copy one folder from [`specs/`](specs) and replace its three files.
