# CARZIX ERP — Project Constitution

> This file is the authoritative project instruction for all Claude agents in this repository.
> Read this file before starting any work. Last updated: 2026-12-27.

## Project Overview

CARZIX is a **SaaS ERP platform** for automotive businesses in the GCC region. The repository contains:

- **Public marketing website** (`src/` root components, `src/pages/`) — existing, **do not modify**
- **ERP application** (`src/erp/`) — active development target
- **Admin Panel** (existing) — do not delete, replace, or modify

The ERP serves Arabic-speaking and English-speaking users, requiring full RTL/LTR support and bilingual UI.

---

## Repository & Branch Rules

| Item | Value |
|------|-------|
| Repo | `memkhalil-bot/carzix-website` |
| Development branch | `claude/epic-cori-p372j6` |
| Main branch | **Protected** — never push or merge directly |
| Working directory | `/home/user/carzix-website` |

**Push only to `claude/epic-cori-p372j6`. Never merge into `main` without explicit user approval.**

---

## Tech Stack

| Layer | Technology | Notes |
|-------|-----------|-------|
| Framework | React 19 + TypeScript | Strict mode |
| Routing | `wouter` v3.3.5 | No React Router |
| Styling | Tailwind CSS v4 | `@tailwindcss/vite` plugin, `@theme {}` syntax |
| Icons | `lucide-react` v0.453.0 | Only icon library |
| Utilities | `clsx`, `tailwind-merge` | Class merging |
| Backend | Supabase (PostgreSQL + Auth + RLS) | Two clients: main website + ERP |
| Hosting | Vercel | Auto-deploy from main (not from dev branch) |
| Build | Vite 7 + `tsc -b` | Project references tsconfig |

---

## ERP Design System

### Entry Point
`src/erp/ErpApp.tsx` — ERP router and layout wrapper.

### Tailwind CSS v4 Tokens
Defined in `src/index.css` inside the `@theme {}` block. **Do not remove or rename these.**

```css
--color-erp-sidebar:       #08111B
--color-erp-workspace:     #F5F7FA
--color-erp-primary:       #0F4C75
--color-erp-primary-hover: #0D3F65
--color-erp-gold:          #D4AF37
--color-erp-border:        #E2E8F0
--color-erp-text:          #111827
--color-erp-muted:         #64748B
```

**RULE**: Use `erp-primary` token for all brand actions. Never use hardcoded `blue-600` or other fixed blue utilities in `src/erp/` files.

### Shared UI Components (`src/erp/components/ui/`)

| Component | Purpose |
|-----------|---------|
| `DataTable` | Standardized table with built-in pagination |
| `StatCard` | Metric display cards for dashboards |
| `StatusPill` | Colored status badges |
| `FormField` | Labeled form inputs with validation state |
| `SearchBar` | Debounced search input |
| `Pagination` | Page controls with page-size selector |
| `Modal` / `Drawer` | Overlay containers |
| `ConfirmDialog` | Destructive action confirmation prompts |
| `EmptyState` | Empty list/no-results placeholder |
| `ReportToolbar` | Print + CSV export controls for financial reports |

**Before creating a new UI component, check this list. Use existing components first.**

### Layout (`src/erp/components/layout/`)
- `Shell.tsx` — main layout wrapper with sidebar + topbar
- `Sidebar.tsx` — collapsible, RTL-aware navigation
- `TopBar.tsx` — header with notifications and language toggle

### Context Providers (`src/erp/context/`)
- `AuthContext.tsx` — Supabase auth, user profile, `hasPermission(permission)`
- `LangContext.tsx` — `lang: 'en' | 'ar'`, sets `document.documentElement.dir`

### Utility Libraries (`src/erp/lib/`)
- `supabase.ts` — ERP Supabase client (anon key, RLS enforced)
- `financials.ts` — **PROTECTED** financial calculations
- `format.ts` — **PROTECTED** number and currency formatting
- `print.ts` — `printDocument(html, title)`, `fmtPrintQAR`, `fmtPrintDate`
- `export.ts` — `exportCsv`, `buildTableHTML` for report exports

