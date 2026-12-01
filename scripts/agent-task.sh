#!/usr/bin/env bash
# Builds the agent prompt for a GitHub issue and copies it to the clipboard.
#   scripts/agent-task.sh <issue-number>            fresh task
#   scripts/agent-task.sh <issue-number> --resume   continue an interrupted task
set -euo pipefail
N="${1:?usage: scripts/agent-task.sh <issue-number> [--resume]}"; RESUME=0; [ "${2:-}" = "--resume" ] && RESUME=1
cd "$(git rev-parse --show-toplevel)"
TITLE=$(gh issue view "$N" --json title --jq .title)
BODY=$(gh issue view "$N" --json body --jq .body)
LABELS=$(gh issue view "$N" --json labels --jq '[.labels[].name] | join(",")')
TYPE=$(echo "$LABELS" | tr ',' '\n' | sed -n 's/^type: //p' | head -1)
case "$TYPE" in ""|decision) TYPE=${TYPE:+docs}; TYPE=${TYPE:-chore} ;; security) TYPE=fix ;; esac
PNUM=$(echo "$TITLE" | sed -n 's/^P\([0-9][0-9]*\):.*/\1/p')
SLUG=$(echo "$TITLE" | sed 's/^P[0-9]*: *//' | tr 'A-Z' 'a-z' | sed 's/[^a-z0-9]\{1,\}/-/g; s/^-//; s/-$//' | cut -c1-40 | sed 's/-$//')
BRANCH="$TYPE/$N-$SLUG"

SPEC=""
if [ -n "$PNUM" ] && [ -f "docs/specs/P$PNUM.md" ]; then SPEC=$(cat "docs/specs/P$PNUM.md")
elif [ -n "$PNUM" ] && [ -f docs/PROMPTS.md ]; then
  SPEC=$(awk -v n="$PNUM" '$0 ~ "^### " n "\\. " { p = 1; print; next } /^### / { p = 0 } /^## / { p = 0 } p' docs/PROMPTS.md)
fi
[ -n "$SPEC" ] || SPEC="$BODY"

OUT="/tmp/agent-prompt-$N.txt"
{
  echo "Task: GitHub issue #$N: $TITLE"
  echo "Work autonomously from start to finish; do not ask for plan approval. Use 'git --no-pager'. Report only summary lines, never raw logs or full diffs."
  echo "Read first: docs/HANDOFF.md, AGENTS.md, docs/agents/standing-rules.md, and the files you touch."
  echo
  echo "## Standing rules"; cat docs/agents/standing-rules.md; echo
  echo "## Branch"
  if [ "$RESUME" = 1 ]; then
    REMOTE=$(gh issue develop -l "$N" 2>/dev/null | awk 'NR==1 {print $1}')
    echo "RESUME: continue on the EXISTING branch ${REMOTE:-$BRANCH}. Do not create a new branch, do not redo finished work."
    git fetch origin --quiet 2>/dev/null || true
    if [ -n "${REMOTE:-}" ] && git rev-parse --verify -q "origin/$REMOTE" >/dev/null; then
      echo "Commits already on the branch:"; git --no-pager log --format='  %h %s' origin/main..origin/"$REMOTE"
    fi
    echo "First run 'git status', 'git --no-pager log --oneline origin/main..HEAD' and 'scripts/pr-gate.sh --static', compare with the spec below, and do ONLY the remaining items."
  else
    echo "Start from a clean tree on the latest main: git switch main && git pull --ff-only, then"
    echo "gh issue develop $N --name $BRANCH --base main --checkout"
  fi
  echo
  echo "## Spec"; echo "$SPEC"; echo
  echo "## Finish"
  echo "1. Run 'scripts/pr-gate.sh' (the full gate) and fix every FAIL until it prints RESULT: PASS. Owner labels (allow-protected, deps-approved, migration-reviewed, no-tests-needed) are NEVER yours to add: if the gate asks for one, list the reason in the PR description and continue."
  echo "2. git push --force-with-lease -u origin HEAD, then open the PR from .github/pull_request_template.md: conventional title of at most 72 chars, body starting with 'Closes #$N', labels = the issue's type/area labels + agent-generated + status: needs-review. Do not merge."
  echo "3. Final message, at most 8 lines: PR URL, commit count, unit/integration (and web) test counts, the gate result line, and anything skipped or unverified."
} > "$OUT"
command -v pbcopy >/dev/null 2>&1 && pbcopy < "$OUT" && COPIED=" and copied to the clipboard" || COPIED=""
echo "Prompt for issue #$N ($BRANCH) written to $OUT$COPIED ($(wc -c < "$OUT" | tr -d ' ') characters)."
