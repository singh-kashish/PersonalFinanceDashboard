#!/usr/bin/env bash
# Finish an agent task in ONE command: gate -> push -> PR -> owner labels -> auto-merge -> wait -> cleanup.
#   scripts/ship.sh <issue> [--labels allow-protected,deps-approved] [--no-wait]
# Idempotent: if the PR already exists it only adds labels, enables auto-merge and waits.
set -uo pipefail
N="${1:?usage: scripts/ship.sh <issue> [--labels a,b] [--no-wait]}"; shift
OWNER_LABELS=""; WAIT=1
while [ $# -gt 0 ]; do
  case "$1" in --labels) OWNER_LABELS="${2:-}"; shift 2 ;; --no-wait) WAIT=0; shift ;; *) echo "unknown option $1"; exit 2 ;; esac
done
cd "$(git rev-parse --show-toplevel)" || exit 2
for l in $(echo "$OWNER_LABELS" | tr ',' ' '); do
  case " allow-protected deps-approved migration-reviewed no-tests-needed " in *" $l "*) ;; *) echo "not an owner label: $l"; exit 2 ;; esac
done

# find the issue's branch: linked branch, else the current branch, else any branch named */<N>-*, else the open PR that closes it
BRANCH=$(gh issue develop -l "$N" 2>/dev/null | awk 'NR==1 {print $1}')
if [ -z "$BRANCH" ]; then
  CUR=$(git rev-parse --abbrev-ref HEAD)
  case "$CUR" in */"$N"-*) BRANCH="$CUR" ;; esac
fi
if [ -z "$BRANCH" ]; then
  BRANCH=$(git for-each-ref --format='%(refname:short)' "refs/heads/*/$N-*" "refs/remotes/origin/*/$N-*" 2>/dev/null | sed 's#^origin/##' | head -1)
fi
if [ -z "$BRANCH" ]; then
  BRANCH=$(gh pr list --state open --json headRefName,closingIssuesReferences --jq ".[] | select(any(.closingIssuesReferences[]?; .number == $N)) | .headRefName" 2>/dev/null | head -1)
fi
[ -n "$BRANCH" ] || { echo "cannot find a branch for issue #$N (expected a branch named <type>/$N-<slug>)"; exit 2; }
if [ "$(git rev-parse --abbrev-ref HEAD)" != "$BRANCH" ]; then
  git switch -q "$BRANCH" 2>/dev/null || { echo "cannot switch to $BRANCH (uncommitted changes?)"; exit 2; }
fi
[ -z "$(git status --porcelain)" ] || { echo "working tree is not clean: commit or stash first"; exit 2; }
git fetch -q origin
git merge-base --is-ancestor origin/main HEAD || { echo "branch is behind main: run OPS recipe 'rebase' (docs/OPS.md)"; exit 1; }

# 1. static gate (owner labels are not known yet, so those rules only warn here; CI enforces them)
if ! bash scripts/pr-gate.sh --static > /tmp/ship-gate.txt 2>&1; then
  grep -E '^(FAIL|    )' /tmp/ship-gate.txt | head -15
  echo "GATE FAILED. The fix prompt is in /tmp/pr-gate-fix.txt (copied to the clipboard): paste it into the agent."
  exit 1
fi

# 2. push, 3. PR
git push -q --force-with-lease -u origin HEAD || { echo "push failed"; exit 1; }
PR=$(gh pr list --head "$BRANCH" --state open --json number --jq '.[0].number // empty')
if [ -z "$PR" ]; then
  ISSUE_TITLE=$(gh issue view "$N" --json title --jq .title)
  LABELS=$(gh issue view "$N" --json labels --jq '[.labels[].name] | join(",")')
  TYPE=$(echo "$LABELS" | tr ',' '\n' | sed -n 's/^type: //p' | head -1)
  case "$TYPE" in ""|decision) TYPE=chore ;; security) TYPE=fix ;; esac
  SUBJECT=$(echo "$ISSUE_TITLE" | sed 's/^P[0-9]*: *//' | awk '{ print tolower(substr($0,1,1)) substr($0,2) }')
  TITLE=$(echo "$TYPE: $SUBJECT" | cut -c1-72)
  { echo "Closes #$N"; echo; echo "Commits:"; git --no-pager log --reverse --format='- %s' origin/main..HEAD; } > /tmp/ship-body.md
  ARGS=(--base main --head "$BRANCH" --title "$TITLE" --body-file /tmp/ship-body.md --label agent-generated --label "status: needs-review")
  while IFS= read -r l; do [ -n "$l" ] && ARGS+=(--label "$l"); done < <(echo "$LABELS" | tr ',' '\n' | grep -E '^(type|area): ' || true)
  PR_URL=$(gh pr create "${ARGS[@]}") || { echo "PR creation failed"; exit 1; }
  PR=$(basename "$PR_URL")
fi
for l in $(echo "$OWNER_LABELS" | tr ',' ' '); do gh pr edit "$PR" --add-label "$l" >/dev/null 2>&1; done
gh pr merge "$PR" --rebase --auto >/dev/null 2>&1 || echo "(auto-merge could not be enabled: merge by hand after the checks pass)"
echo "PR #$PR ready: auto-merge on; owner labels: ${OWNER_LABELS:-none}"
[ "$WAIT" = 1 ] || exit 0

# 4. wait for the result
OUT=""
for _ in $(seq 1 60); do
  sleep "${SHIP_POLL:-20}"
  if [ "$(gh pr view "$PR" --json state --jq .state)" = MERGED ]; then
    git switch -q main; git pull -q --ff-only || echo "(could not fast-forward main: run 'git pull --ff-only' yourself)"
    git branch -D "$BRANCH" >/dev/null 2>&1
    echo "MERGED #$PR. You are on main; the branch is deleted."; exit 0
  fi
  OUT=$(gh pr checks "$PR" 2>&1 || true)
  echo "$OUT" | grep -qE '(pending|queued|in_progress)' && continue
  echo "$OUT" | grep -qE '(^|[[:space:]])fail([[:space:]]|$)' && break
done
FAILING=$(echo "$OUT" | grep -E '(^|[[:space:]])fail([[:space:]]|$)' | cut -c1-110)
if [ -z "$FAILING" ]; then echo "STILL WAITING on PR #$PR: no failures yet; run scripts/ship.sh $N again later."; exit 0; fi
echo "NOT MERGED. Failing checks:"; echo "$FAILING"
{
  echo "Fix the failing CI checks on the EXISTING branch '$BRANCH' (PR #$PR). Add commits only; follow docs/agents/standing-rules.md."
  echo "Failing checks:"; echo "$FAILING"
  for RUN in $(echo "$FAILING" | grep -oE 'runs/[0-9]+' | sed 's#runs/##' | sort -u | head -3); do
    echo "--- log excerpt (run $RUN)"
    gh run view "$RUN" --log-failed 2>/dev/null | grep -E '✖|●|FAIL|Error|error TS|Expected|Received|header|body' | cut -c1-200 | head -25
  done
  echo "When done: scripts/pr-gate.sh --static, push, reply in at most 3 lines."
} > /tmp/ship-fix.txt
command -v pbcopy >/dev/null 2>&1 && pbcopy < /tmp/ship-fix.txt && echo "Fix prompt copied to the clipboard: paste it into the agent, then run scripts/ship.sh $N again."
exit 1
