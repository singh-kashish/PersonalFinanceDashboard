#!/usr/bin/env bash
# A compact evidence packet (about 40 lines, no code) for the rare cases where you need a human or Claude chat to decide.
#   scripts/evidence.sh            then paste the clipboard
cd "$(git rev-parse --show-toplevel)" || exit 1
git fetch -q origin 2>/dev/null
OUT=/tmp/evidence.txt
{
  echo "branch $(git rev-parse --abbrev-ref HEAD): ahead $(git rev-list --count origin/main..HEAD), behind $(git rev-list --count HEAD..origin/main); tree: $( [ -z "$(git status --porcelain)" ] && echo clean || echo DIRTY )"
  echo "commits:"; git --no-pager log --reverse --format='  %h %s' origin/main..HEAD | head -20
  echo "biggest files (added+deleted):"
  git --no-pager diff --numstat origin/main...HEAD -- . ':(exclude)**/package-lock.json' | awk '{ print $1 + $2, $3 }' | sort -rn | head -10 | sed 's/^/  /'
  echo "gate:"; bash scripts/pr-gate.sh --static 2>&1 | grep -E '^(FAIL|WARN|RESULT)' | cut -c1-150 | head -15
  PR=$(gh pr view --json number --jq .number 2>/dev/null || true)
  if [ -n "$PR" ]; then echo "PR #$PR checks:"; gh pr checks "$PR" 2>&1 | awk '{ print "  " $1 " " $2 }' | head -12; fi
} > "$OUT" 2>&1
command -v pbcopy >/dev/null 2>&1 && pbcopy < "$OUT" && echo "Evidence ($(wc -l < "$OUT" | tr -d ' ') lines) copied to the clipboard." || cat "$OUT"
