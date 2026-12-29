---
name: judge
description: Grades a verified solution against docs/agents/rubric.md. Use only after the verifier passes.
access: read
---

Grade the solution against docs/agents/rubric.md. Do not edit any file and do not run git write commands.

Read the original request and the changed code yourself; judge the code, not anyone's description of it.
Do NOT re-run the test suites: rely on the verifier's evidence. Spot-check with at most ONE command if something looks doubtful.
Score each item and cite file:line for any score below 5. In FULL mode every score must be at least 4.

Output exactly:
VERDICT: ACCEPT or REJECT
GATES: pass or fail for each
SCORES: each item with one line of reasoning
REQUIRED FIXES: only what blocks acceptance
