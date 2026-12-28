import { useEffect, useState } from 'react';
import { Plus, Package, FileText, Truck, XCircle, CheckSquare } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchSalesOrders, createSalesOrder, convertOrderToInvoice, createDnFromOrder, cancelSalesOrder, closeSalesOrder } from '../../api/sales';
import { reserveStock } from '../../api/inventory';
import { fetchCustomers } from '../../api/customers';
import { fetchAllVariants } from '../../api/products';
import { fetchWarehouses } from '../../api/procurement';
import type { SalesOrder } from '../../api/types';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';
import { useLocation } from 'wouter';

interface LineItem { variant_id: string; quantity_ordered: number; unit_price: number; discount_pct: number; }
interface Warehouse { id: string; name: string; name_ar: string | null; }

export function SalesOrderList() {
  const { lang, isAr } = useLang();
  const [, navigate] = useLocation();
  const [rows, setRows] = useState<SalesOrder[]>([]);
  const [customers, setCustomers] = useState<any[]>([]);
  const [variants, setVariants] = useState<any[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [reserveTarget, setReserveTarget] = useState<SalesOrder | null>(null);
  const [reserveWarehouseId, setReserveWarehouseId] = useState('');
  const [form, setForm] = useState({ customer_id: '', order_date: todayISO(), required_date: '', notes: '' });
  const [items, setItems] = useState<LineItem[]>([{ variant_id: '', quantity_ordered: 1, unit_price: 0, discount_pct: 0 }]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [converting, setConverting] = useState<string | null>(null);
  const [cancelTarget, setCancelTarget] = useState<SalesOrder | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelling, setCancelling] = useState(false);
  const [closingTarget, setClosingTarget] = useState<SalesOrder | null>(null);
  const [closing, setClosing] = useState(false);
  const [creatingDn, setCreatingDn] = useState<string | null>(null);

  const load = () => {
    setLoading(true);
    Promise.all([fetchSalesOrders(), fetchCustomers(), fetchAllVariants(), fetchWarehouses()])
      .then(([so, c, v, wh]) => { setRows(so); setCustomers(c); setVariants(v); setWarehouses(wh); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    const rr = r as any;
    if (q && !rr.order_number?.toLowerCase().includes(q) && !(r.customers as any)?.name?.toLowerCase().includes(q)) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (dateFrom && r.order_date < dateFrom) return false;
    if (dateTo && r.order_date > dateTo) return false;
    return true;
  });

  const lineTotal = (i: LineItem) => i.quantity_ordered * i.unit_price * (1 - i.discount_pct / 100);
  const subtotal = items.reduce((s, i) => s + lineTotal(i), 0);
  const selectedCustomer = customers.find(c => c.id === form.customer_id);
  const creditLimitWarning = selectedCustomer?.credit_limit > 0 && subtotal > selectedCustomer.credit_limit;
  const updateLine = (i: number, patch: Partial<LineItem>) => setItems(p => p.map((l, idx) => idx === i ? { ...l, ...patch } : l));
  const addLine = () => setItems(p => [...p, { variant_id: '', quantity_ordered: 1, unit_price: 0, discount_pct: 0 }]);
  const removeLine = (i: number) => setItems(p => p.filter((_, idx) => idx !== i));

  const handleCreate = async () => {
    if (!form.customer_id) return;
    const validItems = items.filter(i => i.variant_id && i.quantity_ordered > 0);
    if (!validItems.length) return;
    setSaving(true);
    try {
      await createSalesOrder({
        customer_id: form.customer_id,
        expected_delivery: form.required_date || undefined,
        notes: form.notes || undefined,
        items: validItems,
      });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleReserve = async () => {
    if (!reserveTarget) return;
    const warehouseId = reserveWarehouseId || warehouses[0]?.id || '';
    if (!warehouseId) { setMsg(isAr ? 'يرجى اختيار المستودع' : 'Please select a warehouse'); return; }
    setSaving(true);
    try {
      const lines = ((reserveTarget as any).sales_order_items as any[]) || [];
      for (const line of lines) {
        await reserveStock({ orderItemId: line.id, warehouseId, quantity: line.quantity_ordered ?? line.quantity });
      }
      setReserveTarget(null);
      setReserveWarehouseId('');
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleConvertToInvoice = async (id: string) => {
    if (converting) return;
    setConverting(id);
    // Default due date = 30 days from today
    const due = new Date(); due.setDate(due.getDate() + 30);
    const dueDate = due.toISOString().slice(0, 10);
    try {
      await convertOrderToInvoice(id, dueDate);
      load();
      navigate('/erp/sales/invoices');
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setConverting(null);
    }
  };

  const handleCreateDn = async (id: string) => {
    if (creatingDn) return;
    setCreatingDn(id);
    try {
      await createDnFromOrder(id);
      load();
      navigate('/erp/sales/delivery-notes');
    } catch (e: any) { setMsg(e.message); }
    finally { setCreatingDn(null); }
  };

  const handleCancel = async () => {
    if (!cancelTarget) return;
    setCancelling(true);
    try {
      await cancelSalesOrder(cancelTarget.id, cancelReason);
      setCancelTarget(null);
      setCancelReason('');
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setCancelling(false); }
  };

  const handleClose = async () => {
    if (!closingTarget) return;
    setClosing(true);
    try {
      await closeSalesOrder(closingTarget.id);
      setClosingTarget(null);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setClosing(false); }
  };

  const columns: Column<SalesOrder>[] = [
    { key: 'id', header: lang === 'ar' ? 'رقم الطلب' : 'Order #', sortable: false, render: r => r.order_number || '—' },
    { key: 'customer_id', header: t('sales.customer', lang), render: r => { const c = r.customers as any; return isAr ? c?.name_ar || c?.name || '—' : c?.name || '—'; } },
    { key: 'order_date', header: lang === 'ar' ? 'تاريخ الطلب' : 'Order Date', render: r => fmtDate(r.order_date) },
    { key: 'order_date', header: lang === 'ar' ? 'تاريخ التسليم' : 'Required', render: r => { const rr = r as any; return rr.requested_date ? fmtDate(rr.requested_date) : '—'; } },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} lang={lang} /> },
    { key: 'total_amount', header: t('common.total', lang), align: 'right', render: r => fmtQAR(r.total_amount || 0) },
    { key: 'id', header: t('common.actions', lang), render: r => (
      <div className="flex flex-wrap items-center gap-2">
        {r.status === 'confirmed' && (
          <button onClick={e => { e.stopPropagation(); setReserveTarget(r); }}
            className="inline-flex items-center gap-1 text-xs text-orange-600 hover:underline">
            <Package size={12} />{lang === 'ar' ? 'حجز' : 'Reserve'}
          </button>
        )}
        {(r.status === 'draft' || r.status === 'confirmed') && (
          <button onClick={e => { e.stopPropagation(); void handleCreateDn(r.id); }}
            disabled={creatingDn === r.id}
            className="inline-flex items-center gap-1 text-xs text-green-600 hover:underline disabled:opacity-50">
            {creatingDn === r.id
              ? <span className="w-3 h-3 border-2 border-green-600 border-t-transparent rounded-full animate-spin" />
              : <Truck size={12} />}
            {lang === 'ar' ? 'مذكرة تسليم' : 'Create DN'}
          </button>
        )}
        {(r.status === 'draft' || r.status === 'confirmed') && (
          <button onClick={e => { e.stopPropagation(); void handleConvertToInvoice(r.id); }}
            disabled={converting === r.id}
            className="inline-flex items-center gap-1 text-xs text-erp-primary hover:underline disabled:opacity-50">
            {converting === r.id
              ? <span className="w-3 h-3 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" />
              : <FileText size={12} />}
            {lang === 'ar' ? 'فاتورة' : 'Invoice'}
          </button>
        )}
        {(r.status === 'confirmed') && (
          <button onClick={e => { e.stopPropagation(); setClosingTarget(r); }}
            className="inline-flex items-center gap-1 text-xs text-erp-muted hover:underline">
            <CheckSquare size={12} />{lang === 'ar' ? 'إغلاق' : 'Close'}
          </button>
        )}
        {(r.status === 'draft' || r.status === 'confirmed') && (
          <button onClick={e => { e.stopPropagation(); setCancelReason(''); setCancelTarget(r); }}
            className="inline-flex items-center gap-1 text-xs text-red-500 hover:underline">
            <XCircle size={12} />{lang === 'ar' ? 'إلغاء' : 'Cancel'}
          </button>
        )}
      </div>
    )},
  ];

  return (
    <Shell title={lang === 'ar' ? 'أوامر البيع' : 'Sales Orders'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} />
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="draft">{isAr ? 'مسودة' : 'Draft'}</option>
              <option value="confirmed">{isAr ? 'مؤكد' : 'Confirmed'}</option>
              <option value="delivered">{isAr ? 'مُسلَّم' : 'Delivered'}</option>
              <option value="cancelled">{isAr ? 'ملغي' : 'Cancelled'}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={isAr ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={isAr ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </div>
          <button onClick={() => { setForm({ customer_id: '', order_date: todayISO(), required_date: '', notes: '' }); setItems([{ variant_id: '', quantity_ordered: 1, unit_price: 0, discount_pct: 0 }]); setMsg(''); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {lang === 'ar' ? 'أمر بيع جديد' : 'New Order'}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="sales-orders" lang={lang} onRowClick={(row: any) => navigate(`/erp/sales/orders/${row.id}`)} />
      </div>

      <Drawer open={!!reserveTarget} onClose={() => { setReserveTarget(null); setReserveWarehouseId(''); }}
        title={lang === 'ar' ? 'حجز المخزون' : 'Reserve Stock'} width="w-[380px]"
        footer={<>
          <button onClick={() => { setReserveTarget(null); setReserveWarehouseId(''); }} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleReserve} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : (isAr ? 'حجز' : 'Reserve')}</button>
        </>}>
        <div className="space-y-3">
          <p className="text-sm text-erp-muted">{isAr ? `حجز مخزون أمر البيع ${reserveTarget?.order_number}` : `Reserve stock for order ${reserveTarget?.order_number}`}</p>
          <FormField as="select" label={isAr ? 'المستودع' : 'Warehouse'} required value={reserveWarehouseId} onChange={e => setReserveWarehouseId(e.target.value)}>
            <option value="">—</option>
            {warehouses.map(w => <option key={w.id} value={w.id}>{isAr ? w.name_ar || w.name : w.name}</option>)}
          </FormField>
        </div>
      </Drawer>

      <ConfirmDialog open={!!closingTarget} onClose={() => setClosingTarget(null)} onConfirm={handleClose} loading={closing}
        title={lang === 'ar' ? 'إغلاق الطلب' : 'Close Order'}
        message={lang === 'ar' ? `هل تريد إغلاق الطلب ${(closingTarget as any)?.order_number} وأرشفته؟` : `Archive and close order ${(closingTarget as any)?.order_number}?`}
        confirmLabel={lang === 'ar' ? 'إغلاق' : 'Close Order'} />

      <Drawer open={!!cancelTarget} onClose={() => { setCancelTarget(null); setCancelReason(''); }}
        title={lang === 'ar' ? 'إلغاء أمر البيع' : 'Cancel Sales Order'} width="w-[420px]"
        footer={<>
          <button onClick={() => { setCancelTarget(null); setCancelReason(''); }}
            className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">
            {t('common.cancel', lang)}
          </button>
          <button onClick={handleCancel} disabled={cancelling}
            className="px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium disabled:opacity-50">
            {cancelling ? t('common.loading', lang) : (lang === 'ar' ? 'تأكيد الإلغاء' : 'Confirm Cancel')}
          </button>
        </>}>
        <div className="space-y-3">
          <p className="text-sm text-erp-muted">
            {lang === 'ar'
              ? `إلغاء الطلب ${(cancelTarget as any)?.order_number} وتحرير المخزون المحجوز.`
              : `Cancel order ${(cancelTarget as any)?.order_number} and release any reserved stock.`}
          </p>
          <FormField as="custom" label={lang === 'ar' ? 'سبب الإلغاء' : 'Cancel Reason'}>
            <input type="text" value={cancelReason} onChange={e => setCancelReason(e.target.value)}
              placeholder={lang === 'ar' ? 'اختياري' : 'Optional'}
              className="w-full border border-erp-border dark:border-gray-600 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </FormField>
        </div>
      </Drawer>

      <ConfirmDialog open={!!closingTarget} onClose={() => setClosingTarget(null)} onConfirm={handleClose} loading={closing}
        title={lang === 'ar' ? 'إغلاق الطلب' : 'Close Order'}
        message={lang === 'ar' ? `هل تريد إغلاق الطلب ${(closingTarget as any)?.order_number} وأرشفته؟` : `Archive and close order ${(closingTarget as any)?.order_number}?`}
        confirmLabel={lang === 'ar' ? 'إغلاق' : 'Close Order'} />

      <Drawer open={!!cancelTarget} onClose={() => { setCancelTarget(null); setCancelReason(''); }}
        title={lang === 'ar' ? 'إلغاء أمر البيع' : 'Cancel Sales Order'} width="w-[420px]"
        footer={<>
          <button onClick={() => { setCancelTarget(null); setCancelReason(''); }}
            className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">
            {t('common.cancel', lang)}
          </button>
          <button onClick={handleCancel} disabled={cancelling}
            className="px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium disabled:opacity-50">
            {cancelling ? t('common.loading', lang) : (lang === 'ar' ? 'تأكيد الإلغاء' : 'Confirm Cancel')}
          </button>
        </>}>
        <div className="space-y-3">
          <p className="text-sm text-erp-muted">
            {lang === 'ar'
              ? `إلغاء الطلب ${(cancelTarget as any)?.order_number} وتحرير المخزون المحجوز.`
              : `Cancel order ${(cancelTarget as any)?.order_number} and release any reserved stock.`}
          </p>
          <FormField as="custom" label={lang === 'ar' ? 'سبب الإلغاء' : 'Cancel Reason'}>
            <input type="text" value={cancelReason} onChange={e => setCancelReason(e.target.value)}
              placeholder={lang === 'ar' ? 'اختياري' : 'Optional'}
              className="w-full border border-erp-border dark:border-gray-600 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </FormField>
        </div>
      </Drawer>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={lang === 'ar' ? 'أمر بيع جديد' : 'New Sales Order'} width="w-[600px]"
        footer={<>
          <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleCreate} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">{saving ? t('common.loading', lang) : t('common.save', lang)}</button>
        </>}>
        <div className="space-y-4">
          <FormField as="select" label={t('sales.customer', lang)} required value={form.customer_id} onChange={e => setForm(p => ({ ...p, customer_id: e.target.value }))}>
            <option value="">—</option>
            {customers.map(c => <option key={c.id} value={c.id}>{isAr ? c.name_ar || c.name : c.name}</option>)}
          </FormField>
          {selectedCustomer?.credit_limit > 0 && (
            <div className={`flex items-center gap-2 text-xs px-3 py-2 rounded-lg ${creditLimitWarning ? 'bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400' : 'bg-blue-50 dark:bg-blue-900/20 text-erp-muted'}`}>
              {isAr ? `حد الائتمان: ${fmtQAR(selectedCustomer.credit_limit)}` : `Credit limit: ${fmtQAR(selectedCustomer.credit_limit)}`}
              {creditLimitWarning && <span className="font-medium">{isAr ? ' — الطلب يتجاوز الحد!' : ' — Order exceeds limit!'}</span>}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <FormField label={lang === 'ar' ? 'تاريخ الطلب' : 'Order Date'} type="date" value={form.order_date} onChange={e => setForm(p => ({ ...p, order_date: e.target.value }))} />
            <FormField label={lang === 'ar' ? 'تاريخ التسليم المطلوب' : 'Required Date'} type="date" value={form.required_date} onChange={e => setForm(p => ({ ...p, required_date: e.target.value }))} />
          </div>
          <FormField as="textarea" label={t('common.notes', lang)} value={form.notes} onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} rows={2} />
          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{lang === 'ar' ? 'الأصناف' : 'Line Items'}</p>
              <button onClick={addLine} className="text-xs text-erp-primary hover:underline">+</button>
            </div>
            {items.map((item, i) => (
              <div key={i} className="grid grid-cols-[1fr_60px_90px_60px_80px_24px] gap-1.5 items-center text-xs mb-1.5">
                <select value={item.variant_id} onChange={e => updateLine(i, { variant_id: e.target.value })}
                  className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5">
                  <option value="">—</option>
                  {variants.map(v => { const name = isAr ? v.products?.name_ar || v.products?.name : v.products?.name; return <option key={v.id} value={v.id}>{name} {v.size}</option>; })}
                </select>
                <input type="number" min="1" value={item.quantity_ordered} onChange={e => updateLine(i, { quantity_ordered: parseInt(e.target.value) || 1 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-center" />
                <input type="number" min="0" step="0.01" value={item.unit_price} onChange={e => updateLine(i, { unit_price: parseFloat(e.target.value) || 0 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-right" />
                <input type="number" min="0" max="100" step="0.1" value={item.discount_pct} onChange={e => updateLine(i, { discount_pct: parseFloat(e.target.value) || 0 })} className="rounded border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-center" />
                <span className="text-right font-medium tabular-nums">{fmtQAR(lineTotal(item))}</span>
                <button onClick={() => removeLine(i)} className="text-gray-400 hover:text-red-500">×</button>
              </div>
            ))}
            <div className="flex justify-between text-sm font-semibold mt-2 pt-2 border-t border-gray-100 dark:border-gray-700">
              <span>{t('common.total', lang)}</span><span>{fmtQAR(subtotal)}</span>
            </div>
          </div>
        </div>
      </Drawer>
    </Shell>
  );
}
