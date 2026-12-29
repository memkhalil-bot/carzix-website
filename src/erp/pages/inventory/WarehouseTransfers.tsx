import { useEffect, useState, useCallback } from 'react';
import { Plus, ArrowRight, Package, AlertTriangle, Trash2 } from 'lucide-react';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fmtDate } from '../../lib/format';
import {
  fetchTransfers,
  createTransfer,
  submitTransferForApproval,
  approveTransfer,
  markInTransit,
  receiveTransfer,
  cancelTransfer,
  deleteDraftTransfer,
  type WarehouseTransfer,
  type TransferStatus,
} from '../../api/transfers';

const STATUS_LABELS: Record<TransferStatus, { en: string; ar: string; pill: string }> = {
  draft:            { en: 'Draft',            ar: 'مسودة',           pill: 'draft' },
  pending_approval: { en: 'Pending Approval', ar: 'بانتظار الاعتماد', pill: 'pending' },
  approved:         { en: 'Approved',         ar: 'معتمد',           pill: 'active' },
  in_transit:       { en: 'In Transit',       ar: 'قيد النقل',       pill: 'pending' },
  received:         { en: 'Received',         ar: 'مستلم',           pill: 'paid' },
  cancelled:        { en: 'Cancelled',        ar: 'ملغى',            pill: 'inactive' },
};

interface LineItem { variant_id: string; quantity_requested: number }
interface Warehouse { id: string; name: string }
interface Variant {
  id: string;
  sku: string;
  size: string | null;
  products: { name: string; name_ar: string | null };
}

