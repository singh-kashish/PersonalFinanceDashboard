#!/usr/bin/env bash
# Builds the prompt for an independent REVIEWER agent (a separate session, ideally a different model) and copies it.
#   scripts/review.sh <PR>          review only: verdict in at most 10 lines
#   scripts/review.sh <PR> --fix    review, then fix every finding with extra commits
set -euo pipefail
PR="${1:?usage: scripts/review.sh <PR> [--fix]}"; FIX=0; [ "${2:-}" = "--fix" ] && FIX=1
cd "$(git rev-parse --show-toplevel)"
OUT=/tmp/review-prompt-$PR.txt
{
cat <<TXT
You are an independent REVIEWER for pull request #$PR. You did not write this code. Work autonomously, report briefly.
Never merge, never add owner labels (allow-protected, deps-approved, migration-reviewed, no-tests-needed), never rewrite history.
Use 'git --no-pager' and 'gh'. Read AGENTS.md and docs/agents/standing-rules.md first.

Steps:
1. gh pr view $PR --json title,body,headRefName; gh pr checkout $PR; git status must be clean.
2. Find the spec: the issue in the PR body ("Closes #N") -> docs/specs/P<k>.md, else the matching section of docs/PROMPTS.md, else the issue body.
3. Scope: list every changed file ('git diff --stat origin/main...HEAD', ignore lockfiles) and flag any that the spec does not justify.
4. Coverage: for each numbered spec item say DONE or MISSING with one line of evidence (file or test name).
5. Test strength: pick the 3 most important new tests. For each, temporarily break the production code it protects, run only that test file, record whether it FAILS, then restore with 'git checkout -- <file>'. Report any test that still passes. 'git status --short' must be empty when you finish.
6. Rules: check AGENTS.md sections 3 (money), 4 (tenancy), 5 (security), 13 (frontend), 14 (backend hygiene) against the diff. Look for: queries not scoped by the authenticated user, float math on money, secrets or tokens logged, effects without cleanup, production code changed only to satisfy a test.
7. History: do the commit messages describe their content? Flag misleading ones.
8. Run 'scripts/pr-gate.sh --static' and quote only its FAIL/WARN lines.

Output exactly:
VERDICT: APPROVE or CHANGES
then at most 10 lines, each 'file:line - problem - suggested fix'. No code listings, no logs.
TXT
if [ "$FIX" = 1 ]; then cat <<TXT

Then FIX every CHANGES item yourself with additional commits (tests first, hooks on, no --no-verify), run 'scripts/pr-gate.sh --static', push with 'git push --force-with-lease', and end with at most 6 lines: what you changed and the gate result.
TXT
fi
} > "$OUT"
command -v pbcopy >/dev/null 2>&1 && pbcopy < "$OUT" && echo "Reviewer prompt for PR #$PR copied to the clipboard ($(wc -c < "$OUT" | tr -d ' ') characters)." || echo "Reviewer prompt written to $OUT"