### Internationalization
- Translations: `src/erp/i18n/index.ts`
- Usage: `const { lang } = useLang(); const ar = lang === 'ar';`
- RTL is set automatically by LangContext on `document.documentElement.dir`
- **RULE**: Use CSS logical properties everywhere: `text-start`, `ps-`, `pe-`, `ms-`, `me-`, `start-`, `end-` (not `text-left`, `pl-`, `pr-`, `ml-`, `mr-`, `left-`, `right-`)

---

## Mandatory Constraints

Violation of any constraint requires **immediate stop and user consultation** before proceeding.

### Scope
- Do NOT rebuild the ERP from scratch
- Do NOT redesign the public CARZIX website
- Do NOT modify the existing public website
- Do NOT replace or delete the existing Admin Panel
- Do NOT integrate the Interactive Studio (explicitly deferred)
- Do NOT introduce new features beyond what is explicitly requested

### Data & Production Safety
- Do NOT introduce fake financial data
- Do NOT change accounting formulas without explicit approval
- Do NOT delete production records
- Do NOT change production data
- Do NOT apply migrations to the production database
- Do NOT modify the old production database
- Do NOT introduce demo business records into production
- Do NOT use hardcoded demo data as a substitute for real database integration

### Security
- Do NOT weaken any existing RLS policy
- Do NOT rely solely on UI-level `PermissionGuard` for access control
- Never expose `service_role` keys or admin credentials in browser code
- Never expose credentials or private customer data in reports
- Protect the primary owner account: never delete, suspend, or demote it
- **If a material security issue is found: stop that change, report it to the user**

### Deployment
- Do NOT merge into `main`
- Do NOT deploy to production
- Do NOT merge or deploy before final user approval
- Do NOT introduce automatic production deployment
- Do NOT provision paid infrastructure without disclosing the cost

### Code Quality
- Do NOT introduce unnecessary npm dependencies
- Do NOT remove existing functional features
- Do NOT claim a module is complete without functional test evidence
- Do NOT use hardcoded `blue-` color utilities in `src/erp/` files

### Escalation Triggers (stop work and ask the user)
1. Any schema migration that is destructive (DROP TABLE, DROP COLUMN, data truncation)
2. Any change to accounting calculations or financial formula logic
3. Any weakening of RLS policies or security controls
4. Any action that could affect the primary owner account
5. Any addition of a new paid service or infrastructure

---

## Definition of Done

A feature is complete **ONLY** when ALL 11 of the following criteria are met:

1. **Business workflow** — The actual business workflow functions end-to-end
2. **User can complete** — The user can complete the intended operation without errors
3. **Server-side validation** — Server-side validation succeeds (not just client-side)
4. **Permissions enforced** — Role-based permissions are enforced at the database level (RLS)
5. **Database integrity** — Database integrity constraints are maintained
6. **Related modules** — Related modules receive the correct updates (no orphaned data)
7. **Error handling** — Error cases are handled gracefully (network errors, validation failures, edge cases)
8. **Bilingual** — Arabic and English interfaces work correctly (text, layout, RTL/LTR)
9. **Tests pass** — Applicable automated tests pass (or the test gap is documented)
10. **No regressions** — No material regressions in other modules
11. **Evidence documented** — Implementation evidence is documented

**Load skill `definition-of-done` for the full verification checklist before claiming any feature complete.**

---

## Development Workflow

### Before Starting Any Task
```bash
cd /home/user/carzix-website
npm run build          # Confirm baseline — must pass before starting
git status             # Check for unexpected changes
```

### Quality Gates (must all pass before commit)
```bash
npm run type-check     # TypeScript compilation — MUST PASS
npm run build          # Full build — MUST PASS
```

### Commit Convention
```
feat(erp): add invoice print functionality
fix(erp): correct AR aging date calculation
refactor(erp): migrate DataTable to shared component
```

### After Completing a Feature
1. Run `npm run build` to confirm no regressions
2. Write a brief evidence summary confirming each applicable DoD criterion
3. Commit with descriptive message including `Co-Authored-By: Claude Sonnet 4.6 <noreply@anthropic.com>`
4. Push to `claude/epic-cori-p372j6`

