---
name: rbac-security
description: "Load when working with permissions, authentication, RLS policies, or security-sensitive code. Triggers: 'permission', 'RLS', 'security', 'role', 'auth', 'hasPermission', 'PermissionGuard', 'anon', 'authenticated', 'service_role', 'policy'."
metadata:
  author: carzix
  version: "1.0.0"
---

# RBAC and Security — CARZIX ERP

Load this skill when working with permissions, authentication, Supabase RLS policies, or any security-sensitive code.

## Core Security Principles

1. **Database is the security boundary** — RLS policies are the actual access control. UI gates are conveniences only.
2. **Browser code uses anon key** — All browser queries go through `src/erp/lib/supabase.ts` (anon key). RLS policies enforce what that key can access.
3. **Service role key is server-side only** — Never import, reference, or store the service role key in any file that runs in the browser.
4. **No sensitive data in browser storage** — Never store JWT claims, permissions, or sensitive business data in `localStorage` or `sessionStorage`.

## Permission System

### Role Hierarchy
```
owner > admin > manager > staff > viewer
```

### Checking Permissions (TypeScript)
```typescript
// In a React component:
const { hasPermission } = useAuth();

// Gate UI elements:
if (!hasPermission('invoices.create')) return null;

// Gate data operations (this is NOT sufficient alone — RLS must also enforce):
if (!hasPermission('invoices.delete')) throw new Error('Unauthorized');
```

### RLS Policy Standards

All ERP tables must follow this pattern:

```sql
-- Enable RLS
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;

-- anon has no access
-- (no policy = no access for anon)

-- authenticated can only see their organization's data
CREATE POLICY "Users see own org data"
  ON invoices FOR ALL
  TO authenticated
  USING (org_id = (SELECT org_id FROM user_profiles WHERE id = auth.uid()));
```

**Never use `USING (true)` without an org/user filter on ERP tables.**

## Supabase Client Rules

```typescript
// CORRECT — always use the anon-key ERP client
import { supabase } from '@/erp/lib/supabase';
const { data } = await supabase.from('invoices').select('*');

// WRONG — never use supabaseAdmin in browser code
import { supabaseAdmin } from '...'; // This should not exist in browser files
```

## Escalation Rules

**STOP and request approval before:**
- Dropping or disabling any existing RLS policy
- Adding `USING (true)` to any RLS policy on an ERP table
- Giving the `anon` role access to any ERP table
- Creating an endpoint or Edge Function that bypasses RLS
- Storing any credential or secret in a frontend file
- Giving any role higher permissions than it currently has

## Owner Account Protection

The primary owner account must never be:
- Deleted (even by mistake in a migration)
- Suspended or disabled
- Demoted to a lower role
- Excluded from their own organization

Any migration that touches the `users`, `user_profiles`, or `organizations` tables requires confirmation that it cannot affect the owner account.

## PermissionGuard Component

```tsx
// Use for UI gating only — this is NOT security enforcement
<PermissionGuard permission="invoices.delete">
  <DeleteButton />
</PermissionGuard>
```

This hides UI. It does **not** prevent API calls. RLS handles actual security.

## Security Checklist Before Committing

- [ ] All new tables have RLS enabled
- [ ] No new `USING (true)` policies without org/user filter
- [ ] No service role key in any browser file
- [ ] No sensitive data written to `localStorage`
- [ ] All user inputs validated before database writes
- [ ] New permissions documented in AuthContext type definitions
