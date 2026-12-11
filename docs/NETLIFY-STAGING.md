# GoGo staging on Netlify + Turso
This branch is for staging. It retains Cloudflare configuration for rollback and
does not change the live Worker, DNS, or any live data. It includes a Netlify-only, read-only grocery catalogue for approved Moratiwa offers.

1. Create an empty Turso staging database. Apply
   `migrations/0001_d1_schema.sql`, then `migrations/0002_staging_catalogue.sql`, to that database. Do not use a live database
   or copy customer data into a public preview.
2. Import this branch into a new Netlify project on the Free plan and leave
   auto-recharge disabled. In Netlify, explicitly use the `staging/netlify-turso` branch
   rather than `main`. Use the default Netlify URL, not the live GoGo domain. The build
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
