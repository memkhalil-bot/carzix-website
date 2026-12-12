---
name: erp-ui-ux
description: "Load when making UI decisions: design tokens, component selection, Tailwind CSS, loading states, error states, empty states. Triggers: 'component', 'design token', 'UI pattern', 'erp-primary', 'erp-border', 'Tailwind', 'className', 'loading state', 'empty state'."
metadata:
  author: carzix
  version: "1.0.0"
---

# ERP UI/UX — CARZIX Design System

## Design Tokens (Tailwind CSS v4)

Defined in `src/index.css` `@theme {}`. Always use these tokens, never hardcoded colors.

```
erp-sidebar       #08111B   Dark navy sidebar background
erp-workspace     #F5F7FA   Light gray page background
erp-primary       #0F4C75   Brand blue — buttons, links, active states
erp-primary-hover #0D3F65   Button hover state
erp-gold          #D4AF37   Premium/special accent
erp-border        #E2E8F0   Dividers, input borders
erp-text          #111827   Primary text
erp-muted         #64748B   Secondary/placeholder text
```

**RULE**: Never use `blue-600`, `blue-500`, `indigo-*` or any hardcoded color utility in `src/erp/` files. Use `erp-primary` instead.

## Component Usage Rules

### Buttons
```tsx
// Primary action
<button className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg font-medium transition-colors disabled:opacity-50">

// Secondary action
<button className="border border-erp-border text-erp-text hover:bg-gray-50 px-4 py-2 rounded-lg">

// Destructive action
<button className="bg-red-600 hover:bg-red-700 text-white px-4 py-2 rounded-lg">
```

### Loading States on Submit Buttons
All submit buttons must show an inline spinner during loading:
```tsx
{loading ? (
  <span className="flex items-center justify-center gap-2">
    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
    {t('common.loading', lang)}
  </span>
) : t('action.save', lang)}
```
Buttons must be `disabled` while loading.

### Empty States
Use the `EmptyState` component (not custom ad-hoc empty messages):
```tsx
<EmptyState
  icon={FileText}
  title={ar ? 'لا توجد فواتير' : 'No invoices'}
  description={ar ? 'ابدأ بإنشاء فاتورة جديدة' : 'Start by creating your first invoice'}
  action={{ label: ar ? 'إنشاء فاتورة' : 'Create Invoice', onClick: handleCreate }}
/>
```

### Status Pills
Use `StatusPill` with semantic `status` prop — do not create ad-hoc colored badges:
```tsx
<StatusPill status="active" lang={lang} />   // green
<StatusPill status="pending" lang={lang} />  // yellow
<StatusPill status="overdue" lang={lang} />  // red
```

### Cards and Sections
Page sections use consistent padding:
```tsx
<div className="bg-white rounded-xl border border-erp-border p-6">
  <h2 className="text-lg font-semibold text-erp-text mb-4">Section Title</h2>
</div>
```

### Form Layouts
Use `FormField` for all labeled form inputs:
```tsx
<FormField label={ar ? 'الاسم' : 'Name'} required error={errors.name}>
  <input
    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
    value={name}
    onChange={e => setName(e.target.value)}
  />
</FormField>
```

## Page Structure Pattern

```tsx
export default function InventoryPage() {
  return (
    <div className="p-6 space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-erp-text">{ar ? 'المخزون' : 'Inventory'}</h1>
        <button className="bg-erp-primary hover:bg-erp-primary-hover text-white ...">
          {ar ? 'إضافة منتج' : 'Add Product'}
        </button>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <StatCard title={...} value={...} icon={Package} />
      </div>

      {/* Main content */}
      <div className="bg-white rounded-xl border border-erp-border">
        <DataTable columns={columns} data={items} loading={loading} />
      </div>
    </div>
  );
}
```

## Typography Scale

```
text-2xl font-bold    → Page title (h1)
text-xl font-semibold → Section title (h2)
text-lg font-medium   → Card title (h3)
text-sm               → Body text, table content
text-xs               → Labels, badges, metadata
```

## Color Semantics

| Use Case | Class |
|----------|-------|
| Primary brand action | `bg-erp-primary`, `text-erp-primary`, `border-erp-primary` |
| Muted/secondary text | `text-erp-muted` |
| Borders and dividers | `border-erp-border` |
| Page background | `bg-erp-workspace` |
| Card/panel background | `bg-white` |
| Destructive | `bg-red-600`, `text-red-600` |
| Success/active | `bg-green-100 text-green-700` |
| Warning/pending | `bg-yellow-100 text-yellow-700` |

## Accessibility

- All interactive elements must be keyboard accessible
- Use semantic HTML (`<button>`, `<input>`, `<label>`) not `<div onClick>`
- Icon-only buttons must have `aria-label`
- Form inputs must have associated `<label>` elements (via `FormField`)
