---
name: field-sales-management
description: "Load when working on sales representatives, field sales, territories, visits, or route management. Triggers: 'sales rep', 'field sales', 'territory', 'visit', 'check-in', 'route', 'geo', 'location tracking'."
metadata:
  author: carzix
  version: "1.0.0"
---

# Field Sales Management — CARZIX ERP

## Module Status: DEFERRED (Compatibility-First)

This module is **deferred** and should NOT be built until explicitly approved. The current task is to ensure existing code remains compatible with the planned module's data model.

## Planned Module Scope

When approved, this module will cover:
- Sales representative profiles (linked to `users` table)
- Territory assignment (geographic or customer-based)
- Customer visit management (planned, actual, completed)
- Check-in/check-out with GPS coordinates
- Route planning and optimization
- Visit activity logging (notes, photos, orders placed)
- Performance metrics per representative

## Compatibility Requirements (current)

Existing `sales_targets` table must be compatible with rep-level targets:
- `user_id` column links targets to sales representatives
- Avoid structures that assume a single sales team (allow per-rep data)

Existing customers table should allow:
- `assigned_rep_id` foreign key to users (nullable — not all customers assigned)
- Territory grouping (nullable — not yet implemented)

## When Implementing (requires approval)

1. Create `territories` table (name, description, boundaries)
2. Create `customer_assignments` table (customer_id, rep_id, territory_id)
3. Create `sales_visits` table with: rep_id, customer_id, planned_at, checked_in_at, checked_out_at, lat, lng, notes
4. Add RLS policies: reps see only their own visits; managers see all
5. Add mobile-responsive visit log UI
6. Load `mobile-first-erp` skill for mobile-first visit UI

## Do NOT implement until this module is explicitly approved.
