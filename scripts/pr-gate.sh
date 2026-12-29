#!/usr/bin/env bash
# PR gate: the checks a reviewer would do, as code.
#   scripts/pr-gate.sh            full local gate (static checks + every commit green + CI status)
#   scripts/pr-gate.sh --static   diff-only checks (used by CI and the pre-push hook)
# Env (set by CI): PR_TITLE, PR_BODY, PR_LABELS (comma separated), BASE_REF (default origin/main),
# LABEL_AWARE=1 (owner-label rules become failures instead of warnings).
# Output: /tmp/pr-gate.txt (report) and /tmp/pr-gate-fix.txt (a prompt for the agent when it fails).
set -u
MODE=full
for arg in "$@"; do case "$arg" in --static) MODE=static ;; esac; done
BASE="${BASE_REF:-origin/main}"
# In CI the checkout is a synthetic merge commit; PR_HEAD_SHA points at the real tip of the PR branch.
TIP="${PR_HEAD_SHA:-HEAD}"
cd "$(git rev-parse --show-toplevel)" || exit 2
REPORT=/tmp/pr-gate.txt; FIX=/tmp/pr-gate-fix.txt; : > "$REPORT"; : > "$FIX"
FAILS=0; WARNS=0
TITLE="${PR_TITLE:-}"; BODY="${PR_BODY:-}"; LABELS="${PR_LABELS:-}"; LABEL_AWARE="${LABEL_AWARE:-0}"
PR_NUMBER=""

say()  { echo "$*" | tee -a "$REPORT"; }
pass() { say "PASS  $1"; }
warn() { WARNS=$((WARNS + 1)); say "WARN  $1"; }
fail() { FAILS=$((FAILS + 1)); say "FAIL  $1"; echo "- $1" >> "$FIX"; }
detail() { echo "$1" | sed 's/^/        /' | head -"${2:-8}" | tee -a "$REPORT"; echo "$1" | sed 's/^/    /' | head -"${2:-8}" >> "$FIX"; }

# local full mode: read PR metadata from GitHub when a PR exists
if [ "$MODE" = full ] && [ -z "$TITLE" ] && command -v gh >/dev/null 2>&1; then
  META=$(gh pr view --json number,title,body,labels 2>/dev/null || true)
  if [ -n "$META" ]; then
    PR_NUMBER=$(echo "$META" | gh pr view --json number --jq .number 2>/dev/null || true)
    TITLE=$(gh pr view --json title --jq .title 2>/dev/null || true)
    BODY=$(gh pr view --json body --jq .body 2>/dev/null || true)
    LABELS=$(gh pr view --json labels --jq '[.labels[].name] | join(",")' 2>/dev/null || true)
    LABEL_AWARE=1
  fi
fi

has_label() { echo ",$LABELS," | grep -q ",$1,"; }
needs_label() { # label, message
  if has_label "$1"; then pass "$2 (allowed by label '$1')"
  elif [ "$LABEL_AWARE" = 1 ]; then fail "$2 -> needs the owner label '$1' on the PR"
  else warn "$2 -> will need the owner label '$1' on the PR"; fi
}
changed_files() { git diff --name-only "$BASE"..."$TIP"; }
added_lines()   { git diff -U0 "$BASE"..."$TIP" -- "$@" | grep -E '^\+' | grep -vE '^\+\+\+ ' || true; }

BRANCH="${PR_HEAD_REF:-$(git rev-parse --abbrev-ref HEAD)}"
[ -n "$TITLE" ] || TITLE=""
TYPE=$(echo "$TITLE" | sed -n 's/^\([a-z]*\)[(!:].*/\1/p')
[ -n "$TYPE" ] || TYPE=$(echo "$BRANCH" | sed -n 's#^\([a-z]*\)/.*#\1#p')
[ "$TYPE" = security ] && TYPE=fix

say "PR gate ($MODE) on branch '$BRANCH' against $BASE; type='${TYPE:-unknown}'; labels='${LABELS:-none}'"
say ""

