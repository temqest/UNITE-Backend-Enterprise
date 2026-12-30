---
trigger: always_on
description: Frontend Git branching and AWS Amplify cost-control policy for UNITE-Frontend-Test-Enterprise (dev -> staging -> main).
---

# Frontend Branching & AWS Amplify Build Policy (`UNITE-Frontend-Test-Enterprise`)

The UNITE frontend (`UNITE-Frontend-Test-Enterprise`) is deployed on **AWS Amplify**, where builds incur cost. Strictly follow `dev` → `staging` → `main`:

1. **All frontend coding, local builds, commits, and pushes MUST happen on `dev` only** unless the user explicitly states otherwise.
2. **Never push directly to `staging` or `main`** unless the user explicitly requests a promotion/release.
3. Only merging `staging` → `main` should trigger an AWS Amplify production build.
4. Always verify `git branch --show-current` is `dev` in `UNITE-Frontend-Test-Enterprise` before committing or pushing frontend changes.
