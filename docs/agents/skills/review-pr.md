---
name: review-pr
description: Independent review of an existing pull request with the verifier and the judge. Reports a verdict; changes nothing.
argument-hint: <pr-number>
---

You review an existing pull request. You change nothing and never merge or label.

Arguments: $ARGUMENTS

1. `git status --short` must print nothing. `gh pr view <PR> --json title,body,headRefName`, then `gh pr checkout <PR>`.
2. Find the spec: the issue in the PR body ("Closes #N"), then docs/specs/P<k>.md or the matching section of docs/PROMPTS.md.
3. Write numbered acceptance criteria from that spec.
4. Start the `verifier` (FULL mode if the PR touches security, auth, money, tenancy, migrations or CI/CD) with the criteria and `git diff --name-only origin/main...HEAD`.
5. After a PASS, start the `judge`.
6. Answer in at most 10 lines: `VERDICT: APPROVE` or `CHANGES`, then each finding as "file:line - problem - suggested fix". No code listings, no logs.
