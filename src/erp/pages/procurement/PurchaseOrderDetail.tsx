import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ArrowLeft, Printer, Trash2, Package, Truck } from 'lucide-react';
import { SupplierAdvancePanel } from '../../components/procurement/SupplierAdvancePanel';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fetchPurchaseOrder, fetchGoodsReceiptsByPO, deletePurchaseOrder, linkDraftPurchaseItem } from '../../api/procurement';
import { fetchAllVariants } from '../../api/products';
import { procurementError } from '../../lib/procurementValidation';
import { fmtDate } from '../../lib/format';
import type { PurchaseOrder, PurchaseOrderLine, GoodsReceipt } from '../../api/types';

type TabId = 'lines' | 'receipts';

function fmtAmt(amount: number, currency: string): string {
  return `${currency} ${Number(amount).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

type PODetail = PurchaseOrder & {
  suppliers?: { id: string; name: string; name_ar: string | null; supplier_number: string; phone?: string; email?: string; country?: string };
  purchase_order_items?: PurchaseOrderLine[];
};

export function PurchaseOrderDetail() {
  const { id } = useParams<{ id: string }>();
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const ar = isAr;
  const { hasPermission } = useAuth();

  const [po, setPo] = useState<PODetail | null>(null);
  const [grns, setGrns] = useState<GoodsReceipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabId>('lines');
  const [err, setErr] = useState('');
  const [msg, setMsg] = useState('');
  const [deleteDialog, setDeleteDialog] = useState(false);
  const [variants, setVariants] = useState<Awaited<ReturnType<typeof fetchAllVariants>>>([]);
  const [linkSelections, setLinkSelections] = useState<Record<string,string>>({});
  const [linking, setLinking] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const load = () => {
    if (!id) return;
    setLoading(true);
    Promise.all([fetchPurchaseOrder(id), fetchGoodsReceiptsByPO(id)])
      .then(([order, receipts]) => {
        setPo(order as PODetail);
        setGrns(receipts);
      })
      .catch(e => setErr(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, [id]);
  useEffect(() => {
    if (hasPermission('procurement','edit')) fetchAllVariants().then(setVariants).catch(e => setMsg(procurementError(e, ar)));
  }, [id, ar]);
  const linkItem = async (itemId: string) => {
    const variantId=linkSelections[itemId];
    if (!variantId) return;
    setLinking(itemId); setMsg('');
    try {
      await linkDraftPurchaseItem(itemId, variantId);
      const [order, receipts] = await Promise.all([fetchPurchaseOrder(id ?? ''), fetchGoodsReceiptsByPO(id ?? '')]);
      setPo(order as PODetail); setGrns(receipts);
    } catch (e) { setMsg(procurementError(e, ar)); }
    finally { setLinking(null); }
  };

  const handleDelete = async () => {
    if (!po) return;
    setDeleting(true);
    try {
      await deletePurchaseOrder(po.id);
      navigate('/erp/procurement/purchase-orders');
    } catch (e: any) { setMsg(e.message); }
    finally { setDeleting(false); setDeleteDialog(false); }
  };

  const handlePrint = () => {
    if (!po) return;
    const ar_ = ar;
    const sup = po.suppliers;
    const items: PurchaseOrderLine[] = po.purchase_order_items ?? [];
    const lbl = (a: string, b: string) => ar_ ? a : b;

    const rows = items.map(i => {
      const pv = i.product_variants;
      const name = pv?.products ? (ar_ ? (pv.products.name_ar ?? pv.products.name) : pv.products.name) : (i.description ?? '—');
      return `<tr>
        <td>${name}</td>
        <td>${pv?.sku ?? ''}</td>
        <td style="text-align:end">${Number(i.quantity_ordered).toLocaleString()}</td>
        <td style="text-align:end">${Number(i.quantity_received).toLocaleString()}</td>
        <td style="text-align:end">${fmtAmt(i.unit_cost, po.currency)}</td>
        <td style="text-align:end">${fmtAmt(i.line_total, po.currency)}</td>
      </tr>`;
    }).join('');

    const html = `<!DOCTYPE html><html dir="${ar_ ? 'rtl' : 'ltr'}"><head>
      <meta charset="utf-8"/>
      <style>
        body{font-family:Arial,sans-serif;margin:40px;color:#111;font-size:13px}
        .header{display:flex;justify-content:space-between;margin-bottom:24px}
        .title{font-size:20px;font-weight:bold;margin-bottom:4px}
        table{width:100%;border-collapse:collapse;margin-top:16px}
        th{background:#0F4C75;color:white;padding:8px;text-align:start;font-size:12px}
        td{border-bottom:1px solid #eee;padding:8px;font-size:12px}
        .total{font-weight:bold;text-align:end;padding-top:8px}
        .meta{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-bottom:16px;font-size:12px}
        .meta-label{color:#64748B}
      </style>
    </head><body>
      <div class="header">
        <div>
          <div class="title">${lbl('أمر شراء', 'Purchase Order')}: ${po.po_number}</div>
          <div>${lbl('المورد', 'Supplier')}: ${ar_ ? (sup?.name_ar ?? sup?.name ?? '') : (sup?.name ?? '')}</div>
        </div>
        <div style="text-align:end">
          <div>${lbl('الحالة', 'Status')}: ${po.status}</div>
          <div>${lbl('تاريخ الطلب', 'Order Date')}: ${fmtDate(po.order_date)}</div>
        </div>
      </div>
      <div class="meta">
        <div><span class="meta-label">${lbl('العملة', 'Currency')}: </span>${po.currency}</div>
        ${po.expected_date ? `<div><span class="meta-label">${lbl('تاريخ التسليم المتوقع', 'Expected Delivery')}: </span>${fmtDate(po.expected_date)}</div>` : ''}
      </div>
      <table>
        <thead><tr>
          <th>${lbl('المنتج', 'Product')}</th>
          <th>SKU</th>
          <th style="text-align:end">${lbl('الكمية', 'Qty')}</th>
          <th style="text-align:end">${lbl('المستلم', 'Received')}</th>
          <th style="text-align:end">${lbl('سعر الوحدة', 'Unit Cost')}</th>
          <th style="text-align:end">${lbl('الإجمالي', 'Total')}</th>
        </tr></thead>
        <tbody>${rows}</tbody>
      </table>
      <div class="total">${lbl('إجمالي الطلب', 'Order Total')}: ${fmtAmt(po.total_amount, po.currency)}</div>
    </body></html>`;

    const win = window.open('', '_blank');
    if (win) { win.document.write(html); win.document.close(); win.print(); }
  };

  const tabs: { id: TabId; labelEn: string; labelAr: string }[] = [
    { id: 'lines', labelEn: 'Line Items', labelAr: 'الأصناف' },
    { id: 'receipts', labelEn: 'Goods Receipts', labelAr: 'إيصالات الاستلام' },
  ];

  if (loading) {
    return (
      <Shell title={ar ? 'تفاصيل أمر الشراء' : 'Purchase Order Detail'}>
        <div className="flex items-center justify-center h-64 text-erp-muted">
          {ar ? 'جاري التحميل...' : 'Loading...'}
        </div>
      </Shell>
    );
  }

  if (err || !po) {
    return (
      <Shell title={ar ? 'تفاصيل أمر الشراء' : 'Purchase Order Detail'}>
        <div className="text-red-600 text-sm p-4">{err || (ar ? 'أمر الشراء غير موجود' : 'Purchase order not found')}</div>
      </Shell>
    );
  }

  const lines: PurchaseOrderLine[] = po.purchase_order_items ?? [];
  const totalReceived = lines.reduce((s, l) => s + l.quantity_received, 0);
  const totalOrdered = lines.reduce((s, l) => s + l.quantity_ordered, 0);
  const receivePct = totalOrdered > 0 ? Math.round((totalReceived / totalOrdered) * 100) : 0;
  const canDelete = po.status === 'draft' && hasPermission('procurement', 'delete');
  const sup = po.suppliers;

  /* ------------------------------------------------------------------ */
  /* Lines columns                                                        */
  /* ------------------------------------------------------------------ */
  const lineCols: Column<PurchaseOrderLine>[] = [
    {
      key: 'variant_id', header: ar ? 'المنتج' : 'Product',
      render: l => {
        const pv = l.product_variants;
        const name = pv?.products ? (ar ? (pv.products.name_ar ?? pv.products.name) : pv.products.name) : (l.description ?? '—');
        return (
          <div>
            <div className="font-medium text-erp-text text-sm">{name}</div>
            {pv && <div className="text-xs text-erp-muted font-mono">{pv.sku} · {pv.size}</div>}
            {!l.variant_id && <div className="mt-1 space-y-1">
              <p className="text-xs text-amber-700">{ar ? 'غير مربوط بالمخزون' : 'Not linked to stock'}</p>
              {hasPermission('procurement','edit') && l.quantity_received === 0 && !['cancelled','rejected'].includes(po.status) &&
                <div className="flex flex-wrap items-center gap-1" onClick={e => e.stopPropagation()}>
                  <select aria-label={ar ? 'اختر صنف المخزون' : 'Select stock item'} className="max-w-60 rounded border border-erp-border px-1 py-1 text-xs"
                    value={linkSelections[l.id] ?? ''} onChange={e => setLinkSelections(prev => ({...prev, [l.id]: e.target.value}))}>
                    <option value="">{ar ? 'اختر الصنف والحجم' : 'Select SKU / size'}</option>
                    {variants.map(v => <option key={v.id} value={v.id}>{ar ? v.products?.name_ar || v.products?.name : v.products?.name} — {v.size} ({v.sku})</option>)}
                  </select>
                  <button type="button" disabled={!linkSelections[l.id] || linking !== null} onClick={() => linkItem(l.id)}
                    className="rounded bg-erp-primary px-2 py-1 text-xs text-white disabled:opacity-50">{ar ? 'ربط' : 'Link'}</button>
                </div>}
            </div>}
          </div>
        );
      },
    },
    {
      key: 'quantity_ordered', header: ar ? 'الكمية المطلوبة' : 'Qty Ordered',
      className: 'text-end', render: l => l.quantity_ordered.toLocaleString(),
    },
    {
      key: 'quantity_received', header: ar ? 'المستلم' : 'Received',
      className: 'text-end',
      render: l => {
        const pct = l.quantity_ordered > 0 ? (l.quantity_received / l.quantity_ordered) * 100 : 0;
        return (
          <span className={pct >= 100 ? 'text-green-700 font-semibold' : pct > 0 ? 'text-yellow-700' : 'text-erp-muted'}>
            {l.quantity_received.toLocaleString()}
          </span>
        );
      },
    },
    {
      key: 'unit_cost', header: ar ? 'سعر الوحدة' : 'Unit Cost',
      className: 'text-end', render: l => fmtAmt(l.unit_cost, po.currency),
    },
    {
      key: 'line_total', header: ar ? 'الإجمالي' : 'Total',
      className: 'text-end font-semibold', render: l => fmtAmt(l.line_total, po.currency),
    },
  ];

  /* ------------------------------------------------------------------ */
  /* GRN columns                                                          */
  /* ------------------------------------------------------------------ */
  const grnCols: Column<GoodsReceipt>[] = [
    {
      key: 'grn_number', header: ar ? 'رقم الإيصال' : 'GRN #',
      render: g => <span className="font-mono text-sm">{g.grn_number}</span>,
    },
    { key: 'receipt_date', header: ar ? 'تاريخ الاستلام' : 'Receipt Date', render: g => fmtDate(g.receipt_date) },
    {
      key: 'created_at', header: ar ? 'تاريخ الإنشاء' : 'Created',
      render: g => fmtDate(g.created_at),
    },
    {
      key: 'notes', header: ar ? 'ملاحظات' : 'Notes',
      render: g => g.notes ? <span className="text-sm text-erp-muted">{g.notes}</span> : '—',
    },
  ];

  return (
    <Shell title={`${ar ? 'أمر شراء' : 'PO'} ${po.po_number}`}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 px-4 py-2 rounded-lg">{msg}</div>}

        {/* Back + header */}
        <div className="flex flex-wrap items-center gap-3">
          <button onClick={() => navigate('/erp/procurement/purchase-orders')}
            className="p-1.5 rounded-lg hover:bg-gray-100 text-erp-muted hover:text-erp-text transition-colors">
            <ArrowLeft size={18} />
          </button>
          <div className="flex-1 min-w-0">
            <h1 className="text-xl font-bold text-erp-text">{po.po_number}</h1>
            <p className="text-sm text-erp-muted">{ar ? (sup?.name_ar ?? sup?.name) : sup?.name}</p>
          </div>
          <StatusPill status={po.status} lang={lang} />

          <div className="flex items-center gap-2">
            <button onClick={handlePrint}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-erp-border text-sm text-erp-text hover:bg-gray-50">
              <Printer size={14} /> {ar ? 'طباعة' : 'Print'}
            </button>
            {canDelete && (
              <button onClick={() => setDeleteDialog(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-sm text-red-600 hover:bg-red-50">
                <Trash2 size={14} /> {ar ? 'حذف' : 'Delete'}
              </button>
            )}
          </div>
        </div>

        {/* Summary cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <div className="bg-white rounded-xl border border-erp-border p-3">
            <div className="text-xs text-erp-muted mb-0.5">{ar ? 'إجمالي الطلب' : 'Order Total'}</div>
            <div className="text-lg font-bold text-erp-text">{fmtAmt(po.total_amount, po.currency)}</div>
          </div>
          <div className="bg-white rounded-xl border border-erp-border p-3">
            <div className="text-xs text-erp-muted mb-0.5">{ar ? 'عدد الأصناف' : 'Line Items'}</div>
            <div className="text-lg font-semibold text-erp-text">{lines.length}</div>
          </div>
          <div className="bg-white rounded-xl border border-erp-border p-3">
            <div className="text-xs text-erp-muted mb-0.5">{ar ? 'نسبة الاستلام' : 'Receipt Progress'}</div>
            <div className="flex items-center gap-2">
              <div className="text-lg font-semibold text-erp-text">{receivePct}%</div>
              <div className="flex-1 bg-gray-100 rounded-full h-2 overflow-hidden">
                <div className="h-full rounded-full transition-all"
                  style={{ width: `${receivePct}%`, backgroundColor: receivePct >= 100 ? '#16a34a' : '#0F4C75' }} />
              </div>
            </div>
          </div>
          <div className="bg-white rounded-xl border border-erp-border p-3">
            <div className="text-xs text-erp-muted mb-0.5">{ar ? 'إيصالات الاستلام' : 'GRNs'}</div>
            <div className="text-lg font-semibold text-erp-text">{grns.length}</div>
          </div>
        </div>

        {/* Details panel */}
        <div className="bg-white rounded-xl border border-erp-border p-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-sm">
          <div>
            <div className="text-erp-muted text-xs mb-0.5">{ar ? 'المورد' : 'Supplier'}</div>
            <div className="font-medium">{ar ? (sup?.name_ar ?? sup?.name) : sup?.name}</div>
            {sup?.supplier_number && <div className="text-xs text-erp-muted font-mono">{sup.supplier_number}</div>}
          </div>
          <div>
            <div className="text-erp-muted text-xs mb-0.5">{ar ? 'تاريخ الطلب' : 'Order Date'}</div>
            <div className="font-medium">{fmtDate(po.order_date)}</div>
          </div>
          <div>
            <div className="text-erp-muted text-xs mb-0.5">{ar ? 'تاريخ التسليم المتوقع' : 'Expected Delivery'}</div>
            <div className="font-medium">{po.expected_date ? fmtDate(po.expected_date) : '—'}</div>
          </div>
          <div>
            <div className="text-erp-muted text-xs mb-0.5">{ar ? 'العملة' : 'Currency'}</div>
            <div className="font-medium">{po.currency}</div>
          </div>
        </div>

        <SupplierAdvancePanel poId={po.id} orderStatus={po.status} />
        {/* Tabs */}
        <div className="flex gap-1 border-b border-erp-border">
          {tabs.map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-sm font-medium transition-colors border-b-2 -mb-px flex items-center gap-1.5 ${
                tab === t.id
                  ? 'border-erp-primary text-erp-primary'
                  : 'border-transparent text-erp-muted hover:text-erp-text'
              }`}>
              {t.id === 'lines' ? <Package size={13} /> : <Truck size={13} />}
              {ar ? t.labelAr : t.labelEn}
              <span className={`text-xs rounded-full px-1.5 py-0 ${tab === t.id ? 'bg-erp-primary/10 text-erp-primary' : 'bg-gray-100 text-erp-muted'}`}>
                {t.id === 'lines' ? lines.length : grns.length}
              </span>
            </button>
          ))}
        </div>

        {/* Lines tab */}
        {tab === 'lines' && (
          <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
            <DataTable data={lines} columns={lineCols} keyField="id"
              loading={false} emptyMessage={ar ? 'لا توجد أصناف' : 'No line items'}
              lang={lang} defaultPageSize={25} />
            <div className="border-t border-erp-border px-4 py-3 flex justify-end text-sm">
              <div className="flex gap-8">
                <span className="font-semibold text-erp-text">{ar ? 'إجمالي الطلب' : 'Order Total'}</span>
                <span className="font-bold text-erp-text tabular-nums">{fmtAmt(po.total_amount, po.currency)}</span>
              </div>
            </div>
          </div>
        )}

        {/* GRNs tab */}
        {tab === 'receipts' && (
          <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
            <DataTable data={grns} columns={grnCols} keyField="id"
              loading={false} emptyMessage={ar ? 'لا توجد إيصالات استلام لهذا الطلب' : 'No goods receipts for this order'}
              lang={lang} defaultPageSize={25} />
          </div>
        )}
      </div>

      {/* Delete Confirm */}
      <ConfirmDialog
        open={deleteDialog}
        title={ar ? 'حذف أمر الشراء' : 'Delete Purchase Order'}
        message={ar
          ? `هل أنت متأكد من حذف أمر الشراء ${po.po_number}؟ لا يمكن التراجع عن هذا الإجراء.`
          : `Are you sure you want to delete PO ${po.po_number}? This cannot be undone.`}
        confirmLabel={ar ? 'حذف' : 'Delete'}
        onConfirm={handleDelete}
        onClose={() => setDeleteDialog(false)}
        loading={deleting}
      />
    </Shell>
  );
}