export function WarehouseTransfers() {
  const { lang } = useLang();
  const { hasPermission } = useAuth();
  const ar = lang === 'ar';

  const [rows, setRows] = useState<WarehouseTransfer[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [balances,setBalances] = useState<{warehouse_id:string;variant_id:string;quantity_on_hand:number;quantity_reserved:number}[]>([]);
  const [variants, setVariants] = useState<Variant[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  const [filterStatus, setFilterStatus] = useState<TransferStatus | 'all'>('all');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [deleteId,setDeleteId]=useState<string|null>(null);
  const [viewTransfer, setViewTransfer] = useState<WarehouseTransfer | null>(null);

  const [form, setForm] = useState({ from_warehouse_id: '', to_warehouse_id: '', notes: '' });
  const [items, setItems] = useState<LineItem[]>([{ variant_id: '', quantity_requested: 1 }]);

  const canApprove = hasPermission('admin', 'edit') || hasPermission('finance', 'edit');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [transfers, whData, varData, stockData] = await Promise.all([
        fetchTransfers(),
        supabase.from('warehouses').select('id,name').eq('is_active',true).order('name'),
        supabase
          .from('product_variants')
          .select('id,sku,size,products(name,name_ar)')
          .order('sku'),
        supabase.from('inventory').select('warehouse_id,variant_id,quantity_on_hand,quantity_reserved'),
      ]);
      if(whData.error||varData.error||stockData.error) throw whData.error||varData.error||stockData.error;
      setBalances(stockData.data??[]);
      setRows(transfers);
      setWarehouses(whData.data ?? []);
      setVariants((varData.data ?? []) as unknown as Variant[]);
    } catch (e) {
      setMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const available=(id:string)=>balances.filter(b=>b.warehouse_id===form.from_warehouse_id&&b.variant_id===id).reduce((s,b)=>s+Math.max(0,Number(b.quantity_on_hand)-Number(b.quantity_reserved)),0);
  const availableVariants=variants.filter(v=>available(v.id)>0);
  const handleCreate = async () => {
    if (!form.from_warehouse_id || !form.to_warehouse_id) {
      setMsg({ type: 'err', text: ar ? 'يرجى اختيار المستودعين' : 'Please select both warehouses' });
      return;
    }
    if (form.from_warehouse_id === form.to_warehouse_id) {
      setMsg({ type: 'err', text: ar ? 'المستودع المصدر والمستقبل لا يمكن أن يكونا نفس المستودع' : 'Source and destination must be different' });
      return;
    }
    const validItems = items.filter(i => i.variant_id && i.quantity_requested > 0);
    if (!validItems.length || validItems.length!==items.length) {
      setMsg({ type: 'err', text: ar ? 'أضف عنصراً واحداً على الأقل' : 'Add at least one item' });
      return;
    }
    if(validItems.some(i=>validItems.filter(x=>x.variant_id===i.variant_id).reduce((s,x)=>s+x.quantity_requested,0)>available(i.variant_id))) {setMsg({type:'err',text:ar?'الكمية المطلوبة تتجاوز الرصيد المتاح في المستودع المصدر':'Requested quantity exceeds available source stock'});return;}
    setSaving(true);
    try {
      await createTransfer({
        from_warehouse_id: form.from_warehouse_id,
        to_warehouse_id: form.to_warehouse_id,
        notes: form.notes || undefined,
        items: validItems,
      });
      setDrawerOpen(false);
      setForm({ from_warehouse_id: '', to_warehouse_id: '', notes: '' });
      setItems([{ variant_id: '', quantity_requested: 1 }]);
      setMsg({ type: 'ok', text: ar ? 'تم إنشاء طلب التحويل' : 'Transfer created' });
      await load();
    } catch (e) {
      setMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const handleAction = async (action: string, id: string) => {
    setSaving(true);
    try {
      if (action === 'submit')    await submitTransferForApproval(id);
      if (action === 'approve')   await approveTransfer(id);
      if (action === 'in_transit') await markInTransit(id);
      if (action === 'receive') {
        const tr = rows.find(r => r.id === id);
        if (!tr?.warehouse_transfer_items) return;
        const received = tr.warehouse_transfer_items.map(item => ({
          item_id: item.id,
          quantity_received: item.quantity_requested,
        }));
        await receiveTransfer(id, received);
      }
      if (action === 'cancel')    await cancelTransfer(id);
      if (action === 'delete') { await deleteDraftTransfer(id); setDeleteId(null); }
      setViewTransfer(null);
      setMsg({ type: 'ok', text: ar ? 'تم تحديث الحالة' : 'Status updated' });
      await load();
    } catch (e) {
      setMsg({ type: 'err', text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  };

  const displayed = filterStatus === 'all' ? rows : rows.filter(r => r.status === filterStatus);

  const statusFilters: (TransferStatus | 'all')[] = ['all', 'draft', 'pending_approval', 'approved', 'in_transit', 'received', 'cancelled'];

  const columns: Column<WarehouseTransfer>[] = [
    {
      key: 'transfer_number',
      header: ar ? 'رقم التحويل' : 'Transfer #',
      render: r => (
        <span className="font-mono text-xs text-erp-primary">{r.transfer_number}</span>
      ),
    },
    {
      key: 'route',
      header: ar ? 'المسار' : 'Route',
      render: r => (
        <div className="flex items-center gap-1 text-sm">
          <span className="text-erp-text">{r.from_warehouse?.name ?? '—'}</span>
          <ArrowRight size={12} className="text-erp-muted shrink-0" />
          <span className="text-erp-text">{r.to_warehouse?.name ?? '—'}</span>
        </div>
      ),
    },
    {
      key: 'items_count',
      header: ar ? 'عدد الأصناف' : 'Items',
      render: r => (
        <span className="text-sm tabular-nums">{r.warehouse_transfer_items?.length ?? 0}</span>
      ),
    },
    {
      key: 'status',
      header: ar ? 'الحالة' : 'Status',
      render: r => (
        <StatusPill
          status={STATUS_LABELS[r.status]?.pill ?? 'draft'}
          label={STATUS_LABELS[r.status]?.[ar ? 'ar' : 'en']}
          lang={lang}
        />
      ),
    },
    {
      key: 'created_at',
      header: ar ? 'التاريخ' : 'Date',
      render: r => (
        <span className="text-xs text-erp-muted">{fmtDate(r.created_at)}</span>
      ),
    },
    {
      key: 'actions',
      header: '',
      render: r => (
        <div className="flex gap-2 justify-end">
        <button
          onClick={() => setViewTransfer(r)}
          className="text-xs text-erp-primary hover:underline"
        >
          {ar ? 'عرض' : 'View'}
        </button>
        {r.status==='draft'&&hasPermission('inventory','edit')&&<button aria-label={ar?'حذف':'Delete'} title={ar?'حذف':'Delete'} className="text-red-600" onClick={()=>setDeleteId(r.id)}><Trash2 size={15}/></button>}
        </div>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'تحويلات المستودعات' : 'Warehouse Transfers'}>
      <div className="space-y-4">
        {msg && (
          <div className={`flex items-center gap-2 text-sm px-4 py-2 rounded-lg ${
            msg.type === 'err'
              ? 'bg-red-50 text-red-700 border border-red-200'
              : 'bg-green-50 text-green-700 border border-green-200'
          }`}>
            {msg.type === 'err' && <AlertTriangle size={14} />}
            {msg.text}
            <button onClick={() => setMsg(null)} className="ms-auto opacity-60 hover:opacity-100">×</button>
          </div>
        )}

        <div className="flex items-center justify-between">
          <div className="flex flex-wrap gap-1">
            {statusFilters.map(s => (
              <button
                key={s}
                onClick={() => setFilterStatus(s)}
                className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                  filterStatus === s
                    ? 'bg-erp-primary text-white border-erp-primary'
                    : 'border-erp-border text-erp-muted hover:border-erp-primary hover:text-erp-primary'
                }`}
              >
                {s === 'all'
                  ? (ar ? 'الكل' : 'All')
                  : STATUS_LABELS[s as TransferStatus][ar ? 'ar' : 'en']
                }
              </button>
            ))}
          </div>
          <button
            onClick={() => setDrawerOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium"
          >
            <Plus size={15} />
            {ar ? 'تحويل جديد' : 'New Transfer'}
          </button>
        </div>

        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          {displayed.length === 0 && !loading ? (
            <EmptyState
              icon={Package}
              title={ar ? 'لا توجد تحويلات' : 'No transfers found'}
              description={ar ? 'ابدأ بإنشاء طلب تحويل جديد' : 'Create your first warehouse transfer'}
              action={
                <button
                  onClick={() => setDrawerOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium"
                >
                  <Plus size={15} />
                  {ar ? 'تحويل جديد' : 'New Transfer'}
                </button>
              }
            />
          ) : (
            <DataTable columns={columns} data={displayed} keyField="id" loading={loading} />
          )}
        </div>
      </div>

      {/* Create Transfer Drawer */}
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={ar ? 'تحويل مخزون جديد' : 'New Stock Transfer'}
      >
        <div className="space-y-4">
          {msg?.type==='err'&&<p role="alert" className="text-red-700 text-sm">{msg.text}</p>}
          {form.from_warehouse_id&&availableVariants.length===0&&<p className="text-erp-muted text-sm">{ar?'لا توجد أرصدة متاحة للتحويل من هذا المستودع.':'No available stock in this warehouse.'}</p>}
          <FormField as="custom" label={ar ? 'من المستودع' : 'From Warehouse'} required>
            <select
              value={form.from_warehouse_id}
              onChange={e => {setForm(p => ({ ...p, from_warehouse_id: e.target.value, to_warehouse_id: p.to_warehouse_id===e.target.value?'':p.to_warehouse_id }));setItems([{variant_id:'',quantity_requested:1}]);}}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
            >
              <option value="">{ar ? '-- اختر المستودع --' : '-- Select Warehouse --'}</option>
              {warehouses.map(w => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </FormField>

          <FormField as="custom" label={ar ? 'إلى المستودع' : 'To Warehouse'} required>
            <select
              value={form.to_warehouse_id}
              onChange={e => setForm(p => ({ ...p, to_warehouse_id: e.target.value }))}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
            >
              <option value="">{ar ? '-- اختر المستودع --' : '-- Select Warehouse --'}</option>
              {warehouses.filter(w => w.id !== form.from_warehouse_id).map(w => (
                <option key={w.id} value={w.id}>{w.name}</option>
              ))}
            </select>
          </FormField>

          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-sm font-medium text-erp-text">
                {ar ? 'الأصناف' : 'Items'}
              </label>
              <button
                type="button"
                onClick={() => setItems(p => [...p, { variant_id: '', quantity_requested: 1 }])}
                className="text-xs text-erp-primary hover:underline"
              >
                + {ar ? 'إضافة صنف' : 'Add Item'}
              </button>
            </div>
            <div className="space-y-2">
              {items.map((item, i) => (
                <div key={i} className="flex gap-2">
                  <select
                    value={item.variant_id}
                    onChange={e => setItems(p => p.map((x, j) => j === i ? { ...x, variant_id: e.target.value } : x))}
                    className="flex-1 border border-erp-border rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  >
                    <option value="">{ar ? '-- اختر صنفاً --' : '-- Product --'}</option>
                    {availableVariants.map(v => (
                      <option key={v.id} value={v.id}>
                        {ar ? v.products.name_ar || v.products.name : v.products.name} {v.size ? `(${v.size})` : ''} — {v.sku} — {ar?'متاح':'Available'}: {available(v.id)}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={1}
                    max={available(item.variant_id)}
                    value={item.quantity_requested}
                    onChange={e => setItems(p => p.map((x, j) => j === i ? { ...x, quantity_requested: parseInt(e.target.value) || 1 } : x))}
                    className="w-20 border border-erp-border rounded-lg px-2 py-1.5 text-sm text-end focus:outline-none focus:ring-2 focus:ring-erp-primary tabular-nums"
                  />
                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setItems(p => p.filter((_, j) => j !== i))}
                      className="text-red-400 hover:text-red-600 text-sm px-1"
                    >
                      ×
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          <FormField as="custom" label={ar ? 'ملاحظات' : 'Notes'}>
            <textarea
              rows={2}
              value={form.notes}
              onChange={e => setForm(p => ({ ...p, notes: e.target.value }))}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary resize-none"
              placeholder={ar ? 'ملاحظات اختيارية...' : 'Optional notes...'}
            />
          </FormField>

          <div className="flex gap-2 justify-end pt-2">
            <button
              onClick={() => setDrawerOpen(false)}
              className="px-4 py-2 text-sm border border-erp-border rounded-lg hover:bg-gray-50"
            >
              {ar ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              onClick={handleCreate}
              disabled={saving}
              className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg disabled:opacity-50"
            >
              {saving
                ? (ar ? 'جارٍ الحفظ...' : 'Saving...')
                : (ar ? 'حفظ كمسودة' : 'Save as Draft')
              }
            </button>
          </div>
        </div>
      </Drawer>

      {/* View Transfer Drawer */}
      {viewTransfer && (
        <Drawer
          open
          onClose={() => setViewTransfer(null)}
          title={`${ar ? 'تحويل' : 'Transfer'} ${viewTransfer.transfer_number}`}
        >
          <div className="space-y-4">
            <div className="rounded-lg bg-erp-workspace border border-erp-border p-3 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-erp-muted">{ar ? 'الحالة' : 'Status'}</span>
                <StatusPill
                  status={STATUS_LABELS[viewTransfer.status]?.pill ?? 'draft'}
                  label={STATUS_LABELS[viewTransfer.status]?.[ar ? 'ar' : 'en']}
                  lang={lang}
                />
              </div>
              <div className="flex justify-between">
                <span className="text-erp-muted">{ar ? 'من' : 'From'}</span>
                <span className="font-medium">{viewTransfer.from_warehouse?.name}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-erp-muted">{ar ? 'إلى' : 'To'}</span>
                <span className="font-medium">{viewTransfer.to_warehouse?.name}</span>
              </div>
              {viewTransfer.notes && (
                <div className="pt-1 text-erp-muted">{viewTransfer.notes}</div>
              )}
            </div>

            <div>
              <h4 className="text-sm font-semibold text-erp-text mb-2">{ar ? 'الأصناف' : 'Items'}</h4>
              <div className="rounded-lg border border-erp-border overflow-hidden">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50 border-b border-erp-border">
                    <tr>
                      <th className="px-3 py-2 text-start text-xs font-semibold text-erp-muted">{ar ? 'المنتج' : 'Product'}</th>
                      <th className="px-3 py-2 text-end text-xs font-semibold text-erp-muted">{ar ? 'الكمية' : 'Qty'}</th>
                      {viewTransfer.status === 'received' && (
                        <th className="px-3 py-2 text-end text-xs font-semibold text-erp-muted">{ar ? 'المستلم' : 'Received'}</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {(viewTransfer.warehouse_transfer_items ?? []).map(item => (
                      <tr key={item.id}>
                        <td className="px-3 py-2">
                          <div className="font-medium">
                            {ar ? item.product_variants?.products.name_ar || item.product_variants?.products.name : item.product_variants?.products.name}
                          </div>
                          <div className="text-xs text-erp-muted">{item.product_variants?.sku}</div>
                        </td>
                        <td className="px-3 py-2 text-end tabular-nums">{item.quantity_requested}</td>
                        {viewTransfer.status === 'received' && (
                          <td className="px-3 py-2 text-end tabular-nums">{item.quantity_received ?? '—'}</td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex flex-wrap gap-2 pt-2">
              {viewTransfer.status === 'draft' && (
                <>
                  <button
                    onClick={() => handleAction('submit', viewTransfer.id)}
                    disabled={saving}
                    className="flex-1 px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg disabled:opacity-50"
                  >
                    {ar ? 'إرسال للاعتماد' : 'Submit for Approval'}
                  </button>
                  <button
                    onClick={() => handleAction('cancel', viewTransfer.id)}
                    disabled={saving}
                    className="px-4 py-2 text-sm border border-red-300 text-red-600 rounded-lg hover:bg-red-50 disabled:opacity-50"
                  >
                    {ar ? 'إلغاء' : 'Cancel'}
                  </button>
                </>
              )}
              {viewTransfer.status === 'pending_approval' && canApprove && (
                <button
                  onClick={() => handleAction('approve', viewTransfer.id)}
                  disabled={saving}
                  className="flex-1 px-4 py-2 text-sm bg-green-600 hover:bg-green-700 text-white rounded-lg disabled:opacity-50"
                >
                  {ar ? 'اعتماد التحويل' : 'Approve Transfer'}
                </button>
              )}
              {viewTransfer.status === 'approved' && (
                <button
                  onClick={() => handleAction('in_transit', viewTransfer.id)}
                  disabled={saving}
                  className="flex-1 px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg disabled:opacity-50"
                >
                  {ar ? 'بدء النقل' : 'Mark In Transit'}
                </button>
              )}
              {viewTransfer.status === 'in_transit' && (
                <button
                  onClick={() => handleAction('receive', viewTransfer.id)}
                  disabled={saving}
                  className="flex-1 px-4 py-2 text-sm bg-green-600 hover:bg-green-700 text-white rounded-lg disabled:opacity-50"
                >
                  {ar ? 'تأكيد الاستلام' : 'Confirm Receipt'}
                </button>
              )}
            </div>
          </div>
        </Drawer>
      )}
      <ConfirmDialog open={!!deleteId} onClose={()=>setDeleteId(null)} onConfirm={()=>{if(deleteId)void handleAction("delete",deleteId)}} loading={saving} title={ar?"حذف مسودة التحويل":"Delete transfer draft"} message={ar?"سيتم حذف المسودة غير المرحلة فقط.":"Only an unposted draft will be deleted."}/>
    </Shell>
  );
}
