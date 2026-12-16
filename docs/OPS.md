# Ops recipes

Short, copy-exact procedures. Tell the agent "run OPS recipe <name>" and it executes them in its own terminal;
you never need to paste terminal output anywhere. Clean tree first: `git status --short` must print nothing
(otherwise `git stash push -u -m wip`).

## rebase
`git fetch origin && git rebase origin/main && git push --force-with-lease`

## reword <old header> <new header>
Needs a header of at most 72 characters. Run, then `git push --force-with-lease`:
`git rebase origin/main --exec 'h=$(git log -1 --format=%s); [ "$h" = "<old header>" ] && git commit --amend --no-verify -q -m "<new header>" || true'`

## move-commits <from-branch> <to-branch> (commits made on the wrong branch)
1. `git rev-list --reverse origin/main..<from-branch> --grep="<words from the commit headers>"` lists them (check the count).
2. `git switch -c <to-branch> origin/main && git cherry-pick <those shas>` then `git push -u origin HEAD`.
3. On <from-branch>: `git rebase --onto <first-sha>^ <last-sha>` then `git push --force-with-lease`.

## resume (an interrupted agent task)
`scripts/agent-task.sh <issue> --resume` and paste the prompt.

## ship (finish a task)
`scripts/ship.sh <issue> [--labels allow-protected,deps-approved]`: gate, push, PR, labels, auto-merge, waits, cleans up.

## stash-aside (work that does not belong to the current issue)
`git stash push -u -m "<name>" -- <path>`; restore later with `git stash pop "stash^{/<name>}"` on its own branch.

## review
`scripts/review.sh <PR>` (or `--fix`) and paste the prompt into a SEPARATE agent session.