---

## ERP Module Status

| Module | Status | Merged (main) |
|--------|--------|--------------|
| Design Tokens (P3) | ✅ Complete | `80bc133` |
| DataTable Standardization (P4) | ✅ Complete | `359636f` |
| Print + CSV Export (P5) | ✅ Complete | `ab9a2b9` |
| RTL/LTR Logical Properties (P6) | ✅ Complete | `53cca7c` |
| Form Interaction Consistency (P7) | ✅ Complete | `9ec057b` |
| Financial Data Integrity (P8) | ✅ Evidence only | `04283e8` |
| QA Token Cleanup (P9) | ✅ Complete | `04283e8` |
| Carton Discount Tiers — DB CRUD | ✅ Complete | PR #87 → `1a673f6` |
| Quotation Sharing (WhatsApp/Email) | ✅ Complete | PR #87 → `1a673f6` |
| Invoice Print Labels Fix | ✅ Complete | PR #87 → `1a673f6` |
| Migrations 000004–000006 | ✅ Applied | `bmhzbdmnjmukldfxjkkq` |
| DB Test Data Cleanup | ✅ Done | 2026-12-27 |
| Runtime Authorization Testing (BLK-07) | ⏳ Blocked | Needs live Supabase |
| Global DataTable Upgrade | 📋 Planned | Advanced filters, bulk actions |
| Sales Representatives Module | 📋 Deferred | Compatibility-first |

---

## Security Requirements

### RLS Policy Standards
- All ERP tables must have Row Level Security **enabled**
- `anon` role: **no access** to ERP tables
- `authenticated` role: read/write own organization's data only
- `service_role`: full access, **server-side only** (never in browser)
- Never use `USING (true)` on ERP tables without an org/user filter

### Client-Side Rules
- All browser queries use the anon-key Supabase client from `src/erp/lib/supabase.ts`
- Never import or use `supabaseAdmin` in browser code
- Never store sensitive data in `localStorage` or `sessionStorage`
- Validate all user input before database operations

