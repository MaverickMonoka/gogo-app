# GoGo Cloudflare deployment

GoGo is hosted on Cloudflare Workers and uses Cloudflare D1 as its production database. Neon PostgreSQL is not the selected target architecture.

## One-time setup

1. Open Cloudflare Dashboard → Workers & Pages and select the `gogo-app` Worker.
2. Reuse the existing D1 database `gogo-app`; do not create another database.
3. Add a D1 binding with variable name exactly `Gogo`. This name is case-sensitive and must match `lib/database.js`, `api/health.js`, and the D1 tests.
4. The existing database ID and `Gogo` binding are already configured in `wrangler.jsonc`.
5. For this existing database, the core tables and grocery/payment schema were installed manually. Inspect `sqlite_master`, `PRAGMA table_info(gogo_orders)`, indexes and migration history before baselining. Do not rerun 0002 blindly: its ALTER TABLE statements are not idempotent. For a fresh database only, apply 0001 then 0002. Seed products must remain inactive until merchant verification.
6. Configure the following Worker secrets/variables:
   - `GOGO_RESTAURANT_ADMIN_TOKEN` — long random admin token.
   - `GOGO_DRIVER_TOKEN` and `GOGO_MERCHANT_TOKEN` — long random prototype dashboard tokens.
   - `MOBICOM_PAY_URL`, `MOBICOM_PAY_API_KEY`, `MOBICOM_PAY_WEBHOOK_SECRET` — only after verifying the Mobicom Pay contract.
   - `GOGO_APP_URL` — public GoGo application origin.
7. Run `npm install`, `npm test` and `npm run build`; then deploy with `npm run deploy:cloudflare`.

## Release acceptance

- `GET /api/health` returns 200 and `databaseBindingPresent:true`, `databaseReachable:true`, and `schemaReady:true`.
- Create and retrieve a test grocery order.
- Create a ride and lodge-partner request.
- Register a restaurant, add a menu item, and create a test restaurant order.
- Confirm merchant and driver authentication, allowed order-state transitions and forbidden transitions.
- Complete a PayFast sandbox checkout and verify the signed Mobicom Pay webhook updates the correct order exactly once.
- Confirm no live payments are accepted until the sandbox tests pass.

## Known release blockers

- Verify the remote schema and reconcile migration history before enabling automatic migrations.
- The initial grocery seed prices are prototype values and require merchant confirmation. Product images must be supplied/confirmed by the merchant.
- The schema migrations create tables and initial sample catalogue records; they do not copy existing Neon orders, users, rides, menus, or partner data.
- The payment flow and signed webhook need end-to-end sandbox verification.
- Shared dashboard tokens are prototype credentials, not tenant-specific merchant authentication.
- Ride route previews are not live GPS tracking.
