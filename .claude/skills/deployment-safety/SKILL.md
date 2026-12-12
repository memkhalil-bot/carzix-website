---
name: deployment-safety
description: "Load before any deployment, branch merge, production database operation, or migration. Triggers: 'deploy', 'merge', 'production', 'push to main', 'migration', 'supabase migrate', 'vercel deploy'."
metadata:
  author: carzix
  version: "1.0.0"
---

# Deployment Safety — CARZIX ERP

Load this skill before any deployment, database migration, or branch merge operation.

## Absolute Rules

| Rule | Detail |
|------|--------|
| **Never push to `main`** | Development happens on `claude/epic-cori-p372j6` only |
| **Never deploy to production** | Production deployment requires explicit final user approval |
| **Never apply migrations to production DB** | All migrations are staged only |
| **Never bypass CI** | Do not use `--no-verify` or skip CI checks |
| **Never provision paid infra** | Disclose cost and get approval before any paid resource |

## Branch Workflow

```bash
# Always work on the development branch
git checkout claude/epic-cori-p372j6

# Push to development branch only
git push origin claude/epic-cori-p372j6

# NEVER:
git push origin main
git push --force origin main
git checkout main && git merge ...
```

## Migration Workflow

All database migrations are **staged for review** only:

```bash
# Write migration to the migrations directory
# File: supabase/migrations/YYYYMMDD_description.sql

# NEVER apply directly to production:
# supabase db push --project-ref <production-ref>  ← FORBIDDEN without approval

# For development/testing only:
# supabase db push --project-ref <staging-ref>
```

Before writing any migration:
1. Document the purpose and impact
2. Identify if it is destructive (DROP TABLE, DROP COLUMN, data truncation)
3. If destructive: **STOP — get explicit user approval before proceeding**
4. Verify it cannot affect the primary owner account

## Pre-Deployment Checklist

Before requesting deployment approval:

- [ ] `npm run build` passes (zero TypeScript errors + clean Vite build)
- [ ] `npm run type-check` passes
- [ ] All new migrations are reviewed and non-destructive
- [ ] No hardcoded credentials in new code
- [ ] No production data exposed in test code or fixtures
- [ ] No new paid services provisioned without disclosure
- [ ] `git status` clean on development branch
- [ ] PR description written with change summary

## CI Checks

The CI workflow (`.github/workflows/ci.yml`) runs on every push to `claude/epic-cori-p372j6`:
1. TypeScript compilation
2. Vite build
3. Hardcoded blue token check in `src/erp/`

A failing CI check means the push is not deployment-ready.

## Vercel Configuration

- Vercel auto-deploys from `main` only
- The development branch (`claude/epic-cori-p372j6`) does NOT trigger production deploys
- Preview deployments may be generated but are NOT production

## Infrastructure Cost Disclosure

Before creating any of the following, disclose the cost:
- New Supabase project
- New Vercel project or team
- Any paid third-party API or service
- Increased database size or compute tier

Do not proceed until the user acknowledges the cost.