### Authentication
- Session management via Supabase Auth
- Never hardcode credentials
- API keys live in environment variables only (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`)

**Load skill `rbac-security` when working with permissions, auth, or RLS policies.**

---

## Testing Standards

### Mandatory Quality Gates (CI-enforced)
1. TypeScript compilation must succeed: `npm run type-check`
2. Vite build must succeed: `npm run build`
3. No hardcoded `blue-[0-9]` color utilities in `src/erp/` (checked in CI)
4. No new `any` types without justification comment

### Test Categories
| Category | Scope | Runner |
|----------|-------|--------|
| Unit | Financial calculations in `src/erp/lib/` | Vitest (planned) |
| Integration | Supabase queries and RLS policies | Supabase local (planned) |
| E2E | Critical user journeys | Playwright (planned) |
| Auth | Permission boundary testing | Playwright (planned) |
| Regression | Existing feature non-regression | Build + manual |

**Load skill `qa-regression-testing` before writing or running tests.**

---

## Available Project Skills

### Installed Official Skills (`.claude/skills/` via `.agents/skills/`)

| Skill | Source | Version | Use When |
|-------|--------|---------|----------|
| `supabase` | supabase/agent-skills | v0.1.2 | Any Supabase task |
| `supabase-postgres-best-practices` | supabase/agent-skills | v1.1.1 | Schema design, query optimization |
| `vercel-react-best-practices` | vercel-labs/agent-skills | v1.0.0 | React performance review |
| `web-design-guidelines` | vercel-labs/agent-skills | v1.1.0 | UI code review |
| `vercel-optimize` | vercel-labs/agent-skills | v1.2.0 | Vercel cost/performance audit |
| `deploy-to-vercel` | vercel-labs/agent-skills | v4.0.0 | Deployment tasks |
| `vercel-composition-patterns` | vercel-labs/agent-skills | v1.0.0 | React composition |

### Session-Level Anthropic Skills

| Skill | Use When |
|-------|---------|
| `anthropic-skills:frontend-design` | UI design decisions |
| `anthropic-skills:vercel-react-best-practices` | React/Next.js patterns |
| `anthropic-skills:webapp-testing` | Web testing guidance |
| `code-review` | Diff review for correctness bugs |
| `security-review` | Security review of pending changes |

### CARZIX-Specific Skills (`.claude/skills/`)

| Skill | Trigger Keywords |
|-------|-----------------|
| `definition-of-done` | "complete", "done", "feature done", "DoD" |
| `accounting-integrity` | "accounting", "journal", "financials", "formula", "debit", "credit" |
| `rbac-security` | "permission", "RLS", "security", "role", "auth" |
| `deployment-safety` | "deploy", "merge", "production", "push to main" |
| `erp-architecture` | "architecture", "module structure", "routing", "ErpApp" |
| `erp-ui-ux` | "component", "design token", "UI pattern", "erp-primary" |
| `enterprise-data-tables` | "DataTable", "table", "pagination", "filter", "sort" |
| `arabic-rtl-localization` | "Arabic", "RTL", "LTR", "translation", "i18n", "logical" |
| `erp-printing-reporting` | "print", "export", "CSV", "report", "ReportToolbar" |
| `accounting-integrity` | "financials.ts", "format.ts", "accounting formula" |
| `inventory-management` | "inventory", "stock", "product", "warehouse" |
| `rbac-security` | "permission", "RLS", "hasPermission", "guard" |
| `field-sales-management` | "sales rep", "field sales", "territory", "visit" |
| `crm-management` | "CRM", "customer", "supplier", "contact", "opportunity" |
| `commission-engine` | "commission", "incentive", "payout", "sales target" |
| `mobile-first-erp` | "mobile", "responsive", "touch", "small screen" |
| `qa-regression-testing` | "test", "Playwright", "E2E", "regression", "QA" |
| `deployment-safety` | "deploy", "migration", "production", "branch", "merge" |

---

## File Structure

```
/home/user/carzix-website/
├── CLAUDE.md                    ← This file (project constitution)
├── .claude/
│   ├── settings.json            ← Claude Code hooks and permissions
│   ├── skills/                  ← Project-scoped skills (symlinks + originals)
│   └── agents/                  ← Specialized review subagent definitions
├── .agents/
│   └── skills/                  ← Official skill packages (Supabase, Vercel)
├── .github/
│   └── workflows/
│       └── ci.yml               ← CI quality gates
├── src/
│   ├── erp/                     ← ERP application (primary development target)
│   │   ├── ErpApp.tsx           ← ERP entry point and routing
│   │   ├── components/
│   │   │   ├── layout/          ← Shell, Sidebar, TopBar
│   │   │   └── ui/              ← Shared UI component library
│   │   ├── context/             ← AuthContext, LangContext
│   │   ├── i18n/                ← Translation strings
│   │   ├── lib/                 ← supabase, financials, format, print, export
│   │   └── pages/               ← ERP page components by domain
│   │       ├── reports/         ← 8 financial reports (complete)
│   │       ├── accounting/      ← Chart of accounts, journal entries
│   │       ├── inventory/       ← Products, stock management
│   │       ├── sales/           ← Customers, invoices, targets
│   │       ├── purchases/       ← Suppliers, purchase orders
│   │       ├── crm/             ← CRM module
│   │       ├── hr/              ← HR module
│   │       └── settings/        ← Company settings, user management
│   └── index.css                ← Tailwind v4 @theme tokens (DO NOT delete ERP tokens)
├── supabase/
│   └── migrations/              ← DB migrations (never apply to production)
└── package.json
```

---

## Supabase Configuration

| Item | Value |
|------|-------|
| ERP Client | `src/erp/lib/supabase.ts` |
| URL env var | `VITE_SUPABASE_URL` |
| Anon key env var | `VITE_SUPABASE_ANON_KEY` |
| Service role key | **Server-side only — never in browser code** |

**Load skill `supabase` before any Supabase schema change, query, or auth work.**

---

*Maintained by the CARZIX development team. Update this file when: new modules are added, tech stack changes, new constraints are established, module status changes, or DoD criteria are modified.*
