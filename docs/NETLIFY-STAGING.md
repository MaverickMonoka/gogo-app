# GoGo staging on Netlify + Turso
This branch is for staging. It retains Cloudflare configuration for rollback and
does not change the live Worker, DNS, or any live data. It includes a Netlify-only, read-only grocery catalogue for approved Moratiwa offers.

1. Create an empty Turso staging database. Apply
   `migrations/0001_d1_schema.sql`, then `migrations/0002_staging_catalogue.sql`, to that database. Do not use a live database
   or copy customer data into a public preview.
2. Import this branch into a new Netlify project on the Free plan and leave
   auto-recharge disabled. In Netlify, explicitly use the `release/netlify-collection-estimate` branch
   (or staging/netlify-turso only after that release has been merged) rather than `main`. Use the default Netlify URL, not the live GoGo domain. The build
   automatically runs the tests, hides demo grocery prices and disables storefront checkout.
   Make the preview private before enabling test submissions. No-index is not access control.
   Check `/directory.html`: it should list 56 food and 51 grocery businesses and
   filter by category, area, or search term. These are discovery listings, not
   verified partners; no ordering, inventory, or prices should appear there.
3. Add `TURSO_DATABASE_URL` and a staging database-scoped `TURSO_AUTH_TOKEN` in
   Netlify environment variables (Functions scope when available). Do not put
   credentials in source, chat, or build logs.
4. Check `GET /api/health` returns 200 and identifies Turso, with
   `catalogueSchemaReady=true`, `orderingConfigured=false`, and
   `paymentConfigured=false`. An empty catalogue is valid; a missing catalogue
   schema returns 503. Private dashboard endpoints stay disabled. Then test flows using
   synthetic data. Set `GOGO_STAGING_TEST_RIDES=true` in Functions only for a private
   staging deployment using a disposable database, verify a synthetic ride persists, then
   remove the flag. Other writes, grocery checkout and payment webhooks are blocked in this
   Netlify preview even when the flag is on. Verify the Kingdoms Lodge enquiry is a directory
   link, not a booking. Run payment sandbox verification separately before any live release.
5. Before cutover, verify the correct live Worker and D1 database, take a backup,
   inspect table schemas and counts, and check whether any legacy store still
   accepts writes. Import and reconcile schema and data in a separate target,
   verify order and ride totals, plan a final sync with writes paused, and only
   then change DNS with an agreed rollback plan. Do not delete Cloudflare as part
   of the move. Preview user-facing flows and review free-plan caps and data
   handling before enabling real customer submissions.

## Moratiwa catalogue checks

- Visit `/catalogue.html`; an empty catalogue is expected on a fresh database. Verify
  `GET /api/catalogue` returns `{"products":[]}` after applying the staging migration.
- Add only offers for which the pack size, current price and photo usage are verified.
  An operator can prepare rows in `gogo_catalogue_offers` with `active=0`. Set
  `approved_at` and `valid_until` as ISO timestamps with UTC offsets, then set
  `active=1` after checking the exact price and HTTPS photo. Each edit to a listed
  offer should be made inactive and reapproved before reactivation.
- The preview never copies old flyer prices, has no product-editing endpoint, and
  does not allow checkout. Expired and unapproved products are not returned.

## Prepare reviewed catalogue drafts

Collect SKU, product name, exact pack size, category, confirmed price in cents,
photo URL and permission to use the photo. Keep stock and source evidence in the
operator's own record. Do not use historic flyers or placeholder values.
The input is a JSON array whose rows use `sku`, `name`, `unit`, `category`,
`price_cents`, `image_url` and optional `description`.

```sh
node scripts/prepare-catalogue-drafts.mjs reviewed-products.json > catalogue-drafts.sql
```

This command does not connect to a database. Review its SQL, then apply it only
to the isolated Turso staging database with the catalogue migration. It inserts
inactive drafts and never updates an existing SKU. Set fresh approval/expiry
timestamps and activate only after verifying each item. Search the storefront,
open a product, add it to the device-local shopping list, and verify quantity
and estimated totals. No list is transmitted and no order is placed.

## Rehearse a collection without deploying

Run `node --test tests/collection-pilot.test.mjs` after installing dependencies.
The test loads both migrations into an in-memory database, confirms that only an
approved current offer reaches the basket, and uses a synthetic order fixture
to exercise merchant acceptance, preparation, readiness and collection. It
checks that a driver cannot dispatch the collection and that the Netlify
preview still blocks checkout and its staff dashboard. Neither a payment nor
a real checkout is exercised; no data leaves the computer.

### Hosting setup for the owner

Use a new project in a workspace whose **Usage & billing → Plan details** says
**Free**. Do not reactivate a cancelled paid workspace or change the GoGo domain.
If the isolated project's primary branch is named `staging/netlify-turso`, Netlify
still treats its primary deploy as **Production**: Deploy Previews-only database
variables will not reach that deploy. Use the matching deploy context with a
separate Turso database. Treat both connection values as secrets and do not
place them in this ZIP or static files. Keep the project private while using test
records; owner-only access on Free is sufficient for the initial owner check.
The static Drop does not contain server functions. Deploy this source using the
isolated Git-based Netlify project. The source branch must include the collection
estimate and its tests; never use main or the old static Drop.

Do not enable the legacy checkout route for this catalogue: it prices a separate
demo basket, not approved Turso offers. A real pilot needs server-side pricing
from the approved catalogue and a verified Moratiwa handover before checkout is
opened. The shortlist in `pilot/Moratiwa-Stock-Check.csv` is for a shelf check,
not for catalogue import. Its candidates came from an expired flyer; all
current prices, stock and photo rights are intentionally blank.

## Verify the read-only collection estimate

The catalogue's Check current collection estimate action posts only distinct
offer IDs and quantities to /api/estimate. The server looks up current approved
prices, rejects expired, inactive or missing offers, and returns an estimate
without creating an order, reserving stock, or sending a payment request.
Stock must still be confirmed by the store. This is the only customer POST
operation added; checkout and operations remain blocked. If a price changes,
the customer must refresh and review the catalogue. For the isolated deploy,
run the estimate with approved synthetic rows and verify rejected expired offers,
a changed price, zero order rows and a blocked /api/create-order before deciding
whether the pilot can advance.

### Automated hosted smoke check

After applying migrations and configuring the isolated private project, run:

```sh
node scripts/check-netlify-preview.mjs https://your-staging-project.netlify.app
```

Run only from an authorized context that can access the private preview. If access protection returns a login page or redirect, stop and use the signed-in browser for the same checks; do not make the preview public to run the script. The check confirms the Turso staging health, catalogue, estimate validation and disabled private/order endpoints. It creates no order, payment or ride. An empty catalogue passes validation but does not establish pricing of an approved offer; complete the synthetic approved-offer rehearsal before live checkout.
