import { useEffect, useState, useRef } from 'react';
import { useLocation } from 'wouter';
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
import { fetchPurchaseOrders, createPurchaseOrder, deletePurchaseOrder, fetchWarehouses, type CurrencyCode } from '../../api/procurement';
import { fetchCurrentUsdRate } from '../../api/settings';
import { fetchSuppliers } from '../../api/suppliers';
import { fetchAllVariants } from '../../api/products';
import type { PurchaseOrder } from '../../api/types';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';

function fmtPoAmount(amount: number, currency: string): string {
  if (currency === 'QAR') return fmtQAR(amount);
  return `${currency} ${Number(amount).toLocaleString('en', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

interface LineItem { variant_id: string | null; description?: string; quantity_ordered: number; unit_cost_usd: number; }

export function PurchaseOrderList() {
  const { lang, isAr } = useLang();
  const [, navigate] = useLocation();
  const [rows, setRows] = useState<PurchaseOrder[]>([]);
  const [variants, setVariants] = useState<Awaited<ReturnType<typeof fetchAllVariants>>>([]);
  const [warehouses,setWarehouses] = useState<Awaited<ReturnType<typeof fetchWarehouses>>>([]);
  const [suppliers, setSuppliers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [settingsUsdRate, setSettingsUsdRate] = useState<number | null>(null);
  const DEFAULT_RATES: Record<string, number> = { USD: settingsUsdRate ?? 0, EUR: 0, GBP: 0, QAR: 1.0 };
  const [form, setForm] = useState({ supplier_id: '', warehouse_id: '', order_date: todayISO(), expected_date: '', currency: 'USD' as CurrencyCode, exchange_rate: 0 });
  const [items, setItems] = useState<LineItem[]>([{ variant_id: null, quantity_ordered: 1, unit_cost_usd: 0 }]);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<PurchaseOrder | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const refreshUsdRate = () => {
    fetchCurrentUsdRate().then(rate => {
      setSettingsUsdRate(rate);
      setForm(p => p.currency === 'USD' ? {...p, exchange_rate: rate} : p);
    }).catch(() => {
      setSettingsUsdRate(null);
      setForm(p => p.currency === 'USD' ? {...p,exchange_rate:0} : p);
    });
  };
  useEffect(refreshUsdRate, []);

  const load = () => {
    setLoading(true);
    Promise.all([fetchPurchaseOrders(), fetchSuppliers(), fetchAllVariants(), fetchWarehouses()])
      .then(([po, sup, vs, wh]) => { setRows(po); setSuppliers(sup); setVariants(vs); setWarehouses(wh); })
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
    const headers = ['اسم المنتج / Item Name', 'الحجم / Size', 'الكمية / Quantity', 'السعر / Unit Cost'];
    const ws = XLSX.utils.aoa_to_sheet([headers]);
    ws['!cols'] = [{ wch: 36 }, { wch: 14 }, { wch: 14 }, { wch: 16 }];
    ws['!freeze'] = { xSplit: 0, ySplit: 1 };
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, isAr ? 'الأصناف' : 'Items');
    XLSX.writeFile(wb, isAr ? 'قالب-امر-الشراء.xlsx' : 'po-template.xlsx');
  };

  const parseImportRows = (rows: (string | number | null | undefined)[][]): void => {
    const newItems: LineItem[] = [];
    for (const cols of rows) {
      const name = String(cols[0] ?? '').trim();
      const size = String(cols[1] ?? '').trim();
      const quantity = Number(cols[2] ?? 0);
      const cost = Number(cols[3] ?? 0);
      const desc = [name, size].filter(Boolean).join(' — ');
      if (!desc) continue;
      const norm = (v: unknown) => String(v ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
      const matches = variants.filter(v => norm(v.sku) === norm(name) || ([v.products?.name, v.products?.name_ar].some(n => norm(n) === norm(name)) && norm(v.size) === norm(size)));
      newItems.push({ variant_id: matches.length === 1 ? matches[0].id : null, description: desc, quantity_ordered: Number.isFinite(quantity) ? quantity : 0, unit_cost_usd: Number.isFinite(cost) ? cost : 0 });
    }
    if (newItems.length > 0) {
      setItems(newItems);
      setMsg('');
    }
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
    if (!form.supplier_id || !form.warehouse_id) { setMsg(isAr ? 'اختر المورد والمستودع أولاً.' : 'Select the supplier and warehouse first.'); return; }
    if (!form.exchange_rate || form.exchange_rate <= 0) { setMsg(isAr ? 'اضبط سعر الصرف الصحيح أولًا؛ الدولار من إعدادات الشركة.' : 'Set a valid rate first; USD comes from company settings.'); return; }
    const validItems = items.filter(i => i.variant_id && Number.isFinite(i.quantity_ordered) && i.quantity_ordered > 0);
    if (!validItems.length || validItems.length !== items.length || validItems.some(i => !i.variant_id || !Number.isFinite(i.unit_cost_usd) || i.unit_cost_usd <= 0)) { setMsg(isAr ? 'اربط كل بند بصنف المخزون وحدد كمية وتكلفة صحيحتين قبل الحفظ.' : 'Link every line to a stock item and enter a valid quantity and cost before saving.'); return; }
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
    { key: 'total_amount', header: isAr ? 'الإجمالي' : 'Total', align: 'right', sortable: true, render: r => fmtPoAmount((r as any).total_amount, (r as any).currency ?? 'USD') },
    { key: 'id', header: '', render: r => (
      <button onClick={e => { e.stopPropagation(); setDeleteTarget(r); }}
        className="p-1 text-erp-muted hover:text-red-600 transition-colors" title={isAr ? 'حذف' : 'Delete'}>
        <Trash2 size={14} />
      </button>
    ) },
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
          <button onClick={() => { setForm({ supplier_id: '', warehouse_id: '', order_date: todayISO(), expected_date: '', currency: 'USD' as CurrencyCode, exchange_rate: settingsUsdRate ?? 0 }); refreshUsdRate(); setItems([{ variant_id: null, description: '', quantity_ordered: 1, unit_cost_usd: 0 }]); setMsg(''); setDrawerOpen(true); }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm font-medium">
            <Plus size={15} /> {t('procurement.addPO', lang)}
          </button>
        </div>
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} exportFilename="purchase-orders" lang={lang} onRowClick={(row: any) => navigate(`/erp/procurement/purchase-orders/${row.id}`)} />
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
          {msg && <div role="alert" className="rounded bg-red-50 p-2 text-sm text-red-700">{msg}</div>}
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
          <div className="grid grid-cols-2 gap-3">
            <FormField as="select" label={isAr ? 'العملة' : 'Currency'} value={form.currency}
              onChange={e => {
                const cur = e.target.value as CurrencyCode;
                setForm(p => ({ ...p, currency: cur, exchange_rate: DEFAULT_RATES[cur] ?? p.exchange_rate }));
              }}>
              <option value="USD">USD – دولار</option>
              <option value="EUR">EUR – يورو</option>
              <option value="GBP">GBP – جنيه</option>
              <option value="QAR">QAR – ريال</option>
            </FormField>
            <FormField as="select" label={isAr ? 'مستودع الاستلام' : 'Receiving warehouse'} required value={form.warehouse_id} onChange={e => setForm(p => ({...p, warehouse_id:e.target.value}))}>
              <option value="">{isAr ? 'اختر المستودع' : 'Select warehouse'}</option>
              {warehouses.map(w => <option key={w.id} value={w.id}>{isAr ? w.name_ar || w.name : w.name} ({w.code})</option>)}
            </FormField>
            {['EUR','GBP'].includes(form.currency) && <FormField label={isAr ? 'سعر صرف العملة الأخرى' : 'Other currency rate'} type="number" min="0.0001" step="0.0001" value={form.exchange_rate || ''} onChange={e=>setForm(p=>({...p,exchange_rate:Number(e.target.value)}))}/>}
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
                const lineTotal = item.quantity_ordered * item.unit_cost_usd;
                return (
                  <div key={i} className="grid gap-2 items-center"
                    style={{ gridTemplateColumns: '1fr 54px 78px 68px 24px' }}>
                    <div className="min-w-0">
                      {item.description && <div className="truncate text-xs text-erp-muted" title={item.description}>{item.description}</div>}
                      <select aria-label={isAr ? 'صنف المخزون' : 'Stock item'} value={item.variant_id ?? ''}
                        onChange={e => {
                          const selected = variants.find(v => v.id === e.target.value);
                          setItems(prev => prev.map((l, idx) => idx === i ? { ...l, variant_id: selected?.id ?? null,
                            description: selected ? [isAr ? selected.products?.name_ar || selected.products?.name : selected.products?.name, selected.size].filter(Boolean).join(' — ') : l.description } : l));
                        }}
                        className="w-full rounded-lg border border-erp-border bg-white px-2 py-1.5 text-xs">
                        <option value="">{isAr ? 'اختر المنتج / الحجم' : 'Select product / size'}</option>
                        {variants.map(v => <option key={v.id} value={v.id}>{isAr ? v.products?.name_ar || v.products?.name : v.products?.name} — {v.size} ({v.sku})</option>)}
                      </select>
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
                      {fmtPoAmount(lineTotal, form.currency)}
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
                {items.filter(i => i.description?.trim()).length} {isAr ? 'صنف' : 'items'}
              </span>
              <div className="text-sm font-semibold text-erp-text dark:text-gray-300">
                {t('common.total', lang)}: <span className="text-erp-primary">{fmtPoAmount(items.reduce((s, i) => s + i.quantity_ordered * i.unit_cost_usd, 0), form.currency)}</span>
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
