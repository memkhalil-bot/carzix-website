import { useLocation } from 'wouter';
import { useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, Trash2, CheckCircle } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { supabase } from '../../lib/supabase';
import { adjustInventory } from '../../api/inventory';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { fmtDate } from '../../lib/format';
import type { InventoryTxnType } from '../../api/types';

interface StockRow {
  inventory_id: string;
  variant_id: string;
  warehouse_id: string;
  sku: string;
  product_name: string;
  product_name_ar: string;
  size: string | null;
  warehouse_name: string;
  quantity_on_hand: number;
}

interface AdjustmentRow {
  id: string;
  txn_type: InventoryTxnType;
  quantity: number;
  note: string | null;
  created_at: string;
  product_variants?: { sku: string; size: string | null; products?: { name: string } };
  warehouses?: { name: string };
}

type AdjType = 'write_off' | 'purchase_return';

export function StockAdjustments() {
  const [,navigate]=useLocation();
  const { isAr } = useLang();
  const ar = isAr;
  const { hasPermission } = useAuth();
  const canEdit = hasPermission('inventory', 'edit');

  const [warehouses,setWarehouses] = useState<{id:string;name:string}[]>([]);
  useEffect(()=>{supabase.from('warehouses').select('id,name').eq('is_active',true).order('name').then(({data,error})=>{if(error)setError(error.message);else setWarehouses(data??[]);});},[]);
  const [rows, setRows] = useState<StockRow[]>([]);
  const [history, setHistory] = useState<AdjustmentRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);

  // Form state
  const [adjType, setAdjType] = useState<AdjType>('write_off');
  const [selectedVariant, setSelectedVariant] = useState('');
  const [selectedWarehouse, setSelectedWarehouse] = useState('');
  const [quantity, setQuantity] = useState('');
  const [reason, setReason] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    supabase
      .from('inventory')
      .select(`
        id,
        variant_id,
        warehouse_id,
        quantity_on_hand,
        warehouses(name),
        product_variants(sku,size,products(name,name_ar))
      `)
      .order('quantity_on_hand', { ascending: false })
      .then(({ data, error: e }) => {
        if (e) { setError(e.message); return; }
        setRows(
          (data ?? []).map((r: any) => ({
            inventory_id: r.id,
            variant_id: r.variant_id,
            warehouse_id: r.warehouse_id,
            sku: r.product_variants?.sku ?? '',
            product_name: r.product_variants?.products?.name ?? '',
            product_name_ar: r.product_variants?.products?.name_ar ?? '',
            size: r.product_variants?.size ?? null,
            warehouse_name: r.warehouses?.name ?? '',
            quantity_on_hand: r.quantity_on_hand ?? 0,
          }))
        );
      });
  }, [revision]);

  useEffect(() => {
    setLoadingHistory(true);
    supabase
      .from('inventory_transactions')
      .select(`
        id, txn_type, quantity, note, created_at,
        product_variants(sku,size,products(name)),
        warehouses(name)
      `)
      .in('txn_type', ['write_off', 'purchase_return'])
      .order('created_at', { ascending: false })
      .limit(100)
      .then(({ data, error: e }) => {
        setLoadingHistory(false);
        if (!e) setHistory((data ?? []) as unknown as AdjustmentRow[]);
      });
  }, [revision]);

  const selectedRow = rows.find(
    r => r.variant_id === selectedVariant && r.warehouse_id === selectedWarehouse
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canEdit) return;
    setError('');
    setSuccess('');
    const qty = parseInt(quantity, 10);
    if (!selectedVariant || !selectedWarehouse) {
      setError(ar ? 'يرجى اختيار المنتج والمستودع' : 'Please select a product and warehouse');
      return;
    }
    if (!qty || qty <= 0) {
      setError(ar ? 'الكمية يجب أن تكون أكبر من صفر' : 'Quantity must be greater than zero');
      return;
    }
    if (!selectedRow || qty > selectedRow.quantity_on_hand) {
      setError(ar ? 'الكمية أكبر من المخزون الحالي' : 'Quantity exceeds current stock');
      return;
    }
    if (!reason.trim()) {
      setError(ar ? 'يرجى إدخال السبب' : 'Please enter a reason');
      return;
    }

    setSubmitting(true);
    try {
      await adjustInventory({
        variantId: selectedVariant,
        warehouseId: selectedWarehouse,
        quantity: -qty,
        unitCostUsd: null,
        txnType: adjType,
        referenceType: adjType,
        notes: reason.trim(),
      });
      setSuccess(ar ? 'تم التعديل بنجاح' : 'Adjustment posted successfully');
      setSelectedVariant('');
      setSelectedWarehouse('');
      setQuantity('');
      setReason('');
      setRevision(r => r + 1);
    } catch (err: any) {
      setError(err?.message ?? (ar ? 'حدث خطأ' : 'An error occurred'));
    } finally {
      setSubmitting(false);
    }
  }


  // Filter variants by selected warehouse
  const variantsForWarehouse = selectedWarehouse
    ? rows.filter(r => r.warehouse_id === selectedWarehouse)
    : rows;

  const historyColumns: Column<AdjustmentRow>[] = [
    {
      key: 'txn_type',
      header: ar ? 'النوع' : 'Type',
      render: row => (
        <span className={`inline-flex items-center gap-1 text-xs font-medium px-2 py-0.5 rounded-full ${
          row.txn_type === 'write_off'
            ? 'bg-red-100 text-red-700'
            : 'bg-orange-100 text-orange-700'
        }`}>
          {row.txn_type === 'write_off'
            ? (ar ? 'شطب' : 'Write-off')
            : (ar ? 'مرتجع شراء' : 'Purchase Return')}
        </span>
      ),
    },
    {
      key: 'sku',
      header: ar ? 'المنتج' : 'Product',
      render: row => (
        <div>
          <div className="font-medium text-sm">{row.product_variants?.sku}</div>
          <div className="text-xs text-erp-muted">{row.product_variants?.size ?? '—'}</div>
        </div>
      ),
    },
    {
      key: 'warehouse',
      header: ar ? 'المستودع' : 'Warehouse',
      render: row => row.warehouses?.name ?? '—',
    },
    {
      key: 'quantity',
      header: ar ? 'الكمية' : 'Qty',
      className: 'text-end',
      render: row => (
        <span className="text-red-600 font-medium tabular-nums">{row.quantity}</span>
      ),
    },
    {
      key: 'note',
      header: ar ? 'السبب' : 'Reason',
      render: row => <span className="text-erp-muted text-xs">{row.note ?? '—'}</span>,
    },
    {
      key: 'created_at',
      header: ar ? 'التاريخ' : 'Date',
      render: row => <span className="text-xs text-erp-muted">{fmtDate(row.created_at)}</span>,
    },
  ];

  const title = ar ? 'تعديلات المخزون' : 'Stock Adjustments';

  return (
    <Shell title={title}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div>
          <h1 className="text-2xl font-bold text-erp-text">{title}</h1>
          <p className="text-sm text-erp-muted mt-1">
            {ar
              ? 'تسجيل شطب المخزون أو مرتجعات المشتريات'
              : 'Record stock write-offs and purchase returns'}
          </p>
        </div>

        {/* Form */}
        {canEdit && (
          <div className="bg-white rounded-xl border border-erp-border p-6">
            <h2 className="text-lg font-semibold text-erp-text mb-4">
              {ar ? 'تعديل جديد' : 'New Adjustment'}
            </h2>
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Adjustment type */}
              <div className="grid grid-cols-2 gap-4">
                <button
                  type="button"
                  onClick={() => setAdjType('write_off')}
                  className={`flex items-center gap-3 p-4 rounded-lg border-2 transition-colors text-start ${
                    adjType === 'write_off'
                      ? 'border-red-500 bg-red-50'
                      : 'border-erp-border hover:border-red-300'
                  }`}
                >
                  <Trash2 className={`w-5 h-5 ${adjType === 'write_off' ? 'text-red-600' : 'text-erp-muted'}`} />
                  <div>
                    <div className="font-medium text-sm">{ar ? 'شطب المخزون' : 'Write-Off'}</div>
                    <div className="text-xs text-erp-muted">{ar ? 'تالف، منتهي الصلاحية، سرقة' : 'Damaged, expired, theft'}</div>
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/erp/procurement/supplier-invoices')}
                  className={`flex items-center gap-3 p-4 rounded-lg border-2 transition-colors text-start ${
                    adjType === 'purchase_return'
                      ? 'border-orange-500 bg-orange-50'
                      : 'border-erp-border hover:border-orange-300'
                  }`}
                >
                  <RotateCcw className={`w-5 h-5 ${adjType === 'purchase_return' ? 'text-orange-600' : 'text-erp-muted'}`} />
                  <div>
                    <div className="font-medium text-sm">{ar ? 'مرتجع شراء' : 'Purchase Return'}</div>
                    <div className="text-xs text-erp-muted">{ar ? 'من فاتورة المورد المرتبطة' : 'From linked supplier invoice'}</div>
                  </div>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <FormField as="custom" label={ar ? 'المستودع' : 'Warehouse'} required>
                  <select
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                    value={selectedWarehouse}
                    onChange={e => { setSelectedWarehouse(e.target.value); setSelectedVariant(''); }}
                  >
                    <option value="">{ar ? 'اختر المستودع...' : 'Select warehouse...'}</option>
                    {warehouses.map(w => (
                      <option key={w.id} value={w.id}>{w.name}</option>
                    ))}
                  </select>
                </FormField>

                <FormField as="custom" label={ar ? 'المنتج (SKU)' : 'Product (SKU)'} required>
                  <select
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                    value={selectedVariant}
                    onChange={e => setSelectedVariant(e.target.value)}
                    disabled={!selectedWarehouse}
                  >
                    <option value="">{ar ? 'اختر المنتج...' : 'Select product...'}</option>
                    {variantsForWarehouse.map(r => (
                      <option key={r.variant_id} value={r.variant_id}>
                        {r.sku}{r.size ? ` (${r.size})` : ''} — {ar ? r.product_name_ar || r.product_name : r.product_name} [{ar ? 'متوفر' : 'On hand'}: {r.quantity_on_hand}]
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField
                  as="custom"
                  label={ar ? 'الكمية للخصم' : 'Quantity to Deduct'}
                  required
                  hint={selectedRow ? `${ar ? 'المتاح:' : 'Available:'} ${selectedRow.quantity_on_hand}` : undefined}
                >
                  <input
                    type="number"
                    min={1}
                    max={selectedRow?.quantity_on_hand}
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                    value={quantity}
                    onChange={e => setQuantity(e.target.value)}
                    placeholder="0"
                  />
                </FormField>

                <FormField as="custom" label={ar ? 'السبب' : 'Reason'} required>
                  <input
                    type="text"
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                    value={reason}
                    onChange={e => setReason(e.target.value)}
                    placeholder={ar ? 'سبب التعديل...' : 'Reason for adjustment...'}
                  />
                </FormField>
              </div>

              {error && (
                <div className="flex items-center gap-2 text-red-600 text-sm bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  {error}
                </div>
              )}
              {success && (
                <div className="flex items-center gap-2 text-green-700 text-sm bg-green-50 border border-green-200 rounded-lg px-3 py-2">
                  <CheckCircle className="w-4 h-4 shrink-0" />
                  {success}
                </div>
              )}

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={submitting}
                  className="bg-erp-primary hover:bg-erp-primary-hover text-white px-6 py-2 rounded-lg font-medium transition-colors disabled:opacity-50"
                >
                  {submitting ? (
                    <span className="flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                      {ar ? 'جاري الحفظ...' : 'Saving...'}
                    </span>
                  ) : (ar ? 'تسجيل التعديل' : 'Post Adjustment')}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* History */}
        <div className="bg-white rounded-xl border border-erp-border">
          <div className="px-6 py-4 border-b border-erp-border">
            <h2 className="text-lg font-semibold text-erp-text">
              {ar ? 'سجل التعديلات' : 'Adjustment History'}
            </h2>
          </div>
          {!loadingHistory && history.length === 0 ? (
            <EmptyState
              icon={Trash2}
              title={ar ? 'لا توجد تعديلات' : 'No adjustments yet'}
              description={ar ? 'ستظهر هنا تعديلات المخزون' : 'Stock adjustments will appear here'}
            />
          ) : (
            <DataTable
              columns={historyColumns}
              data={history}
              keyField="id"
              loading={loadingHistory}
              emptyMessage={ar ? 'لا توجد تعديلات' : 'No adjustments'}
            />
          )}
        </div>
      </div>
    </Shell>
  );
}