if ! git rev-parse --verify -q "$BASE" >/dev/null; then say "FAIL  base ref $BASE not found (run: git fetch origin)"; exit 2; fi
NCOMMITS=$(git rev-list --count --no-merges "$BASE".."$TIP")
if [ "$NCOMMITS" = 0 ]; then say "FAIL  no commits ahead of $BASE"; exit 1; fi

# ---------- title, branch, issue link ----------
if [ -n "$TITLE" ]; then
  if echo "$TITLE" | grep -Eq '^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9._-]+\))?!?: .+' && [ ${#TITLE} -le 72 ]; then
    pass "PR title is a Conventional Commit of at most 72 characters"
  else fail "PR title must look like 'type(scope): subject' (types: feat fix docs style refactor perf test build ci chore revert), at most 72 characters"; fi
  if [ "$TYPE" != revert ]; then
    if echo "$BODY" | grep -Eqi '(closes|fixes|resolves) #[0-9]+'; then pass "PR body links its issue (Closes #N)"
    else fail "PR body must contain 'Closes #<issue>'"; fi
  fi
else
  warn "no PR title yet (type inferred from the branch name)"
fi
if echo "$BRANCH" | grep -Eq '^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert|security)/[0-9]+-[a-z0-9-]+$'; then pass "branch name follows <type>/<issue>-<slug>"
else warn "branch name should be <type>/<issue>-<slug> (got '$BRANCH')"; fi

# ---------- commits ----------
BAD=""
git rev-list --reverse --no-merges "$BASE".."$TIP" > /tmp/pr-gate-shas.txt
while read -r sha; do
  header=$(git log -1 --format=%s "$sha")
  short=$(git rev-parse --short "$sha")
  if ! echo "$header" | grep -Eq '^(feat|fix|docs|style|refactor|perf|test|build|ci|chore|revert)(\([a-z0-9._-]+\))?!?: .+'; then BAD="$BAD
$short not Conventional: $header"; fi
  if [ ${#header} -gt 72 ]; then BAD="$BAD
$short header is ${#header} chars (max 72): $header"; fi
  if echo "$header" | grep -Eiq '(^|[ :])wip([ :]|$)'; then BAD="$BAD
$short looks like work in progress: $header"; fi
  if git log -1 --format=%b "$sha" | awk 'length > 100 { bad = 1 } END { exit !bad }'; then BAD="$BAD
$short has a body line longer than 100 characters"; fi
done < /tmp/pr-gate-shas.txt
if [ -z "$BAD" ]; then pass "all $NCOMMITS commit messages are Conventional (header <= 72, body lines <= 100)"
else fail "commit message problems"; detail "$(echo "$BAD" | sed '/^$/d')" 12; fi
MERGES=$(git rev-list --merges --count "$BASE".."$TIP")
if [ "$MERGES" -gt 0 ]; then fail "the branch contains $MERGES merge commit(s): rebase onto $BASE instead of merging it in"
else pass "no merge commits in the branch"; fi
[ "$NCOMMITS" -le 12 ] && pass "commit count is $NCOMMITS" || warn "$NCOMMITS commits: consider splitting the issue"

# ---------- diff-based rules ----------
FILES=$(changed_files)
TESTS_ADDED=$(git diff -U0 "$BASE"..."$TIP" -- '*.test.ts' '*.test.tsx' | grep -cE '^\+[[:space:]]*(it|test)(\.each)?[(`]' || true)
case "$TYPE" in
  feat|fix|refactor|perf)
    if [ "$TESTS_ADDED" -gt 0 ]; then pass "tests added: $TESTS_ADDED new test cases"
    else needs_label no-tests-needed "no new tests in a '$TYPE' PR"; fi ;;
  *) pass "tests added: $TESTS_ADDED (not required for type '${TYPE:-unknown}')" ;;
esac

if [ "$TYPE" = test ]; then
  NONTEST=$(echo "$FILES" | grep -vE '(\.test\.tsx?$|^server/src/tests/|^web/src/test/|\.md$|^docs/|package(-lock)?\.json$|jest\.config|vitest\.config|^\.github/|^scripts/)' || true)
  if [ -z "$NONTEST" ]; then pass "test-only PR touches no application code"
  else fail "a 'test:' PR must not change application code (use feat/fix/refactor if the change is intended)"; detail "$NONTEST" 10; fi
fi

# the protected list comes from the BASE branch when it exists there, so a PR cannot edit its own guard rails
PROTECTED_SRC=$(git show "$BASE:.github/protected-paths.txt" 2>/dev/null || cat .github/protected-paths.txt 2>/dev/null || true)
if [ -n "$PROTECTED_SRC" ]; then
  echo "$PROTECTED_SRC" | grep -vE '^[[:space:]]*(#|$)' > /tmp/pr-gate-protected.txt || true
  PROT=$(echo "$FILES" | grep -E -f /tmp/pr-gate-protected.txt || true)
  if [ -z "$PROT" ]; then pass "no protected paths changed"
  else needs_label allow-protected "protected paths changed:$(echo; echo "$PROT" | sed 's/^/    /' | head -8)"; fi
fi

BRANCHING=$(added_lines server/src ':(exclude)server/src/tests' ':(exclude)server/src/generated' ':(exclude)server/src/config/env.ts' ':(exclude)server/src/utils/CookieOptions.ts' ':(exclude)**/*.test.ts' | grep -E 'NODE_ENV|isTest' || true)
if [ -z "$BRANCHING" ]; then pass "no new NODE_ENV/isTest branching in server code"
else fail "production code must not branch on the test environment (change the tests instead)"; detail "$BRANCHING" 6; fi

FLOATS=$(added_lines server/src ':(exclude)server/src/tests' ':(exclude)server/src/generated' ':(exclude)server/src/utils/money.ts' ':(exclude)**/*.test.ts' | grep -E 'toNumber\(|parseFloat\(|\.toFixed\(|[^A-Za-z_.]Number\(' || true)
MONEYISH=$(echo "$FLOATS" | grep -iE 'amount|price|total|balance|income|expense|money|sum' || true)
if [ -n "$MONEYISH" ]; then fail "float or Number() arithmetic near money (use utils/money.ts)"; detail "$MONEYISH" 6
elif [ -n "$FLOATS" ]; then warn "new Number()/toFixed() usage (fine unless it touches money)"; detail "$FLOATS" 4
else pass "no float conversions added in server code"; fi

SKIPS=$(added_lines '*.test.ts' '*.test.tsx' | grep -E '\b(it|test|describe)\.(skip|only)\b|\bx(it|describe)\(|\bf(it|describe)\(' || true)
if [ -z "$SKIPS" ]; then pass "no skipped or focused tests added"
else fail "do not skip or focus tests"; detail "$SKIPS" 6; fi
TODOS=$(added_lines '*.test.ts' '*.test.tsx' | grep -cE 'it\.todo' || true)
[ "$TODOS" -gt 0 ] && warn "$TODOS it.todo placeholder(s) added: make sure an issue tracks them"

DISABLES=$(added_lines '*.ts' '*.tsx' ':(exclude)**/generated/**' | grep -E 'eslint-disable' | grep -v ' -- ' || true)
if [ -z "$DISABLES" ]; then pass "no unexplained eslint-disable comments added"
else fail "eslint-disable needs a reason after ' -- '"; detail "$DISABLES" 6; fi

NEWDEPS=$(added_lines server/package.json web/package.json | grep -E '^\+[[:space:]]+"[@a-zA-Z0-9/._-]+": "[~^]?[0-9]' | grep -v '"version"' | sed 's/^+[[:space:]]*//' || true)
if [ -z "$NEWDEPS" ]; then pass "no new dependencies"
else needs_label deps-approved "new dependencies:$(echo; echo "$NEWDEPS" | sed 's/^/    /' | head -10)"; fi

MIGR=$(echo "$FILES" | grep -E '^server/prisma/migrations/' || true)
if [ -z "$MIGR" ]; then pass "no database migrations"
else needs_label migration-reviewed "database migration(s) changed: review the SQL and rollback story"; fi

SIZE=$(git diff --numstat "$BASE"..."$TIP" -- . ':(exclude)**/package-lock.json' ':(exclude)**/*.test.ts' ':(exclude)**/*.test.tsx' ':(exclude)server/src/tests' ':(exclude)docs' | awk '{ s += $1 + $2 } END { print s + 0 }')
[ "$SIZE" -le 800 ] && pass "diff size (excluding tests, docs, lockfiles): $SIZE lines" || warn "large diff ($SIZE lines excluding tests, docs, lockfiles): consider splitting"

if [ -x scripts/sync-agents.sh ]; then
  if bash scripts/sync-agents.sh --check >/tmp/pr-gate-sync.txt 2>&1; then pass "Claude, Kilo and Antigravity agent files are in sync with docs/agents"
  else fail "agent files are out of sync with docs/agents: run scripts/sync-agents.sh and commit"; detail "$(grep 'out of sync' /tmp/pr-gate-sync.txt)" 6; fi
fi

# ---------- full mode: every commit green, working tree, CI ----------
if [ "$MODE" = full ]; then
  say ""
  if [ -n "$(git status --porcelain)" ]; then fail "working tree is not clean"; detail "$(git status --short)" 8
  else pass "working tree is clean"; fi

  if git merge-base --is-ancestor "$BASE" HEAD; then
    if (echo > /dev/tcp/localhost/5443) 2>/dev/null && (echo > /dev/tcp/localhost/6380) 2>/dev/null; then
      say "...checking every commit (typecheck, lint, unit, integration); this takes a few minutes"
      if git rebase "$BASE" --exec "bash scripts/commit-check.sh" > /tmp/pr-gate-exec.txt 2>&1; then
        pass "every commit passes typecheck, lint and tests"
      else
        git rebase --abort >/dev/null 2>&1
        fail "a commit does not pass its own checks (see /tmp/pr-gate-exec.txt)"
        detail "$(grep -E 'Executing|Execution failed|FAIL|✕|●|error TS|✖|Tests:' /tmp/pr-gate-exec.txt | tail -12)" 12
      fi
    else
      fail "test services are not running: start them with 'docker compose up -d' and re-run"
    fi
  else
    fail "branch is behind $BASE: run 'git rebase $BASE && git push --force-with-lease' and re-run"
  fi

  if [ -n "$PR_NUMBER" ] && command -v gh >/dev/null 2>&1; then
    if CHECKS=$(gh pr checks "$PR_NUMBER" 2>&1); then pass "GitHub checks are green"
    else
      if echo "$CHECKS" | grep -qE 'pending|queued|in_progress'; then warn "GitHub checks still running"
      else
        fail "GitHub checks failing:"; detail "$(echo "$CHECKS" | grep -E 'fail|X' | cut -c1-120)" 6
        for RUN in $(echo "$CHECKS" | grep -E 'fail|X' | grep -oE 'runs/[0-9]+' | sed 's#runs/##' | sort -u | head -3); do
          { echo "CI log excerpt (run $RUN):"; gh run view "$RUN" --log-failed 2>/dev/null | grep -E '✖|●|FAIL|Error|error TS|Expected|Received|header|body' | cut -c1-220 | head -25; } >> "$FIX"
        done
      fi
    fi
  fi
fi

# ---------- result ----------
say ""
if [ "$FAILS" -eq 0 ]; then
  say "RESULT: PASS ($WARNS warning(s))"
  if [ -n "$PR_NUMBER" ]; then say "Merge when ready: gh pr merge $PR_NUMBER --rebase --auto"; fi
  rm -f "$FIX"
  exit 0
fi
{
  echo "Fix these PR gate failures on the EXISTING branch '$BRANCH'${PR_NUMBER:+ (PR #$PR_NUMBER)}. Add commits only: do not rebase, squash or force-push."
  echo "Follow docs/agents/standing-rules.md. Never add owner labels (allow-protected, deps-approved, migration-reviewed, no-tests-needed)."
  echo "Failures:"
  cat "$FIX"
  echo
  echo "When done run 'scripts/pr-gate.sh --static' and the relevant tests, push, and reply in at most 5 lines."
} > "$FIX.tmp" && mv "$FIX.tmp" "$FIX"
say "RESULT: FAIL ($FAILS failure(s), $WARNS warning(s))"
say "A fix prompt for the agent is in $FIX"
command -v pbcopy >/dev/null 2>&1 && pbcopy < "$FIX" && say "(copied to the clipboard)"
exit 1
