# Field sales backend stabilization — Phase 1 candidate

**DO NOT deploy this candidate automatically.** It is not in a production migrations directory. No production database is used by the workflow.

Observed carzix-erp schema has permissive field table policies from a simplified migration, missing dedicated representative role, no start/end work-session RPCs, and conflicting legacy vs canonical transfer/commission schemas. Phase 1 addresses identity, row isolation and safe session lifecycle. It grants no employee a new role and does not modify inventory, accounting entries, existing sales, or pricing.

Run the isolated PostgreSQL service workflow to validate candidate SQL, including reapplication, own-vs-other representative reads, direct custody writes, role and session checks, suspended/anonymous users, GPS validation, and duplicate sessions. The fixture is synthetic and is not proof of runtime compatibility with all Supabase services or the production schema.

Deployment preconditions:
- Verify current schema/constraints/policies and inspect active-session duplicates, existing roles, role assignment and private storage policies.
- Back up the target and rehearse against a current schema-only staging clone with synthetic test data.
- Validate actual Supabase Auth/PostgREST role self-read and RPC access, role permission overrides, and security advisors.
- Review all unrelated business modules and owner access.
- Obtain explicit owner approval for live migration. Never blindly apply canonical migrations 030-032 over the simplified schema.
- Do not assign real representatives until all authorization and business workflows have passed.
- Phase 2 still requires atomic stock transfers with custody cost valuation, accountable invoice posting, approved price validation, payment/commission reversal handling, reconciliation, secure storage and a tested dashboard. No financial writes are enabled by this candidate.

## Phase 2 transfer candidate
Tested using a separate synthetic inventory fixture, including canonical warehouse ledger writer, custody stock movements, request idempotency, atomic rollback and column-level cost confidentiality. Transfer capability is intentionally false pending valuation and accounting integration review. No customer sale, commission, or payment posting is enabled.
