import { useEffect, useState } from 'react';
import { RotateCcw, Plus, CheckCircle, Eye } from 'lucide-react';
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
  fetchReturns, fetchReturnItems, createReturn, updateReturnStatus, processReturn,
  type SalesReturn, type SalesReturnItem, type ReturnReason,
} from '../../api/returns';
import { fmtQAR, fmtDate } from '../../lib/format';

interface InvoiceOption { id: string; invoice_number: string; customer_name: string; }

export function SalesReturnList() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows]               = useState<SalesReturn[]>([]);
  const [items, setItems]             = useState<SalesReturnItem[]>([]);
  const [loading, setLoading]         = useState(true);
  const [search, setSearch]           = useState('');
  const [msg, setMsg]                 = useState('');
  const [drawerOpen, setDrawerOpen]   = useState(false);
  const [detailId, setDetailId]       = useState<string | null>(null);
  const [saving, setSaving]           = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingProcessId, setPendingProcessId] = useState<string | null>(null);
  const [invoices, setInvoices]       = useState<InvoiceOption[]>([]);
  const [invoiceSearch, setInvoiceSearch] = useState('');

  const [form, setForm] = useState({
    invoice_id: '',
    customer_name: '',
    reason: 'other' as ReturnReason,
    reason_notes: '',
    items: [{ description: '', quantity_returned: '', unit_price: '', disposition: 'pending_inspection' as string }],
  });

  const load = () => {
    setLoading(true);
    fetchReturns()
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  // Load invoices for the lookup dropdown when drawer opens
  useEffect(() => {
    if (!drawerOpen) return;
    supabase
      .from('sales_invoices')
      .select('id, invoice_number, customer_name')
      .in('status', ['confirmed', 'posted', 'partial', 'paid'])
      .order('invoice_number', { ascending: false })
      .limit(200)
      .then(({ data }) => setInvoices((data as InvoiceOption[]) ?? []));
  }, [drawerOpen]);

  const openDetail = (id: string) => {
    setDetailId(id);
    fetchReturnItems(id).then(setItems).catch(e => setMsg(e.message));
  };

  const addItem = () =>
    setForm(f => ({ ...f, items: [...f.items, { description: '', quantity_returned: '', unit_price: '', disposition: 'pending_inspection' }] }));

  const removeItem = (idx: number) =>
    setForm(f => ({ ...f, items: f.items.filter((_, i) => i !== idx) }));

  const setItemField = (idx: number, field: string, val: string) =>
    setForm(f => ({
      ...f,
      items: f.items.map((it, i) => i === idx ? { ...it, [field]: val } : it),
    }));

  const handleCreate = async () => {
    setSaving(true);
    setMsg('');
    try {
      const payload = {
        invoice_id: form.invoice_id,
        customer_name: form.customer_name,
        reason: form.reason,
        reason_notes: form.reason_notes || undefined,
        items: form.items.map(it => ({
          description: it.description,
          quantity_returned: parseFloat(it.quantity_returned) || 0,
          unit_price: parseFloat(it.unit_price) || 0,
          line_total: (parseFloat(it.quantity_returned) || 0) * (parseFloat(it.unit_price) || 0),
          disposition: it.disposition as SalesReturnItem['disposition'],
        })),
      };
      await createReturn(payload);
      setDrawerOpen(false);
      load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleApprove = async (id: string) => {
    setSaving(true);
    try {
      await updateReturnStatus(id, 'approved');
      load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleProcess = (id: string) => {
    setPendingProcessId(id);
    setConfirmOpen(true);
  };

  const confirmProcess = async () => {
    if (!pendingProcessId) return;
    setConfirmOpen(false);
    setSaving(true);
    try {
      await processReturn(pendingProcessId);
      load();
      setDetailId(null);
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
      setPendingProcessId(null);
    }
  };

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    return !q || r.return_number.toLowerCase().includes(q) || r.customer_name.toLowerCase().includes(q);
  });

  const detailRow = rows.find(r => r.id === detailId);

  const reasons: { value: ReturnReason; label: string; label_ar: string }[] = [
    { value: 'defective',             label: 'Defective',               label_ar: 'معيب' },
    { value: 'wrong_item',            label: 'Wrong Item',              label_ar: 'صنف خاطئ' },
    { value: 'customer_changed_mind', label: 'Customer Changed Mind',   label_ar: 'تغيير رأي العميل' },
    { value: 'damaged_in_transit',    label: 'Damaged in Transit',      label_ar: 'تلف أثناء الشحن' },
    { value: 'other',                 label: 'Other',                   label_ar: 'أخرى' },
  ];

  const cols: Column<SalesReturn>[] = [
    { key: 'return_number', header: ar ? 'رقم الإرجاع' : 'Return #', sortable: true },
    { key: 'customer_name', header: ar ? 'العميل' : 'Customer', sortable: true },
    {
      key: 'invoice', header: ar ? 'الفاتورة' : 'Invoice',
      render: r => <span className="text-xs font-mono">{r.sales_invoices?.invoice_number ?? '—'}</span>,
    },
    { key: 'reason', header: ar ? 'السبب' : 'Reason',
      render: r => {
        const rr = reasons.find(x => x.value === r.reason);
        return <span className="text-xs">{ar ? rr?.label_ar : rr?.label}</span>;
      } },
    { key: 'total_amount', header: ar ? 'المبلغ' : 'Amount',
      render: r => <span className="font-mono">{fmtQAR(r.total_amount)}</span>, align: 'right' },
    { key: 'status', header: ar ? 'الحالة' : 'Status', render: r => <StatusPill status={r.status} /> },
    { key: 'created_at', header: ar ? 'التاريخ' : 'Date', render: r => fmtDate(r.created_at), sortable: true },
    {
      key: 'actions', header: '',
      render: r => (
        <div className="flex gap-1">
          <button onClick={() => openDetail(r.id)}
            className="text-xs px-2 py-1 rounded bg-gray-100 hover:bg-gray-200 flex items-center gap-1">
            <Eye size={12} /> {ar ? 'تفاصيل' : 'Detail'}
          </button>
          {r.status === 'draft' && (
            <button onClick={() => handleApprove(r.id)} disabled={saving}
              className="text-xs px-2 py-1 rounded bg-erp-primary/10 hover:bg-erp-primary/20 text-erp-primary flex items-center gap-1">
              <CheckCircle size={12} /> {ar ? 'موافقة' : 'Approve'}
            </button>
          )}
          {(r.status === 'approved' || r.status === 'inspected') && (
            <button onClick={() => handleProcess(r.id)} disabled={saving}
              className="text-xs px-2 py-1 rounded bg-green-100 hover:bg-green-200 text-green-700 flex items-center gap-1">
              <CheckCircle size={12} /> {ar ? 'إتمام' : 'Complete'}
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
        <button onClick={() => setDrawerOpen(true)}
          className="flex items-center gap-1 px-3 py-1.5 bg-erp-primary text-white rounded text-sm hover:bg-erp-primary-hover">
          <Plus size={14} /> {ar ? 'إرجاع جديد' : 'New Return'}
        </button>
      }
    >
      {msg && <div className="mb-4 p-3 bg-red-50 text-red-700 rounded text-sm">{msg}</div>}

      <SearchBar value={search} onChange={setSearch}
        placeholder={ar ? 'ابحث برقم الإرجاع أو العميل' : 'Search by return # or customer'} />

      <DataTable
        data={filtered as unknown as Record<string, unknown>[]}
        columns={cols as unknown as Column<object>[]}
        keyField="id"
        loading={loading}
        emptyMessage={ar ? 'لا مرتجعات حتى الآن' : 'No returns yet'}
        stickyHeader
        defaultPageSize={25}
        exportFilename="sales-returns"
        lang={lang}
      />

      {/* Create return drawer */}
      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)}
        title={ar ? 'إنشاء مرتجع' : 'Create Return'}>
        <div className="flex flex-col gap-4">
          <FormField as="custom" label={ar ? 'الفاتورة' : 'Invoice'}>
            <input
              type="text"
              value={invoiceSearch}
              onChange={e => setInvoiceSearch(e.target.value)}
              placeholder={ar ? 'ابحث برقم الفاتورة أو اسم العميل…' : 'Search by invoice # or customer…'}
              className="w-full border rounded px-3 py-2 text-sm mb-1"
            />
            <select
              value={form.invoice_id}
              onChange={e => {
                const inv = invoices.find(i => i.id === e.target.value);
                setForm(f => ({ ...f, invoice_id: e.target.value, customer_name: inv?.customer_name ?? f.customer_name }));
                setInvoiceSearch('');
              }}
              className="w-full border rounded px-3 py-2 text-sm"
              size={4}
            >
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
              className="w-full border rounded px-3 py-2 text-sm" />
          </FormField>

          <FormField as="custom" label={ar ? 'سبب الإرجاع' : 'Reason'}>
            <select value={form.reason}
              onChange={e => setForm(f => ({ ...f, reason: e.target.value as ReturnReason }))}
              className="w-full border rounded px-3 py-2 text-sm">
              {reasons.map(r => (
                <option key={r.value} value={r.value}>{ar ? r.label_ar : r.label}</option>
              ))}
            </select>
          </FormField>

          <FormField as="custom" label={ar ? 'ملاحظات' : 'Notes'}>
            <textarea value={form.reason_notes}
              onChange={e => setForm(f => ({ ...f, reason_notes: e.target.value }))}
              rows={2}
              className="w-full border rounded px-3 py-2 text-sm" />
          </FormField>

          <div>
            <div className="flex justify-between items-center mb-2">
              <span className="text-sm font-medium">{ar ? 'الأصناف' : 'Items'}</span>
              <button onClick={addItem} className="text-xs text-erp-primary underline">{ar ? '+ إضافة صنف' : '+ Add item'}</button>
            </div>
            {form.items.map((it, idx) => (
              <div key={idx} className="border rounded p-3 mb-2 text-sm">
                <div className="flex justify-between mb-1">
                  <span className="text-xs text-gray-500">{ar ? 'الصنف' : 'Item'} {idx + 1}</span>
                  {form.items.length > 1 && (
                    <button onClick={() => removeItem(idx)} className="text-xs text-red-500">✕</button>
                  )}
                </div>
                <input placeholder={ar ? 'الوصف' : 'Description'} value={it.description}
                  onChange={e => setItemField(idx, 'description', e.target.value)}
                  className="w-full border rounded px-2 py-1 mb-1" />
                <div className="grid grid-cols-2 gap-2">
                  <input placeholder={ar ? 'الكمية' : 'Qty'} type="number" min="0.001" step="0.001"
                    value={it.quantity_returned}
                    onChange={e => setItemField(idx, 'quantity_returned', e.target.value)}
                    className="border rounded px-2 py-1" />
                  <input placeholder={ar ? 'سعر الوحدة' : 'Unit price'} type="number" min="0"
                    value={it.unit_price}
                    onChange={e => setItemField(idx, 'unit_price', e.target.value)}
                    className="border rounded px-2 py-1" />
                </div>
                <select value={it.disposition}
                  onChange={e => setItemField(idx, 'disposition', e.target.value)}
                  className="w-full border rounded px-2 py-1 mt-1 text-xs">
                  <option value="pending_inspection">{ar ? 'قيد الفحص' : 'Pending inspection'}</option>
                  <option value="restock">{ar ? 'إعادة للمخزن' : 'Restock'}</option>
                  <option value="damaged">{ar ? 'تالف' : 'Damaged'}</option>
                  <option value="rejected">{ar ? 'مرفوض' : 'Rejected'}</option>
                </select>
              </div>
            ))}
          </div>

          {msg && <p className="text-sm text-red-600">{msg}</p>}

          <button onClick={handleCreate} disabled={saving}
            className="w-full py-2 bg-erp-primary text-white rounded text-sm font-medium hover:bg-erp-primary-hover disabled:opacity-50">
            {saving ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : (ar ? 'إنشاء الإرجاع' : 'Create Return')}
          </button>
        </div>
      </Drawer>

      {/* Detail panel */}
      {detailId && detailRow && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setDetailId(null)}>
          <div className="bg-white rounded-lg shadow-xl max-w-2xl w-full max-h-[80vh] overflow-y-auto p-6"
            onClick={e => e.stopPropagation()}>
            <div className="flex justify-between mb-4">
              <h2 className="text-lg font-semibold">{detailRow.return_number}</h2>
              <button onClick={() => setDetailId(null)} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm mb-4">
              <div><span className="text-gray-500">{ar ? 'العميل:' : 'Customer:'}</span> {detailRow.customer_name}</div>
              <div><span className="text-gray-500">{ar ? 'الحالة:' : 'Status:'}</span> <StatusPill status={detailRow.status} /></div>
              <div><span className="text-gray-500">{ar ? 'الفاتورة:' : 'Invoice:'}</span> {detailRow.sales_invoices?.invoice_number ?? '—'}</div>
              <div><span className="text-gray-500">{ar ? 'الإشعار الدائن:' : 'Credit Note:'}</span> {detailRow.credit_notes?.cn_number ?? '—'}</div>
              <div><span className="text-gray-500">{ar ? 'المبلغ:' : 'Amount:'}</span> <span className="font-mono">{fmtQAR(detailRow.total_amount)}</span></div>
            </div>
            <table className="w-full text-sm mb-4">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-2 py-1 text-start">{ar ? 'الوصف' : 'Description'}</th>
                  <th className="px-2 py-1 text-right">{ar ? 'الكمية' : 'Qty'}</th>
                  <th className="px-2 py-1 text-right">{ar ? 'السعر' : 'Price'}</th>
                  <th className="px-2 py-1 text-right">{ar ? 'الإجمالي' : 'Total'}</th>
                  <th className="px-2 py-1 text-start">{ar ? 'الحالة' : 'Disposition'}</th>
                </tr>
              </thead>
              <tbody>
                {items.map(it => (
                  <tr key={it.id} className="border-b">
                    <td className="px-2 py-1">{it.description}</td>
                    <td className="px-2 py-1 text-right font-mono">{it.quantity_returned}</td>
                    <td className="px-2 py-1 text-right font-mono">{fmtQAR(it.unit_price)}</td>
                    <td className="px-2 py-1 text-right font-mono">{fmtQAR(it.line_total)}</td>
                    <td className="px-2 py-1 text-xs capitalize">{it.disposition.replace('_', ' ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {(detailRow.status === 'approved' || detailRow.status === 'inspected') && (
              <button onClick={() => handleProcess(detailRow.id)} disabled={saving}
                className="w-full py-2 bg-green-600 text-white rounded text-sm font-medium disabled:opacity-50">
                {saving ? (ar ? 'جارٍ المعالجة…' : 'Processing…') : (ar ? 'إتمام الإرجاع' : 'Complete Return')}
              </button>
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => { setConfirmOpen(false); setPendingProcessId(null); }}
        onConfirm={confirmProcess}
        title={ar ? 'تأكيد إتمام الإرجاع' : 'Complete Return'}
        message={ar ? 'هل أنت متأكد من إتمام هذا الإرجاع؟ لا يمكن التراجع عن هذا الإجراء.' : 'Are you sure you want to complete this return? This action cannot be undone.'}
        confirmClass="bg-green-600 hover:bg-green-700"
        loading={saving}
      />
    </Shell>
  );
}
