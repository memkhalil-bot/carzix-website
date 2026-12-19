---
name: inventory-management
description: "Load when working on inventory: products, categories, stock movements, warehouses, valuation. Triggers: 'inventory', 'stock', 'product', 'warehouse', 'SKU', 'stock movement', 'low stock', 'valuation', 'FIFO', 'weighted average'."
metadata:
  author: carzix
  version: "1.0.0"
---

# Inventory Management — CARZIX ERP

## Module Location

`src/erp/pages/inventory/`

## Core Concepts

### Product Catalog
- Products have: name (AR/EN), SKU, category, unit of measure, cost price, selling price
- Products can be physical goods or services (services have no stock)
- Each product belongs to one category; categories are hierarchical

### Warehouses
- Multiple warehouses supported
- Each stock movement is warehouse-specific
- Default warehouse is used when no warehouse is specified

### Stock Movements
Every inventory change must create a stock movement record:

| Movement Type | Debit/Credit | Triggered By |
|--------------|--------------|-------------|
| `receipt` | Stock increases | Purchase order received |
| `issue` | Stock decreases | Sales order fulfilled |
| `transfer` | Stock moves warehouse | Manual transfer |
| `adjustment` | Stock corrected | Physical count adjustment |
| `return_in` | Stock increases | Customer return |
| `return_out` | Stock decreases | Supplier return |

### Valuation Methods
CARZIX uses **weighted average cost** as the default:
- Average cost = Total cost / Total quantity
- Recalculated on each receipt

**Do NOT change the valuation method without explicit approval** — this affects the P&L and balance sheet.

## Database Schema (key tables)

```sql
products (id, name_en, name_ar, sku, category_id, unit_id, cost_price, selling_price, is_service, is_active, org_id)
stock_movements (id, product_id, warehouse_id, type, quantity, unit_cost, reference_type, reference_id, org_id, created_at)
inventory_balances (product_id, warehouse_id, quantity_on_hand, avg_cost, org_id)  -- materialized view or computed
```

## Low Stock Alerts

Products can have a `reorder_point` threshold. When `quantity_on_hand <= reorder_point`, the product appears in the low stock dashboard.

## Rules

1. Never delete a product that has stock movements — archive it instead (`is_active = false`)
2. Never allow negative stock unless the product is a service
3. All cost adjustments must create a corresponding journal entry
4. Stock transfers between warehouses must create two movements (out + in)
5. Physical count adjustments must be approved before posting

## Load also: `accounting-integrity` when writing stock journal entries
