# Grading rubric

## Hard gates (any failure = REJECT)
- Typecheck, lint, unit and integration tests pass for every changed package; web tests pass where web changed.
- `scripts/pr-gate.sh --static` has no FAIL.
- Every acceptance criterion is met, with evidence.
- No rule in LESSONS.md, AGENTS.md or docs/agents/standing-rules.md is broken, and no ADR in docs/adr is contradicted.
- Money only through server/src/utils/money.ts (decimal strings in the API); no float math on money.
- Every query and every cache key is scoped by the authenticated user (or workspace once it exists).
- Security: no secrets or tokens logged, no production behavior changed to satisfy a test, no NODE_ENV branching in production code.
- Frontend: UI separated from data and logic through hooks; effects with timers, listeners or requests clean up; no optimization without evidence (AGENTS.md section 13).
- Backend resources are closed and bounded (AGENTS.md section 14); environments and migrations follow section 15.
- New tests would catch a real regression; no deleted, skipped or weakened tests.
- The diff contains only what the issue needs; no unlisted dependencies or protected paths.

## Scores (1 to 5 each)
- Correctness: does what was asked, including edge cases
- Tests: would catch a real regression
- Simplicity: no unneeded code or abstraction
- Readability: the next person can follow it
- Safety: input handling, errors, data loss, tenancy

ACCEPT needs all gates passing, Correctness at least 4 and no score below 3 (every score at least 4 in FULL mode).
