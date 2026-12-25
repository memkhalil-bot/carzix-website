---
name: commission-engine
description: "Load when working on sales commissions, incentive calculations, payout rules, or commission approvals. Triggers: 'commission', 'incentive', 'payout', 'sales target', 'bonus', 'commission rate', 'commission period'."
metadata:
  author: carzix
  version: "1.0.0"
---

# Commission Engine — CARZIX ERP

## Commission Calculation — Protected Logic

Commission calculations are **financial calculations**. All commission formulas are subject to the same protection as `financials.ts`. Changes to commission calculation logic require explicit user approval.

**Load `accounting-integrity` skill alongside this skill when modifying any commission calculation.**

## Commission Model

### Commission Rules
Each rule defines how commission is calculated:
- `type`: percentage of revenue, flat per unit, tiered percentage
- `base`: gross revenue, net revenue (after discounts), or profit margin
- `rate`: percentage or fixed amount
- `period`: monthly, quarterly, annual
- `thresholds`: for tiered commissions (e.g., 2% up to 100k, 3% above)

### Commission Periods
Commissions are calculated per period (typically monthly):
1. Period closes → all invoices in period are finalized
2. Commission engine calculates earnings per rep per rule
3. Calculations go to manager for review/approval
4. Approved commissions post to payroll as a liability

### Status Flow
```
draft → pending_approval → approved → paid
```

## Rules

1. Never auto-approve commissions — always require manager sign-off
2. Commissions on reversed or voided invoices must be reversed
3. Disputed invoices do not count toward commission until resolved
4. Commission reports are read-only — do not allow editing calculated amounts
5. All commission calculations must be auditable (linked to source invoices)

## Database Schema

```sql
commission_rules (id, name, type, base, rate, min_threshold, max_threshold, period_type, org_id)
commission_periods (id, start_date, end_date, status, org_id)
commission_earnings (id, rep_id, period_id, rule_id, base_amount, commission_amount, status, org_id)
commission_line_items (id, earning_id, invoice_id, invoice_amount, commission_amount)
```

## Do NOT implement without explicit approval for the commission calculation formula.
