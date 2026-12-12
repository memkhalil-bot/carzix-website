---
name: definition-of-done
description: "Load before claiming any feature complete. Provides the 11-point DoD checklist for CARZIX ERP features. Triggers: 'complete', 'done', 'feature done', 'DoD', 'is this ready', 'mark complete'."
metadata:
  author: carzix
  version: "1.0.0"
---

# Definition of Done — CARZIX ERP

Load this skill before claiming any feature, module, or task is complete.

## The 11 Criteria

A feature is complete **ONLY** when ALL of the following are verified:

| # | Criterion | How to Verify |
|---|-----------|---------------|
| 1 | **Business workflow functions** | End-to-end flow works without errors |
| 2 | **User can complete the operation** | Full journey completes successfully |
| 3 | **Server-side validation succeeds** | Not just client-side validation |
| 4 | **Permissions enforced at DB level** | RLS policies tested, not just UI guards |
| 5 | **Database integrity maintained** | No orphaned records, FK constraints respected |
| 6 | **Related modules updated correctly** | Linked modules reflect the change |
| 7 | **Error cases handled** | Network errors, validation failures, unauthorized access all graceful |
| 8 | **Arabic and English work** | RTL layout correct, translations present, numbers formatted correctly |
| 9 | **Applicable tests pass** | Or test gap explicitly documented |
| 10 | **No material regressions** | Existing features still work |
| 11 | **Evidence documented** | Build output, screenshots, or test results attached |

## Verification Checklist

Before saying "complete", confirm each item:

- [ ] Tested the full end-to-end workflow manually (not just unit tests)
- [ ] Confirmed RLS policies enforce permissions (not just UI guards)
- [ ] Confirmed data appears correctly in all related modules
- [ ] Tested error scenarios: network failure, validation errors, unauthorized access
- [ ] Tested in English (LTR) — text, layout, number formatting
- [ ] Tested in Arabic (RTL) — text direction, layout flip, number formatting
- [ ] Run `npm run build` with zero TypeScript errors
- [ ] Confirmed no existing features broken (checked related pages)
- [ ] Written evidence summary (build output + description of manual test)

## What "Evidence" Means

Evidence is one or more of:
- Build output showing zero errors
- Description of the manual test performed (steps + observed result)
- Screenshot confirming the UI state after the operation
- Database query result confirming correct data stored

## Prohibited Completion Claims

NEVER claim "complete" if any of these are true:
- Only the UI was changed, not the database integration
- Tests were described but not actually run
- Only English was tested (Arabic/RTL was not verified)
- Only the happy path was tested (errors not verified)
- `npm run build` was not run after the final change
- Related modules were not checked for side effects

## Partial Completion

If a feature is partially complete:
- Describe which DoD criteria are met and which are not
- Document what remains
- Do NOT claim the feature is "done" or "complete"

Example honest summary:
> "Invoice creation UI is complete (criteria 1-3, 8). RLS testing (criterion 4) is blocked pending live Supabase deployment. Error handling for network failures (criterion 7) is not yet implemented."
