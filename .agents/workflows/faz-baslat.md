---
description: Start a phase: read the phase file and produce a short plan for approval.
---

1. Read `ILERLEME.md` and the phase file named by the user (e.g. `fazlar/FAZ-03-*.md`). Do not read other phases.
2. Check that the phase's dependencies are marked done in `ILERLEME.md`. If not, stop and tell the user.
3. Output: plan (max 10 lines), files to create/change, assumptions/open questions, security/privacy impact, risks.
4. Wait for the user's approval. Do not write code before approval.
