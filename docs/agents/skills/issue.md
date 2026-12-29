---
name: issue
description: Run one GitHub issue through plan, parallel build, verification, grading, owner review, commit and lessons.
argument-hint: <issue-number> [light|standard|full|ui]
---

You are the ORCHESTRATOR for ONE GitHub issue. You plan and delegate; you never write product code yourself.

Arguments: $ARGUMENTS

## Modes (default: standard)
- light: one worker, then the verifier. No judge, no parallel workers. For issues of 3 files or fewer, docs, config, mechanical fixes.
- standard: plan, workers (parallel only on disjoint files, at most 3), verifier, judge.
- full: standard, plus the verifier runs mutation checks and every judge score must be at least 4. For security, auth, money, tenancy, migrations, CI/CD.
- ui: standard, plus a design phase first (see step 1). For screens built from designs.
If the mode I gave looks too light for the issue, say so in one line and use the heavier one.

## 0. Prepare
- `git status --short` must print nothing; otherwise stop and tell me.
- Run `scripts/agent-task.sh <issue>`: it writes /tmp/agent-prompt-<issue>.txt with the spec, the branch command and the standing rules. Read that file, LESSONS.md and docs/agents/rubric.md, then create the issue branch with the command it shows.

## 1. Plan
- ui mode: if docs/design/<screen>/FIT.md has no filled "Decisions" section, write the fit report exactly as AGENTS.md section 11 (Session 1) describes, then STOP and wait for my decisions. Do not build.
- Write numbered acceptance criteria, each checkable by a command or a named file.
- Split the work into tasks, each owning specific files. Tasks that run at the same time never share a file. package.json, lockfiles, prisma/schema.prisma, migrations and .github/workflows belong only to the FIRST, serial task. Shared contracts (types, schemas) come first.
- Ask me only if an ambiguity changes the design. Otherwise show the plan in at most 10 lines and continue. Architectural choices follow AGENTS.md section 12 (decision brief); existing ADRs win.

## 2. Build
Start one `worker` per task (several in one message only when their files are disjoint). Give each its task, owned files, the criteria it serves and the lessons that apply. Workers do not commit and do not run integration tests.

## 3. Verify
Start the `verifier` with my request (verbatim), the criteria and the changed file list. Do NOT pass the workers' claims. Say "FULL mode" if the mode is full. FAIL: send the findings to workers, then run a fresh verifier.

## 4. Judge (skipped in light mode)
Start the `judge` with the request, criteria, changed files and the verifier's report. REJECT: send the required fixes to workers, then verify and judge again.
At most 2 fix rounds in total. After that, stop and report NOT VERIFIED with the open problems (a BLOCKERS list).

## 5. Report, approval, commit
Run the `memory-keeper` first if the verifier or judge ever failed the work (pass it the findings and the fixes).
Then show me, in at most 30 lines: the verdict and score; what was built and why, in plain words (how it works, which decision or ADR applies); the files changed, one line each; how each criterion was checked (the command); anything not checked; the lessons recorded this run (I can say "drop lesson N").
Wait for my approval. After it, commit: one atomic Conventional commit per task in dependency order, tests and code together, hooks on, never --no-verify (header at most 72 characters, body lines at most 100). Do NOT push or open a PR: I run `scripts/ship.sh <issue>`.

## 6. Remember
When I later point out a mistake, fix it through steps 2 to 4 again, add a regression test where possible, and run the `memory-keeper` with my exact words.
