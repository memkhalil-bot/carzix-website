import { useEffect, useState, useMemo } from 'react';
import { useLocation } from 'wouter';
import { RotateCcw, Plus, CheckCircle, Eye, PackageCheck, Search, ClipboardCheck, XCircle } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useLang } from '../../contexts/LangContext';
import { supabase } from '../../lib/supabase';
import {
  fetchReturns, fetchReturnItems, createReturn,
  submitReturnForApproval, approveReturn,
  receiveReturn, inspectReturn, processReturn, cancelReturn,
  type SalesReturn, type SalesReturnItem, type ReturnReason,
  type ReturnStatus, type InspectItemPayload,
} from '../../api/returns';
import { fmtQAR, fmtDate } from '../../lib/format';

interface InvoiceOption { id: string; invoice_number: string; customer_name: string; }

type ActiveDrawer = 'create' | 'receive' | 'inspect' | null;

export function SalesReturnList() {
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const ar = lang === 'ar';

  const [rows, setRows]               = useState<SalesReturn[]>([]);
  const [items, setItems]             = useState<SalesReturnItem[]>([]);
  const [loading, setLoading]         = useState(true);
  const [search, setSearch]           = useState('');
  const [statusTab, setStatusTab]     = useState<ReturnStatus | 'all'>('all');
  const [msg, setMsg]                 = useState('');
  const [drawer, setDrawer]           = useState<ActiveDrawer>(null);
  const [activeId, setActiveId]       = useState<string | null>(null);
  const [detailId, setDetailId]       = useState<string | null>(null);
  const [saving, setSaving]           = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingCompleteId, setPendingCompleteId] = useState<string | null>(null);
  const [invoices, setInvoices]       = useState<InvoiceOption[]>([]);
  const [invoiceSearch, setInvoiceSearch] = useState('');

  // Create form
  const [form, setForm] = useState({
    invoice_id:    '',
    customer_name: '',
    reason:        'other' as ReturnReason,
    reason_notes:  '',
    items: [{ description: '', quantity_returned: '', unit_price: '', disposition: 'pending_inspection' as string }],
  });

  // Receive form
  const [receiveNotes, setReceiveNotes] = useState('');

  // Inspect form — mirrors items state
  const [inspectItems, setInspectItems] = useState<InspectItemPayload[]>([]);

  const load = () => {
    setLoading(true);
    fetchReturns()
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  useEffect(() => {
    if (drawer !== 'create') return;
    supabase
      .from('sales_invoices')
      .select('id, invoice_number, customer_name')
      .in('status', ['confirmed', 'posted', 'partial', 'paid'])
      .order('invoice_number', { ascending: false })
      .limit(200)
      .then(({ data }) => setInvoices((data as InvoiceOption[]) ?? []));
  }, [drawer]);

  const openDetail = (id: string) => {
    setDetailId(id);
    fetchReturnItems(id).then(setItems).catch(e => setMsg(e.message));
  };

  const openReceive = (id: string) => {
    setActiveId(id);
    setReceiveNotes('');
    setDrawer('receive');
  };

  const openInspect = (id: string) => {
    setActiveId(id);
    fetchReturnItems(id).then(its => {
      setItems(its);
      setInspectItems(its.map(it => ({
        id: it.id,
        disposition: it.disposition === 'pending_inspection' ? 'restock' : it.disposition,
        condition_on_return: it.condition_on_return ?? '',
        quantity_accepted: it.quantity_accepted ?? it.quantity_returned,
        inspection_notes: it.inspection_notes ?? '',
      })));
      setDrawer('inspect');
    }).catch(e => setMsg(e.message));
  };

  const addItem = () =>
    setForm(f => ({
      ...f,
      items: [...f.items, { description: '', quantity_returned: '', unit_price: '', disposition: 'pending_inspection' }],
    }));

  const removeItem = (idx: number) =>
    setForm(f => ({ ...f, items: f.items.filter((_, i) => i !== idx) }));

  const setItemField = (idx: number, field: string, val: string) =>
    setForm(f => ({ ...f, items: f.items.map((it, i) => i === idx ? { ...it, [field]: val } : it) }));

  const setInspectField = (idx: number, field: keyof InspectItemPayload, val: string | number) =>
    setInspectItems(arr => arr.map((it, i) => i === idx ? { ...it, [field]: val } : it));

  const handleCreate = async () => {
    setSaving(true);
    setMsg('');
    try {
      await createReturn({
        invoice_id:    form.invoice_id,
        customer_name: form.customer_name,
        reason:        form.reason,
        reason_notes:  form.reason_notes || undefined,
        items: form.items.map(it => ({
          description:       it.description,
          quantity_returned: parseFloat(it.quantity_returned) || 0,
          unit_price:        parseFloat(it.unit_price) || 0,
          line_total:        (parseFloat(it.quantity_returned) || 0) * (parseFloat(it.unit_price) || 0),
          disposition:       it.disposition as SalesReturnItem['disposition'],
        })),
      });
      setDrawer(null);
      load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitForApproval = async (id: string) => {
    setSaving(true);
    try { await submitReturnForApproval(id); load(); }
    catch (e: unknown) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  };

  const handleApprove = async (id: string) => {
    setSaving(true);
    try { await approveReturn(id); load(); }
    catch (e: unknown) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  };

  const handleReceive = async () => {
    if (!activeId) return;
    setSaving(true);
    try { await receiveReturn(activeId, receiveNotes); setDrawer(null); load(); }
    catch (e: unknown) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  };

  const handleInspect = async () => {
    if (!activeId) return;
    setSaving(true);
    try { await inspectReturn(activeId, inspectItems); setDrawer(null); load(); }
    catch (e: unknown) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  };

  const handleCompleteClick = (id: string) => {
    setPendingCompleteId(id);
    setConfirmOpen(true);
  };

  const confirmComplete = async () => {
    if (!pendingCompleteId) return;
    setConfirmOpen(false);
    setSaving(true);
    try { await processReturn(pendingCompleteId); setDetailId(null); load(); }
    catch (e: unknown) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); setPendingCompleteId(null); }
  };

  const handleCancel = async (id: string) => {
    setSaving(true);
    try { await cancelReturn(id); load(); }
    catch (e: unknown) { setMsg(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  };

  const tabs: { key: ReturnStatus | 'all'; label: string; label_ar: string }[] = [
    { key: 'all',              label: 'All',             label_ar: 'الكل' },
    { key: 'draft',            label: 'Draft',           label_ar: 'مسودة' },
    { key: 'pending_approval', label: 'Pending',         label_ar: 'بانتظار الموافقة' },
    { key: 'approved',         label: 'Approved',        label_ar: 'معتمد' },
    { key: 'in_transit',       label: 'In Transit',      label_ar: 'قيد الاستلام' },
    { key: 'inspected',        label: 'Inspected',       label_ar: 'تم الفحص' },
    { key: 'completed',        label: 'Completed',       label_ar: 'مكتمل' },
    { key: 'cancelled',        label: 'Cancelled',       label_ar: 'ملغى' },
  ];

  const reasons: { value: ReturnReason; label: string; label_ar: string }[] = [
    { value: 'defective',             label: 'Defective',             label_ar: 'معيب' },
    { value: 'wrong_item',            label: 'Wrong Item',            label_ar: 'صنف خاطئ' },
    { value: 'customer_changed_mind', label: 'Customer Changed Mind', label_ar: 'تغيير رأي العميل' },
    { value: 'damaged_in_transit',    label: 'Damaged in Transit',    label_ar: 'تلف أثناء الشحن' },
    { value: 'other',                 label: 'Other',                 label_ar: 'أخرى' },
  ];

  const dispositions: { value: string; label: string; label_ar: string }[] = [
    { value: 'restock',           label: 'Restock',           label_ar: 'إعادة للمخزن' },
    { value: 'damaged',           label: 'Damaged',           label_ar: 'تالف' },
    { value: 'rejected',          label: 'Rejected',          label_ar: 'مرفوض' },
    { value: 'pending_inspection', label: 'Pending Inspection', label_ar: 'قيد الفحص' },
  ];

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    return rows.filter(r => {
      if (statusTab !== 'all' && r.status !== statusTab) return false;
      return !q || r.return_number.toLowerCase().includes(q) || r.customer_name.toLowerCase().includes(q);
    });
  }, [rows, search, statusTab]);

  const detailRow = rows.find(r => r.id === detailId);

  const cols: Column<SalesReturn>[] = [
    { key: 'return_number', header: ar ? 'رقم الإرجاع' : 'Return #', sortable: true },
    { key: 'customer_name', header: ar ? 'العميل' : 'Customer', sortable: true },
    {
      key: 'invoice', header: ar ? 'الفاتورة' : 'Invoice',
      render: r => <span className="text-xs font-mono">{r.sales_invoices?.invoice_number ?? '—'}</span>,
    },
    {
      key: 'reason', header: ar ? 'السبب' : 'Reason',
      render: r => {
        const rr = reasons.find(x => x.value === r.reason);
        return <span className="text-xs">{ar ? rr?.label_ar : rr?.label}</span>;
      },
    },
    {
      key: 'total_amount', header: ar ? 'المبلغ' : 'Amount',
      render: r => <span className="font-mono">{fmtQAR(r.total_amount)}</span>, align: 'right',
    },
    { key: 'status', header: ar ? 'الحالة' : 'Status', render: r => <StatusPill status={r.status} /> },
    { key: 'created_at', header: ar ? 'التاريخ' : 'Date', render: r => fmtDate(r.created_at), sortable: true },
    {
      key: 'actions', header: '',
      render: r => (
        <div className="flex gap-1 justify-end flex-wrap">
          <button onClick={() => openDetail(r.id)}
            className="text-xs px-2 py-1 rounded bg-gray-100 hover:bg-gray-200 flex items-center gap-1">
            <Eye size={12} /> {ar ? 'تفاصيل' : 'Detail'}
          </button>
          {r.status === 'draft' && (
            <button onClick={() => handleSubmitForApproval(r.id)} disabled={saving}
              className="text-xs px-2 py-1 rounded bg-yellow-100 hover:bg-yellow-200 text-yellow-800 flex items-center gap-1">
              <Search size={12} /> {ar ? 'طلب الموافقة' : 'Submit'}
            </button>
          )}
          {r.status === 'pending_approval' && (
            <button onClick={() => handleApprove(r.id)} disabled={saving}
              className="text-xs px-2 py-1 rounded bg-erp-primary/10 hover:bg-erp-primary/20 text-erp-primary flex items-center gap-1">
              <CheckCircle size={12} /> {ar ? 'موافقة' : 'Approve'}
            </button>
          )}
          {r.status === 'approved' && (
            <button onClick={() => openReceive(r.id)}
              className="text-xs px-2 py-1 rounded bg-blue-100 hover:bg-blue-200 text-blue-700 flex items-center gap-1">
              <PackageCheck size={12} /> {ar ? 'استلام' : 'Receive'}
            </button>
          )}
          {r.status === 'in_transit' && (
            <button onClick={() => openInspect(r.id)}
              className="text-xs px-2 py-1 rounded bg-purple-100 hover:bg-purple-200 text-purple-700 flex items-center gap-1">
              <ClipboardCheck size={12} /> {ar ? 'فحص' : 'Inspect'}
            </button>
          )}
          {r.status === 'inspected' && (
            <button onClick={() => handleCompleteClick(r.id)} disabled={saving}
              className="text-xs px-2 py-1 rounded bg-green-100 hover:bg-green-200 text-green-700 flex items-center gap-1">
              <CheckCircle size={12} /> {ar ? 'إتمام' : 'Complete'}
            </button>
          )}
          {(r.status === 'draft' || r.status === 'pending_approval') && (
            <button onClick={() => handleCancel(r.id)} disabled={saving}
              className="text-xs px-2 py-1 rounded bg-red-50 hover:bg-red-100 text-red-600 flex items-center gap-1">
              <XCircle size={12} /> {ar ? 'إلغاء' : 'Cancel'}
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <Shell
      title={ar ? 'مرتجعات المبيعات' : 'Sales Returns'}
      icon={<RotateCcw size={18} />}
      actions={
        <button onClick={() => setDrawer('create')}
          className="flex items-center gap-1 px-3 py-1.5 bg-erp-primary text-white rounded text-sm hover:bg-erp-primary-hover">
          <Plus size={14} /> {ar ? 'إرجاع جديد' : 'New Return'}
        </button>
      }
    >
      {msg && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{msg}</div>}

      {/* Status tabs */}
      <div className="flex gap-1 overflow-x-auto pb-1 mb-4 border-b border-erp-border">
        {tabs.map(tab => (
          <button key={tab.key} onClick={() => setStatusTab(tab.key)}
            className={`px-3 py-1.5 text-xs rounded-t whitespace-nowrap transition-colors ${
              statusTab === tab.key
                ? 'bg-erp-primary text-white'
                : 'text-erp-muted hover:text-erp-text hover:bg-gray-100'
            }`}>
            {ar ? tab.label_ar : tab.label}
            <span className="ms-1 text-xs opacity-70">
              ({tab.key === 'all' ? rows.length : rows.filter(r => r.status === tab.key).length})
            </span>
          </button>
        ))}
      </div>

      <SearchBar value={search} onChange={setSearch}
        placeholder={ar ? 'ابحث برقم الإرجاع أو العميل' : 'Search by return # or customer'} />

      <DataTable
        data={filtered as unknown as Record<string, unknown>[]}
        columns={cols as unknown as Column<object>[]}
        keyField="id"
        loading={loading}
        emptyMessage={ar ? 'لا مرتجعات بهذه الحالة' : 'No returns found'}
        stickyHeader
        defaultPageSize={25}
        exportFilename="sales-returns"
        lang={lang}
        onRowClick={(row: any) => navigate(`/erp/sales/returns/${row.id}`)}
      />

      {/* ── Create Return Drawer ── */}
      <Drawer open={drawer === 'create'} onClose={() => setDrawer(null)}
        title={ar ? 'إنشاء مرتجع جديد' : 'New Return'}>
        <div className="flex flex-col gap-4">
          <FormField as="custom" label={ar ? 'الفاتورة' : 'Invoice'}>
            <input type="text" value={invoiceSearch}
              onChange={e => setInvoiceSearch(e.target.value)}
              placeholder={ar ? 'ابحث برقم الفاتورة أو اسم العميل…' : 'Search by invoice # or customer…'}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm mb-1 focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <select value={form.invoice_id}
              onChange={e => {
                const inv = invoices.find(i => i.id === e.target.value);
                setForm(f => ({ ...f, invoice_id: e.target.value, customer_name: inv?.customer_name ?? f.customer_name }));
                setInvoiceSearch('');
              }}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              size={4}>
              <option value="">{ar ? '— اختر فاتورة —' : '— Select invoice —'}</option>
              {invoices
                .filter(inv => {
                  const q = invoiceSearch.toLowerCase();
                  return !q || inv.invoice_number.toLowerCase().includes(q) || inv.customer_name.toLowerCase().includes(q);
                })
                .map(inv => (
                  <option key={inv.id} value={inv.id}>
                    {inv.invoice_number} — {inv.customer_name}
                  </option>
                ))}
            </select>
            {form.invoice_id && (
              <p className="text-xs text-green-600 mt-1">
                {ar ? 'تم الاختيار: ' : 'Selected: '}
                {invoices.find(i => i.id === form.invoice_id)?.invoice_number}
              </p>
            )}
          </FormField>

          <FormField as="custom" label={ar ? 'اسم العميل' : 'Customer Name'}>
            <input type="text" value={form.customer_name}
              onChange={e => setForm(f => ({ ...f, customer_name: e.target.value }))}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </FormField>

          <FormField as="custom" label={ar ? 'سبب الإرجاع' : 'Return Reason'}>
            <select value={form.reason}
              onChange={e => setForm(f => ({ ...f, reason: e.target.value as ReturnReason }))}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary">
              {reasons.map(r => (
                <option key={r.value} value={r.value}>{ar ? r.label_ar : r.label}</option>
              ))}
            </select>
          </FormField>

          <FormField as="custom" label={ar ? 'ملاحظات' : 'Notes'}>
            <textarea value={form.reason_notes}
              onChange={e => setForm(f => ({ ...f, reason_notes: e.target.value }))}
              rows={2}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </FormField>

          <div>
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-medium text-erp-text">{ar ? 'الأصناف' : 'Items'}</span>
              <button onClick={addItem} className="text-xs text-erp-primary hover:underline">{ar ? '+ إضافة صنف' : '+ Add item'}</button>
            </div>
            {form.items.map((it, idx) => (
              <div key={idx} className="border border-erp-border rounded-lg p-3 mb-2 text-sm">
                <div className="flex justify-between mb-2">
                  <span className="text-xs text-erp-muted">{ar ? 'الصنف' : 'Item'} {idx + 1}</span>
                  {form.items.length > 1 && (
                    <button onClick={() => removeItem(idx)} className="text-xs text-red-500 hover:text-red-700">✕</button>
                  )}
                </div>
                <input placeholder={ar ? 'الوصف' : 'Description'} value={it.description}
                  onChange={e => setItemField(idx, 'description', e.target.value)}
                  className="w-full border border-erp-border rounded px-2 py-1 mb-2 text-sm focus:outline-none focus:ring-1 focus:ring-erp-primary" />
                <div className="grid grid-cols-2 gap-2 mb-2">
                  <input placeholder={ar ? 'الكمية' : 'Qty'} type="number" min="0.001" step="0.001"
                    value={it.quantity_returned}
                    onChange={e => setItemField(idx, 'quantity_returned', e.target.value)}
                    className="border border-erp-border rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-erp-primary" />
                  <input placeholder={ar ? 'سعر الوحدة' : 'Unit price'} type="number" min="0"
                    value={it.unit_price}
                    onChange={e => setItemField(idx, 'unit_price', e.target.value)}
                    className="border border-erp-border rounded px-2 py-1 text-sm focus:outline-none focus:ring-1 focus:ring-erp-primary" />
                </div>
                <select value={it.disposition}
                  onChange={e => setItemField(idx, 'disposition', e.target.value)}
                  className="w-full border border-erp-border rounded px-2 py-1 text-xs focus:outline-none focus:ring-1 focus:ring-erp-primary">
                  {dispositions.map(d => (
                    <option key={d.value} value={d.value}>{ar ? d.label_ar : d.label}</option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {msg && <p className="text-sm text-red-600">{msg}</p>}

          <button onClick={handleCreate} disabled={saving || !form.invoice_id || !form.customer_name}
            className="w-full py-2 bg-erp-primary text-white rounded-lg text-sm font-medium hover:bg-erp-primary-hover disabled:opacity-50 transition-colors">
            {saving
              ? (ar ? 'جارٍ الحفظ…' : 'Saving…')
              : (ar ? 'إنشاء الإرجاع' : 'Create Return')}
          </button>
        </div>
      </Drawer>

      {/* ── Receive Items Drawer ── */}
      <Drawer open={drawer === 'receive'} onClose={() => setDrawer(null)}
        title={ar ? 'تأكيد استلام المرتجع' : 'Confirm Receipt of Return'}>
        <div className="flex flex-col gap-4">
          <p className="text-sm text-erp-muted">
            {ar
              ? 'سجّل استلام المنتجات المرتجعة. بعد التأكيد ستنتقل الحالة إلى "قيد الفحص".'
              : 'Record that the returned items have been physically received. Status will move to "In Transit" for inspection.'}
          </p>
          <FormField as="custom" label={ar ? 'ملاحظات الاستلام' : 'Receiving Notes'}>
            <textarea value={receiveNotes}
              onChange={e => setReceiveNotes(e.target.value)}
              rows={3}
              placeholder={ar ? 'وصف حالة الطرد عند الاستلام…' : 'Describe package condition on arrival…'}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </FormField>
          <button onClick={handleReceive} disabled={saving}
            className="w-full py-2 bg-erp-primary text-white rounded-lg text-sm font-medium hover:bg-erp-primary-hover disabled:opacity-50 flex items-center justify-center gap-2">
            {saving
              ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              : <PackageCheck size={16} />}
            {ar ? 'تأكيد الاستلام' : 'Confirm Receipt'}
          </button>
        </div>
      </Drawer>

      {/* ── Inspect Items Drawer ── */}
      <Drawer open={drawer === 'inspect'} onClose={() => setDrawer(null)}
        title={ar ? 'فحص المنتجات المرتجعة' : 'Inspect Returned Items'}
        width="lg">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-erp-muted">
            {ar
              ? 'سجّل نتيجة فحص كل صنف وحدّد مصيره.'
              : 'Record inspection result and final disposition for each item.'}
          </p>
          {inspectItems.map((it, idx) => {
            const original = items[idx];
            return (
              <div key={it.id} className="border border-erp-border rounded-lg p-4">
                <p className="text-sm font-medium text-erp-text mb-3">
                  {original?.description ?? (ar ? 'الصنف' : 'Item') + ` ${idx + 1}`}
                  <span className="text-xs text-erp-muted ms-2">
                    {ar ? 'الكمية الأصلية:' : 'Original qty:'} {original?.quantity_returned}
                  </span>
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <FormField as="custom" label={ar ? 'الحالة عند الاستلام' : 'Condition'}>
                    <input value={it.condition_on_return}
                      onChange={e => setInspectField(idx, 'condition_on_return', e.target.value)}
                      placeholder={ar ? 'مثال: سليم، تالف جزئياً…' : 'e.g. intact, partially damaged…'}
                      className="w-full border border-erp-border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-erp-primary" />
                  </FormField>
                  <FormField as="custom" label={ar ? 'الكمية المقبولة' : 'Qty Accepted'}>
                    <input type="number" min="0" step="0.001"
                      value={it.quantity_accepted}
                      onChange={e => setInspectField(idx, 'quantity_accepted', parseFloat(e.target.value) || 0)}
                      className="w-full border border-erp-border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-erp-primary" />
                  </FormField>
                </div>
                <FormField as="custom" label={ar ? 'المصير' : 'Disposition'}>
                  <select value={it.disposition}
                    onChange={e => setInspectField(idx, 'disposition', e.target.value)}
                    className="w-full border border-erp-border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-erp-primary">
                    <option value="restock">{ar ? 'إعادة للمخزن' : 'Restock'}</option>
                    <option value="damaged">{ar ? 'تالف' : 'Damaged'}</option>
                    <option value="rejected">{ar ? 'مرفوض' : 'Rejected'}</option>
                  </select>
                </FormField>
                <FormField as="custom" label={ar ? 'ملاحظات الفحص' : 'Inspection Notes'}>
                  <textarea value={it.inspection_notes}
                    onChange={e => setInspectField(idx, 'inspection_notes', e.target.value)}
                    rows={2}
                    className="w-full border border-erp-border rounded px-2 py-1.5 text-sm focus:outline-none focus:ring-1 focus:ring-erp-primary" />
                </FormField>
              </div>
            );
          })}
          {msg && <p className="text-sm text-red-600">{msg}</p>}
          <button onClick={handleInspect} disabled={saving}
            className="w-full py-2 bg-purple-600 text-white rounded-lg text-sm font-medium hover:bg-purple-700 disabled:opacity-50 flex items-center justify-center gap-2">
            {saving
              ? <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              : <ClipboardCheck size={16} />}
            {ar ? 'تأكيد الفحص' : 'Confirm Inspection'}
          </button>
        </div>
      </Drawer>

      {/* ── Detail Panel ── */}
      {detailId && detailRow && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4"
          onClick={() => setDetailId(null)}>
          <div className="bg-white rounded-xl shadow-xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6"
            onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h2 className="text-lg font-semibold text-erp-text">{detailRow.return_number}</h2>
              <button onClick={() => setDetailId(null)} className="text-erp-muted hover:text-erp-text">✕</button>
            </div>

            {/* Timeline */}
            <div className="bg-erp-workspace rounded-lg p-3 mb-4">
              <div className="flex items-center gap-2 flex-wrap text-xs">
                {(['draft','pending_approval','approved','in_transit','inspected','completed'] as ReturnStatus[]).map((s, i, arr) => (
                  <span key={s} className="flex items-center gap-1">
                    <span className={`px-2 py-0.5 rounded-full font-medium ${
                      detailRow.status === s ? 'bg-erp-primary text-white' :
                      arr.indexOf(detailRow.status as ReturnStatus) > i ? 'bg-green-100 text-green-700' :
                      'bg-gray-100 text-erp-muted'
                    }`}>
                      {ar
                        ? tabs.find(t => t.key === s)?.label_ar
                        : tabs.find(t => t.key === s)?.label}
                    </span>
                    {i < arr.length - 1 && <span className="text-erp-muted">→</span>}
                  </span>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm mb-4">
              <div><span className="text-erp-muted">{ar ? 'العميل:' : 'Customer:'}</span> {detailRow.customer_name}</div>
              <div><span className="text-erp-muted">{ar ? 'الحالة:' : 'Status:'}</span> <StatusPill status={detailRow.status} /></div>
              <div><span className="text-erp-muted">{ar ? 'الفاتورة:' : 'Invoice:'}</span> {detailRow.sales_invoices?.invoice_number ?? '—'}</div>
              <div><span className="text-erp-muted">{ar ? 'الإشعار الدائن:' : 'Credit Note:'}</span>
                {detailRow.credit_notes?.cn_number
                  ? <span className="font-mono text-green-700">{detailRow.credit_notes.cn_number}</span>
                  : '—'}</div>
              <div><span className="text-erp-muted">{ar ? 'المبلغ:' : 'Amount:'}</span> <span className="font-mono">{fmtQAR(detailRow.total_amount)}</span></div>
              {detailRow.received_at && (
                <div><span className="text-erp-muted">{ar ? 'تاريخ الاستلام:' : 'Received:'}</span> {fmtDate(detailRow.received_at)}</div>
              )}
              {detailRow.receiving_notes && (
                <div className="col-span-2"><span className="text-erp-muted">{ar ? 'ملاحظات الاستلام:' : 'Receiving Notes:'}</span> {detailRow.receiving_notes}</div>
              )}
            </div>

            <table className="w-full text-sm mb-4">
              <thead className="bg-erp-workspace">
                <tr>
                  <th className="px-2 py-1.5 text-start text-xs text-erp-muted font-medium">{ar ? 'الوصف' : 'Description'}</th>
                  <th className="px-2 py-1.5 text-end text-xs text-erp-muted font-medium">{ar ? 'الكمية' : 'Qty'}</th>
                  <th className="px-2 py-1.5 text-end text-xs text-erp-muted font-medium">{ar ? 'مقبول' : 'Accepted'}</th>
                  <th className="px-2 py-1.5 text-end text-xs text-erp-muted font-medium">{ar ? 'الإجمالي' : 'Total'}</th>
                  <th className="px-2 py-1.5 text-start text-xs text-erp-muted font-medium">{ar ? 'المصير' : 'Disposition'}</th>
                </tr>
              </thead>
              <tbody>
                {items.map(it => (
                  <tr key={it.id} className="border-b border-erp-border">
                    <td className="px-2 py-1.5">
                      <div>{it.description}</div>
                      {it.condition_on_return && (
                        <div className="text-xs text-erp-muted">{it.condition_on_return}</div>
                      )}
                    </td>
                    <td className="px-2 py-1.5 text-end font-mono text-xs">{it.quantity_returned}</td>
                    <td className="px-2 py-1.5 text-end font-mono text-xs">{it.quantity_accepted ?? '—'}</td>
                    <td className="px-2 py-1.5 text-end font-mono text-xs">{fmtQAR(it.line_total)}</td>
                    <td className="px-2 py-1.5 text-xs">
                      {ar
                        ? dispositions.find(d => d.value === it.disposition)?.label_ar
                        : dispositions.find(d => d.value === it.disposition)?.label}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {detailRow.status === 'inspected' && (
              <button onClick={() => handleCompleteClick(detailRow.id)} disabled={saving}
                className="w-full py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 disabled:opacity-50">
                {ar ? 'إتمام الإرجاع وإصدار الإشعار الدائن' : 'Complete Return & Issue Credit Note'}
              </button>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => { setConfirmOpen(false); setPendingCompleteId(null); }}
        onConfirm={confirmComplete}
        title={ar ? 'تأكيد إتمام الإرجاع' : 'Complete Return'}
        message={ar
          ? 'هل أنت متأكد من إتمام هذا الإرجاع؟ سيتم تحديث المخزون وإصدار إشعار دائن للأصناف المقبولة.'
          : 'Complete this return? Inventory will be updated and a credit note will be issued for accepted items.'}
        loading={saving}
      />
    </Shell>
  );
}
