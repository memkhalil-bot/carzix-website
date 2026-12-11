# CARZIX ERP — Backup & Restoration Reference

**Captured:** 2026-12-11  
**Source project:** `kryiituxmejqfszinicu` (old shared Supabase project, ap-southeast-1)  
**Target project:** New dedicated `carzix-erp` project (to be created once billing resolved)

---

## Files in this directory

| File | Records | Description |
|---|---|---|
| `products.json` | 16 | Product catalog with AR/EN names, features, sizes, image URLs |
| `inventory.json` | 19 | Inventory SKUs with verified USD cost prices (all selling_price=0 — unapproved) |
| `expenses.json` | 6 | Historical expenses, total QAR 2,817 (July 2026) |
| `manifest.json` | — | Restoration procedure and document sequence notes |
| `images/` | — | Product images (download required — see below) |

---

## Downloading product images (user action required)

The agent proxy cannot reach `kryiituxmejqfszinicu.supabase.co`. Run this script from your machine:

```bash
#!/bin/bash
# Run from: supabase/erp-backups/images/
mkdir -p images && cd images

declare -A imgs=(
  ["Engine Cleaner"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781549421317-odh2p691par.png"
  ["General All Purpose Dressing"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781546394130-up704zc66q.png"
  ["Glass Cleaner"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781470643281-5nsirm8aphs.png"
  ["Glass Cleaner Spray"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781470835697-02a3uo9ox8lw.png"
  ["Gloss Pro Detailer Wax"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781469665662-sah5cok7mp.png"
  ["Interior Cleaner"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781638424499-kbv1t1al9a8.png"
  ["Leather Conditioner"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781546962296-5ryxialwtz4.png"
  ["Pre-Wash Shampoo"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781468092887-lhx6dsiy1t.png"
  ["Quick Renew"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781547701023-0926h4bze4u2.png"
  ["Road Ready Wheel Tire Cleaner"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781471582667-qw90j6xc24b.png"
  ["Snow Foam Shampoo Wax 100"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781550913524-90jputgr6r.png"
  ["Snow Foam Shampoo Wax 200"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781544440286-23liu1f1acn.png"
  ["Snow Foam Shampoo Wax 400"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781547139451-zx6knrghfx.png"
  ["Spray Detailer Wax"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781470295399-xzk9gqiaa5f.png"
  ["Super Max Degreaser"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781471320963-hwatgi85d66.png"
  ["Tire Shine"]="https://kryiituxmejqfszinicu.supabase.co/storage/v1/object/public/products/1781547177585-e9bnz0mug4q.png"
)

for name in "${!imgs[@]}"; do
  url="${imgs[$name]}"
  fname="${url##*/}"
  curl -fsSL "$url" -o "$fname" && echo "OK: $name -> $fname" || echo "FAIL: $name"
done
```

After downloading, upload images to the new Supabase project's `products` storage bucket (public, same filenames).

---

## Restoration sequence

Apply migrations in order: `001` → `013` → `014` → `021`

Then verify:
```sql
SELECT COUNT(*) FROM products;           -- expect 16
SELECT COUNT(*) FROM product_variants;   -- expect 19
SELECT SUM(quantity_on_hand) FROM inventory;  -- expect sum of opening stock
SELECT SUM(amount_qar) FROM expenses;    -- expect 2817
```

---

## Critical data constraints

- All 19 `selling_price = 0` entries are preserved as **unapproved prices** (`is_approved = false` in `variant_prices`). Never treat as approved commercial prices.
- Test documents **DIT-CARZIX-QTN-2026-0001** and **INV-2026-001** are NOT imported (archived).
- `next_invoice_number = 2`, `next_quotation_number = 2` to avoid collision with test documents.
- Company legal details (CR number, VAT number, full address) are intentionally blank — do not populate without verified official documents.
