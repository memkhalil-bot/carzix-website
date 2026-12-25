-- Run only after disposable fixture and migration.
BEGIN;
SELECT set_config('test.user_id','00000000-0000-0000-0000-000000000001',true);
SELECT set_config('test.authorized','true',true);
INSERT INTO price_tiers VALUES ('00000000-0000-0000-0000-000000000002',true,true),('00000000-0000-0000-0000-000000000003',true,false);
INSERT INTO customers VALUES ('00000000-0000-0000-0000-000000000004','Fixture customer',true,'00000000-0000-0000-0000-000000000003'),('00000000-0000-0000-0000-000000000005','Unlinked',true,NULL),('00000000-0000-0000-0000-000000000006','Visited',true,NULL);
INSERT INTO products VALUES ('00000000-0000-0000-0000-000000000007','Fixture product','منتج اختبار','active');
INSERT INTO product_variants VALUES ('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-000000000007','1L',true);
INSERT INTO variant_prices VALUES ('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-000000000003',true,'QAR',current_date-1,NULL,66),('00000000-0000-0000-0000-000000000008','00000000-0000-0000-0000-000000000002',true,'QAR',current_date-1,NULL,44);
INSERT INTO customer_visits VALUES ('00000000-0000-0000-0000-000000000006');
DO $$
DECLARE cid uuid:='00000000-0000-0000-0000-000000000004'; item jsonb:='[{"variant_id":"00000000-0000-0000-0000-000000000008","quantity":2,"unit_price":66,"discount_pct":5}]'; orderid uuid; invid uuid; failed boolean;
BEGIN
  orderid:=public.create_erp_sales_document_draft('order',cid,NULL,current_date+2,NULL,item);
  IF NOT EXISTS (SELECT 1 FROM sales_orders WHERE id=orderid AND total_amount=125.4 AND status='draft' AND expected_delivery=current_date+2) OR NOT EXISTS(SELECT 1 FROM sales_order_items WHERE order_id=orderid AND description='Fixture product 1L' AND line_total=125.4) THEN RAISE EXCEPTION 'Order transaction failed'; END IF;
  invid:=public.create_erp_sales_document_draft('invoice',cid,current_date,current_date+2,NULL,item);
  IF NOT EXISTS (SELECT 1 FROM sales_invoices WHERE id=invid AND total_amount=125.4 AND vat_amount=0 AND status='draft') OR NOT EXISTS(SELECT 1 FROM sales_invoice_items WHERE invoice_id=invid AND description='Fixture product 1L') THEN RAISE EXCEPTION 'Invoice transaction failed'; END IF;
  failed:=false;
  BEGIN PERFORM public.create_erp_sales_document_draft('invoice',cid,current_date,current_date+2,NULL,jsonb_set(item,'{0,unit_price}','44'::jsonb));
  EXCEPTION WHEN OTHERS THEN failed:=SQLERRM='Approved price missing or changed'; END;
  IF NOT failed OR (SELECT count(*) FROM sales_invoices)<>1 THEN RAISE EXCEPTION 'Cross-tier price not denied atomically'; END IF;
  failed:=false;
  BEGIN PERFORM public.erp_delete_unlinked_customers(ARRAY[cid,'00000000-0000-0000-0000-000000000005'::uuid]);
  EXCEPTION WHEN foreign_key_violation THEN failed:=true; END;
  IF NOT failed OR NOT EXISTS(SELECT 1 FROM customers WHERE id='00000000-0000-0000-0000-000000000005') THEN RAISE EXCEPTION 'Customer history or batch integrity failed'; END IF;
  failed:=false;
  BEGIN PERFORM public.erp_delete_unlinked_customers(ARRAY['00000000-0000-0000-0000-000000000006'::uuid]);
  EXCEPTION WHEN OTHERS THEN failed:=SQLERRM='CUSTOMER_HAS_HISTORY'; END;
  IF NOT failed THEN RAISE EXCEPTION 'Visit history not protected'; END IF;
  PERFORM public.erp_delete_unlinked_customers(ARRAY['00000000-0000-0000-0000-000000000005'::uuid]);
  IF EXISTS(SELECT 1 FROM customers WHERE id='00000000-0000-0000-0000-000000000005') THEN RAISE EXCEPTION 'Unlinked customer not removed'; END IF;
  PERFORM set_config('test.authorized','false',true); failed:=false;
  BEGIN PERFORM public.create_erp_sales_document_draft('order',cid,NULL,NULL,NULL,item);
  EXCEPTION WHEN insufficient_privilege THEN failed:=true; END;
  IF NOT failed THEN RAISE EXCEPTION 'Unauthorized draft creation'; END IF;
  IF has_function_privilege('anon','public.create_erp_sales_document_draft(text,uuid,date,date,text,jsonb)','EXECUTE') THEN RAISE EXCEPTION 'Anon can call sales drafts'; END IF;
  RAISE NOTICE 'Sales draft contract passed: atomic order/invoice, tier mismatch, linked customer, visited customer, unlinked customer, permissions, anon revoke';
END $$;
ROLLBACK;
