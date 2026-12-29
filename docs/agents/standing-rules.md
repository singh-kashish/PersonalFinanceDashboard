# Standing rules for every agent task

1. Scope: do exactly what the spec says. Extra work becomes a new issue (`gh issue create`), never part of this PR.
2. Never change production behavior, limits or security controls to make a test pass, and never branch
   production code on NODE_ENV or a test flag. Adapt the tests instead.
3. Test first. A commit that adds tests also contains the code that makes them pass. Never skip, focus or
   weaken a test, and never push failing tests.
4. Commits are atomic and Conventional: header at most 72 characters, body lines at most 100, no "wip".
   The git hooks enforce this (run `scripts/setup-dev.sh` once). Never use `--no-verify` or `SKIP_HOOKS`.
5. Money goes only through `server/src/utils/money.ts` (decimal strings in the API). No `Number`,
   `parseFloat` or `toFixed` on money.
6. Every query is scoped by the authenticated user. Never log secrets or tokens.
7. Never touch real `.env` files, never run anything against a non-local database, and never run destructive
   git commands (`reset --hard`, `clean`, force-push to anything but your own branch with `--force-with-lease`).
   Never change GitHub settings, labels, milestones or branch protection.
8. Owner-only labels: `allow-protected`, `deps-approved`, `migration-reviewed`, `no-tests-needed`. If the gate
   asks for one, explain why in the PR description and leave it to the owner.
9. Protected paths (`.github/protected-paths.txt`) change only when the spec says so.
10. Add no dependencies unless the spec lists them.
11. If you are blocked after two attempts, stop and write a BLOCKERS section in the PR description.
12. Reports are summary lines only: no raw logs, stack traces or full diffs. The final message is at most 8 lines.
13. In an `/issue` run, workers never commit; the orchestrator makes one atomic commit per task after the owner
    approves, and the owner publishes with `scripts/ship.sh <issue>`. In a plain `scripts/agent-task.sh` session,
    commit and push after each commit. If you are interrupted, the owner resumes with
    `scripts/agent-task.sh <issue> --resume`.
