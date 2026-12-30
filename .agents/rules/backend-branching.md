# Backend Branching Policy (`UNITE-Backend-Enterprise`)

Strictly follow the `dev` → `staging` → `main` promotion flow in `UNITE-Backend-Enterprise`:

1. **All backend coding, commits, and pushes MUST happen on `dev` only** unless the user explicitly states otherwise.
2. **Never push directly to `staging` or `main`** unless the user explicitly requests a promotion/release.
3. Always verify `git branch --show-current` is `dev` in `UNITE-Backend-Enterprise` before committing or pushing backend changes.
