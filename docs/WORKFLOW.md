# Operating manual

Read this instead of asking for help. Everything a reviewer used to check is now code (the PR gate, the git
hooks, CI), and the agent prompt is generated from the issue.

## The loop (about four commands per issue)

```bash
scripts/agent-task.sh <issue>      # 1. builds the prompt and copies it to the clipboard
# 2. paste it into the agent (Kilo, Antigravity, ...) and wait for its final message with the PR URL
scripts/pr-gate.sh                 # 3. on the PR branch: everything a reviewer would check
gh pr merge <PR> --rebase --auto   # 4. only when the gate says PASS; GitHub merges when CI is green
git switch main && git pull --ff-only
```

- **Gate says FAIL:** the fix prompt is in `/tmp/pr-gate-fix.txt` (already on your clipboard). Paste it into the
  agent, then run `scripts/pr-gate.sh` again. It includes CI log excerpts when GitHub checks are failing.
- **Agent was interrupted** (quota, crash, closed laptop): `scripts/agent-task.sh <issue> --resume`. The prompt lists
  the commits already on the branch and asks for the remaining work only.
- **Several issues:** do them one at a time, merging each PR before starting the next.

## What the gate checks

PR title and commit messages (Conventional, header <= 72, body lines <= 100, no wip), `Closes #N`, new tests in
feat/fix/refactor PRs, test-only PRs touching no app code, no skipped or focused tests, no `NODE_ENV` branching in
production code, no float math near money, no unexplained `eslint-disable`, protected paths, new dependencies,
migrations, diff size, a clean tree, **every commit green** (typecheck, lint, unit, integration) and the GitHub checks.
CI runs the static part as the required check `pr-gate`, using the gate from the base branch so a PR cannot weaken it.

## Owner labels (your decisions, never the agent's)

| Label | When you add it | What to look at first |
|---|---|---|
| `allow-protected` | the PR must change a protected path | `gh pr diff <PR> -- <that path>` |
| `deps-approved` | the PR adds dependencies | the names listed in the gate output |
| `migration-reviewed` | the PR adds a database migration | the SQL file and whether it is reversible |
| `no-tests-needed` | a feat/fix PR genuinely has nothing to test | the PR description's reason |

`gh pr edit <PR> --add-label allow-protected` (the gate re-runs by itself).

## Ten-second human checks after PASS

1. Read the PR description: `FINDINGS` and `BLOCKERS` become issues (`gh issue create`), not lost notes.
2. If a label was requested, look at exactly the thing in the table above.
3. For anything touching money, auth or tenancy, skim the diff of the service or middleware once.

## When to ask for help (only these cases)

- The gate still fails after the agent fixed it twice.
- A `FINDINGS` item needs a design decision (use the decision brief prompt `R` in `docs/PROMPTS.md`).
- CI fails and the fix prompt does not make it pass.
- You need a new spec (UI screens: `D1`, then `D2`, see `docs/PROMPTS.md` section D).

## One-time setup per clone

`scripts/setup-dev.sh` (enables the hooks), then `docker compose up -d`.
`SKIP_HOOKS=1` bypasses the hooks for one command; CI still enforces the same rules.
