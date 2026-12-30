# Database & Auth Portability Policy (`UNITE-Backend-Enterprise`)

This backend is designed to run on **Supabase** today and migrate cleanly to **AWS RDS PostgreSQL** (and AWS Cognito or local JWT) later via environment configuration (`DB_PROVIDER`, `AUTH_PROVIDER`).

For all new and updated backend modules:

1. **Keep services provider-agnostic**: Business logic in `src/services/` MUST depend on repository / auth provider interfaces defined in `src/repositories/types.ts`, resolved via `src/repositories/factory.ts`, rather than hard-coding `supabase.from(...)` or `supabase.auth.admin.*` directly.
2. **Use `src/config/database.config.ts`**: Read `DB_PROVIDER` (`supabase` | `aws_postgres`) and `AUTH_PROVIDER` (`supabase` | `aws_cognito` | `local_jwt`) from `getDatabaseConfig()`.
3. **Write portable PostgreSQL migrations**:
   - Never assume Supabase-only schemas (`auth.users`) or roles (`anon`, `authenticated`) exist unconditionally.
   - Wrap Supabase-specific foreign keys (`auth.users`) and role grants/RLS policies (`TO anon`, `TO authenticated`) in `DO $$ BEGIN IF EXISTS (...) THEN ... END IF; END $$;` guards so the exact same `.sql` files run cleanly on both **AWS RDS PostgreSQL** and **Supabase**.
