-- Shipment tracking is a grouping of real procurement documents, not a new ledger.
-- A purchase order may belong to only one shipment until split-lot allocation exists.
CREATE TABLE public.erp_shipments (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 reference text NOT NULL UNIQUE CHECK (btrim(reference)<>'' AND length(reference)<=100),
 container_number text CHECK (length(container_number)<=100),
 expected_arrival date,
 notes text CHECK (length(notes)<=2000),
 created_by uuid NOT NULL REFERENCES public.employees(id) ON DELETE RESTRICT,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.erp_shipment_purchase_orders (
 shipment_id uuid NOT NULL REFERENCES public.erp_shipments(id) ON DELETE RESTRICT,
 po_id uuid NOT NULL UNIQUE REFERENCES public.purchase_orders(id) ON DELETE RESTRICT,
 PRIMARY KEY(shipment_id,po_id)
);
ALTER TABLE public.erp_shipments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_shipment_purchase_orders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.erp_shipments,public.erp_shipment_purchase_orders FROM PUBLIC,anon,authenticated;
CREATE POLICY shipment_read ON public.erp_shipments FOR SELECT TO authenticated USING(public.erp_has_permission('procurement','view'));
CREATE POLICY shipment_po_read ON public.erp_shipment_purchase_orders FOR SELECT TO authenticated USING(public.erp_has_permission('procurement','view'));
GRANT SELECT ON public.erp_shipments,public.erp_shipment_purchase_orders TO authenticated;

CREATE FUNCTION public.erp_register_shipment(p_reference text,p_container text,p_expected date,p_notes text,p_po_ids uuid[])
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path TO '' AS $$
DECLARE actor uuid:=public.erp_my_employee(); sid uuid;
BEGIN
 IF actor IS NULL OR NOT public.erp_has_permission('procurement','create') OR NOT public.erp_has_permission('procurement','view') THEN
 RAISE EXCEPTION 'Shipment creation denied' USING ERRCODE='42501'; END IF;
 IF coalesce(cardinality(p_po_ids),0)=0 OR EXISTS(SELECT 1 FROM unnest(p_po_ids) AS po_id WHERE po_id IS NULL)
 OR (SELECT count(DISTINCT x) FROM unnest(p_po_ids) x)<>cardinality(p_po_ids) THEN RAISE EXCEPTION 'Choose distinct purchase orders'; END IF;
 IF (SELECT count(*) FROM public.purchase_orders po WHERE po.id=ANY(p_po_ids) AND po.status='approved')<>cardinality(p_po_ids) THEN
 RAISE EXCEPTION 'Choose approved purchase orders'; END IF;
 INSERT INTO public.erp_shipments(reference,container_number,expected_arrival,notes,created_by)
 VALUES(btrim(p_reference),nullif(btrim(p_container),''),p_expected,nullif(btrim(p_notes),''),actor) RETURNING id INTO sid;
 INSERT INTO public.erp_shipment_purchase_orders(shipment_id,po_id) SELECT sid,x FROM unnest(p_po_ids) x;
 RETURN sid;
END $$;
REVOKE ALL ON FUNCTION public.erp_register_shipment(text,text,date,text,uuid[]) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_register_shipment(text,text,date,text,uuid[]) TO authenticated;

CREATE FUNCTION public.erp_shipment_overview() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path TO '' AS $$
DECLARE can_finance boolean:=public.erp_has_permission('finance','view'); result jsonb;
BEGIN
 IF public.erp_my_employee() IS NULL OR NOT public.erp_has_permission('procurement','view') THEN RAISE EXCEPTION 'Shipment access denied' USING ERRCODE='42501'; END IF;
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC),'[]'::jsonb) INTO result FROM (
 SELECT s.id,s.reference,s.container_number,s.expected_arrival,s.notes,s.created_at,
   (SELECT jsonb_agg(jsonb_build_object('id',po.id,'number',po.po_number,'status',po.status)) FROM public.erp_shipment_purchase_orders l JOIN public.purchase_orders po ON po.id=l.po_id WHERE l.shipment_id=s.id) purchase_orders,
   (SELECT count(*) FROM public.goods_receipts g JOIN public.erp_shipment_purchase_orders l ON l.po_id=g.po_id WHERE l.shipment_id=s.id AND g.status='confirmed') confirmed_receipts,
   CASE WHEN can_finance THEN (SELECT coalesce(sum(po.total_amount*CASE WHEN po.currency='QAR' THEN 1 ELSE po.exchange_rate END),0) FROM public.purchase_orders po JOIN public.erp_shipment_purchase_orders l ON l.po_id=po.id WHERE l.shipment_id=s.id AND po.status NOT IN ('cancelled','rejected')) END order_total_qar,
   CASE WHEN can_finance THEN (SELECT coalesce(sum(si.total_amount*CASE WHEN si.currency='QAR' THEN 1 ELSE si.exchange_rate END),0) FROM public.supplier_invoices si JOIN public.journal_entries j ON j.id=si.journal_entry_id AND j.status='posted'
     WHERE si.status<>'cancelled' AND EXISTS(SELECT 1 FROM public.erp_shipment_purchase_orders l WHERE l.shipment_id=s.id AND (l.po_id=si.po_id OR (si.po_id IS NULL AND l.po_id=(SELECT g.po_id FROM public.goods_receipts g WHERE g.id=si.grn_id))))) END posted_invoice_qar,
   CASE WHEN can_finance THEN (SELECT coalesce(sum(si.amount_due*CASE WHEN si.currency='QAR' THEN 1 ELSE si.exchange_rate END),0) FROM public.supplier_invoices si JOIN public.journal_entries j ON j.id=si.journal_entry_id AND j.status='posted'
     WHERE si.status<>'cancelled' AND EXISTS(SELECT 1 FROM public.erp_shipment_purchase_orders l WHERE l.shipment_id=s.id AND (l.po_id=si.po_id OR (si.po_id IS NULL AND l.po_id=(SELECT g.po_id FROM public.goods_receipts g WHERE g.id=si.grn_id))))) END outstanding_qar,
   CASE WHEN can_finance THEN (SELECT coalesce(sum(a.remaining_qar),0) FROM public.supplier_advances a JOIN public.erp_shipment_purchase_orders l ON l.po_id=a.po_id JOIN public.journal_entries j ON j.id=a.journal_entry_id AND j.status='posted' WHERE l.shipment_id=s.id) END unused_advance_qar
 FROM public.erp_shipments s) r;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.erp_shipment_overview() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.erp_shipment_overview() TO authenticated;
