---
name: mobile-first-erp
description: "Load when designing or reviewing mobile responsiveness for ERP screens. Triggers: 'mobile', 'responsive', 'touch', 'small screen', 'breakpoint', 'mobile layout', 'tablet'."
metadata:
  author: carzix
  version: "1.0.0"
---

# Mobile-First ERP — CARZIX

## Breakpoints (Tailwind CSS v4)

| Breakpoint | Min Width | Use Case |
|-----------|----------|---------|
| (default) | 0px | Mobile — primary design target for data entry screens |
| `sm:` | 640px | Larger phones, small tablets |
| `md:` | 768px | Tablets, collapsed desktop |
| `lg:` | 1024px | Desktop |
| `xl:` | 1280px | Wide desktop |

## Mobile Layout Rules

### Navigation
- Sidebar collapses to sheet drawer on mobile (`lg:` breakpoint)
- Sheet drawer is managed by `Shell.tsx` — do not create alternative mobile nav
- TopBar always visible on all screen sizes

### Tables on Mobile
DataTable scrolls horizontally on small screens:
```tsx
<div className="overflow-x-auto">
  <DataTable columns={columns} data={data} loading={loading} />
</div>
```

For very wide tables (10+ columns), consider a mobile-optimized card view:
```tsx
{/* Mobile card view */}
<div className="block md:hidden space-y-3">
  {items.map(item => (
    <div key={item.id} className="bg-white rounded-lg border border-erp-border p-4">
      <div className="font-medium">{item.name}</div>
      <div className="text-sm text-erp-muted mt-1">{fmtQAR(item.amount)}</div>
    </div>
  ))}
</div>

{/* Desktop table view */}
<div className="hidden md:block">
  <DataTable columns={columns} data={items} loading={loading} />
</div>
```

### Forms on Mobile
- Stack form fields vertically on mobile (default block layout)
- Use grid for desktop: `grid grid-cols-1 md:grid-cols-2 gap-4`
- Input height minimum 44px (touch target)
- Action buttons: full-width on mobile, auto on desktop

```tsx
<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
  <FormField label={...}><input ... /></FormField>
  <FormField label={...}><input ... /></FormField>
</div>
<div className="flex flex-col sm:flex-row gap-3 mt-6">
  <button className="flex-1 sm:flex-none ...">Save</button>
  <button className="flex-1 sm:flex-none ...">Cancel</button>
</div>
```

### Touch Targets
- Minimum 44×44px for all tappable elements
- Table row action icons: at least `p-2` padding
- Icon-only buttons: `p-2` minimum

### Modals on Mobile
Modals use `max-h-[90vh] overflow-y-auto` to prevent overflow on small screens.

## ERP-Specific Mobile Considerations

### Financial Reports
Reports are inherently wide. Use a horizontal scroll container rather than trying to compress columns.

### Dashboard on Mobile
Stats grid uses `grid-cols-2` on mobile, `grid-cols-4` on desktop:
```tsx
<div className="grid grid-cols-2 md:grid-cols-4 gap-4">
  <StatCard ... />
</div>
```

### Field Sales Features (when implemented)
Field sales screens (visit log, check-in) must be fully usable on a 390px wide screen. These are the primary mobile use case. Load this skill when building field sales screens.
