# Operating manual

Principle: the agents do the work AND the checking; you decide and click. Nothing here needs you to read long
output or paste terminal text into a chat.

## The loop (3 commands per issue)

```bash
scripts/agent-task.sh <issue>      # 1. prompt for the agent, copied to the clipboard; paste it into the agent
scripts/ship.sh <issue>            # 2. when the agent says it is done: gate, push, PR, auto-merge, waits, cleans up
                                   #    owner decisions go here:  --labels allow-protected,deps-approved
# 3. if ship.sh prints a fix prompt (it is on the clipboard): paste it into the agent, then run ship.sh again
```

`ship.sh` ends with one line: `MERGED`, `NOT MERGED` (plus the fix prompt) or `STILL WAITING`.

## Extra safety on risky issues (security, auth, money, migrations)

`scripts/review.sh <PR>` copies a prompt for a SEPARATE reviewer agent (another session, ideally another model).
It checks scope, spec coverage, test strength (it breaks the code on purpose) and the rules, then answers
`VERDICT: APPROVE|CHANGES` in at most 10 lines. Use `--fix` to let it fix its own findings.

## Owner labels (your decisions; pass them to ship.sh after a quick look)

| Label | Look at | Command |
|---|---|---|
| `allow-protected` | `gh pr diff <PR> -- <protected path>` | `ship.sh <issue> --labels allow-protected` |
| `deps-approved` | the dependency lines the gate prints | `--labels deps-approved` |
| `migration-reviewed` | the migration SQL | `--labels migration-reviewed` |
| `no-tests-needed` | the reason in the PR description | `--labels no-tests-needed` |

## When something breaks

Say to the agent: "run OPS recipe <name>" (see docs/OPS.md). Only if that fails twice, run `scripts/evidence.sh`
(about 40 lines, no code) and paste that, never raw terminal output, into a chat for a decision.

## One-time setup per clone

`scripts/setup-dev.sh`, then `docker compose up -d`. `SKIP_HOOKS=1` bypasses the hooks once; CI still enforces everything.

## The per-issue agent flow (six steps, one workflow)

Run it inside the agent as `/issue <N> [mode]` (Kilo: `/issue-kilo`, Antigravity: `/issue-agy`):
1. plan (the orchestrator turns the spec into criteria and tasks), 2. build (workers, in parallel only on separate files),
3. verify (a separate verifier, end to end), 4. judge (rubric in `docs/agents/rubric.md`), 5. you review a plain-words
report and approve, then the orchestrator commits one atomic commit per task, 6. mistakes become lessons in `LESSONS.md`.
Then publish with `scripts/ship.sh <N>` as before.

Modes: `light` (3 files or fewer, docs, config), `standard` (default), `full` (security, auth, money, tenancy,
migrations, CI/CD), `ui` (screens from designs: fit report first, then build). Claude will name the mode with every prompt.
The agent files for all three tools are generated from `docs/agents/` by `scripts/sync-agents.sh`; never edit the copies.
