import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal } from '../../components/ui/Modal';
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
  inventory_id: string;
  warehouse_id: string;
  quantity_reserved: number;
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
  const {employee,hasPermission}=useAuth();
  const canRemove=!!employee?.roles.some(r=>r==='owner'||r==='admin')&&hasPermission('inventory','delete')&&hasPermission('products','delete')&&hasPermission('products','edit');
  const canImport=!!employee?.roles.some(r=>r==='owner'||r==='admin')&&hasPermission('inventory','edit');
  const [importing,setImporting]=useState(false);
  const [selected,setSelected]=useState<Set<string>>(new Set());
  const [removeIds,setRemoveIds]=useState<string[]>([]);
  const [removing,setRemoving]=useState(false);
  const [removeError,setRemoveError]=useState('');
  const [notice,setNotice]=useState('');
  const [revision,setRevision]=useState(0);
  const [preview,setPreview]=useState<{id:string;sku:string;warehouse:string;system:number;counted:number;cost:number|null}[]>([]);
  const [importError,setImportError]=useState('');
  const [rows, setRows] = useState<StockRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [rate, setRate] = useState<number | null>(null);

  useEffect(() => {
    let active = true;setLoading(true);setError('');
    Promise.all([
      supabase.rpc('erp_inventory_rows'),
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
  }, [revision]);

  const exportExcel=()=>{
    const wb=XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows.map(r=>({SKU:r.sku,Warehouse:r.warehouse_name,Product:r.product_name,'Current quantity':r.quantity_on_hand,'Counted quantity':'','Current unit cost QAR':r.average_cost_qar??'','Counted unit cost QAR':''}))),'Stock count');
    XLSX.writeFile(wb,'CARZIX-stock-count.xlsx');
  };
  const importExcel=async(file:File)=>{
    setPreview([]);setImportError('');
    try{
      const wb=XLSX.read(await file.arrayBuffer());
      const sheet=XLSX.utils.sheet_to_json<Record<string,string|number>>(wb.Sheets[wb.SheetNames[0]],{defval:''});
      const seen=new Set<string>();const next:{id:string;sku:string;warehouse:string;system:number;counted:number;cost:number|null}[]=[];
      for(const [i,r] of sheet.entries()){
        if(String(r['Counted quantity']??'').trim()==='')continue;
        const sku=String(r.SKU??'').trim(),warehouse=String(r.Warehouse??'').trim(),counted=Number(r['Counted quantity']),match=rows.filter(s=>s.sku===sku&&s.warehouse_name===warehouse);
        const key=sku+'|'+warehouse;
        const rawCost=String(r['Counted unit cost QAR']??'').trim(),cost=rawCost===''?null:Number(rawCost);
        if(match.length!==1||seen.has(key)||!Number.isFinite(counted)||counted<0||counted>=1e9||Math.abs(counted*1000-Math.round(counted*1000))>0.00001||(cost!==null&&(!Number.isFinite(cost)||cost<=0||Math.abs(cost*10000-Math.round(cost*10000))>0.00001)))throw new Error((isAr?'صف غير صالح أو مكرر: ':'Invalid or duplicate row: ')+(i+2));
        seen.add(key);next.push({id:match[0].inventory_id,sku,warehouse,system:Number(match[0].quantity_on_hand),counted,cost});
      }
      if(!next.length)throw new Error(isAr?'لا توجد كميات جرد مدخلة.':'No counted quantities entered.');
      setPreview(next);
    }catch(e){setImportError(e instanceof Error?e.message:String(e));}
  };
  const applyInitialCount=async()=>{
    if(!canImport||importing||!preview.length)return;
    setImporting(true);setImportError('');setNotice('');
    try {
      const {data,error:err}=await supabase.rpc('erp_apply_initial_stock_count',{p_rows:preview.map(r=>({inventory_id:r.id,expected:r.system,counted:r.counted,unit_cost_qar:r.cost}))});
      if(err)throw err;
      setNotice(isAr?`تم اعتماد الجرد الافتتاحي وتحديث ${data??0} صنف.`:`Opening stock count approved: ${data??0} SKU(s) updated.`);
      setPreview([]);setSelected(new Set());setRevision(x=>x+1);
    }catch(e:any){const message=e?.message??String(e);setImportError(message.includes('INITIAL_STOCK_ONLY')?(isAr?'بدأ النشاط التشغيلي؛ يلزم تسوية مخزنية ومحاسبية معتمدة.':'Operational activity has started; approved stock and accounting adjustment required.'):message.includes('STALE_STOCK_COUNT')?(isAr?'تغير الرصيد؛ حدّث الصفحة وأعد معاينة الملف.':'Stock changed; refresh and preview again.'):message.includes('STOCK_COST_REQUIRED')?(isAr?'أدخل تكلفة الوحدة للأصناف الجديدة ذات الرصيد الموجب.':'Enter unit cost for items with positive stock.'):message);}
    finally{setImporting(false);}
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

  const requestRemove=(ids:Set<string>)=>{
    if(!canRemove||loading||removing)return;
    const variants=[...new Set(rows.filter(r=>ids.has(r.inventory_id)).map(r=>r.variant_id))];
    setRemoveError('');setRemoveIds(variants);
  };
  const removeRows=rows.filter(r=>removeIds.includes(r.variant_id));
  const blockedRows=removeRows.filter(r=>Number(r.quantity_on_hand)!==0||Number(r.quantity_reserved)!==0);
  const removeCatalogue=async()=>{
    if(!canRemove||!removeIds.length||blockedRows.length||removing)return;
    setRemoving(true);setRemoveError('');setNotice('');
    try{
      const {data,error:err}=await supabase.rpc('erp_remove_catalogue_variants',{p_variant_ids:removeIds});
      if(err)throw err;
      const count=Number(data?.deleted??0)+Number(data?.removed_from_catalogue_with_history??0);
      setNotice(isAr?`تمت إزالة ${count} صنف من الكتالوج، مع حفظ المستندات السابقة.`:`${count} SKU(s) removed from catalogue; previous documents preserved.`);
      setRemoveIds([]);setSelected(new Set());setPreview([]);setRevision(x=>x+1);
    }catch(e:any){
      const message=e?.message??String(e);
      setRemoveError(message.includes('CATALOGUE_STOCK_NOT_CLEARED')?(isAr?'يتبقى رصيد في مستودع أو عهدة مندوب أو حجز. صفِّ الرصيد أولًا.':'Stock, rep custody or reservations remain. Clear all balances first.'):message.includes('FORBIDDEN')?(isAr?'ليست لديك صلاحية حذف الصنف.':'You do not have permission to delete this SKU.'):(isAr?'تعذر حذف الصنف. لم تُحذف أي سجلات؛ حدّث الصفحة وحاول مرة أخرى.':'Unable to remove SKU. No records were deleted; refresh and retry.'));
    }finally{setRemoving(false);}
  };
  const columns: Column<StockRow>[] = [
    { key: 'sku', header: t('inventory.sku', lang), sortable: true },
    {
      key: 'product_name', pinned: true,
      header: t('inventory.product', lang),
      render: r => isAr ? (r.product_name_ar || r.product_name) : r.product_name,
      sortable: true,
    },
    { key: 'size', header: t('inventory.size', lang), sortable: true },
    { key:'warehouse_name',header:isAr?'المستودع':'Warehouse',sortable:true },
    { key:'quantity_reserved',header:isAr?'المحجوز':'Reserved',align:'end',sortable:true },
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
    ...(canRemove?[{key:'actions',header:isAr?'الإجراءات':'Actions',hideable:false,render:(r:StockRow)=><button type="button" disabled={loading||removing} onClick={()=>requestRemove(new Set([r.inventory_id]))} className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1.5 text-red-700 dark:text-red-300 whitespace-nowrap"><Trash2 size={15}/>{isAr?'حذف الصنف':'Delete SKU'}</button>}]:[]),
  ];

  return (
    <Shell title={t('nav.inventory', lang)}>
      <div className="space-y-4">
        {notice&&<p role="status" className="rounded-lg bg-green-50 text-green-800 p-3">{notice}</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
        {!loading && !error && rate === null && <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-900">{isAr ? "سعر الصرف المعتمد غير متاح؛ لن نعرض قيمة تقديرية غير مؤكدة." : "Approved exchange rate unavailable; monetary values are withheld."}</p>}
        <div className="flex gap-2 flex-wrap">
          <button disabled={loading||!!error} onClick={exportExcel} className="rounded-lg border border-erp-border px-3 py-2 text-sm">{isAr?'تصدير / قالب جرد Excel':'Export / stock-count Excel template'}</button>
          {canImport&&<label className="rounded-lg border border-erp-border px-3 py-2 text-sm cursor-pointer">{isAr?'رفع ملف جرد Excel (معاينة)':'Upload stock-count Excel (preview)'}<input type="file" accept=".xlsx,.xls" disabled={loading||!!error||importing} className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void importExcel(f);e.target.value='';}}/></label>}
        </div>
        {importError&&<p role="alert" className="text-sm text-red-700">{importError}</p>}
        {preview.length>0&&<section className="rounded-xl border border-erp-border bg-white text-gray-900 p-4 overflow-x-auto"><div className="flex justify-between"><h2 className="font-semibold">{isAr?'معاينة فروق الجرد':'Stock count differences'}</h2><div className="flex flex-wrap gap-2"><button disabled={importing} onClick={()=>setPreview([])}>{isAr?'إغلاق':'Close'}</button>{canImport&&<button disabled={importing} onClick={()=>void applyInitialCount()} className="bg-erp-primary text-white rounded px-3 py-2 disabled:opacity-50">{importing?(isAr?'جارٍ الاعتماد…':'Applying…'):(isAr?'اعتماد الجرد الافتتاحي':'Approve opening stock')}</button>}</div></div><p className="text-sm text-amber-800 my-2">{isAr?'راجع الكميات والتكلفة. الاعتماد يطبق الجرد الافتتاحي فقط قبل بدء النشاط؛ لا يعدل أي مستند محاسبي.':'Review quantity and cost. Approval applies only to opening stock before operational activity; posted accounting documents are not modified.'}</p><table className="w-full text-sm"><thead><tr>{['SKU',isAr?'المستودع':'Warehouse',isAr?'الرصيد':'Current',isAr?'الجرد':'Counted',isAr?'الفرق':'Difference',isAr?'التكلفة الجديدة (ر.ق)':'New unit cost QAR'].map(x=><th key={x} className="p-2 text-start">{x}</th>)}</tr></thead><tbody>{preview.map(r=><tr key={r.sku+r.warehouse} className="border-t"><td className="p-2">{r.sku}</td><td>{r.warehouse}</td><td>{r.system}</td><td>{r.counted}</td><td>{r.counted-r.system}</td><td>{r.cost??'—'}</td></tr>)}</tbody></table></section>}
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
          keyField="inventory_id"
          selectedKeys={selected} onSelectionChange={setSelected}
          renderBulkActions={canRemove?keys=><button type="button" disabled={loading||removing} onClick={()=>requestRemove(keys)} className="inline-flex items-center gap-1 text-red-700 dark:text-red-300 font-medium"><Trash2 size={16}/>{isAr?'حذف الأصناف المحددة':'Delete selected SKUs'}</button>:undefined}
          loading={loading}
          emptyMessage={t('common.noData', lang)}
          stickyHeader
          defaultPageSize={25}
          exportFilename="inventory"
          lang={lang}
        />
      </div>
      <Modal open={removeIds.length>0} onClose={()=>{if(!removing)setRemoveIds([]);}} title={isAr?'حذف الصنف من الكتالوج':'Remove SKU from catalogue'} size="md" footer={<>
        <button type="button" disabled={removing} onClick={()=>setRemoveIds([])} className="px-4 py-2 rounded-lg border border-erp-border text-sm">{isAr?'إلغاء':'Cancel'}</button>
        <button type="button" disabled={removing||blockedRows.length>0||!removeIds.length} onClick={()=>void removeCatalogue()} className="px-4 py-2 rounded-lg bg-red-700 text-white text-sm disabled:opacity-40">{removing?(isAr?'جارٍ الحذف…':'Removing…'):(isAr?'تأكيد الحذف':'Confirm removal')}</button>
      </>}>
        <div className="space-y-3 text-sm">
          <p>{isAr?`الأصناف المحددة: ${removeIds.length}. تتم إزالة الحجم/الرمز المحدد من الكتالوج بعد تصفية رصيده في كل المستودعات وعهد المناديب. لن تُحذف الفواتير أو الحركات السابقة.`:`Selected SKUs: ${removeIds.length}. Removal requires zero stock across every warehouse and rep custody. Historical documents are preserved.`}</p>
          {blockedRows.length>0&&<div role="alert" className="rounded-lg bg-amber-50 p-3 text-amber-900"><strong>{isAr?'لا يمكن الحذف قبل تصفية الرصيد:':'Clear stock before removal:'}</strong><ul className="mt-2 space-y-1">{blockedRows.map(r=><li key={r.inventory_id}>{r.sku} — {r.warehouse_name}: {r.quantity_on_hand} {isAr?'متوفر،':'on hand,'} {r.quantity_reserved} {isAr?'محجوز':'reserved'}</li>)}</ul></div>}
          <p className="text-erp-muted">{isAr?'إن لم توجد روابط تاريخية يُحذف رمز الصنف نهائيًا. وإلا يُزال من الكتالوج النشط مع الاحتفاظ بمرجعيته المحاسبية.':'An unreferenced SKU is permanently deleted. Referenced SKUs are removed from the active catalogue while historical links remain intact.'}</p>
          {removeError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">{removeError}</p>}
        </div>
      </Modal>
    </Shell>
  );
}
