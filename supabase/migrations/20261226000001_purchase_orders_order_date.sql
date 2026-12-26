-- Add order_date column to purchase_orders
-- The column was referenced in code but missing from the schema
ALTER TABLE purchase_orders
  ADD COLUMN IF NOT EXISTS order_date date NOT NULL DEFAULT CURRENT_DATE;

-- Back-fill existing rows from created_at
UPDATE purchase_orders SET order_date = created_at::date WHERE order_date = CURRENT_DATE AND created_at::date <> CURRENT_DATE;
