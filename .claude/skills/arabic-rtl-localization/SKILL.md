---
name: arabic-rtl-localization
description: "Load when working on bilingual UI, RTL layout, translations, or Arabic text. Triggers: 'Arabic', 'RTL', 'LTR', 'translation', 'i18n', 'logical property', 'text-start', 'ps-', 'pe-', 'dir='."
metadata:
  author: carzix
  version: "1.0.0"
---

# Arabic RTL Localization — CARZIX ERP

## How the Language System Works

```typescript
// LangContext sets document.documentElement.dir automatically
// 'ar' → dir="rtl"
// 'en' → dir="ltr"

const { lang } = useLang();
const ar = lang === 'ar';
```

This means CSS logical properties automatically flip for RTL.

## CSS Logical Properties — Required in All ERP Components

Replace physical CSS with logical equivalents:

| Physical (DO NOT USE) | Logical (USE THIS) | RTL behavior |
|----------------------|-------------------|-------------|
| `text-left` | `text-start` | Aligns to Arabic right start |
| `text-right` | `text-end` | Aligns to English right end |
| `pl-*`, `padding-left` | `ps-*`, `padding-inline-start` | Flips in RTL |
| `pr-*`, `padding-right` | `pe-*`, `padding-inline-end` | Flips in RTL |
| `ml-*`, `margin-left` | `ms-*`, `margin-inline-start` | Flips in RTL |
| `mr-*`, `margin-right` | `me-*`, `margin-inline-end` | Flips in RTL |
| `left-*` | `start-*` | Flips in RTL |
| `right-*` | `end-*` | Flips in RTL |
| `border-l-*` | `border-s-*` | Flips in RTL |
| `border-r-*` | `border-e-*` | Flips in RTL |
| `rounded-l-*` | `rounded-s-*` | Flips in RTL |
| `rounded-r-*` | `rounded-e-*` | Flips in RTL |

**Exceptions** (intentionally directional, do not change):
- `text-right` for numeric/currency columns (intentional, not tied to text direction)
- Absolute positioning where both sides are explicitly set

## Translation Pattern

```typescript
import { t } from '@/erp/i18n';

// In component:
const ar = lang === 'ar';

// Simple translation:
{t('common.save', lang)}

// Conditional for untranslated content:
{ar ? 'العملاء' : 'Customers'}

// Number/currency formatting respects locale:
import { fmtQAR } from '@/erp/lib/format';
{fmtQAR(amount, lang)}  // "١٢٣.٤٥ ر.ق" in Arabic, "QAR 123.45" in English
```

## Adding New Translation Keys

Add to both language objects in `src/erp/i18n/index.ts`:
```typescript
export const translations = {
  en: {
    'module.action': 'Action Label',
    // ...
  },
  ar: {
    'module.action': 'تسمية الإجراء',
    // ...
  }
};
```

## Arabic-Specific UI Rules

1. **Icons do not flip** — Do not apply `scale-x-[-1]` or mirror transform to icons for RTL. Only directional arrows (chevrons, arrows) should flip.

2. **Numbers in Arabic** — Use Eastern Arabic numerals for Arabic locale when appropriate. The `format.ts` functions handle this automatically.

3. **Text alignment** — Use `text-start` for paragraph text. Tables with mixed content use `text-start` for text columns and `text-end` for numeric columns.

4. **Form label position** — Labels appear above inputs (not beside), which works for both RTL and LTR.

5. **Sidebar** — The Sidebar already handles RTL slide direction. Do not add custom RTL logic to the Sidebar.

6. **Modal/Drawer** — The Drawer component has built-in RTL support via `isAr` prop.

## Testing RTL

Before claiming RTL complete:
1. Toggle to Arabic in the top bar
2. Verify all text is right-aligned and starts from the right
3. Verify form inputs and buttons are properly laid out
4. Verify table columns flip correctly
5. Verify icons and indicators are in correct positions
6. Verify the sidebar is on the right side in RTL mode

## Checklist for New Components

- [ ] All padding uses `ps-`/`pe-` (not `pl-`/`pr-`)
- [ ] All margins use `ms-`/`me-` (not `ml-`/`mr-`)
- [ ] All text alignment uses `text-start`/`text-end`
- [ ] All absolute/fixed positioning uses `start-`/`end-`
- [ ] Conditional `{ar ? '...' : '...'}` for content without i18n keys
- [ ] Tested in both LTR and RTL mode
