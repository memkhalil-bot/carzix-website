---
name: erp-architecture
description: "Load when making structural decisions about the ERP application: routing, module layout, context providers, Supabase integration, or component hierarchy. Triggers: 'ErpApp', 'architecture', 'module structure', 'routing', 'context', 'provider', 'ERP entry point'."
metadata:
  author: carzix
  version: "1.0.0"
---

# ERP Architecture — CARZIX

## Application Entry Point

`src/erp/ErpApp.tsx` is the ERP application root. It:
- Wraps everything in `<AuthProvider>` and `<LangProvider>`
- Renders `<Shell>` which contains Sidebar + TopBar + content area
- Handles ERP-level routing via `wouter`

## Routing

CARZIX ERP uses `wouter` v3.3.5 (not React Router).

```typescript
import { Route, Switch, useLocation } from 'wouter';
// All ERP routes are prefixed with /erp/
// Example: /erp/accounting/chart-of-accounts
```

**Never introduce React Router. Never use `next/router`.**

## Module Organization

Each ERP domain is a directory under `src/erp/pages/`:

```
src/erp/pages/
├── accounting/     ← Chart of accounts, journal entries, periods
├── reports/        ← 8 financial reports (complete)
├── inventory/      ← Products, categories, warehouses, stock movements
├── sales/          ← Customers, invoices, payments, targets
├── purchases/      ← Suppliers, purchase orders, bills
├── crm/            ← Leads, opportunities, activities
├── hr/             ← Employees, departments, payroll
├── settings/       ← Company, users, roles, integrations
├── Dashboard.tsx   ← ERP home dashboard
└── Login.tsx       ← ERP login page
```

Each module's main page follows the pattern:
```typescript
export default function ModulePage() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  // ...
  return (
    <div className="p-6">
      <h1 className="text-2xl font-bold text-erp-text">{ar ? 'العنوان' : 'Title'}</h1>
      {/* content */}
    </div>
  );
}
```

## Context Providers

```typescript
// AuthContext — available everywhere inside <AuthProvider>
const { user, profile, hasPermission, loading } = useAuth();

// LangContext — available everywhere inside <LangProvider>
const { lang, setLang } = useLang();
const ar = lang === 'ar';
```

## Supabase Integration

Two Supabase clients exist in this project:
1. Main website client: `src/lib/supabase.ts` (do not use in ERP)
2. ERP client: `src/erp/lib/supabase.ts` (use this for all ERP operations)

```typescript
// Always import from the ERP-specific client
import { supabase } from '@/erp/lib/supabase';
```

## Shell Layout Pattern

The `Shell` component provides:
- Fixed sidebar on desktop, sheet drawer on mobile
- TopBar with language toggle and notifications
- Main content area: `<main className="flex-1 overflow-auto bg-erp-workspace">`

**Do not create alternative layouts. All ERP pages use Shell.**

## Adding a New Module

1. Create `src/erp/pages/<domain>/index.tsx` as the module list page
2. Add navigation item in `Sidebar.tsx`
3. Add route in `ErpApp.tsx`
4. Add i18n keys in `src/erp/i18n/index.ts`
5. Add Supabase types if new tables are needed
6. Add RLS policies for new tables

**Before adding a new module, confirm it is in scope and not deferred.**

## TypeScript Path Aliases

```typescript
// @/ maps to src/
import { supabase } from '@/erp/lib/supabase';
import { DataTable } from '@/erp/components/ui/DataTable';
```

## Component Import Pattern

```typescript
// Named exports for components
export function InvoiceList() { ... }
// Default exports for page components
export default function InvoicePage() { ... }
```
