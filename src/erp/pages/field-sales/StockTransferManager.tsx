import { useEffect, useState, useCallback } from 'react';
import { Plus, CheckCircle2, XCircle, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { fmtDate,fmtQAR } from '../../lib/format';

interface Transfer {
  id: string;
  transfer_number: string;
  direction: 'to_rep' | 'from_rep';
  status: 'pending' | 'confirmed' | 'cancelled';
  created_at: string;
  confirmed_at: string | null;
  notes: string | null;
  employees: { id: string; full_name: string; full_name_ar: string | null } | null;
  warehouses: { id: string; name: string } | null;
  rep_stock_transfer_items: { id: string; quantity: number; product_variants: { sku: string; products: { name: string; name_ar: string | null } } | null }[];
}

interface LineItem {
  variant_id: string;
  quantity: number;
}

export function StockTransferManager() {
  const { lang } = useLang();
  const ar = lang === 'ar';

  const [rows, setRows] = useState<Transfer[]>([]);
  const [employees, setEmployees] = useState<{ id: string; full_name: string; full_name_ar: string | null }[]>([]);
  const [warehouses, setWarehouses] = useState<{ id: string; name: string }[]>([]);
  const [variants, setVariants] = useState<{ id: string; sku: string; name: string; name_ar: string | null }[]>([]);
  const [custodySummary,setCustodySummary]=useState<{employee_id:string;qty:number;value:number|null}[]>([]);
  const [custodyUnavailable,setCustodyUnavailable]=useState(false);
  const [loading, setLoading] = useState(true);
  const [transfersReady, setTransfersReady] = useState(false);
  const [requestId, setRequestId] = useState(() => crypto.randomUUID());
  const [msg, setMsg] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [cancelId, setCancelId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const [form, setForm] = useState({
    employee_id: '',
    warehouse_id: '',
    direction: 'to_rep' as 'to_rep' | 'from_rep',
    notes: '',
  });
  const [items, setItems] = useState<LineItem[]>([{ variant_id: '', quantity: 1 }]);

  const load = useCallback(async () => {
    setLoading(true);
    setMsg('');
    try {
      const { data: capabilities, error: capabilityError } = await supabase.rpc('erp_field_sales_capabilities');
      setTransfersReady(!capabilityError && capabilities?.transfers === true);
      const [custody,settings]=await Promise.all([supabase.from('rep_stock_custody').select('employee_id,quantity_held,average_cost_usd').gt('quantity_held',0),supabase.from('company_settings').select('usd_to_qar_rate').limit(1).maybeSingle()]);
      setCustodyUnavailable(!!custody.error);
      if(!custody.error){
        const rate=Number(settings.data?.usd_to_qar_rate),valid=!settings.error&&Number.isFinite(rate)&&rate>0;
        const grouped=new Map<string,{employee_id:string;qty:number;value:number|null}>();
        for(const row of custody.data??[]){const qty=Number(row.quantity_held),cost=Number(row.average_cost_usd);const entry=grouped.get(row.employee_id)??{employee_id:row.employee_id,qty:0,value:valid?0:null};entry.qty+=qty;entry.value=entry.value===null||!Number.isFinite(cost)||cost<=0?null:entry.value+qty*cost*rate;grouped.set(row.employee_id,entry);}
        setCustodySummary([...grouped.values()]);
      }else setCustodySummary([]);
      const { data, error } = await supabase
        .from('rep_stock_transfers')
        .select(`
          id, transfer_number, direction, status, created_at, confirmed_at, notes,
          employees!rep_stock_transfers_employee_id_fkey(id, full_name, full_name_ar),
          warehouses(id, name),
          rep_stock_transfer_items(
            id, quantity,
            product_variants(sku, products(name, name_ar))
          )
        `)
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) { if (error.code !== 'PGRST205' && error.code !== '42P01') setMsg(error.message); setRows([]); return; }
      setRows((data ?? []) as unknown as Transfer[]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
    const fetchLists = async () => {
      const [empRes, whRes, varRes] = await Promise.all([
        supabase.from('employees').select('id,full_name,full_name_ar,employee_roles!employee_roles_employee_id_fkey!inner(roles!inner(name))').eq('employee_roles.roles.name','sales_rep').eq('status', 'active').order('full_name'),
        supabase.from('warehouses').select('id,name').eq('is_active', true).order('name'),
        supabase.from('product_variants')
          .select('id,sku,products(name,name_ar)')
          .eq('is_active', true)
          .order('sku')
          .limit(500),
      ]);
      setEmployees((empRes.data ?? []) as any[]);
      setWarehouses((whRes.data ?? []) as any[]);
      setVariants((varRes.data ?? []).map((v: any) => ({
        id: v.id,
        sku: v.sku,
        name: v.products?.name ?? '',
        name_ar: v.products?.name_ar ?? null,
      })));
    };
    fetchLists();
  }, [load]);

  const handleSave = async () => {
    if (!transfersReady || saving) return;
    if (!form.employee_id || !form.warehouse_id) { setMsg(ar ? 'اختر الموظف والمستودع' : 'Select employee and warehouse'); return; }
    if (items.some(i => !i.variant_id || i.quantity <= 0)) { setMsg(ar ? 'أضف منتجاً صحيحاً على الأقل' : 'Add at least one valid item'); return; }
    setSaving(true);
    setMsg('');
    try {
      const {error} = await supabase.rpc('create_rep_stock_transfer', {
        p_request_id: requestId,
        p_employee_id: form.employee_id,
        p_warehouse_id: form.warehouse_id,
        p_direction: form.direction,
        p_items: items.map(({variant_id,quantity}) => ({variant_id,quantity})),
        p_notes: form.notes || null,
      });
      if (error) throw error;

      setDrawerOpen(false);
      resetForm();
      await load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleConfirm = async () => {
    if (!confirmId || !transfersReady || saving) return;
    setSaving(true);
    setMsg('');
    try {
      const { error } = await supabase.rpc('confirm_rep_stock_transfer', { p_transfer_id: confirmId });
      if (error) throw error;
      setConfirmId(null);
      await load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async () => {
    if (!cancelId || !transfersReady || saving) return;
    setSaving(true);
    setMsg('');
    try {
      const { error } = await supabase.rpc('cancel_rep_stock_transfer', { p_transfer_id: cancelId });
      if (error) throw error;
      setCancelId(null);
      await load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const resetForm = () => {
    setRequestId(crypto.randomUUID());
    setForm({ employee_id: '', warehouse_id: '', direction: 'to_rep', notes: '' });
    setItems([{ variant_id: '', quantity: 1 }]);
    setMsg('');
  };

  const addItem = () => setItems(prev => [...prev, { variant_id: '', quantity: 1 }]);
  const removeItem = (i: number) => setItems(prev => prev.filter((_, idx) => idx !== i));
  const updateItem = (i: number, field: keyof LineItem, val: string | number) =>
    setItems(prev => prev.map((item, idx) => idx === i ? { ...item, [field]: val } : item));

  const statusMap: Record<string, 'active' | 'pending' | 'cancelled' | 'completed'> = {
    pending: 'pending',
    confirmed: 'completed',
    cancelled: 'cancelled',
  };

  const columns: Column<Transfer>[] = [
    {
      key: 'transfer_number',
      header: ar ? 'الرقم' : 'Transfer #',
      render: r => <span className="font-mono text-xs">{r.transfer_number}</span>,
    },
    {
      key: 'direction',
      header: ar ? 'الاتجاه' : 'Direction',
      render: r => (
        <span className={`text-xs font-medium ${r.direction === 'to_rep' ? 'text-blue-700' : 'text-orange-700'}`}>
          {r.direction === 'to_rep'
            ? (ar ? 'إلى المندوب' : 'To Rep')
            : (ar ? 'من المندوب' : 'From Rep')}
        </span>
      ),
    },
    {
      key: 'employees',
      header: ar ? 'المندوب' : 'Rep',
      render: r => {
        const emp = r.employees as any;
        return <span className="text-sm">{ar ? (emp?.full_name_ar || emp?.full_name) : emp?.full_name}</span>;
      },
    },
    {
      key: 'warehouses',
      header: ar ? 'المستودع' : 'Warehouse',
      render: r => <span className="text-sm">{(r.warehouses as any)?.name}</span>,
    },
    {
      key: 'status',
      header: ar ? 'الحالة' : 'Status',
      render: r => <StatusPill status={statusMap[r.status] ?? 'pending'} />,
    },
    {
      key: 'created_at',
      header: ar ? 'التاريخ' : 'Date',
      render: r => <span className="text-xs text-erp-muted">{fmtDate(r.created_at)}</span>,
    },
    {
      key: 'id',
      header: '',
      render: r => (
        <div className="flex items-center gap-1 justify-end">
          <button
            onClick={() => setExpanded(p => ({ ...p, [r.id]: !p[r.id] }))}
            className="p-1 hover:text-erp-primary text-erp-muted"
            title={ar ? 'عرض التفاصيل' : 'View details'}
          >
            {expanded[r.id] ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
          </button>
          {r.status === 'pending' && transfersReady && (
            <>
              <button
                onClick={() => setConfirmId(r.id)}
                className="p-1 hover:text-green-600 text-erp-muted"
                title={ar ? 'تأكيد' : 'Confirm'}
              >
                <CheckCircle2 className="w-4 h-4" />
              </button>
              <button
                onClick={() => setCancelId(r.id)}
                className="p-1 hover:text-red-600 text-erp-muted"
                title={ar ? 'إلغاء' : 'Cancel'}
              >
                <XCircle className="w-4 h-4" />
              </button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'نقل المخزون' : 'Stock Transfers'}>
      <div className="space-y-4">
        {msg && (
          <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-4 py-3 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{msg}</span>
          </div>
        )}

        {!transfersReady && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 text-amber-900 p-3 text-sm">{ar ? "نقل المخزون متوقف لحين اعتماد واختبار الربط المخزني والمحاسبي." : "Stock posting is disabled until the inventory and accounting integration is approved."}</p>}
        {/* Header */}
        <div className="flex items-center justify-between">
          <h1 className="text-xl font-bold text-erp-text">{ar ? 'نقل المخزون للمندوبين' : 'Rep Stock Transfers'}</h1>
          <button
            disabled={!transfersReady || loading}
            onClick={() => { resetForm(); setDrawerOpen(true); }}
            className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            {ar ? 'نقل جديد' : 'New Transfer'}
          </button>
        </div>

        <section className="bg-white text-gray-900 rounded-xl border border-erp-border p-4">
          <h2 className="font-semibold mb-3">{ar?'قيمة العهدة الحالية لكل مندوب':'Current custody value by rep'}</h2>
          {custodyUnavailable?<p className="text-sm text-erp-muted">{ar?'تعذر تحميل العهد.':'Unable to load custody.'}</p>:<div className="overflow-x-auto"><table className="text-sm w-full"><thead><tr className="border-b"><th className="text-start p-2">{ar?'المندوب':'Representative'}</th><th className="text-end p-2">{ar?'الوحدات المتبقية':'Units held'}</th><th className="text-end p-2">{ar?'التكلفة بالريال':'Cost QAR'}</th></tr></thead><tbody>{employees.map(emp=>{const row=custodySummary.find(r=>r.employee_id===emp.id);return <tr key={emp.id} className="border-b"><td className="p-2">{ar?emp.full_name_ar||emp.full_name:emp.full_name}</td><td className="text-end p-2">{row?.qty??0}</td><td className="text-end p-2">{row?row.value===null?'—':fmtQAR(row.value):fmtQAR(0)}</td></tr>;})}</tbody></table>{employees.length===0&&<p className="text-sm text-erp-muted py-2">{ar?'لا يوجد مندوب نشط.':'No active representative.'}</p>}</div>}
          <p className="text-xs text-erp-muted mt-2">{ar?'القيمة بالتكلفة الحالية وفق سعر الصرف المسجل، وليست سعر البيع.':'Current cost using configured exchange rate; not sale value.'}</p>
        </section>
        {/* Table */}
        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          <DataTable
            columns={columns}
            data={rows}
            keyField="id"
            loading={loading}
            emptyMessage={ar ? 'لا توجد عمليات نقل' : 'No transfers found'}
          />
        </div>

        {/* Create Drawer */}
        <Drawer
          open={drawerOpen}
          onClose={() => { setDrawerOpen(false); resetForm(); }}
          title={ar ? 'نقل مخزون جديد' : 'New Stock Transfer'}
          footer={
            <div className="flex gap-3 justify-end">
              <button
                onClick={() => { setDrawerOpen(false); resetForm(); }}
                className="px-4 py-2 border border-erp-border rounded-lg text-sm text-erp-text hover:bg-gray-50"
              >
                {ar ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                onClick={handleSave}
                disabled={saving || !transfersReady}
                className="px-4 py-2 bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg text-sm font-medium disabled:opacity-50"
              >
                {saving ? (ar ? 'جاري الحفظ...' : 'Saving...') : (ar ? 'إنشاء' : 'Create')}
              </button>
            </div>
          }
        >
          <div className="space-y-4">
            {msg && <p className="text-sm text-red-600">{msg}</p>}

            <FormField as="custom" label={ar ? 'الاتجاه' : 'Direction'} required>
            <select
                value={form.direction}
                onChange={e => setForm(p => ({ ...p, direction: e.target.value as 'to_rep' | 'from_rep' }))}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
              >
                <option value="to_rep">{ar ? 'إلى المندوب' : 'Warehouse → Rep'}</option>
                <option value="from_rep">{ar ? 'من المندوب' : 'Rep → Warehouse'}</option>
              </select>
            </FormField>

            <FormField as="custom" label={ar ? 'المندوب' : 'Sales Rep'} required>
            <select
                value={form.employee_id}
                onChange={e => setForm(p => ({ ...p, employee_id: e.target.value }))}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
              >
                <option value="">{ar ? 'اختر المندوب' : 'Select rep'}</option>
                {employees.map(e => (
                  <option key={e.id} value={e.id}>
                    {ar ? (e.full_name_ar || e.full_name) : e.full_name}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField as="custom" label={ar ? 'المستودع' : 'Warehouse'} required>
            <select
                value={form.warehouse_id}
                onChange={e => setForm(p => ({ ...p, warehouse_id: e.target.value }))}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
              >
                <option value="">{ar ? 'اختر المستودع' : 'Select warehouse'}</option>
                {warehouses.map(w => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </FormField>

            {/* Line items */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-sm font-medium text-erp-text">{ar ? 'الأصناف' : 'Items'}</label>
                <button onClick={addItem} className="text-xs text-erp-primary hover:underline flex items-center gap-1">
                  <Plus className="w-3 h-3" />
                  {ar ? 'إضافة صنف' : 'Add item'}
                </button>
              </div>
              <div className="space-y-2">
                {items.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-5 gap-2 items-start">
                    <div className="col-span-3">
                      <select
                        value={item.variant_id}
                        onChange={e => updateItem(idx, 'variant_id', e.target.value)}
                        className="w-full border border-erp-border rounded-lg px-2 py-1.5 text-xs"
                      >
                        <option value="">{ar ? 'اختر منتجاً' : 'Select product'}</option>
                        {variants.map(v => (
                          <option key={v.id} value={v.id}>
                            {ar ? (v.name_ar || v.name) : v.name} ({v.sku})
                          </option>
                        ))}
                      </select>
                    </div>
                    <input
                      type="number"
                      min="0.001"
                      step="0.001"
                      value={item.quantity}
                      onChange={e => updateItem(idx, 'quantity', parseFloat(e.target.value) || 0)}
                      className="border border-erp-border rounded-lg px-2 py-1.5 text-xs"
                      placeholder={ar ? 'الكمية' : 'Qty'}
                    />
                    <button
                      onClick={() => removeItem(idx)}
                      disabled={items.length === 1}
                      className="text-red-500 hover:text-red-700 disabled:opacity-30 p-1.5"
                    >
                      <XCircle className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <FormField as="custom" label={ar ? 'ملاحظات' : 'Notes'}>
            <textarea
                value={form.notes}
                onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
                rows={2}
              />
            </FormField>
          </div>
        </Drawer>

        {/* Confirm dialog */}
        <ConfirmDialog
          open={!!confirmId}
          onConfirm={handleConfirm}
          onClose={() => setConfirmId(null)}
          title={ar ? 'تأكيد النقل' : 'Confirm Transfer'}
          message={ar ? 'سيتم خصم المخزون من المستودع وإضافته لعهدة المندوب. هذا لا يمكن التراجع عنه.'
                      : 'Stock will be deducted from the warehouse and added to the rep\'s custody. This cannot be undone.'}
          confirmLabel={ar ? 'تأكيد' : 'Confirm'}
          confirmClass="bg-erp-primary hover:bg-erp-primary-hover"
        />

        {/* Cancel dialog */}
        <ConfirmDialog
          open={!!cancelId}
          onConfirm={handleCancel}
          onClose={() => setCancelId(null)}
          title={ar ? 'إلغاء النقل' : 'Cancel Transfer'}
          message={ar ? 'هل أنت متأكد من إلغاء هذا النقل؟' : 'Are you sure you want to cancel this transfer?'}
          confirmLabel={ar ? 'نعم، إلغاء' : 'Yes, Cancel'}
        />
      </div>
    </Shell>
  );
}
