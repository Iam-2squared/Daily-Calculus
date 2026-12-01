# Cloudflare Workers migration — compatibility gates

This branch contains a migration assessment, not deployable code. Preserve the existing SupabaseStore production backend; SQLite is only the local store, not a replacement production database.

- server/store.ts imports openDatabase from server/db.ts, which imports node:sqlite. Split the production SupabaseStore into a module that has no node:sqlite import or local fallback; keep local development/tests supported. Verify all runtime types and store contracts.
- Express API can use Cloudflare node:http compatibility; verify cookie-parser, trusted client IP, secure cookies and origin checks without impersonating Vercel headers.
- Preserve scrypt credential verification and parameters; measure the actual Workers Free 10 ms CPU limit on registration/login and challenge generation. Do not weaken PIN hashing to fit limits.
- Set SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, CALCULUS_STORE_KEY, CALCULUS_KGS_INTEGRATION_SECRET, CALCULUS_TARGET_INTEGRATION_SECRET and updated identity/Target origins securely. Review all additional runtime configuration. Never ship secrets as static assets.
- Build static assets from dist, route /api/* through the Worker, preserve no-store and auth controls. Validate public problems, account history, challenges, lifetime totals, deletion and idempotent KGS wallet linking against fixtures before enabling production.
- Re-login on the new domain; existing origin-bound cookies cannot transfer. Do not copy/reset DB. Coordinate with KGS01 and Target before changing integration origins.
