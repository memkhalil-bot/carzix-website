---
name: accounting-integrity
description: "Load before touching any financial calculation code. Protects accounting formulas, journal entry logic, and financial data integrity. Triggers: 'financials.ts', 'format.ts', 'accounting', 'journal', 'formula', 'debit', 'credit', 'VAT', 'rounding', 'trial balance', 'P&L', 'balance sheet'."
metadata:
  author: carzix
  version: "1.0.0"
---

# Accounting Integrity — CARZIX ERP

Load this skill before touching any file related to financial calculations.

## Protected Files

These files are under **strict change control**. Any modification requires explicit user approval before proceeding.

| File | Protection Level | What it contains |
|------|-----------------|-----------------|
| `src/erp/lib/financials.ts` | 🔴 CRITICAL | All financial calculations: P&L, balance sheet, AR/AP aging, cash flow |
| `src/erp/lib/format.ts` | 🔴 CRITICAL | Currency formatting (`fmtQAR`), number display, rounding display logic |
| `src/erp/lib/print.ts` | 🟡 CAUTION | Print formatting functions — OK to extend, not to modify `fmtPrintQAR` |
| `src/erp/lib/export.ts` | 🟡 CAUTION | CSV export — OK to extend, not to change numeric output format |

## Rules

### STOP and Escalate If:
1. A task requires changing a formula in `financials.ts` → **Stop, ask user for explicit approval**
2. A task requires changing rounding behavior → **Stop, ask user**
3. A task requires changing debit/credit logic in journal entries → **Stop, ask user**
4. A task requires changing how VAT/tax is calculated → **Stop, ask user**
5. A task requires changing currency conversion rates → **Stop, ask user**
6. The word "refactor" is applied to `financials.ts` → **Stop, treat as critical change**

### Acceptable Without Escalation:
- Bug fixes in display/formatting only (not in underlying calculation)
- Adding TypeScript types without changing logic
- Adding comments that explain existing logic
- Adding new utility functions that do NOT change existing behavior
- Fixing typos in string labels (not formula variable names)

### Never Do:
- Rewrite financial calculations as a "cleanup" without approval
- Change floating-point operations or precision without approval
- Modify how the chart of accounts maps to financial statement sections
- Change how journal entries determine account balance direction

## Journal Entry Integrity

Journal entries in CARZIX follow double-entry accounting:
- Every transaction must balance: sum of debits = sum of credits
- Debit increases: Assets, Expenses
- Credit increases: Liabilities, Equity, Revenue
- Never create a journal entry that does not balance

Before adding any database writes for journal entries, verify the entry balances.

## Financial Report Structure

The 8 financial reports are in `src/erp/pages/reports/`. These reports READ data — they do NOT perform calculations. The calculations live in `financials.ts`. Modifying report display (columns, formatting) is acceptable without escalation. Modifying what data is queried or how figures are aggregated requires review.

## If Unsure

If a change COULD affect a financial calculation, even indirectly:
1. Stop
2. Describe the potential impact to the user
3. Wait for explicit approval before proceeding
