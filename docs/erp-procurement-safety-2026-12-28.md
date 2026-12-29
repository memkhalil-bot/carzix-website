# ERP procurement safety — first review batch
Baseline: main 2261822cbb4a80a628b99a0587c04f2bfd95f0b0.

## Scope
- Protect GRN confirmation from unlinked stock lines, duplicate supplier invoices, mismatched PO lines, excessive receipt quantities and unsupported currency conversion. Preserve original costing formula and approval status; update received quantities on successful receipt.
- Explicit mapping of an unreceived PO line to a SKU, propagating to connected draft GRN lines. No automatic matching, deletion or change to historical amounts.
- Posted supplier invoices support controlled partial/final settlement, authorization, bounded amount, stable retry key, correct QAR rate, cash vs bank account, and payment-to-journal linkage. The existing debit AP/credit cash or bank model is retained.
- Draft invoice advances, disputed invoices, FX differences and uncleared cheques are not a completed settlement workflow. An existing linked draft invoice blocks GRN confirmation until reconciliation; do not delete it to bypass the guard.
- Show actual supplier payment history and vouchers, correct the GRN detail relationship.
- Guard access to salary/gratuity calculation RPC; no gratuity formula change.
- Regenerate missing npm optional platform lock entries (existing package versions unchanged).

## Reproduce isolated SQL checks
Run with Node and an explicitly installed, temporary PGlite dependency (no database credentials, no production connection):
```sh
work="$(mktemp -d)"
npm install --prefix "$work" --no-audit --no-fund @electric-sql/pglite@0.3.15
cp supabase/tests/procurement_integrity_fixture.mjs "$work/test.mjs"
node "$work/test.mjs" "$PWD/supabase/migrations/20261228182305_erp_procurement_integrity_guards.sql"
```
24 assertions passed in a synthetic PostgreSQL-compatible fixture. It stubs the stock adjustment and authorization helpers; it is not a full Supabase RLS or integration test. Checks: invalid receipt rollback, draft SKU mapping, quantity limit, duplicate guard, unposted invoice rejection, partial receipt, balanced entries, invalid/excessive payment checks, QAR rate, partial/final payment, linked journal, retry/key conflict, cash account and anonymous access denial.

## Remaining before release
- Full authenticated staging Supabase test (permissions/RLS, inventory ledger via actual adjust_inventory, posted journal and accounting reports, storage), Arabic/English browser acceptance.
- Reconcile existing purchase lines and existing supplier invoice against actual source invoice; do not automatically round or amend figures.
- Supplier advance workflow and settlement against posted liabilities, historical expense reconciliation, complete RBAC/HR role, central currency settings, attachments, branding/print and separate dashboards remain separate work.
- Actual payment voucher is on posted payment record instead of printing entire supplier invoice as if it was paid.
- No production database changes, domain changes, main merge or production release in this batch.
