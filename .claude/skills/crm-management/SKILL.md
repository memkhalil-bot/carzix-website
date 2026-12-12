---
name: crm-management
description: "Load when working on CRM: customers, suppliers, contacts, activity log, or opportunities. Triggers: 'CRM', 'customer', 'supplier', 'contact', 'opportunity', 'pipeline', 'lead', 'activity log'."
metadata:
  author: carzix
  version: "1.0.0"
---

# CRM Management — CARZIX ERP

## Module Location

`src/erp/pages/crm/`

## Core Entities

### Customers
- Master record for buyers: `name_en`, `name_ar`, `vat_number`, `address`, `payment_terms`, `credit_limit`
- One customer can have multiple contacts
- Customers are shared between Sales and Accounts Receivable

### Suppliers
- Master record for vendors: same structure as customers
- Suppliers are shared between Purchases and Accounts Payable

### Contacts
- Person-level records linked to a customer or supplier
- Fields: `name`, `role`, `email`, `phone`, `is_primary`

### Activity Log
- All interactions with a customer/supplier
- Types: `call`, `email`, `meeting`, `note`, `task`
- Each activity has: `type`, `subject`, `body`, `completed_at`, `linked_entity_type`, `linked_entity_id`

### Opportunities (if implemented)
- Sales pipeline stages: `prospect`, `qualified`, `proposal`, `negotiation`, `closed_won`, `closed_lost`
- Links to customer + assigned rep

## Rules

1. Never delete a customer or supplier that has transactions — archive it (`is_active = false`)
2. Customer and supplier records are org-scoped (RLS enforces `org_id` filter)
3. Contact `email` and `phone` are considered personal data — never expose in reports without permission
4. The activity log is append-only — do not allow editing or deleting activity records

## Shared Data

Customer and supplier records are referenced by:
- `src/erp/pages/sales/` — invoices, payments
- `src/erp/pages/purchases/` — purchase orders, bills
- `src/erp/pages/reports/` — AR/AP aging reports

Changes to the customer/supplier data model affect all these modules. Plan accordingly.
