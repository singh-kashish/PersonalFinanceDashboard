#!/usr/bin/env bash
# Checks the commit that is currently checked out. Used by `git rebase --exec` in pr-gate.sh.
cd "$(git rev-parse --show-toplevel)" || exit 1
CHANGED=$(git diff-tree --no-commit-id --name-only -r HEAD)
touches() { echo "$CHANGED" | grep -qE "$1"; }
# web lint/test stay non-blocking until the web CI steps are made blocking (P8 removes this marker)
WEB_STRICT=1; grep -q 'non-blocking until P8' .github/workflows/ci.yml 2>/dev/null && WEB_STRICT=0

if touches '^server/'; then
  echo "commit-check: server"
  npm --prefix server run typecheck --if-present >/dev/null 2>&1 || { npm --prefix server run typecheck --if-present 2>&1 | tail -15; exit 1; }
  npm --prefix server run lint --if-present >/tmp/commit-check-lint.txt 2>&1 || { tail -20 /tmp/commit-check-lint.txt; exit 1; }
  npm --prefix server run test:unit --if-present -- --silent >/tmp/commit-check-unit.txt 2>&1 || { grep -E '●|✕|Tests:' /tmp/commit-check-unit.txt | head -15; exit 1; }
  npm --prefix server run test:int --if-present >/tmp/commit-check-int.txt 2>&1 || { grep -E '●|✕|Tests:' /tmp/commit-check-int.txt | head -15; exit 1; }
fi
if touches '^web/'; then
  echo "commit-check: web"
  npm --prefix web run typecheck --if-present >/dev/null 2>&1 || { npm --prefix web run typecheck --if-present 2>&1 | tail -15; exit 1; }
  if [ "$WEB_STRICT" = 1 ]; then
    npm --prefix web run lint --if-present >/tmp/commit-check-web-lint.txt 2>&1 || { tail -20 /tmp/commit-check-web-lint.txt; exit 1; }
    npm --prefix web run test --if-present -- --run >/tmp/commit-check-web-test.txt 2>&1 || { tail -25 /tmp/commit-check-web-test.txt; exit 1; }
  fi
fi
exit 0
