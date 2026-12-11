# GoGo on Vercel and Turso
This branch replaces the Cloudflare proxy with nine Vercel Node functions. No production resources or traffic change until an authorized release. Do not configure D1 on the Vercel build.

## Preview first
1. Use the existing GoGo Vercel project and this branch, not the current production branch. Select the **Other** framework and confirm Node 22 and the repository root. The repository's Vercel configuration builds the static storefront and automatically handles the `api/` functions.
2. Create an isolated non-production Turso database. Apply `ops/vercel-turso-schema.sql` to it; it is intended only to initialize a new database and contains no customer rows or sample inventory.
3. In Vercel **Preview** variables set `TURSO_DATABASE_URL` and `TURSO_AUTH_TOKEN` to those isolated credentials. Do not use the production database/token or copy production personal data to Preview. Use deployment protection when available.
4. Verify `/api/health` reports `databaseEngine: "turso"`, reachable/schema-ready, ordering false, and `/api/products` returns 200 (empty on a fresh database). Confirm private dashboards and all writes are blocked in Preview, including when a production write setting is present. Test mutation and handover using isolated local fixtures.

## Preserve existing data and cut over
- Confirm Vercel plan permits commercial use before exposing the replacement to customers.
- If D1 contains any existing data, take an authorized protected backup. Export only the GoGo tables; retain orders, IDs, relationships and merchant/customer privacy. Never paste the dump in chat or upload it to GitHub. Compare source/destination table counts, confirm key order and catalogue state, and check for missing/mismatched foreign keys. D1 and Turso are SQLite-compatible, but do not import D1 system tables, migration tracking, SQLite metadata, or prototype seeds blindly.
- Use a fresh protected production Turso database. Keep payments off. Prepare Production-only credentials and verify a read-only test deployment. Before changing traffic, pause source writes during the final synchronization to prevent a split order history. Keep Cloudflare and the previous Vercel deployment available for rollback; do not delete them. Once production accepts writes, capture/reconcile new Turso writes before any rollback.
- Only after explicit cutover approval and validation, assign the existing domain to the verified release, then enable writes using `GOGO_ENABLE_WRITES=true` in **Production** and redeploy. Verify one merchant-approved cash order through acceptance and handover before wider launch. Manage dashboard tokens as Production secrets. Do not enable `GOGO_ENABLE_ONLINE_PAYMENT` until the provider and webhook pass isolated acceptance.
