import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Plus, CheckCircle, Download, Trash2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchGoodsReceipts, fetchPurchaseOrders, fetchPurchaseOrder, createGoodsReceipt, confirmGrn, deleteGoodsReceipt, fetchWarehouses } from '../../api/procurement';
import { fetchSuppliers } from '../../api/suppliers';
import { fetchAllVariants } from '../../api/products';
import { remainingPurchaseQuantity, procurementError } from '../../lib/procurementValidation';
import type { GoodsReceipt } from '../../api/types';
import { fmtDate, todayISO } from '../../lib/format';

interface LineItem {
  po_item_id?: string;
  variant_id?: string | null;
  description: string;
  quantity_received: number;
  unit_cost_usd: number;
}

export function GoodsReceiptList() {
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<GoodsReceipt[]>([]);
  const [pos, setPos] = useState<any[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [variants, setVariants] = useState<Awaited<ReturnType<typeof fetchAllVariants>>>([]);
  const [warehouses, setWarehouses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [confirmModal, setConfirmModal] = useState<any>(null);
  const [confirmForm, setConfirmForm] = useState({ supplier_name: '', invoice_date: todayISO(), due_date: '' });
  const [form, setForm] = useState({ po_id: '', supplier_id: '', warehouse_id: '', receipt_date: todayISO(), notes: '' });
  const [items, setItems] = useState<LineItem[]>([{ description: '', quantity_received: 1, unit_cost_usd: 0 }]);
  const [saving, setSaving] = useState(false);
  const [loadingPo, setLoadingPo] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<any>(null);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchGoodsReceipts(), fetchPurchaseOrders(), fetchSuppliers(), fetchWarehouses(), fetchAllVariants()])
      .then(([grn, po, sups, whs, variantRows]) => {
        setVariants(variantRows);
        setRows(grn);
        setPos(po);
        setSuppliers(sups as any[]);
        setWarehouses(whs);
        // Auto-select first warehouse if none selected
        setForm(prev => prev.warehouse_id ? prev : { ...prev, warehouse_id: whs[0]?.id ?? '' });
      })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    if (q && !r.grn_number.toLowerCase().includes(q)) return false;
    if (dateFrom && r.receipt_date < dateFrom) return false;
    if (dateTo && r.receipt_date > dateTo) return false;
    return true;
  });

  const handlePoChange = (poId: string) => {
    setForm(p => ({ ...p, po_id: poId }));
    setItems(poId ? [] : [{ description: '', quantity_received: 1, unit_cost_usd: 0 }]);
    setMsg('');
  };

  const loadPoItems = async () => {
    if (!form.po_id) return;
    setLoadingPo(true);
    try {
      const po = await fetchPurchaseOrder(form.po_id);
      const poItems: any[] = (po as any).purchase_order_items ?? [];
      if (poItems.length === 0) {
        setMsg(isAr ? 'لا توجد أصناف في هذا الأمر' : 'No items found in this PO');
        return;
      }
      const loaded: LineItem[] = poItems
        .map((item: any) => {
          const variantInfo = item.product_variants;
          const variantLabel = variantInfo
            ? [isAr ? variantInfo.products?.name_ar || variantInfo.products?.name : variantInfo.products?.name, variantInfo.size].filter(Boolean).join(' ')
            : '';
          const desc = item.description || variantLabel || '';
          const remaining = remainingPurchaseQuantity(item.quantity_ordered ?? 0, item.quantity_received ?? 0);
          const cost = item.unit_cost ?? 0;
          return {
            po_item_id: item.id,
            variant_id: item.variant_id ?? null,
            description: desc,
            quantity_received: remaining,
            unit_cost_usd: cost,
          };
        })
        .filter((item: LineItem) => item.quantity_received > 0);

      if (loaded.length === 0) {
        setMsg(isAr ? 'جميع أصناف هذا الأمر مستلمة بالكامل أو لا تحتوي على تكلفة' : 'All PO items are fully received or have no unit cost');
        return;
      }
      if (loaded.some(i => !i.variant_id)) {
        setItems([]);
        setMsg(isAr ? 'اربط الأصناف في تفاصيل أمر الشراء أولاً ثم أعد جلبها.' : 'Link the items in Purchase Order Details first, then reload them.');
        return;
      }
      setItems(loaded);
      setMsg('');
      // Always sync supplier from PO
      if ((po as any).supplier_id) {
        setForm(p => ({ ...p, supplier_id: (po as any).supplier_id, warehouse_id: po.warehouse_id || p.warehouse_id }));
      }
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setLoadingPo(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteGoodsReceipt(deleteTarget.id);
      setDeleteTarget(null);
      load();
    } catch (e: any) { setMsg(procurementError(e, isAr)); }
    finally { setSaving(false); }
  };

  const handleConfirmGrn = async () => {
    if (!confirmModal) return;
    setSaving(true);
    try {
      const supplierName = (confirmModal.suppliers as any)?.name || confirmForm.supplier_name;
      await confirmGrn({
        grn_id: confirmModal.id,
        supplier_name: supplierName || confirmForm.supplier_name || undefined,
        invoice_date: confirmForm.invoice_date || undefined,
        due_date: confirmForm.due_date || undefined,
      });
      setConfirmModal(null);
      load();
    } catch (e: any) { setMsg(procurementError(e, isAr)); }
    finally { setSaving(false); }
  };

  const addLine = () => setItems(prev => [...prev, { description: '', quantity_received: 1, unit_cost_usd: 0 }]);
  const updateLine = (i: number, key: keyof LineItem, val: string | number | null) =>
    setItems(prev => prev.map((l, idx) => idx === i ? { ...l, [key]: val } : l));
  const removeLine = (i: number) => setItems(prev => prev.filter((_, idx) => idx !== i));

  const handleSave = async () => {
    if (!form.warehouse_id) { setMsg(isAr ? 'يرجى اختيار المخزن' : 'Please select a warehouse'); return; }
    const validItems = items.filter(i => i.quantity_received > 0);
    if (!form.supplier_id || !validItems.length) { setMsg(isAr ? 'حدد المورد وأضف الأصناف.' : 'Select a supplier and add items.'); return; }
    if (validItems.some(i => !i.variant_id || i.unit_cost_usd <= 0)) { setMsg(procurementError({message:'GRN_UNLINKED_PRODUCT'},isAr)); return; }
    if (form.po_id && validItems.some(i => !i.po_item_id)) { setMsg(procurementError({message:'GRN_PO_LINE_MISMATCH'},isAr)); return; }
    setSaving(true);
    try {
      await createGoodsReceipt({ ...form, po_id: form.po_id || undefined, supplier_id: form.supplier_id || undefined, items: validItems });
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(procurementError(e,isAr));
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<GoodsReceipt>[] = [
    { key: 'grn_number', header: t('procurement.grnNumber', lang), sortable: true },
    {
      key: 'supplier_id', header: t('procurement.supplier', lang),
      render: r => { const s = (r as any).suppliers; return isAr ? s?.name_ar || s?.name || '—' : s?.name || '—'; },
    },
    {
      key: 'po_id', header: t('procurement.poNumber', lang),
      render: r => (r.purchase_orders as any)?.po_number ?? '—',
    },
    { key: 'receipt_date', header: t('procurement.receivedDate', lang), render: r => fmtDate(r.receipt_date) },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={(r as any).status ?? 'draft'} lang={lang} /> },
    {
      key: 'id', header: t('common.actions', lang),
      render: r => (
        <div className="flex items-center gap-2">
          {(r as any).status === 'draft' ? (
            <button onClick={e => { e.stopPropagation(); setMsg(''); setConfirmModal(r); setConfirmForm({ supplier_name: (r as any).suppliers?.name || '', invoice_date: todayISO(), due_date: '' }); }}
              className="inline-flex items-center gap-1 text-xs text-erp-primary hover:underline font-medium">
              <CheckCircle size={12} /> {isAr ? 'تأكيد' : 'Confirm'}
            </button>
          ) : (
            <span className="text-xs text-erp-muted">{isAr ? 'مؤكد' : 'Confirmed'}</span>
          )}
          <button
            onClick={e => { e.stopPropagation(); setDeleteTarget(r); }}
            className="inline-flex items-center gap-1 text-xs text-red-500 hover:text-red-700"
            title={isAr ? 'حذف' : 'Delete'}>
            <Trash2 size={12} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <Shell title={t('procurement.grn', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} placeholder={`${t('common.search', lang)}…`} />
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={isAr ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={isAr ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </div>
          <button onClick={() => { setForm({ po_id: '', supplier_id: '', warehouse_id: warehouses[0]?.id ?? '', receipt_date: todayISO(), notes: '' }); setItems([{ description: '', quantity_received: 1, unit_cost_usd: 0 }]); setMsg(''); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {t('procurement.addGRN', lang)}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="goods-receipts" lang={lang} onRowClick={(row: any) => navigate(`/erp/procurement/goods-receipts/${row.id}`)} />
      </div>

      <Modal open={!!confirmModal} onClose={() => setConfirmModal(null)}
        title={isAr ? 'تأكيد استلام البضاعة' : 'Confirm Goods Receipt'}
        footer={<>
          <button onClick={() => setConfirmModal(null)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleConfirmGrn} disabled={saving} className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">
            {saving ? t('common.loading', lang) : (isAr ? 'تأكيد وتسجيل' : 'Confirm & Post')}
          </button>
        </>}>
        <div className="space-y-3 text-sm">
          {msg && <div role="alert" className="rounded bg-red-50 p-2 text-red-700">{msg}</div>}
          <p className="text-erp-muted text-xs">
            {isAr
              ? 'سيتم تحديث المخزون وإنشاء فاتورة مورد وقيد محاسبي تلقائياً.'
              : 'This will update inventory, create a supplier invoice, and post a journal entry.'}
          </p>
          {!(confirmModal as any)?.suppliers?.name && (
            <FormField label={isAr ? 'اسم المورد' : 'Supplier Name'} required value={confirmForm.supplier_name}
              onChange={e => setConfirmForm(p => ({ ...p, supplier_name: e.target.value }))} />
          )}
          <div className="grid grid-cols-2 gap-3">
            <FormField label={isAr ? 'تاريخ الفاتورة' : 'Invoice Date'} type="date" value={confirmForm.invoice_date}
              onChange={e => setConfirmForm(p => ({ ...p, invoice_date: e.target.value }))} />
            <FormField label={isAr ? 'تاريخ الاستحقاق' : 'Due Date'} type="date" value={confirmForm.due_date}
              onChange={e => setConfirmForm(p => ({ ...p, due_date: e.target.value }))} />
          </div>
        </div>
      </Modal>

      <Modal open={!!deleteTarget} onClose={() => setDeleteTarget(null)}
        title={isAr ? 'تأكيد الحذف' : 'Confirm Delete'}
        footer={<>
          <button onClick={() => setDeleteTarget(null)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
          <button onClick={handleDelete} disabled={saving} className="px-4 py-2 text-sm bg-red-600 hover:bg-red-700 text-white rounded-lg font-medium disabled:opacity-50">
            {saving ? t('common.loading', lang) : (isAr ? 'حذف' : 'Delete')}
          </button>
        </>}>
        <p className="text-sm text-erp-text">
          {isAr
            ? `هل تريد حذف ${deleteTarget?.grn_number}؟ لا يمكن التراجع.`
            : `Delete ${deleteTarget?.grn_number}? This cannot be undone.`}
        </p>
      </Modal>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={t('procurement.addGRN', lang)} width="w-[560px]"
        footer={
          <>
            <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-gray-300 dark:border-gray-600 rounded-lg text-gray-700 dark:text-gray-300">{t('common.cancel', lang)}</button>
            <button onClick={handleSave} disabled={saving}
              className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">
              {saving ? t('common.loading', lang) : t('common.save', lang)}
            </button>
          </>
        }>
        <div className="space-y-4">
          {msg && <div role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{msg}</div>}
          <FormField as="select" label={t('procurement.supplier', lang)} value={form.supplier_id}
            onChange={e => setForm(p => ({ ...p, supplier_id: e.target.value }))}>
            <option value="">— {isAr ? 'اختر المورد' : 'Select Supplier'} —</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{isAr ? s.name_ar || s.name : s.name}</option>)}
          </FormField>

          <FormField as="select" label={isAr ? 'المخزن' : 'Warehouse'} required value={form.warehouse_id}
            onChange={e => setForm(p => ({ ...p, warehouse_id: e.target.value }))}>
            <option value="">— {isAr ? 'اختر المخزن' : 'Select Warehouse'} —</option>
            {warehouses.map(w => <option key={w.id} value={w.id}>{isAr ? w.name_ar || w.name : w.name} ({w.code})</option>)}
          </FormField>

          <div className="flex gap-2 items-end">
            <div className="flex-1">
              <FormField as="select" label={t('procurement.poNumber', lang)} value={form.po_id}
                onChange={e => handlePoChange(e.target.value)} disabled={loadingPo}>
                <option value="">— {isAr ? 'بدون أمر شراء' : 'Without PO'} —</option>
                {pos
                  .filter(po => !['cancelled', 'received'].includes(po.status))
                  .map(po => {
                    const statusLabel = po.status === 'partially_received'
                      ? (isAr ? ' (جزئي)' : ' (Partial)')
                      : po.status === 'draft' ? (isAr ? ' (مسودة)' : ' (Draft)') : '';
                    return <option key={po.id} value={po.id}>{po.po_number}{statusLabel}</option>;
                  })}
              </FormField>
            </div>
            {form.po_id && (
              <button
                onClick={loadPoItems}
                disabled={loadingPo}
                className="mb-0.5 inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-erp-primary text-erp-primary hover:bg-erp-primary hover:text-white text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
              >
                <Download size={13} />
                {loadingPo
                  ? (isAr ? 'جاري الجلب…' : 'Loading…')
                  : (isAr ? 'جلب أصناف الأمر' : 'Load PO Items')}
              </button>
            )}
          </div>

          <FormField label={t('procurement.receivedDate', lang)} type="date" value={form.receipt_date}
            onChange={e => setForm(p => ({ ...p, receipt_date: e.target.value }))} />
          <FormField as="textarea" label={t('common.notes', lang)} value={form.notes}
            onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{isAr ? 'الأصناف المستلمة' : 'Received Items'}</p>
              <button onClick={addLine} disabled={!!form.po_id} className="text-xs text-erp-primary hover:underline">+ {isAr ? 'إضافة' : 'Add'}</button>
            </div>
            {items.length > 0 && (
              <div className="grid grid-cols-[1fr_60px_70px_24px] gap-1 mb-1 px-1">
                <span className="text-xs text-erp-muted">{isAr ? 'الصنف' : 'Item'}</span>
                <span className="text-xs text-erp-muted text-center">{isAr ? 'كمية' : 'Qty'}</span>
                <span className="text-xs text-erp-muted text-end">{isAr ? 'تكلفة USD' : 'Cost USD'}</span>
                <span />
              </div>
            )}
            <div className="space-y-1.5">
              {items.map((item, i) => (
                <div key={i} className="grid grid-cols-[1fr_60px_70px_24px] gap-1 items-center">
                  <div className="min-w-0">
                    {item.description && <div className="text-xs text-erp-muted truncate" title={item.description}>{item.description}</div>}
                    <select
                      aria-label={isAr ? 'ربط صنف المخزون' : 'Link inventory item'}
                      value={item.variant_id ?? ''}
                      disabled={!!item.po_item_id}
                      onChange={e => {
                        const selected = variants.find(v => v.id === e.target.value);
                        setItems(prev => prev.map((line, idx) => idx === i ? { ...line, variant_id: selected?.id ?? null,
                          description: line.description || (selected ? [isAr ? selected.products?.name_ar || selected.products?.name : selected.products?.name, selected.size].filter(Boolean).join(' — ') : '') } : line));
                      }}
                      className="w-full rounded-lg border border-erp-border bg-white px-2 py-1.5 text-xs">
                      <option value="">{isAr ? 'اختر الصنف من المخزون' : 'Select stock item'}</option>
                      {variants.map(v => <option key={v.id} value={v.id}>{isAr ? v.products?.name_ar || v.products?.name : v.products?.name} — {v.size} ({v.sku})</option>)}
                    </select>
                  </div>
                  <input
                    type="number" min="0.01" step="0.01"
                    value={item.quantity_received}
                    onChange={e => updateLine(i, 'quantity_received', parseFloat(e.target.value) || 0)}
                    className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-xs text-center"
                  />
                  <input
                    type="number" min="0" step="0.01"
                    value={item.unit_cost_usd}
                    disabled={!!item.po_item_id}
                    onChange={e => updateLine(i, 'unit_cost_usd', parseFloat(e.target.value) || 0)}
                    className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-xs text-end"
                  />
                  <button onClick={() => removeLine(i)} className="text-gray-400 hover:text-red-500 text-sm leading-none">×</button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Drawer>
    </Shell>
  );
}
