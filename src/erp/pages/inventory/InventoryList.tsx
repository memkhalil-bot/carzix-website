import { useEffect, useState } from 'react';
import * as XLSX from 'xlsx';
import { useAuth } from '../../contexts/AuthContext';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fmtQAR } from '../../lib/format';

interface StockRow {
  variant_id: string;
  sku: string;
  product_name: string;
  product_name_ar: string;
  size: string;
  quantity_on_hand: number;
  minimum_stock: number;
  average_cost_usd: number;
  stock_value_usd: number;
  average_cost_qar: number | null;
  stock_value_qar: number | null;
  is_low_stock: boolean;
  warehouse_name: string;
}

export function InventoryList() {
  const { lang, isAr } = useLang();
  const {hasPermission}=useAuth();
  const [preview,setPreview]=useState<{sku:string;warehouse:string;system:number;counted:number}[]>([]);
  const [importError,setImportError]=useState('');
  const [rows, setRows] = useState<StockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [rate, setRate] = useState<number | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.rpc('erp_stock_overview'),
      supabase.from('company_settings').select('usd_to_qar_rate').limit(1).maybeSingle(),
    ]).then(([stock, settings]) => {
      if (!active) return;
      if (stock.error) { setError(stock.error.message); return; }
      const candidate = Number(settings.data?.usd_to_qar_rate);
      const validRate = !settings.error && Number.isFinite(candidate) && candidate > 0 ? candidate : null;
      setRate(validRate);
      setRows(((stock.data ?? []) as StockRow[]).map(row => ({
        ...row,
        average_cost_qar: validRate === null ? null : Number(row.average_cost_usd) * validRate,
        stock_value_qar: validRate === null ? null : Number(row.stock_value_usd) * validRate,
      })));
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : String(e)); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const exportExcel=()=>{
    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows.map(r=>({SKU:r.sku,Warehouse:r.warehouse_name,Product:r.product_name,'Current quantity':r.quantity_on_hand,'Counted quantity':'','Current unit cost QAR':r.average_cost_qar??''}))),'Stock count');
    XLSX.writeFile(wb,'CARZIX-stock-count.xlsx');
  };
  const importExcel=async(file:File)=>{
    setPreview([]);setImportError('');
    try{
      const wb=XLSX.read(await file.arrayBuffer());
      const sheet=XLSX.utils.sheet_to_json<Record<string,string|number>>(wb.Sheets[wb.SheetNames[0]],{defval:''});
      const seen=new Set<string>();const next:{sku:string;warehouse:string;system:number;counted:number}[]=[];
      for(const [i,r] of sheet.entries()){
        if(String(r['Counted quantity']??'').trim()==='')continue;
        const sku=String(r.SKU??'').trim(),warehouse=String(r.Warehouse??'').trim(),counted=Number(r['Counted quantity']),match=rows.filter(s=>s.sku===sku&&s.warehouse_name===warehouse);
        const key=sku+'|'+warehouse;
        if(match.length!==1||seen.has(key)||!Number.isFinite(counted)||counted<0)throw new Error((isAr?'صف غير صالح أو مكرر: ':'Invalid or duplicate row: ')+(i+2));
        seen.add(key);next.push({sku,warehouse,system:Number(match[0].quantity_on_hand),counted});
      }
      if(!next.length)throw new Error(isAr?'لا توجد كميات جرد مدخلة.':'No counted quantities entered.');
      setPreview(next);
    }catch(e){setImportError(e instanceof Error?e.message:String(e));}
  };
  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    return (
      r.sku.toLowerCase().includes(q) ||
      r.product_name.toLowerCase().includes(q) ||
      r.product_name_ar?.toLowerCase().includes(q)
    );
  });

  const totalValue = rate === null ? null : rows.reduce((s, r) => s + (r.stock_value_qar ?? 0), 0);

  const columns: Column<StockRow>[] = [
    { key: 'sku', header: t('inventory.sku', lang), sortable: true },
    {
      key: 'product_name',
      header: t('inventory.product', lang),
      render: r => isAr ? (r.product_name_ar || r.product_name) : r.product_name,
      sortable: true,
    },
    { key: 'size', header: t('inventory.size', lang), sortable: true },
    {
      key: 'quantity_on_hand',
      header: t('inventory.onHand', lang),
      align: 'end',
      sortable: true,
      render: r => (
        <span className={r.is_low_stock ? 'text-red-600 dark:text-red-400 font-semibold' : ''}>
          {r.quantity_on_hand}
        </span>
      ),
    },
    {
      key: 'minimum_stock',
      header: t('inventory.minStock', lang),
      align: 'end',
      render: r => r.minimum_stock,
    },
    {
      key: 'average_cost_qar',
      header: isAr ? 'التكلفة (ر.ق)' : 'Cost (QAR)',
      align: 'end',
      render: r => r.average_cost_qar == null ? '—' : fmtQAR(r.average_cost_qar),
    },
    {
      key: 'stock_value_qar',
      header: isAr ? 'القيمة (ر.ق)' : 'Value (QAR)',
      align: 'end',
      sortable: true,
      render: r => r.stock_value_qar == null ? '—' : fmtQAR(r.stock_value_qar),
    },
    {
      key: 'is_low_stock',
      header: t('common.status', lang),
      align: 'center',
      render: r => r.is_low_stock
        ? <StatusPill status="low" label={t('inventory.lowStock', lang)} />
        : <StatusPill status="active" label="OK" />,
    },
  ];

  return (
    <Shell title={t('nav.inventory', lang)}>
      <div className="space-y-4">
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
        {!loading && !error && rate === null && <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-900">{isAr ? "سعر الصرف المعتمد غير متاح؛ لن نعرض قيمة تقديرية غير مؤكدة." : "Approved exchange rate unavailable; monetary values are withheld."}</p>}
        <div className="flex gap-2 flex-wrap">
          <button disabled={loading||!!error} onClick={exportExcel} className="rounded-lg border border-erp-border px-3 py-2 text-sm">{isAr?'تصدير / قالب جرد Excel':'Export / stock-count Excel template'}</button>
          {hasPermission('inventory','edit')&&<label className="rounded-lg border border-erp-border px-3 py-2 text-sm cursor-pointer">{isAr?'رفع ملف جرد Excel (معاينة)':'Upload stock-count Excel (preview)'}<input type="file" accept=".xlsx,.xls" disabled={loading||!!error} className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void importExcel(f);e.target.value='';}}/></label>}
        </div>
        {importError&&<p role="alert" className="text-sm text-red-700">{importError}</p>}
        {preview.length>0&&<section className="rounded-xl border border-erp-border bg-white text-gray-900 p-4 overflow-x-auto"><div className="flex justify-between"><h2 className="font-semibold">{isAr?'معاينة فروق الجرد':'Stock count differences'}</h2><button onClick={()=>setPreview([])}>{isAr?'إغلاق':'Close'}</button></div><p className="text-sm text-amber-800 my-2">{isAr?'هذه معاينة فقط، لن يتم تغيير الرصيد حتى اعتماد ترحيل التسوية المخزنية والمحاسبية.':'Preview only. Balances remain unchanged pending approved stock and accounting adjustments.'}</p><table className="w-full text-sm"><thead><tr>{['SKU',isAr?'المستودع':'Warehouse',isAr?'الرصيد':'Current',isAr?'الجرد':'Counted',isAr?'الفرق':'Difference'].map(x=><th key={x} className="p-2 text-start">{x}</th>)}</tr></thead><tbody>{preview.map(r=><tr key={r.sku+r.warehouse} className="border-t"><td className="p-2">{r.sku}</td><td>{r.warehouse}</td><td>{r.system}</td><td>{r.counted}</td><td>{r.counted-r.system}</td></tr>)}</tbody></table></section>}
        {/* Summary bar */}
        <div className="flex flex-wrap gap-4 items-center justify-between">
          <div className="flex gap-6 text-sm">
            <span className="text-gray-500">
              {lang === 'ar' ? 'إجمالي الأصناف:' : 'Total SKUs:'}{' '}
              <strong className="text-gray-900 dark:text-white">{rows.length}</strong>
            </span>
            <span className="text-gray-500">
              {lang === 'ar' ? 'القيمة الإجمالية:' : 'Total Value:'}{' '}
              <strong className="text-gray-900 dark:text-white">{totalValue === null ? '—' : fmtQAR(totalValue)}</strong>
            </span>
            <span className="text-orange-600 dark:text-orange-400">
              {lang === 'ar' ? 'مخزون منخفض:' : 'Low Stock:'}{' '}
              <strong>{rows.filter(r => r.is_low_stock).length}</strong>
            </span>
          </div>
          <input
            type="search"
            placeholder={t('common.search', lang) + '…'}
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-3 py-2 text-sm w-56 focus:outline-none focus:ring-2 focus:ring-erp-primary"
          />
        </div>

        <DataTable
          data={filtered}
          columns={columns}
          keyField="variant_id"
          loading={loading}
          emptyMessage={t('common.noData', lang)}
          stickyHeader
          defaultPageSize={25}
          exportFilename="inventory"
          lang={lang}
        />
      </div>
    </Shell>
  );
}
