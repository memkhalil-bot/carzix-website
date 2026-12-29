import { useEffect, useState } from 'react';
import { ClipboardList, Plus, ArrowRight, CheckCircle, AlertTriangle, Eye } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { Modal } from '../../components/ui/Modal';
import { supabase } from '../../lib/supabase';
import { adjustInventory } from '../../api/inventory';
import {
  fetchCycleCounts,
  fetchCycleCountItems,
  createCycleCount,
  loadCountItems,
  updateCountStatus,
  upsertCountedQty,
} from '../../api/cycleCounts';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fmtDate } from '../../lib/format';
import type { CycleCount as CycleCountType, CycleCountItem } from '../../api/types';

interface Warehouse { id: string; name: string; }

export function CycleCount() {
  const { isAr } = useLang();
  const ar = isAr;
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('inventory', 'edit');

  const [counts, setCounts] = useState<CycleCountType[]>([]);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  // Warehouses for create form
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);

  // Create modal
  const [showCreate, setShowCreate] = useState(false);
  const [newWarehouse, setNewWarehouse] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState('');

  // Count detail view
  const [activeCount, setActiveCount] = useState<CycleCountType | null>(null);
  const [items, setItems] = useState<CycleCountItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);
  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState('');
  const [postSuccess, setPostSuccess] = useState('');

  useEffect(() => {
    setLoading(true);
    fetchCycleCounts().then(data => {
      setCounts(data);
      setLoading(false);
    }).catch(() => setLoading(false));
  }, [revision]);

  useEffect(() => {
    supabase
      .from('warehouses')
      .select('id,name')
      .eq('is_active', true)
      .order('name')
      .then(({ data }) => setWarehouses((data ?? []) as Warehouse[]));
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!newWarehouse) {
      setCreateError(ar ? 'يرجى اختيار المستودع' : 'Please select a warehouse');
      return;
    }
    setCreating(true);
    setCreateError('');
    try {
      const count = await createCycleCount({ warehouseId: newWarehouse, notes: newNotes });
      await loadCountItems(count.id, newWarehouse);
      setShowCreate(false);
      setNewWarehouse('');
      setNewNotes('');
      setRevision(r => r + 1);
      await openCount(count);
    } catch (err: any) {
      setCreateError(err?.message ?? (ar ? 'حدث خطأ' : 'An error occurred'));
    } finally {
      setCreating(false);
    }
  }

  async function openCount(count: CycleCountType) {
    setActiveCount(count);
    setPostError('');
    setPostSuccess('');
    setLoadingItems(true);
    try {
      const data = await fetchCycleCountItems(count.id);
      setItems(data);
    } catch(e) { setItems([]); setPostError((e as Error).message); } finally {
      setLoadingItems(false);
    }
  }

  async function handleQtyChange(itemId: string, value: string) {
    const qty = value === '' ? null : parseInt(value, 10);
    setItems(prev => prev.map(i => i.id === itemId ? { ...i, counted_qty: qty } : i));
    await upsertCountedQty(itemId, isNaN(qty as number) ? null : qty);
  }

  async function handleStartCount(countId: string) {
    await updateCountStatus(countId, 'in_progress');
    setActiveCount(prev => prev ? { ...prev, status: 'in_progress' } : prev);
    setCounts(prev => prev.map(c => c.id === countId ? { ...c, status: 'in_progress' } : c));
  }

  async function handlePostAdjustments() {
    if (!activeCount || items.length===0 || items.some(i=>i.counted_qty===null)) { setPostError(ar?'أكمل عدّ جميع الأصناف أولاً.':'Count all items first.'); return; }
    setPosting(true);
    setPostError('');
    setPostSuccess('');

    try {
      const variances = items.filter(
        i => i.counted_qty !== null && i.counted_qty !== i.system_qty
      );

      for (const item of variances) {
        const variance = (item.counted_qty ?? 0) - item.system_qty;
        await adjustInventory({
          variantId: item.variant_id,
          warehouseId: activeCount.warehouse_id,
          quantity: variance,
          unitCostUsd: null,
          txnType: 'adjustment',
          referenceType: 'cycle_count',
          referenceId: activeCount.id,
          notes: `Cycle count ${activeCount.count_number}: variance ${variance > 0 ? '+' : ''}${variance}`,
        });
      }

      await updateCountStatus(activeCount.id, 'completed');
      setActiveCount(prev => prev ? { ...prev, status: 'completed' } : prev);
      setCounts(prev => prev.map(c => c.id === activeCount.id ? { ...c, status: 'completed' } : c));
      setPostSuccess(
        ar
          ? `تم نشر ${variances.length} تعديل بنجاح`
          : `${variances.length} adjustment(s) posted successfully`
      );
      setRevision(r => r + 1);
    } catch (err: any) {
      setPostError(err?.message ?? (ar ? 'حدث خطأ' : 'An error occurred'));
    } finally {
      setPosting(false);
    }
  }

  const statusLabel = (status: string) => {
    const map: Record<string, { en: string; ar: string }> = {
      draft:       { en: 'Draft',       ar: 'مسودة' },
      in_progress: { en: 'In Progress', ar: 'قيد التنفيذ' },
      completed:   { en: 'Completed',   ar: 'مكتمل' },
      cancelled:   { en: 'Cancelled',   ar: 'ملغى' },
    };
    return ar ? (map[status]?.ar ?? status) : (map[status]?.en ?? status);
  };

  const columns: Column<CycleCountType>[] = [
    {
      key: 'count_number',
      header: ar ? 'رقم الجرد' : 'Count #',
      render: row => <span className="font-mono font-medium text-sm">{row.count_number}</span>,
    },
    {
      key: 'warehouse',
      header: ar ? 'المستودع' : 'Warehouse',
      render: row => row.warehouse?.name ?? '—',
    },
    {
      key: 'status',
      header: ar ? 'الحالة' : 'Status',
      render: row => (
        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
          row.status === 'completed' ? 'bg-green-100 text-green-700' :
          row.status === 'in_progress' ? 'bg-yellow-100 text-yellow-700' :
          row.status === 'cancelled' ? 'bg-gray-100 text-gray-500' :
          'bg-erp-border text-erp-muted'
        }`}>
          {statusLabel(row.status)}
        </span>
      ),
    },
    {
      key: 'created_at',
      header: ar ? 'التاريخ' : 'Date',
      render: row => <span className="text-xs text-erp-muted">{fmtDate(row.created_at)}</span>,
    },
    {
      key: 'actions',
      header: '',
      render: row => (
        <button
          onClick={() => openCount(row)}
          className="p-1.5 hover:text-erp-primary transition-colors"
          aria-label={ar ? 'عرض' : 'View'}
        >
          <Eye className="w-4 h-4" />
        </button>
      ),
    },
  ];

  const title = ar ? 'الجرد الدوري' : 'Cycle Count';

  // ── Detail view (active count) ──
  if (activeCount) {
    const variances = items.filter(i => i.counted_qty !== null && i.counted_qty !== i.system_qty);
    const unscanned = items.filter(i => i.counted_qty === null).length;
    const isDone = activeCount.status === 'completed' || activeCount.status === 'cancelled';

    return (
      <Shell title={title}>
        <div className="p-6 space-y-6">
          {/* Back + header */}
          <div className="flex items-center gap-3">
            <button
              onClick={() => setActiveCount(null)}
              className="text-erp-muted hover:text-erp-text transition-colors text-sm flex items-center gap-1"
            >
              {ar ? <ArrowRight className="w-4 h-4" /> : null}
              {ar ? 'العودة' : 'Back'}
              {!ar ? <ArrowRight className="w-4 h-4 rotate-180" /> : null}
            </button>
            <span className="text-erp-border">|</span>
            <h1 className="text-xl font-bold text-erp-text">{activeCount.count_number}</h1>
            <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
              activeCount.status === 'completed' ? 'bg-green-100 text-green-700' :
              activeCount.status === 'in_progress' ? 'bg-yellow-100 text-yellow-700' :
              'bg-erp-border text-erp-muted'
            }`}>
              {statusLabel(activeCount.status)}
            </span>
          </div>

          {/* Summary cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            {[
              { label: ar ? 'الأصناف' : 'Total Items', val: items.length, color: 'text-erp-text' },
              { label: ar ? 'تم مسحه' : 'Scanned', val: items.filter(i => i.counted_qty !== null).length, color: 'text-erp-primary' },
              { label: ar ? 'لم يُمسح' : 'Unscanned', val: unscanned, color: unscanned > 0 ? 'text-yellow-600' : 'text-green-600' },
              { label: ar ? 'فروقات' : 'Variances', val: variances.length, color: variances.length > 0 ? 'text-red-600' : 'text-green-600' },
            ].map(card => (
              <div key={card.label} className="bg-white rounded-xl border border-erp-border p-4 text-center">
                <div className={`text-2xl font-bold ${card.color}`}>{card.val}</div>
                <div className="text-xs text-erp-muted mt-1">{card.label}</div>
              </div>
            ))}
          </div>

          <div className="rounded-lg border border-erp-border bg-white p-4 text-sm">
            {activeCount.status==='draft' ? (ar?'الخطوة 1: اضغط بدء الجرد، ثم عدّ كل صنف فعلياً.':'Step 1: Start the count, then physically count each item.') : activeCount.status==='in_progress' ? (ar?'الخطوة 2: أدخل الكمية الفعلية لكل صنف (حتى الصفر)، ثم راجع الفروقات قبل اعتمادها.':'Step 2: Enter actual quantities (including zero), then review variances before posting.') : (ar?'تم إنهاء جلسة الجرد.':'Count session closed.')}
            {!loadingItems && items.length===0 && <p className="mt-2 text-erp-muted">{ar?'لا توجد أرصدة في هذا المستودع للجرد.':'No stock balances to count in this warehouse.'}</p>}
          </div>
          {/* Items table */}
          <div className="bg-white rounded-xl border border-erp-border">
            <div className="px-6 py-4 border-b border-erp-border flex items-center justify-between">
              <h2 className="text-lg font-semibold text-erp-text">
                {ar ? 'أصناف الجرد' : 'Count Items'}
              </h2>
              {activeCount.status === 'draft' && canEdit && (
                <button
                  onClick={() => handleStartCount(activeCount.id)}
                  className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium"
                >
                  {ar ? 'بدء الجرد' : 'Start Count'}
                </button>
              )}
            </div>

            {loadingItems ? (
              <div className="p-6 text-center text-erp-muted text-sm">
                {ar ? 'جارٍ التحميل...' : 'Loading...'}
              </div>
            ) : items.length === 0 ? (
              <EmptyState
                icon={ClipboardList}
                title={ar ? 'لا توجد أصناف' : 'No items loaded'}
                description={ar ? 'لا يوجد مخزون في هذا المستودع' : 'No stock found in this warehouse'}
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-gray-50">
                    <tr>
                      <th className="px-4 py-3 text-start font-medium text-erp-muted text-xs uppercase">{ar ? 'SKU' : 'SKU'}</th>
                      <th className="px-4 py-3 text-start font-medium text-erp-muted text-xs uppercase">{ar ? 'المنتج' : 'Product'}</th>
                      <th className="px-4 py-3 text-end font-medium text-erp-muted text-xs uppercase">{ar ? 'النظام' : 'System'}</th>
                      <th className="px-4 py-3 text-end font-medium text-erp-muted text-xs uppercase">{ar ? 'المعدود' : 'Counted'}</th>
                      <th className="px-4 py-3 text-end font-medium text-erp-muted text-xs uppercase">{ar ? 'الفرق' : 'Variance'}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-erp-border">
                    {items.map(item => {
                      const variance = item.counted_qty !== null
                        ? item.counted_qty - item.system_qty
                        : null;
                      return (
                        <tr key={item.id} className="hover:bg-gray-50">
                          <td className="px-4 py-3 font-mono text-xs">
                            {item.product_variants?.sku ?? '—'}
                          </td>
                          <td className="px-4 py-3">
                            <div>{ar
                              ? (item.product_variants?.products?.name_ar || item.product_variants?.products?.name)
                              : item.product_variants?.products?.name}
                            </div>
                            {item.product_variants?.size && (
                              <div className="text-xs text-erp-muted">{item.product_variants.size}</div>
                            )}
                          </td>
                          <td className="px-4 py-3 text-end tabular-nums font-medium">
                            {item.system_qty}
                          </td>
                          <td className="px-4 py-3 text-end">
                            {isDone ? (
                              <span className="tabular-nums">{item.counted_qty ?? '—'}</span>
                            ) : (
                              <input
                                type="number"
                                min={0}
                                className="w-20 border border-erp-border rounded px-2 py-1 text-end text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                                value={item.counted_qty ?? ''}
                                onChange={e => handleQtyChange(item.id, e.target.value)}
                                disabled={activeCount.status === 'draft'}
                              />
                            )}
                          </td>
                          <td className="px-4 py-3 text-end tabular-nums">
                            {variance !== null ? (
                              <span className={
                                variance > 0 ? 'text-green-600 font-medium' :
                                variance < 0 ? 'text-red-600 font-medium' :
                                'text-erp-muted'
                              }>
                                {variance > 0 ? `+${variance}` : variance}
                              </span>
                            ) : (
                              <span className="text-erp-muted">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Post adjustments */}
          {activeCount.status === 'in_progress' && canEdit && (
            <div className="bg-white rounded-xl border border-erp-border p-6">
              <h2 className="text-lg font-semibold text-erp-text mb-2">
                {ar ? 'نشر التعديلات' : 'Post Adjustments'}
              </h2>
              <p className="text-sm text-erp-muted mb-4">
                {ar
                  ? `سيتم نشر ${variances.length} تعديل للأصناف ذات الفروقات`
                  : `${variances.length} adjustment(s) will be posted for items with variances`}
              </p>

              {postError && (
                <div className="flex items-center gap-2 text-red-600 text-sm bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {postError}
                </div>
              )}
              {postSuccess && (
                <div className="flex items-center gap-2 text-green-700 text-sm bg-green-50 border border-green-200 rounded-lg px-3 py-2 mb-4">
                  <CheckCircle className="w-4 h-4 shrink-0" />
                  {postSuccess}
                </div>
              )}

              <button
                onClick={handlePostAdjustments}
                disabled={posting || loadingItems || unscanned > 0 || items.length===0}
                className="bg-erp-primary hover:bg-erp-primary-hover text-white px-6 py-2 rounded-lg font-medium transition-colors disabled:opacity-50"
              >
                {posting ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    {ar ? 'جارٍ النشر...' : 'Posting...'}
                  </span>
                ) : (ar ? 'نشر التعديلات وإغلاق الجرد' : 'Post Adjustments & Complete Count')}
              </button>
            </div>
          )}
        </div>
      </Shell>
    );
  }

  // ── List view ──
  return (
    <Shell title={title}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold text-erp-text">{title}</h1>
            <p className="text-sm text-erp-muted mt-1">
              {ar ? 'جرد المخزون الفعلي ومطابقته مع النظام' : 'Physical stock count and variance reconciliation'}
            </p>
          </div>
          {canEdit && (
            <button
              onClick={() => { setShowCreate(true); setCreateError(''); }}
              className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
            >
              <Plus className="w-4 h-4" />
              {ar ? 'جرد جديد' : 'New Count'}
            </button>
          )}
        </div>

        <div className="bg-white rounded-xl border border-erp-border">
          {!loading && counts.length === 0 ? (
            <EmptyState
              icon={ClipboardList}
              title={ar ? 'لا توجد جرد' : 'No cycle counts yet'}
              description={ar ? 'ابدأ بإنشاء جرد جديد للمخزون' : 'Start by creating a new cycle count'}
              action={
                canEdit ? (
                  <button
                    onClick={() => setShowCreate(true)}
                    className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium mt-4"
                  >
                    <Plus className="w-4 h-4" />
                    {ar ? 'جرد جديد' : 'New Count'}
                  </button>
                ) : undefined
              }
            />
          ) : (
            <DataTable
              columns={columns}
              data={counts}
              keyField="id"
              loading={loading}
              emptyMessage={ar ? 'لا توجد جرد' : 'No cycle counts'}
            />
          )}
        </div>
      </div>

      {/* Create modal */}
      {showCreate && (
        <Modal
          open={showCreate}
          onClose={() => setShowCreate(false)}
          title={ar ? 'جرد جديد' : 'New Cycle Count'}
        >
          <form onSubmit={handleCreate} className="space-y-4 p-1">
            <FormField as="custom" label={ar ? 'المستودع' : 'Warehouse'} required>
              <select
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={newWarehouse}
                onChange={e => setNewWarehouse(e.target.value)}
              >
                <option value="">{ar ? 'اختر المستودع...' : 'Select warehouse...'}</option>
                {warehouses.map(w => (
                  <option key={w.id} value={w.id}>{w.name}</option>
                ))}
              </select>
            </FormField>

            <FormField as="custom" label={ar ? 'ملاحظات' : 'Notes'}>
              <textarea
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                rows={2}
                value={newNotes}
                onChange={e => setNewNotes(e.target.value)}
                placeholder={ar ? 'ملاحظات اختيارية...' : 'Optional notes...'}
              />
            </FormField>

            {createError && (
              <div className="flex items-center gap-2 text-red-600 text-sm bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {createError}
              </div>
            )}

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setShowCreate(false)}
                className="border border-erp-border text-erp-text hover:bg-gray-50 px-4 py-2 rounded-lg text-sm"
              >
                {ar ? 'إلغاء' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={creating}
                className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium disabled:opacity-50"
              >
                {creating ? (
                  <span className="flex items-center gap-2">
                    <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    {ar ? 'جارٍ الإنشاء...' : 'Creating...'}
                  </span>
                ) : (ar ? 'إنشاء' : 'Create')}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </Shell>
  );
}
