# GoGo Cloudflare deployment

GoGo is hosted on Cloudflare Workers and uses Cloudflare D1 as its production database. Neon PostgreSQL is not the selected target architecture.

## One-time setup

1. Open Cloudflare Dashboard → Workers & Pages and select the `gogo2-app` Worker.
2. Reuse the existing D1 database `gogo-app`; do not create another database.
3. Add a D1 binding with variable name exactly `Gogo`. This name is case-sensitive and must match `lib/database.js`, `api/health.js`, and the D1 tests.
4. The existing database ID and `Gogo` binding are already configured in `wrangler.jsonc`.
5. For this existing database, the core tables and grocery/payment schema were installed manually. Inspect `sqlite_master`, `PRAGMA table_info(gogo_orders)`, indexes and migration history before baselining. Do not rerun 0002 blindly: its ALTER TABLE statements are not idempotent. For a fresh database only, apply 0001 then 0002. Seed products must remain inactive until merchant verification.
6. Configure the following Worker secrets/variables:
   - `GOGO_RESTAURANT_ADMIN_TOKEN` — long random admin token.
   - `GOGO_DRIVER_TOKEN` and `GOGO_MERCHANT_TOKEN` — long random prototype dashboard tokens.
   - `MOBICOM_PAY_URL`, `MOBICOM_PAY_API_KEY`, `MOBICOM_PAY_WEBHOOK_SECRET` — only after verifying the Mobicom Pay contract.
   - `GOGO_ONLINE_PAYMENTS_ENABLED` — leave unset or `false` for the cash-only pilot. Set `true` only after sandbox checkout, signed webhook and reconciliation sign-off. Credentials alone never enable online grocery checkout.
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

## Grocery-only incident recovery

Vercel forwards its API traffic to the Worker. If both products endpoints fail, inspect the live Worker's bound D1 database before redeploying the storefront.

1. With authorized D1 access, run the read-only statements in `ops/check-grocery-schema.sql`. Inspect the matching Worker exception if the tables and columns are present.
2. **Only if `gogo_products` is missing**, run `ops/repair-missing-grocery-table.sql` on that bound database. This creates only the catalogue table and index; it adds no product rows and does not change orders. If a partial table already exists or order columns are missing, review its schema first and apply a separate, column-specific change. Do not rerun the full migration 0002 blindly.
3. Confirm both products endpoints return 200, then confirm the health response reports `catalogueSchemaReady` and `groceryOrderSchemaReady` true. An empty catalogue is not a launch-ready shop.
4. Test a complete cash order in an isolated database with a synthetic product: basket at the server price, store acceptance, collection or delivery handover. Keep online payments off until sandbox checkout and webhook verification; enter only merchant-approved inventory in production.
