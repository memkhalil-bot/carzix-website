import { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchGoodsReceipts, fetchPurchaseOrders, createGoodsReceipt } from '../../api/procurement';
import { fetchAllVariants } from '../../api/products';
import type { GoodsReceipt } from '../../api/types';
import { fmtDate, todayISO } from '../../lib/format';

interface LineItem { po_item_id?: string; variant_id: string; quantity_received: number; unit_cost_usd: number; }

export function GoodsReceiptList() {
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<GoodsReceipt[]>([]);
  const [pos, setPos] = useState<any[]>([]);
  const [variants, setVariants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState({ po_id: '', warehouse_id: '00000000-0000-0000-0001-000000000001', receipt_date: todayISO(), notes: '' });
  const [items, setItems] = useState<LineItem[]>([{ variant_id: '', quantity_received: 1, unit_cost_usd: 0 }]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    Promise.all([fetchGoodsReceipts(), fetchPurchaseOrders(), fetchAllVariants()])
      .then(([grn, po, vars]) => { setRows(grn); setPos(po); setVariants(vars); })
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

  const addLine = () => setItems(prev => [...prev, { variant_id: '', quantity_received: 1, unit_cost_usd: 0 }]);
  const updateLine = (i: number, key: keyof LineItem, val: string | number) =>
    setItems(prev => prev.map((l, idx) => idx === i ? { ...l, [key]: val } : l));
  const removeLine = (i: number) => setItems(prev => prev.filter((_, idx) => idx !== i));

  const handleSave = async () => {
    const validItems = items.filter(i => i.variant_id && i.quantity_received > 0);
    if (validItems.length === 0) return;
    setSaving(true);
    try {
      await createGoodsReceipt({ ...form, po_id: form.po_id || undefined, items: validItems });
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<GoodsReceipt>[] = [
    { key: 'grn_number', header: t('procurement.grnNumber', lang), sortable: true },
    {
      key: 'po_id', header: t('procurement.poNumber', lang),
      render: r => (r.purchase_orders as any)?.po_number ?? '—',
    },
    { key: 'receipt_date', header: t('procurement.receivedDate', lang), render: r => fmtDate(r.receipt_date) },
    { key: 'notes', header: t('common.notes', lang), render: r => r.notes ?? '—' },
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
          <button onClick={() => { setForm({ po_id: '', warehouse_id: '00000000-0000-0000-0001-000000000001', receipt_date: todayISO(), notes: '' }); setItems([{ variant_id: '', quantity_received: 1, unit_cost_usd: 0 }]); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {t('procurement.addGRN', lang)}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="goods-receipts" lang={lang} />
      </div>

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
          <FormField as="select" label={t('procurement.poNumber', lang)} value={form.po_id}
            onChange={e => setForm(p => ({ ...p, po_id: e.target.value }))}>
            <option value="">— {lang === 'ar' ? 'بدون أمر شراء' : 'Without PO'} —</option>
            {pos.map(po => <option key={po.id} value={po.id}>{po.po_number}</option>)}
          </FormField>
          <FormField label={t('procurement.receivedDate', lang)} type="date" value={form.receipt_date}
            onChange={e => setForm(p => ({ ...p, receipt_date: e.target.value }))} />
          <FormField as="textarea" label={t('common.notes', lang)} value={form.notes}
            onChange={e => setForm(p => ({ ...p, notes: e.target.value }))} />

          <div>
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{lang === 'ar' ? 'الأصناف المستلمة' : 'Received Items'}</p>
              <button onClick={addLine} className="text-xs text-erp-primary hover:underline">+ {lang === 'ar' ? 'إضافة' : 'Add'}</button>
            </div>
            <div className="space-y-2">
              {items.map((item, i) => (
                <div key={i} className="grid grid-cols-[1fr_70px_80px_28px] gap-2 items-center">
                  <select value={item.variant_id} onChange={e => updateLine(i, 'variant_id', e.target.value)}
                    className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-xs">
                    <option value="">—</option>
                    {variants.map(v => {
                      const name = isAr ? v.products?.name_ar || v.products?.name : v.products?.name;
                      return <option key={v.id} value={v.id}>{name} {v.size_ml}mL</option>;
                    })}
                  </select>
                  <input type="number" min="1" value={item.quantity_received} onChange={e => updateLine(i, 'quantity_received', parseInt(e.target.value) || 1)}
                    className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-xs text-center" />
                  <input type="number" min="0" step="0.01" value={item.unit_cost_usd} onChange={e => updateLine(i, 'unit_cost_usd', parseFloat(e.target.value) || 0)}
                    className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-xs text-right" />
                  <button onClick={() => removeLine(i)} className="text-gray-400 hover:text-red-500 text-xs">×</button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </Drawer>
    </Shell>
  );
}
