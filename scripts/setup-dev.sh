#!/usr/bin/env bash
# One-time setup per clone: git hooks, executable scripts, tool checks.
cd "$(git rev-parse --show-toplevel)" || exit 1
git config core.hooksPath .githooks
chmod +x .githooks/* scripts/*.sh 2>/dev/null
echo "git hooks enabled (.githooks): commit-msg, pre-commit, pre-push"
for tool in gh node npm docker; do command -v "$tool" >/dev/null 2>&1 && echo "ok   $tool" || echo "MISSING $tool"; done
gh auth status >/dev/null 2>&1 && echo "ok   gh auth" || echo "MISSING gh auth (run: gh auth login)"
echo "next: docker compose up -d, then scripts/agent-task.sh <issue-number>"
