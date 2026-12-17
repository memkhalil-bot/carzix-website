import { useEffect, useState } from 'react';
import { Plus, Eye, CheckCircle, FileText } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { useLang } from '../../contexts/LangContext';
import { supabase } from '../../lib/supabase';
import { fmtQAR, fmtDate } from '../../lib/format';

interface DailyClosingRow {
  id: string;
  closing_number: string;
  employee_id: string;
  rep_name: string;
  closing_date: string;
  total_invoices: number;
  total_sales: number;
  total_cash_collected: number;
  total_card_collected: number;
  total_expenses: number;
  discrepancy: number | null;
  status: string;
  notes: string | null;
}

export function DailyClosing() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows]           = useState<DailyClosingRow[]>([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [msg, setMsg]             = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailClosing, setDetailClosing] = useState<DailyClosingRow | null>(null);
  const [creating, setCreating]   = useState(false);
  const [saving, setSaving]       = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingApproveId, setPendingApproveId] = useState<string | null>(null);

  const [form, setForm] = useState({
    closing_date: new Date().toISOString().slice(0, 10),
    total_invoices: '',
    total_sales: '',
    total_cash_collected: '',
    total_card_collected: '',
    total_expenses: '',
    opening_stock_value: '',
    closing_stock_value: '',
    notes: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('daily_closings')
        .select(`
          id, closing_number, employee_id, closing_date,
          total_invoices, total_sales, total_cash_collected,
          total_card_collected, total_expenses, discrepancy, status, notes,
          employees(full_name_en, full_name_ar)
        `)
        .order('closing_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) { setMsg(error.message); return; }
      setRows((data ?? []).map((c: any) => ({
        ...c,
        rep_name: ar ? (c.employees?.full_name_ar || c.employees?.full_name_en) : (c.employees?.full_name_en ?? '—'),
      })));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(); }, [ar]);

  const filtered = rows.filter(r =>
    r.closing_number.toLowerCase().includes(search.toLowerCase()) ||
    r.rep_name.toLowerCase().includes(search.toLowerCase())
  );

  const handleCreate = async () => {
    setSaving(true);
    try {
      const { data: numData, error: numErr } = await supabase.rpc('next_closing_number');
      if (numErr) throw numErr;
      const { error } = await supabase.from('daily_closings').insert({
        closing_number: numData,
        closing_date: form.closing_date,
        total_invoices: parseInt(form.total_invoices || '0', 10),
        total_sales: parseFloat(form.total_sales || '0'),
        total_cash_collected: parseFloat(form.total_cash_collected || '0'),
        total_card_collected: parseFloat(form.total_card_collected || '0'),
        total_expenses: parseFloat(form.total_expenses || '0'),
        opening_stock_value: form.opening_stock_value ? parseFloat(form.opening_stock_value) : null,
        closing_stock_value: form.closing_stock_value ? parseFloat(form.closing_stock_value) : null,
        notes: form.notes || null,
        status: 'draft',
      });
      if (error) throw error;
      setMsg(ar ? 'تم إنشاء الإغلاق اليومي' : 'Daily closing created');
      setDrawerOpen(false);
      setCreating(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (id: string) => {
    const { error } = await supabase.from('daily_closings').update({ status: 'submitted' }).eq('id', id);
    if (error) { setMsg(error.message); return; }
    setMsg(ar ? 'تم إرسال الإغلاق' : 'Closing submitted');
    load();
  };

  const handleApprove = async () => {
    if (!pendingApproveId) return;
    const { error } = await supabase.from('daily_closings')
      .update({ status: 'approved', approved_at: new Date().toISOString() })
      .eq('id', pendingApproveId);
    if (error) { setMsg(error.message); return; }
    setMsg(ar ? 'تمت الموافقة على الإغلاق' : 'Closing approved');
    setConfirmOpen(false);
    setPendingApproveId(null);
    load();
  };

  const statusVal = (s: string) => {
    if (s === 'approved') return 'approved';
    if (s === 'submitted') return 'pending';
    return 'draft';
  };

  const columns: Column<DailyClosingRow>[] = [
    { key: 'closing_number', header: ar ? 'رقم الإغلاق' : 'Closing #', render: r => <span className="font-mono text-xs">{r.closing_number}</span> },
    { key: 'rep_name', header: ar ? 'المندوب' : 'Rep' },
    { key: 'closing_date', header: ar ? 'التاريخ' : 'Date', render: r => <span className="text-sm">{fmtDate(r.closing_date)}</span> },
    { key: 'total_sales', header: ar ? 'المبيعات' : 'Sales', align: 'end', render: r => <span className="tabular-nums">{fmtQAR(r.total_sales)}</span> },
    { key: 'total_cash_collected', header: ar ? 'النقد' : 'Cash', align: 'end', render: r => <span className="tabular-nums">{fmtQAR(r.total_cash_collected)}</span> },
    {
      key: 'status',
      header: ar ? 'الحالة' : 'Status',
      render: r => <StatusPill status={statusVal(r.status)} />,
    },
    {
      key: 'id',
      header: '',
      render: r => (
        <div className="flex items-center gap-1">
          <button onClick={() => { setDetailClosing(r); setCreating(false); setDrawerOpen(true); }} className="p-1.5 hover:text-erp-primary text-erp-muted transition-colors">
            <Eye size={16} />
          </button>
          {r.status === 'draft' && (
            <button onClick={() => handleSubmit(r.id)} className="p-1.5 hover:text-erp-primary text-erp-muted transition-colors" title={ar ? 'إرسال' : 'Submit'}>
              <FileText size={16} />
            </button>
          )}
          {r.status === 'submitted' && (
            <button onClick={() => { setPendingApproveId(r.id); setConfirmOpen(true); }} className="p-1.5 hover:text-green-600 text-erp-muted transition-colors" title={ar ? 'موافقة' : 'Approve'}>
              <CheckCircle size={16} />
            </button>
          )}
        </div>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'الإغلاق اليومي' : 'Daily Closing'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h1 className="text-2xl font-bold text-erp-text">{ar ? 'الإغلاق اليومي' : 'Daily Closing'}</h1>
          <button onClick={() => { setDetailClosing(null); setCreating(true); setDrawerOpen(true); }}
            className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
            <Plus size={16} />
            {ar ? 'إغلاق جديد' : 'New Closing'}
          </button>
        </div>

        {msg && (
          <div className="bg-green-50 border border-green-200 text-green-700 rounded-lg px-4 py-3 text-sm">{msg}</div>
        )}

        <div className="bg-white rounded-xl border border-erp-border">
          <div className="p-4 border-b border-erp-border">
            <SearchBar value={search} onChange={setSearch} placeholder={ar ? 'بحث...' : 'Search closings...'} />
          </div>
          {!loading && filtered.length === 0 ? (
            <EmptyState icon={FileText} title={ar ? 'لا توجد إغلاقات' : 'No closings'} description={ar ? 'سجّل أول إغلاق يومي' : 'Create the first daily closing'} />
          ) : (
            <DataTable keyField="id" columns={columns} data={filtered} loading={loading} emptyMessage={ar ? 'لا توجد إغلاقات' : 'No closings'} />
          )}
        </div>
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => { setDrawerOpen(false); setCreating(false); setDetailClosing(null); }}
        title={creating ? (ar ? 'إغلاق يومي جديد' : 'New Daily Closing') : (ar ? 'تفاصيل الإغلاق' : 'Closing Details')}
      >
        {creating ? (
          <div className="p-6 space-y-4">
            <FormField as="custom" label={ar ? 'التاريخ' : 'Date'} required>
            <input type="date"
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={form.closing_date} onChange={e => setForm(f => ({ ...f, closing_date: e.target.value }))} />
            </FormField>

            <div className="grid grid-cols-2 gap-3">
              <FormField as="custom" label={ar ? 'عدد الفواتير' : 'Invoices'}>
            <input type="number" min="0"
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  value={form.total_invoices} onChange={e => setForm(f => ({ ...f, total_invoices: e.target.value }))} />
              </FormField>
              <FormField as="custom" label={ar ? 'إجمالي المبيعات' : 'Total Sales (QAR)'}>
            <input type="number" min="0" step="0.001"
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  value={form.total_sales} onChange={e => setForm(f => ({ ...f, total_sales: e.target.value }))} />
              </FormField>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <FormField as="custom" label={ar ? 'نقد محصّل' : 'Cash Collected'}>
            <input type="number" min="0" step="0.001"
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  value={form.total_cash_collected} onChange={e => setForm(f => ({ ...f, total_cash_collected: e.target.value }))} />
              </FormField>
              <FormField as="custom" label={ar ? 'بطاقة محصّلة' : 'Card Collected'}>
            <input type="number" min="0" step="0.001"
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  value={form.total_card_collected} onChange={e => setForm(f => ({ ...f, total_card_collected: e.target.value }))} />
              </FormField>
            </div>

            <FormField as="custom" label={ar ? 'المصاريف الميدانية' : 'Field Expenses'}>
            <input type="number" min="0" step="0.001"
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={form.total_expenses} onChange={e => setForm(f => ({ ...f, total_expenses: e.target.value }))} />
            </FormField>

            <div className="grid grid-cols-2 gap-3">
              <FormField as="custom" label={ar ? 'مخزون افتتاحي' : 'Opening Stock'}>
            <input type="number" min="0" step="0.001"
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  value={form.opening_stock_value} onChange={e => setForm(f => ({ ...f, opening_stock_value: e.target.value }))} />
              </FormField>
              <FormField as="custom" label={ar ? 'مخزون ختامي' : 'Closing Stock'}>
            <input type="number" min="0" step="0.001"
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  value={form.closing_stock_value} onChange={e => setForm(f => ({ ...f, closing_stock_value: e.target.value }))} />
              </FormField>
            </div>

            <FormField as="custom" label={ar ? 'ملاحظات' : 'Notes'}>
            <textarea rows={3}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary resize-none"
                value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
            </FormField>

            <button onClick={handleCreate} disabled={saving}
              className="w-full bg-erp-primary hover:bg-erp-primary-hover text-white py-2.5 rounded-lg font-medium transition-colors disabled:opacity-50">
              {saving ? (ar ? 'جارٍ الحفظ...' : 'Saving...') : (ar ? 'حفظ الإغلاق' : 'Save Closing')}
            </button>
          </div>
        ) : detailClosing && (
          <div className="p-6 space-y-5">
            <div className="bg-erp-workspace rounded-lg p-4 space-y-1">
              <p className="text-xs font-mono text-erp-muted">{detailClosing.closing_number}</p>
              <p className="font-semibold text-erp-text">{detailClosing.rep_name}</p>
              <p className="text-sm text-erp-muted">{fmtDate(detailClosing.closing_date)}</p>
            </div>

            <div className="space-y-3">
              {[
                { label: ar ? 'إجمالي المبيعات' : 'Total Sales', value: fmtQAR(detailClosing.total_sales) },
                { label: ar ? 'نقد محصّل' : 'Cash Collected', value: fmtQAR(detailClosing.total_cash_collected) },
                { label: ar ? 'بطاقة محصّلة' : 'Card Collected', value: fmtQAR(detailClosing.total_card_collected) },
                { label: ar ? 'مصاريف' : 'Expenses', value: fmtQAR(detailClosing.total_expenses) },
                { label: ar ? 'عدد الفواتير' : 'Invoices', value: detailClosing.total_invoices.toString() },
              ].map(item => (
                <div key={item.label} className="flex items-center justify-between py-2 border-b border-erp-border last:border-0">
                  <span className="text-sm text-erp-muted">{item.label}</span>
                  <span className="text-sm font-medium text-erp-text tabular-nums">{item.value}</span>
                </div>
              ))}

              {detailClosing.discrepancy !== null && (
                <div className="flex items-center justify-between py-2">
                  <span className="text-sm text-erp-muted">{ar ? 'الفارق' : 'Discrepancy'}</span>
                  <span className={`text-sm font-medium tabular-nums ${detailClosing.discrepancy !== 0 ? 'text-red-600' : 'text-green-600'}`}>
                    {fmtQAR(detailClosing.discrepancy)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-between">
              <span className="text-sm text-erp-muted">{ar ? 'الحالة' : 'Status'}</span>
              <StatusPill status={statusVal(detailClosing.status)} />
            </div>

            {detailClosing.notes && (
              <div>
                <p className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</p>
                <p className="text-sm text-erp-text bg-erp-workspace rounded p-3">{detailClosing.notes}</p>
              </div>
            )}
          </div>
        )}
      </Drawer>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => { setConfirmOpen(false); setPendingApproveId(null); }}
        onConfirm={handleApprove}
        title={ar ? 'الموافقة على الإغلاق' : 'Approve Closing'}
        message={ar ? 'هل تريد الموافقة على هذا الإغلاق اليومي؟' : 'Approve this daily closing?'}
        confirmLabel={ar ? 'موافقة' : 'Approve'}
        confirmClass="bg-erp-primary hover:bg-erp-primary-hover"
      />
    </Shell>
  );
}
