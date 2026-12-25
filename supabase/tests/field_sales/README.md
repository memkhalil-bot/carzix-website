# Field sales — release candidate and verification

**Not an automatic production migration.** Files in this directory are reviewed SQL candidates and disposable test fixtures. Never apply fixtures/assertions/HTTP scripts to a live database. Never blindly replay canonical migrations 030–033 onto the simplified live ERP schema.

## Scope
- Phase 1: dedicated rep identity, own-row isolation, protected internal writes, work sessions.
- Phase 2: atomic custody transfers, stock ledger, conservation of value, retry protection.
- Phase 3: atomic approved-price invoice with stock deduction, revenue/COGS journal, commission and pending payment review.
- Phase 4: owner rate approvals, collection review, duplicate reference controls and scoped financial summary in QAR.
- Phase 5: full sellable return, compensating journal and commission, verified refund reference, daily cash reconciliation.
- Phase 6: server-side release switch (disabled by default), scoped pricing/catalog RPC, atomic visit and customer record, private photo metadata and RLS policies.

## Evidence (2026-12-18)
GitHub Actions run [50292491669](https://github.com/memkhalil-bot/carzix-website/actions/runs/50292491669) on commit `53804ad10fc5c9017ac9d42efa37a6bbe49c4573`: all six PostgreSQL phase tests and real HTTP PostgREST signed synthetic JWT tests passed. CI run [50292500143](https://github.com/memkhalil-bot/carzix-website/actions/runs/50292500143) also passed. The database fixtures simulate the observed ERP schema and storage metadata. They are not a test of actual Supabase Auth token issuance, Storage file upload/signed URL service, production data, or authenticated browser workflows.

## Release checklist (mandatory)
1. Preserve the original branches and existing website database. Identify the ERP project by project ref, not its display name. Take a verified backup of database/schema, roles, Auth users and Storage objects before any live change.
2. Rehearse on an isolated Supabase staging environment with current schema, extensions, policies, functions and synthetic test data. Check compatibility with real schema including employee roles, customer defaults, pricing, existing accounting and storage. Resolve all discrepancies before applying to production.
3. Apply candidate SQL in numerical order, reviewing each transaction. Keep release_control.enabled=false throughout the migration. Do not execute fixture or assertion data on any live project.
4. Use separate owner, representative A, representative B, viewer and suspended synthetic accounts. Confirm owner access, rep-only routing and row/column isolation, invitation/recovery, expired tokens, anonymous denial, and server-side permissions even through direct API calls.
5. Rehearse custody allocation/return, approved wholesale/retail price, duplicate invoice retry, verified cash/card/bank collection, journal balance and stock reconciliation, commission, full sellable return with refund, work session, visit photo upload and signed download, daily closing. Test concurrent requests and failures. Confirm owner and rep dashboards reflect committed results, never fake successful payments.
6. Verify all existing ERP admin routes after login, RTL, mobile layout, printing, accessible controls and no console/runtime errors; review unrelated modules and regressions.
7. Confirm dedicated Preview ERP environment variables; do not fall back silently to the old website database. Verify auth redirect allowlist. Keep domain mapping and production DNS unchanged until approved; obtain exact target from hosting configuration.
8. Obtain explicit owner approval before production migrations, merge to main, production deployment, DNS changes or enabling the release switch. Enable only after complete staging evidence and verified backup. In case of fault, disable the server switch promptly; use reviewed corrective/compensating data changes rather than deleting posted accounting records.

## Known limits
Full sellable returns only; partial/damaged returns and inactive-rep warehouse recovery need separate review. Payment/refund references require manual verification, not integrated bank/card settlement. No credit workflow or commission payout is enabled by these candidates. Actual Supabase Auth/Storage and end-to-end authenticated browser acceptance remain required.
