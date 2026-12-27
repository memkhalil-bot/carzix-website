import { useEffect, useState, useRef } from 'react';
import { Plus, Trash2, Upload, Download } from 'lucide-react';
import * as XLSX from 'xlsx';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { fetchPurchaseOrders, createPurchaseOrder, deletePurchaseOrder, type CurrencyCode } from '../../api/procurement';
import { fetchSuppliers } from '../../api/suppliers';
import { fetchAllVariants } from '../../api/products';
import type { PurchaseOrder } from '../../api/types';
import { fmtUSD, fmtDate, todayISO } from '../../lib/format';

interface LineItem { variant_id: string | null; description?: string; quantity_ordered: number; unit_cost_usd: number; }

export function PurchaseOrderList() {
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<PurchaseOrder[]>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [variants, setVariants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState({ supplier_id: '', order_date: todayISO(), expected_date: '', currency: 'USD' as CurrencyCode });
  const [items, setItems] = useState<LineItem[]>([{ variant_id: null, quantity_ordered: 1, unit_cost_usd: 0 }]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PurchaseOrder | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = () => {
    setLoading(true);
    Promise.all([fetchPurchaseOrders(), fetchSuppliers(), fetchAllVariants()])
      .then(([po, sup, vars]) => { setRows(po); setSuppliers(sup); setVariants(vars); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    if (q && !r.po_number.toLowerCase().includes(q) && !(r.suppliers as any)?.name?.toLowerCase().includes(q)) return false;
    if (statusFilter && r.status !== statusFilter) return false;
    if (dateFrom && r.order_date < dateFrom) return false;
    if (dateTo && r.order_date > dateTo) return false;
    return true;
  });

  const addLine = () => setItems(prev => [...prev, { variant_id: null, quantity_ordered: 1, unit_cost_usd: 0 }]);
  const updateLine = (i: number, key: keyof LineItem, val: string | number) =>
    setItems(prev => prev.map((l, idx) => idx === i ? { ...l, [key]: val } : l));
  const removeLine = (i: number) => setItems(prev => prev.filter((_, idx) => idx !== i));

  const downloadTemplate = () => {
    const headers = isAr
      ? ['اسم المنتج (عربي)', 'Item Name (English)', 'الحجم / Size', 'الكمية / Quantity', 'السعر USD / Unit Cost']
      : ['اسم المنتج (عربي)', 'Item Name (English)', 'الحجم / Size', 'الكمية / Quantity', 'السعر USD / Unit Cost'];
    const dataRows = variants.map(v => {
      const en = v.products?.name || '';
      const ar = v.products?.name_ar || '';
      return [ar, en, v.size || '', 0, 0];
    });
    const ws = XLSX.utils.aoa_to_sheet([headers, ...dataRows]);
    ws['!cols'] = [{ wch: 32 }, { wch: 32 }, { wch: 12 }, { wch: 14 }, { wch: 16 }];
    ws['!freeze'] = { xSplit: 0, ySplit: 1 };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, isAr ? 'الأصناف' : 'Items');
    XLSX.writeFile(wb, isAr ? 'قالب-اصناف-امر-الشراء.xlsx' : 'po-items-template.xlsx');
  };

  const parseImportRows = (rows: (string | number | null | undefined)[][]): void => {
    const normalize = (s: unknown) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

    // Build lookup maps from loaded variants
    const byId = new Map(variants.map(v => [v.id, v]));
    const byNameSize = new Map<string, typeof variants[0]>();
    for (const v of variants) {
      const size = normalize(v.size);
      const en = normalize(v.products?.name);
      const ar = normalize(v.products?.name_ar);
      if (en) byNameSize.set(`${en}|${size}`, v);
      if (ar) byNameSize.set(`${ar}|${size}`, v);
    }

    const newItems: LineItem[] = [];
    const freeText: string[] = [];

    for (const cols of rows) {
      // Columns: [col0, col1, col2, qty, price]
      // Template (download): [ar_name, en_name, size, qty, price]
      // Old template:        [sku,     name,    size, qty, price]
      const col0 = String(cols[0] ?? '').trim();
      const col1 = String(cols[1] ?? '').trim();
      const col2 = String(cols[2] ?? '').trim();
      const quantity = parseInt(String(cols[3] ?? '0')) || 0;
      if (quantity === 0) continue;
      const cost = parseFloat(String(cols[4] ?? '0')) || 0;

      let variant: typeof variants[0] | undefined;

      // 1. Try col0 as variant UUID (template downloaded from system)
      if (!variant && col0.length === 36) variant = byId.get(col0);
      // 2. Try col0 as SKU
      if (!variant && col0) variant = variants.find(v => v.sku && v.sku === col0);
      // 3. Match by Arabic name (col0) + size (col2)
      if (!variant && col0 && col2) variant = byNameSize.get(`${normalize(col0)}|${normalize(col2)}`);
      // 4. Match by English name (col1) + size (col2)
      if (!variant && col1 && col2) variant = byNameSize.get(`${normalize(col1)}|${normalize(col2)}`);
      // 5. Match by name alone (any size) — when size not provided in file
      if (!variant) {
        const n0 = normalize(col0);
        const n1 = normalize(col1);
        variant = variants.find(v => {
          const en = normalize(v.products?.name);
          const ar = normalize(v.products?.name_ar);
          return (n0 && (en === n0 || ar === n0)) || (n1 && en === n1);
        });
      }

      if (variant) {
        newItems.push({ variant_id: variant.id, quantity_ordered: quantity, unit_cost_usd: cost });
      } else {
        // Add as free-text line item — description from file name columns
        const desc = [col1 || col0, col2].filter(Boolean).join(' — ');
        newItems.push({ variant_id: null, description: desc, quantity_ordered: quantity, unit_cost_usd: cost });
        freeText.push(col1 || col0);
      }
    }

    if (newItems.length > 0) {
      setItems(prev => {
        const existing = prev.filter(i => i.variant_id || i.description);
        return existing.length > 0 ? [...existing, ...newItems] : newItems;
      });
    }
    if (freeText.length > 0) setMsg((isAr ? 'أُضيف كنص حر (غير مرتبط بالمخزون): ' : 'Added as free-text (not linked to inventory): ') + freeText.join(', '));
    else if (newItems.length > 0) setMsg('');
  };

  const importFromFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      const data = ev.target?.result;
      const wb = XLSX.read(data, { type: 'array' });
      const ws = wb.Sheets[wb.SheetNames[0]];
      const allRows = XLSX.utils.sheet_to_json<(string | number)[]>(ws, { header: 1 }) as (string | number | null | undefined)[][];
      // Skip header row (row 0)
      parseImportRows(allRows.slice(1));
    };
    reader.readAsArrayBuffer(file);
    e.target.value = '';
  };

  const handleSave = async () => {
    if (!form.supplier_id) return;
    const validItems = items.filter(i => (i.variant_id || i.description) && i.quantity_ordered > 0);
    if (validItems.length === 0) return;
    setSaving(true);
    try {
      await createPurchaseOrder({ ...form, items: validItems });
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<PurchaseOrder>[] = [
    { key: 'po_number', header: t('procurement.poNumber', lang), sortable: true },
    {
      key: 'supplier_id', header: t('procurement.supplier', lang), sortable: true,
      render: r => {
        const s = r.suppliers as any;
        return isAr ? (s?.name_ar || s?.name || '—') : (s?.name || '—');
      },
    },
    { key: 'order_date', header: t('procurement.orderDate', lang), render: r => fmtDate(r.order_date) },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} lang={lang} /> },
    { key: 'currency', header: t('suppliers.currency', lang) },
    { key: 'total_amount', header: t('procurement.totalUSD', lang), align: 'right', sortable: true, render: r => fmtUSD((r as any).total_amount) },
    { key: 'id', header: '', render: r => r.status === 'draft' ? (
      <button onClick={e => { e.stopPropagation(); setDeleteTarget(r); }}
        className="p-1 text-erp-muted hover:text-red-600 transition-colors" title={isAr ? 'حذف' : 'Delete'}>
        <Trash2 size={14} />
      </button>
    ) : null },
  ];

  return (
    <Shell title={t('procurement.po', lang)}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="flex flex-wrap gap-2 items-center justify-between">
          <div className="flex flex-wrap gap-2 items-center">
            <SearchBar value={search} onChange={setSearch} placeholder={`${t('common.search', lang)}…`} />
            <select value={statusFilter} onChange={e => setStatusFilter(e.target.value)}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary">
              <option value="">{isAr ? 'كل الحالات' : 'All Statuses'}</option>
              <option value="draft">{isAr ? 'مسودة' : 'Draft'}</option>
              <option value="ordered">{isAr ? 'مطلوب' : 'Ordered'}</option>
              <option value="partially_received">{isAr ? 'مستلم جزئياً' : 'Partial'}</option>
              <option value="received">{isAr ? 'مستلم' : 'Received'}</option>
              <option value="cancelled">{isAr ? 'ملغي' : 'Cancelled'}</option>
            </select>
            <input type="date" value={dateFrom} onChange={e => setDateFrom(e.target.value)}
              title={isAr ? 'من تاريخ' : 'From date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            <input type="date" value={dateTo} onChange={e => setDateTo(e.target.value)}
              title={isAr ? 'إلى تاريخ' : 'To date'}
              className="rounded-lg border border-erp-border dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm text-erp-text dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary" />
          </div>
          <button onClick={() => { setForm({ supplier_id: '', order_date: todayISO(), expected_date: '', currency: 'USD' as CurrencyCode }); setItems([{ variant_id: '', quantity_ordered: 1, unit_cost_usd: 0 }]); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {t('procurement.addPO', lang)}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="purchase-orders" lang={lang} />
      </div>

      <Drawer open={drawerOpen} onClose={() => setDrawerOpen(false)} title={t('procurement.addPO', lang)} width="w-[600px]"
        footer={
          <>
            <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-erp-border dark:border-gray-600 rounded-lg text-erp-text dark:text-gray-300">{t('common.cancel', lang)}</button>
            <button onClick={handleSave} disabled={saving}
              className="px-4 py-2 text-sm bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg font-medium disabled:opacity-50">
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {t('common.loading', lang)}
                </span>
              ) : t('common.save', lang)}
            </button>
          </>
        }>
        <div className="space-y-4">
          <FormField as="select" label={t('procurement.supplier', lang)} required
            value={form.supplier_id} onChange={e => setForm(p => ({ ...p, supplier_id: e.target.value }))}>
            <option value="">— {lang === 'ar' ? 'اختر مورد' : 'Select supplier'} —</option>
            {suppliers.map(s => <option key={s.id} value={s.id}>{isAr ? s.name_ar || s.name : s.name}</option>)}
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label={t('procurement.orderDate', lang)} type="date" value={form.order_date}
              onChange={e => setForm(p => ({ ...p, order_date: e.target.value }))} />
            <FormField label={t('procurement.expectedDate', lang)} type="date" value={form.expected_date}
              onChange={e => setForm(p => ({ ...p, expected_date: e.target.value }))} />
          </div>

          <div className="mt-4">
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-medium text-gray-700 dark:text-gray-300">{isAr ? 'الأصناف' : 'Line Items'}</p>
              <div className="flex items-center gap-3">
                <button type="button" onClick={downloadTemplate}
                  className="text-xs text-erp-muted hover:text-erp-primary flex items-center gap-1 transition-colors">
                  <Download size={12} /> {isAr ? 'تحميل قالب' : 'Template'}
                </button>
                <button type="button" onClick={() => fileInputRef.current?.click()}
                  className="text-xs text-erp-muted hover:text-erp-primary flex items-center gap-1 transition-colors">
                  <Upload size={12} /> {isAr ? 'استيراد' : 'Import'}
                </button>
                <input ref={fileInputRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={importFromFile} />
                <button onClick={addLine} className="text-xs text-erp-primary hover:underline">+ {isAr ? 'إضافة صنف' : 'Add line'}</button>
              </div>
            </div>

            {/* Column headers */}
            <div className="grid gap-2 items-center text-[10px] font-semibold text-erp-muted border-b border-erp-border pb-1 mb-2"
              style={{ gridTemplateColumns: '1fr 54px 78px 68px 24px' }}>
              <span>{isAr ? 'المنتج' : 'Product'}</span>
              <span className="text-center">{isAr ? 'الكمية' : 'Qty'}</span>
              <span className="text-end">{isAr ? 'سعر الوحدة' : 'Unit Price'}</span>
              <span className="text-end">{isAr ? 'الإجمالي' : 'Total'}</span>
              <span />
            </div>

            <div className="space-y-2">
              {items.map((item, i) => {
                const variant = item.variant_id ? variants.find((v: any) => v.id === item.variant_id) : undefined;
                const nameEn = (variant?.products as any)?.name ?? '';
                const nameAr = (variant?.products as any)?.name_ar ?? '';
                const size = variant?.size ?? '';
                const lineTotal = item.quantity_ordered * item.unit_cost_usd;
                const isFreeText = !item.variant_id;
                return (
                  <div key={i} className="grid gap-2 items-start"
                    style={{ gridTemplateColumns: '1fr 54px 78px 68px 24px' }}>
                    {/* Product select OR free-text description */}
                    <div>
                      {isFreeText ? (
                        <div className="flex items-center gap-1">
                          <input
                            type="text"
                            value={item.description ?? ''}
                            onChange={e => setItems(prev => prev.map((l, idx) => idx === i ? { ...l, description: e.target.value } : l))}
                            placeholder={isAr ? 'وصف الصنف' : 'Item description'}
                            className="w-full rounded-lg border border-amber-300 bg-amber-50 dark:bg-amber-900/20 dark:border-amber-700 px-2 py-1.5 text-xs"
                          />
                        </div>
                      ) : (
                        <select value={item.variant_id ?? ''} onChange={e => updateLine(i, 'variant_id', e.target.value)}
                          className="w-full rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-xs">
                          <option value="">—</option>
                          {variants.map((v: any) => {
                            const en = v.products?.name ?? '';
                            const ar = v.products?.name_ar || '';
                            const label = ar && ar !== en ? `${en} / ${ar}` : en;
                            return <option key={v.id} value={v.id}>{label}{v.size ? ` — ${v.size}` : ''}</option>;
                          })}
                        </select>
                      )}
                      {variant && (
                        <div className="mt-1 space-y-0.5 ps-0.5">
                          <p className="text-[10px] text-erp-text dark:text-gray-200 leading-tight font-medium">
                            {nameEn}{nameAr && nameAr !== nameEn ? <span className="text-erp-muted"> / {nameAr}</span> : null}
                          </p>
                          {size && (
                            <span className="inline-block text-[9px] bg-erp-primary/10 text-erp-primary px-1.5 py-0.5 rounded font-medium">
                              {size}
                            </span>
                          )}
                        </div>
                      )}
                    </div>
                    {/* Qty */}
                    <input type="number" min="1" value={item.quantity_ordered}
                      onChange={e => updateLine(i, 'quantity_ordered', parseInt(e.target.value) || 1)}
                      className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-xs text-center" />
                    {/* Unit price */}
                    <input type="number" min="0" step="0.01" value={item.unit_cost_usd}
                      onChange={e => updateLine(i, 'unit_cost_usd', parseFloat(e.target.value) || 0)}
                      className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-2 py-1.5 text-xs text-end" />
                    {/* Line total */}
                    <span className="py-1.5 text-xs text-end text-erp-text dark:text-gray-300 tabular-nums font-medium">
                      {fmtUSD(lineTotal)}
                    </span>
                    {/* Delete */}
                    <button onClick={() => removeLine(i)} aria-label={isAr ? 'حذف' : 'Remove'}
                      className="mt-1 flex items-center justify-center text-erp-muted hover:text-red-500">
                      <Trash2 size={13} />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex items-center justify-between border-t border-erp-border mt-3 pt-2">
              <span className="text-xs text-erp-muted">
                {items.filter(i => i.variant_id || i.description).length} {isAr ? 'صنف' : 'items'}
              </span>
              <div className="text-sm font-semibold text-erp-text dark:text-gray-300">
                {t('common.total', lang)}: <span className="text-erp-primary">{fmtUSD(items.reduce((s, i) => s + i.quantity_ordered * i.unit_cost_usd, 0))}</span>
              </div>
            </div>
          </div>
        </div>
      </Drawer>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          try {
            await deletePurchaseOrder(deleteTarget.id);
            setDeleteTarget(null);
            load();
          } catch (e: any) { setMsg(e.message); setDeleteTarget(null); }
        }}
        title={isAr ? 'حذف أمر الشراء' : 'Delete Purchase Order'}
        message={isAr
          ? `هل تريد حذف ${deleteTarget?.po_number ?? ''}؟ لا يمكن التراجع عن هذا الإجراء.`
          : `Delete ${deleteTarget?.po_number ?? ''}? This cannot be undone.`}
        confirmLabel={isAr ? 'حذف' : 'Delete'}
      />
    </Shell>
  );
}
