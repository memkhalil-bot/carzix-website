-- Management shipment report, not a replacement for weighted-average statutory COGS.
-- Explicit traceability evidence required because stock/custody does not retain lot identity.
CREATE TABLE public.erp_shipment_sale_allocations(
 id uuid PRIMARY KEY, grn_item_id uuid NOT NULL REFERENCES public.goods_receipt_items(id),
 sale_item_id uuid NOT NULL REFERENCES public.sales_invoice_items(id),
 quantity numeric(12,3) NOT NULL CHECK(quantity>0),
 revenue_qar numeric NOT NULL CHECK(revenue_qar>=0), origin_cost_qar numeric NOT NULL CHECK(origin_cost_qar>0),
 evidence text NOT NULL, verified_by uuid NOT NULL REFERENCES public.employees(id), verified_at timestamptz NOT NULL DEFAULT now(),
 UNIQUE(grn_item_id,sale_item_id)
);
CREATE INDEX ON public.erp_shipment_sale_allocations(sale_item_id);
CREATE TABLE public.erp_shipment_expense_links(
 shipment_id uuid NOT NULL REFERENCES public.erp_shipments(id),
 expense_id uuid PRIMARY KEY REFERENCES public.expenses(id),
 amount_qar numeric NOT NULL CHECK(amount_qar>0),
 evidence text NOT NULL, verified_by uuid NOT NULL REFERENCES public.employees(id), verified_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.erp_shipment_sale_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_shipment_expense_links ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_shipment_sale_allocations,public.erp_shipment_expense_links FROM PUBLIC,anon,authenticated;
-- Internal reads only, through permission-checked RPCs.
CREATE FUNCTION public.erp_shipment_profit_options(p_shipment uuid) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.erp_my_employee() IS NULL OR public.erp_has_permission('procurement','view') IS NOT TRUE OR public.erp_has_permission('finance','view') IS NOT TRUE THEN RAISE EXCEPTION 'SHIPMENT_PROFIT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 SELECT jsonb_build_object(
 'receipts',coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM (
  SELECT gi.id,gi.variant_id,gi.description,g.grn_number,gi.batch_number,gi.quantity_received,
   gi.quantity_received-coalesce((SELECT sum(quantity) FROM public.erp_supplier_returns WHERE grn_item_id=gi.id),0)-coalesce((SELECT sum(quantity) FROM public.erp_shipment_sale_allocations WHERE grn_item_id=gi.id),0) available,
   round(gi.unit_cost_usd*si.exchange_rate,4) unit_cost_qar
  FROM public.erp_shipment_purchase_orders l JOIN public.goods_receipts g ON g.po_id=l.po_id AND g.status='confirmed'
  JOIN public.goods_receipt_items gi ON gi.grn_id=g.id JOIN public.supplier_invoices si ON si.grn_id=g.id AND si.currency='QAR' AND si.status<>'cancelled'
  JOIN public.journal_entries j ON j.id=si.journal_entry_id AND j.status='posted' AND j.reference_type='grn_confirm'
  WHERE l.shipment_id=p_shipment AND gi.variant_id IS NOT NULL AND gi.unit_cost_usd>0) r),'[]'::jsonb),
 'sales',coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM (
  SELECT i.id,i.variant_id,i.description,s.invoice_number,s.issue_date,i.quantity,i.line_total,
   i.quantity-coalesce((SELECT sum(quantity) FROM public.erp_shipment_sale_allocations WHERE sale_item_id=i.id),0) available
  FROM public.sales_invoice_items i JOIN public.sales_invoices s ON s.id=i.invoice_id
  WHERE s.status='confirmed' AND s.currency='QAR' AND NOT s.is_test AND s.vat_amount=0 AND s.discount_amount=0
  AND EXISTS(SELECT 1 FROM public.journal_entries j WHERE j.reference_type='sales_invoice' AND j.reference_id=s.id AND j.status='posted')
  AND EXISTS(SELECT 1 FROM public.goods_receipt_items gi JOIN public.goods_receipts g ON g.id=gi.grn_id JOIN public.erp_shipment_purchase_orders l ON l.po_id=g.po_id WHERE l.shipment_id=p_shipment AND gi.variant_id=i.variant_id AND g.status='confirmed')
  AND NOT EXISTS(SELECT 1 FROM public.credit_notes c WHERE c.invoice_id=s.id AND c.status::text NOT IN ('draft','cancelled'))
  AND NOT EXISTS(SELECT 1 FROM public.sales_returns sr WHERE sr.invoice_id=s.id AND sr.status::text NOT IN ('draft','rejected','cancelled'))
  ORDER BY s.issue_date DESC LIMIT 1000) r),'[]'::jsonb),
 'expenses',coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM (
  SELECT e.id,e.expense_number,e.description,e.amount_qar FROM public.expenses e JOIN public.journal_entries j ON j.id=e.journal_entry_id AND j.status='posted'
  WHERE e.status='approved' AND e.amount_qar>0 AND NOT EXISTS(SELECT 1 FROM public.erp_shipment_expense_links l WHERE l.expense_id=e.id)
  ORDER BY e.expense_date DESC LIMIT 1000) r),'[]'::jsonb),
 'linked_expenses',coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM (
  SELECT e.id,e.expense_number,e.description,l.amount_qar,l.evidence FROM public.erp_shipment_expense_links l JOIN public.expenses e ON e.id=l.expense_id WHERE l.shipment_id=p_shipment) r),'[]'::jsonb),
 'allocations',coalesce((SELECT jsonb_agg(to_jsonb(r)) FROM (
  SELECT a.id,a.quantity,a.revenue_qar,a.origin_cost_qar,a.evidence,si.invoice_number,i.description,g.grn_number
  FROM public.erp_shipment_sale_allocations a JOIN public.goods_receipt_items gi ON gi.id=a.grn_item_id JOIN public.goods_receipts g ON g.id=gi.grn_id
  JOIN public.erp_shipment_purchase_orders l ON l.po_id=g.po_id JOIN public.sales_invoice_items i ON i.id=a.sale_item_id JOIN public.sales_invoices si ON si.id=i.invoice_id WHERE l.shipment_id=p_shipment) r),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END $$;
CREATE FUNCTION public.erp_allocate_shipment_sale(p_id uuid,p_shipment uuid,p_grn_item uuid,p_sale_item uuid,p_quantity numeric,p_evidence text,p_confirm boolean)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE gi public.goods_receipt_items%ROWTYPE; g public.goods_receipts%ROWTYPE; si public.supplier_invoices%ROWTYPE; i public.sales_invoice_items%ROWTYPE; s public.sales_invoices%ROWTYPE;
 a public.erp_shipment_sale_allocations%ROWTYPE; actor uuid:=public.erp_my_employee(); used numeric; rev numeric; cost numeric; sold numeric;
BEGIN
 IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('finance','approve') IS NOT TRUE OR public.erp_has_permission('procurement','view') IS NOT TRUE THEN RAISE EXCEPTION 'SHIPMENT_PROFIT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF p_id IS NULL OR p_confirm IS NOT TRUE OR p_quantity IS NULL OR p_quantity<=0 OR p_quantity<>round(p_quantity,3) OR p_quantity::text IN ('NaN','Infinity','-Infinity') OR nullif(btrim(p_evidence),'') IS NULL THEN RAISE EXCEPTION 'SHIPMENT_ALLOCATION_INVALID'; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(p_id::text,203));
 SELECT * INTO a FROM public.erp_shipment_sale_allocations WHERE id=p_id;
 IF FOUND THEN
  IF a.grn_item_id<>p_grn_item OR a.sale_item_id<>p_sale_item OR a.quantity<>p_quantity OR a.evidence<>btrim(p_evidence) THEN RAISE EXCEPTION 'SHIPMENT_ALLOCATION_CONFLICT'; END IF;
  RETURN p_id;
 END IF;
 -- Lock source in the same order as supplier returns.
 SELECT * INTO STRICT si FROM public.supplier_invoices WHERE grn_id=(SELECT grn_id FROM public.goods_receipt_items WHERE id=p_grn_item) AND status<>'cancelled' FOR UPDATE;
 SELECT * INTO STRICT g FROM public.goods_receipts WHERE id=si.grn_id FOR UPDATE;
 SELECT * INTO STRICT gi FROM public.goods_receipt_items WHERE id=p_grn_item AND grn_id=g.id FOR UPDATE;
 SELECT * INTO STRICT s FROM public.sales_invoices WHERE id=(SELECT invoice_id FROM public.sales_invoice_items WHERE id=p_sale_item) FOR UPDATE;
 SELECT * INTO STRICT i FROM public.sales_invoice_items WHERE id=p_sale_item AND invoice_id=s.id FOR UPDATE;
 IF g.status<>'confirmed' OR si.currency<>'QAR' OR si.exchange_rate<=0 OR gi.unit_cost_usd<=0 OR gi.variant_id IS NULL OR gi.variant_id IS DISTINCT FROM i.variant_id
 OR NOT EXISTS(SELECT 1 FROM public.erp_shipment_purchase_orders WHERE shipment_id=p_shipment AND po_id=g.po_id)
 OR NOT EXISTS(SELECT 1 FROM public.journal_entries WHERE id=si.journal_entry_id AND status='posted' AND reference_type='grn_confirm' AND reference_id=si.id)
 OR s.status<>'confirmed' OR s.is_test OR s.currency<>'QAR' OR s.vat_amount<>0 OR s.discount_amount<>0 OR i.line_total<=0 OR i.quantity<=0 OR g.receipt_date>s.issue_date
 OR NOT EXISTS(SELECT 1 FROM public.journal_entries WHERE reference_type='sales_invoice' AND reference_id=s.id AND status='posted')
 OR NOT EXISTS(SELECT 1 FROM public.journal_entries j JOIN public.journal_entry_lines jl ON jl.entry_id=j.id JOIN public.chart_of_accounts ac ON ac.id=jl.account_id
  WHERE j.reference_type='sales_invoice' AND j.reference_id=s.id AND j.status='posted' AND ac.code='4000'
  GROUP BY j.id HAVING sum(jl.credit_amount-jl.debit_amount)=(SELECT sum(line_total) FROM public.sales_invoice_items WHERE invoice_id=s.id))
 OR EXISTS(SELECT 1 FROM public.credit_notes WHERE invoice_id=s.id AND status::text NOT IN ('draft','cancelled'))
 OR EXISTS(SELECT 1 FROM public.sales_returns WHERE invoice_id=s.id AND status::text NOT IN ('draft','rejected','cancelled'))
 THEN RAISE EXCEPTION 'SHIPMENT_ALLOCATION_UNVERIFIED'; END IF;
 -- The normal warehouse invoice must be backed by the exact stock dispatch;
 -- field invoices use their immutable custody cost snapshot instead.
 IF s.invoice_number LIKE 'FIELD-%' THEN
  IF NOT EXISTS(SELECT 1 FROM erp_field_private.invoice_cost_lines cl WHERE cl.invoice_id=s.id AND cl.variant_id=i.variant_id
     AND cl.quantity=(SELECT sum(quantity) FROM public.sales_invoice_items WHERE invoice_id=s.id AND variant_id=i.variant_id))
  THEN RAISE EXCEPTION 'SHIPMENT_ALLOCATION_UNVERIFIED'; END IF;
 ELSE
  IF (SELECT coalesce(sum(-t.quantity),0) FROM public.inventory_transactions t
      WHERE t.txn_type::text='sale' AND t.variant_id=i.variant_id AND
       ((s.dn_id IS NULL AND t.reference_type='sales_invoice' AND t.reference_id=s.id)
        OR (s.dn_id IS NOT NULL AND t.reference_type='delivery_note' AND t.reference_id=s.dn_id)))
     <> (SELECT sum(quantity) FROM public.sales_invoice_items WHERE invoice_id=s.id AND variant_id=i.variant_id)
  THEN RAISE EXCEPTION 'SHIPMENT_ALLOCATION_UNVERIFIED'; END IF;
 END IF;
 SELECT coalesce(sum(quantity),0) INTO used FROM public.erp_shipment_sale_allocations WHERE grn_item_id=gi.id;
 IF used+p_quantity+(SELECT coalesce(sum(quantity),0) FROM public.erp_supplier_returns WHERE grn_item_id=gi.id)>gi.quantity_received THEN RAISE EXCEPTION 'SHIPMENT_ALLOCATION_EXCEEDS_RECEIPT'; END IF;
 SELECT coalesce(sum(quantity),0) INTO sold FROM public.erp_shipment_sale_allocations WHERE sale_item_id=i.id;
 IF sold+p_quantity>i.quantity THEN RAISE EXCEPTION 'SHIPMENT_ALLOCATION_EXCEEDS_SALE'; END IF;
 -- Use cumulative rounding so splitting one invoice line cannot inflate revenue.
 rev:=round(i.line_total*(sold+p_quantity)/i.quantity,3)-round(i.line_total*sold/i.quantity,3);
 cost:=round(gi.unit_cost_usd*si.exchange_rate*(used+p_quantity),3)-round(gi.unit_cost_usd*si.exchange_rate*used,3);
 INSERT INTO public.erp_shipment_sale_allocations(id,grn_item_id,sale_item_id,quantity,revenue_qar,origin_cost_qar,evidence,verified_by)
 VALUES(p_id,gi.id,i.id,p_quantity,rev,cost,btrim(p_evidence),actor);
 RETURN p_id;
END $$;
CREATE FUNCTION public.erp_link_shipment_expense(p_shipment uuid,p_expense uuid,p_evidence text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE e public.expenses%ROWTYPE; actor uuid:=public.erp_my_employee();
BEGIN
 IF auth.uid() IS NULL OR actor IS NULL OR public.erp_has_permission('finance','approve') IS NOT TRUE OR public.erp_has_permission('procurement','view') IS NOT TRUE THEN RAISE EXCEPTION 'SHIPMENT_PROFIT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 IF nullif(btrim(p_evidence),'') IS NULL THEN RAISE EXCEPTION 'SHIPMENT_ALLOCATION_INVALID'; END IF;
 SELECT * INTO STRICT e FROM public.expenses WHERE id=p_expense FOR UPDATE;
 IF e.status<>'approved' OR e.amount_qar<=0 OR NOT EXISTS(SELECT 1 FROM public.journal_entries WHERE id=e.journal_entry_id AND status='posted' AND reference_type='expense' AND reference_id=e.id) THEN RAISE EXCEPTION 'SHIPMENT_ALLOCATION_UNVERIFIED'; END IF;
 INSERT INTO public.erp_shipment_expense_links(shipment_id,expense_id,amount_qar,evidence,verified_by) VALUES(p_shipment,e.id,e.amount_qar,btrim(p_evidence),actor);
END $$;
CREATE FUNCTION public.erp_shipment_profit_summary() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path=pg_catalog,public,pg_temp AS $$
DECLARE result jsonb;
BEGIN
 IF auth.uid() IS NULL OR public.erp_my_employee() IS NULL OR public.erp_has_permission('procurement','view') IS NOT TRUE OR public.erp_has_permission('finance','view') IS NOT TRUE THEN RAISE EXCEPTION 'SHIPMENT_PROFIT_FORBIDDEN' USING ERRCODE='42501'; END IF;
 WITH receipt AS (
  SELECT l.shipment_id,gi.id,gi.quantity_received,round(gi.quantity_received*gi.unit_cost_usd*si.exchange_rate,3) receipt_cost
  FROM public.erp_shipment_purchase_orders l JOIN public.goods_receipts g ON g.po_id=l.po_id AND g.status='confirmed' JOIN public.goods_receipt_items gi ON gi.grn_id=g.id
  JOIN public.supplier_invoices si ON si.grn_id=g.id AND si.status<>'cancelled' AND si.currency='QAR'
  JOIN public.journal_entries j ON j.id=si.journal_entry_id AND j.status='posted' AND j.reference_type='grn_confirm'
 ), ret AS (
  SELECT r.shipment_id,sum(x.quantity) returned_qty,sum(x.credit_qar) returned_cost FROM receipt r JOIN public.erp_supplier_returns x ON x.grn_item_id=r.id AND x.status='posted' GROUP BY r.shipment_id
 ), sold AS (
  SELECT r.shipment_id,sum(a.quantity) sold_qty,sum(a.revenue_qar) revenue,sum(a.origin_cost_qar) cost,
   bool_or(s.status<>'confirmed' OR EXISTS(SELECT 1 FROM public.credit_notes c WHERE c.invoice_id=s.id AND c.status::text NOT IN ('draft','cancelled')) OR EXISTS(SELECT 1 FROM public.sales_returns sr WHERE sr.invoice_id=s.id AND sr.status::text NOT IN ('draft','rejected','cancelled'))) needs_review
  FROM receipt r JOIN public.erp_shipment_sale_allocations a ON a.grn_item_id=r.id JOIN public.sales_invoice_items i ON i.id=a.sale_item_id JOIN public.sales_invoices s ON s.id=i.invoice_id GROUP BY r.shipment_id
 ), goods AS (SELECT shipment_id,sum(quantity_received) qty,sum(receipt_cost) cost FROM receipt GROUP BY shipment_id),
 expense AS (SELECT shipment_id,sum(amount_qar) cost FROM public.erp_shipment_expense_links GROUP BY shipment_id)
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'received_qty',coalesce(g.qty,0),'returned_qty',coalesce(r.returned_qty,0),'allocated_qty',coalesce(a.sold_qty,0),
 'acquisition_cost_qar',coalesce(g.cost,0)-coalesce(r.returned_cost,0),'linked_expenses_qar',coalesce(e.cost,0),
 'allocation_revenue_qar',a.revenue,'allocation_cost_qar',a.cost,
 'gross_profit_qar',CASE WHEN NOT coalesce(a.needs_review,false) THEN a.revenue-a.cost END,
 'contribution_qar',CASE WHEN NOT coalesce(a.needs_review,false) THEN a.revenue-a.cost-coalesce(e.cost,0) END,
 'needs_review',coalesce(a.needs_review,false),'unallocated_qty',coalesce(g.qty,0)-coalesce(r.returned_qty,0)-coalesce(a.sold_qty,0))), '[]'::jsonb)
 INTO result FROM public.erp_shipments s LEFT JOIN goods g ON g.shipment_id=s.id LEFT JOIN ret r ON r.shipment_id=s.id LEFT JOIN sold a ON a.shipment_id=s.id LEFT JOIN expense e ON e.shipment_id=s.id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.erp_shipment_profit_options(uuid),public.erp_allocate_shipment_sale(uuid,uuid,uuid,uuid,numeric,text,boolean),public.erp_link_shipment_expense(uuid,uuid,text),public.erp_shipment_profit_summary() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_shipment_profit_options(uuid),public.erp_allocate_shipment_sale(uuid,uuid,uuid,uuid,numeric,text,boolean),public.erp_link_shipment_expense(uuid,uuid,text),public.erp_shipment_profit_summary() TO authenticated;
