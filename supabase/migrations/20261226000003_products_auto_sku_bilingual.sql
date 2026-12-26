-- Sequence for auto-generated SKUs (start after existing CZX-INV-019)
CREATE SEQUENCE IF NOT EXISTS products_sku_seq START 20 INCREMENT 1;

-- Function to auto-set SKU before insert if not provided
CREATE OR REPLACE FUNCTION set_product_sku()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.sku IS NULL OR trim(NEW.sku) = '' THEN
    NEW.sku := 'CZX-INV-' || lpad(nextval('products_sku_seq')::text, 3, '0');
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS auto_set_product_sku ON products;
CREATE TRIGGER auto_set_product_sku
  BEFORE INSERT ON products
  FOR EACH ROW
  EXECUTE FUNCTION set_product_sku();

-- Backfill name_ar with English name where missing (safe -- readable values only)
UPDATE products SET name_ar = name WHERE name_ar IS NULL OR trim(name_ar) = '';
