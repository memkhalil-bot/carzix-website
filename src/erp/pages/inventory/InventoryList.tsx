import { useEffect, useState } from 'react';
import { Trash2, ShoppingCart, SlidersHorizontal } from 'lucide-react';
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
import { fetchSuppliers } from '../../api/suppliers';
import type { Supplier } from '../../api/types';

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

interface PurchaseRow {
  id: string; sku: string; warehouse: string; quantity: number; unit_cost_qar: number;
}

export function InventoryList() {
  const { lang, isAr } = useLang();
  const {employee,hasPermission}=useAuth();
  const canRemove=!!employee?.roles.some(r=>r==='owner'||r==='admin')&&hasPermission('inventory','delete')&&hasPermission('products','delete')&&hasPermission('products','edit');
  const canAdjust=hasPermission('inventory','edit');
  const canImport=!!employee?.roles.some(r=>r==='owner'||r==='admin')&&hasPermission('inventory','edit');
  const canPurchaseImport=canImport&&hasPermission('finance','create');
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

  // Purchase import state
  const [purchaseModal, setPurchaseModal] = useState(false);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchasePreview, setPurchasePreview] = useState<PurchaseRow[]>([]);
  const [purchaseError, setPurchaseError] = useState('');
  const [purchaseImporting, setPurchaseImporting] = useState(false);
  const [adjustTarget, setAdjustTarget] = useState<StockRow | null>(null);
  const [adjustQty, setAdjustQty] = useState('');
  const [adjustNote, setAdjustNote] = useState('');
  const [adjusting, setAdjusting] = useState(false);
  const [adjustError, setAdjustError] = useState('');

  const [purchaseForm, setPurchaseForm] = useState({
    supplier_id: '', supplier_name: '', supplier_ref: '',
    invoice_date: new Date().toISOString().slice(0,10),
    due_date: '',
  });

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
  const openAdjust = (r: StockRow) => {
    setAdjustTarget(r);
    setAdjustQty(String(r.quantity_on_hand));
    setAdjustNote('');
    setAdjustError('');
  };
  const applyAdjust = async () => {
    if (!adjustTarget || adjusting) return;
    const newQty = Number(adjustQty);
    if (!Number.isFinite(newQty) || newQty < 0) {
      setAdjustError(isAr ? 'الكمية يجب أن تكون صفرًا أو أكبر.' : 'Quantity must be zero or greater.');
      return;
    }
    const delta = newQty - Number(adjustTarget.quantity_on_hand);
    if (delta === 0) { setAdjustTarget(null); return; }
    setAdjusting(true); setAdjustError('');
    try {
      const { error } = await supabase.rpc('adjust_inventory', {
        p_variant_id: adjustTarget.variant_id,
        p_warehouse_id: adjustTarget.warehouse_id,
        p_quantity: delta,
        p_txn_type: 'adjustment',
        p_note: adjustNote.trim() || null,
      });
      if (error) throw error;
      setNotice(isAr
        ? `تم تعديل الكمية من ${adjustTarget.quantity_on_hand} إلى ${newQty}.`
        : `Quantity adjusted from ${adjustTarget.quantity_on_hand} to ${newQty}.`);
      setAdjustTarget(null); setAdjustQty(''); setAdjustNote('');
      setRevision(x => x + 1);
    } catch(e: any) {
      const msg: string = e?.message ?? String(e);
      setAdjustError(
        msg.includes('Permission denied') || msg.includes('FORBIDDEN')
          ? (isAr ? 'ليست لديك صلاحية تعديل المخزون.' : 'You do not have permission to adjust inventory.')
          : msg
      );
    } finally { setAdjusting(false); }
  };

  const openPurchaseModal = () => {
    setPurchaseError(''); setPurchasePreview([]);
    setPurchaseForm({ supplier_id:'', supplier_name:'', supplier_ref:'', invoice_date: new Date().toISOString().slice(0,10), due_date:'' });
    if (!suppliers.length) fetchSuppliers().then(setSuppliers).catch(()=>{});
    setPurchaseModal(true);
  };

  const exportPurchaseTemplate = () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows.map(r => ({
      SKU: r.sku,
      Warehouse: r.warehouse_name,
      Product: isAr ? (r.product_name_ar||r.product_name) : r.product_name,
      'Quantity': '',
      'Unit Cost (QAR)': '',
    }))), 'Purchase Import');
    XLSX.writeFile(wb, 'CARZIX-purchase-import.xlsx');
  };

  const parsePurchaseExcel = async (file: File) => {
    setPurchasePreview([]); setPurchaseError('');
    try {
      const wb = XLSX.read(await file.arrayBuffer());
      const sheet = XLSX.utils.sheet_to_json<Record<string,string|number>>(wb.Sheets[wb.SheetNames[0]], { defval: '' });
      const seen = new Set<string>(); const next: PurchaseRow[] = [];
      for (const [i, r] of sheet.entries()) {
        const qtyRaw = String(r['Quantity']??'').trim();
        const costRaw = String(r['Unit Cost (QAR)']??'').trim();
        if (qtyRaw==='' && costRaw==='') continue;
        const sku = String(r.SKU??'').trim();
        const warehouse = String(r.Warehouse??'').trim();
        const qty = Number(qtyRaw);
        const cost = Number(costRaw);
        const key = sku+'|'+warehouse;
        const match = rows.filter(s => s.sku===sku && s.warehouse_name===warehouse);
        if (match.length!==1 || seen.has(key) || !Number.isFinite(qty) || qty<=0 || qty>=1e9
            || !Number.isFinite(cost) || cost<=0 || cost>=1e8)
          throw new Error((isAr?'صف غير صالح أو مكرر: ':'Invalid or duplicate row: ')+(i+2));
        seen.add(key);
        next.push({ id: match[0].inventory_id, sku, warehouse, quantity: qty, unit_cost_qar: cost });
      }
      if (!next.length) throw new Error(isAr?'لا توجد بيانات مدخلة.':'No purchase data entered.');
      setPurchasePreview(next);
    } catch(e) { setPurchaseError(e instanceof Error ? e.message : String(e)); }
  };

  const submitPurchaseImport = async () => {
    if (!canPurchaseImport || purchaseImporting || !purchasePreview.length) return;
    const supplierName = purchaseForm.supplier_id
      ? (suppliers.find(s=>s.id===purchaseForm.supplier_id)?.name ?? purchaseForm.supplier_name)
      : purchaseForm.supplier_name.trim();
    if (!supplierName) { setPurchaseError(isAr?'اختر موردًا أو أدخل اسم المورد.':'Select a supplier or enter supplier name.'); return; }
    if (!purchaseForm.invoice_date) { setPurchaseError(isAr?'تاريخ الفاتورة مطلوب.':'Invoice date required.'); return; }
    if (!rate || rate<=0) { setPurchaseError(isAr?'سعر الصرف غير متاح. أدخله في إعدادات الشركة.':'Exchange rate unavailable. Set it in Company Settings.'); return; }
    setPurchaseImporting(true); setPurchaseError('');
    try {
      const { data, error: err } = await supabase.rpc('erp_purchase_import', {
        p_supplier_id: purchaseForm.supplier_id || null,
        p_supplier_name: supplierName,
        p_supplier_ref: purchaseForm.supplier_ref || null,
        p_invoice_date: purchaseForm.invoice_date,
        p_due_date: purchaseForm.due_date || null,
        p_exchange_rate: rate,
        p_rows: purchasePreview.map(r => ({ inventory_id: r.id, quantity: r.quantity, unit_cost_qar: r.unit_cost_qar })),
      });
      if (err) throw err;
      const total = purchasePreview.reduce((s,r)=>s+r.quantity*r.unit_cost_qar,0);
      setNotice(isAr
        ? `تم استيراد ${purchasePreview.length} صنف بقيمة ${fmtQAR(total)}. فاتورة المورد جاهزة للدفع.`
        : `${purchasePreview.length} SKU(s) imported — ${fmtQAR(total)}. Supplier invoice ready for payment.`);
      setPurchaseModal(false); setPurchasePreview([]); setRevision(x=>x+1);
      void data;
    } catch(e:any) {
      const msg = e?.message ?? String(e);
      setPurchaseError(
        msg.includes('PURCHASE_IMPORT_FORBIDDEN') ? (isAr?'ليست لديك صلاحية استيراد المشتريات.':'No permission to import purchases.') :
        msg.includes('EXCHANGE_RATE_REQUIRED') ? (isAr?'سعر الصرف غير محدد في إعدادات الشركة.':'Exchange rate not set in Company Settings.') :
        msg.includes('DUPLICATE_PURCHASE_ROWS') ? (isAr?'صفوف مكررة في الملف.':'Duplicate rows in file.') :
        msg.includes('SUPPLIER_NAME_REQUIRED') ? (isAr?'اسم المورد مطلوب.':'Supplier name required.') :
        msg
      );
    } finally { setPurchaseImporting(false); }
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
    ...((canAdjust||canRemove)?[{key:'actions',header:isAr?'الإجراءات':'Actions',hideable:false,render:(r:StockRow)=>(
      <div className="flex items-center gap-1">
        {canAdjust&&<button type="button" disabled={loading||adjusting} onClick={()=>openAdjust(r)} className="inline-flex items-center gap-1 rounded-md border border-erp-border px-2 py-1.5 text-erp-muted hover:text-erp-primary whitespace-nowrap"><SlidersHorizontal size={15}/>{isAr?'تعديل الكمية':'Adjust Qty'}</button>}
        {canRemove&&<button type="button" disabled={loading||removing} onClick={()=>requestRemove(new Set([r.inventory_id]))} className="inline-flex items-center gap-1 rounded-md border border-red-200 px-2 py-1.5 text-red-700 dark:text-red-300 whitespace-nowrap"><Trash2 size={15}/>{isAr?'حذف الصنف':'Delete SKU'}</button>}
      </div>
    )}]:[]),
  ];

  return (
    <Shell title={t('nav.inventory', lang)}>
      <div className="space-y-4">
        {notice&&<p role="status" className="rounded-lg bg-green-50 text-green-800 p-3">{notice}</p>}
        {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{error}</p>}
        {!loading && !error && rate === null && <p role="status" className="rounded-lg bg-amber-50 p-3 text-amber-900">{isAr ? "سعر الصرف المعتمد غير متاح؛ لن نعرض قيمة تقديرية غير مؤكدة." : "Approved exchange rate unavailable; monetary values are withheld."}</p>}
        <div className="flex gap-2 flex-wrap">
          <button disabled={loading||!!error} onClick={exportExcel} className="rounded-lg border border-erp-border px-3 py-2 text-sm">{isAr?'تصدير / قالب جرد Excel':'Export / stock-count Excel template'}</button>
          {canImport&&<label className="rounded-lg border border-erp-border px-3 py-2 text-sm cursor-pointer">{isAr?'رفع ملف جرد Excel (معاينة)':'Upload stock-count Excel (preview)'}<input type="file" accept=".xlsx,.xls" disabled={loading||!!error||importing} className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void importExcel(f);e.target.value='';}} /></label>}
          {canPurchaseImport&&<button disabled={loading||!!error} onClick={openPurchaseModal} className="inline-flex items-center gap-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white px-3 py-2 text-sm"><ShoppingCart size={15}/>{isAr?'استيراد مشتريات':'Import Purchases'}</button>}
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
      {/* Purchase Import Modal */}
      <Modal open={purchaseModal} onClose={()=>{if(!purchaseImporting){setPurchaseModal(false);setPurchasePreview([]);setPurchaseError('');}}} title={isAr?'استيراد مشتريات':'Import Purchases'} size="lg"
        footer={<>
          <button type="button" disabled={purchaseImporting} onClick={()=>{setPurchaseModal(false);setPurchasePreview([]);setPurchaseError('');}} className="px-4 py-2 rounded-lg border border-erp-border text-sm">{isAr?'إلغاء':'Cancel'}</button>
          <button type="button" disabled={purchaseImporting||!purchasePreview.length} onClick={()=>void submitPurchaseImport()} className="px-4 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm disabled:opacity-40">
            {purchaseImporting?(isAr?'جارٍ الاستيراد…':'Importing…'):(isAr?'تأكيد الاستيراد':'Confirm Import')}
          </button>
        </>}>
        <div className="space-y-4 text-sm">
          {/* Supplier */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-erp-muted mb-1">{isAr?'المورد':'Supplier'}</label>
              <select value={purchaseForm.supplier_id} onChange={e=>{
                const s=suppliers.find(x=>x.id===e.target.value);
                setPurchaseForm(f=>({...f,supplier_id:e.target.value,supplier_name:s?.name??''}));
              }} className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary">
                <option value="">{isAr?'— اختر موردًا —':'— Select supplier —'}</option>
                {suppliers.map(s=><option key={s.id} value={s.id}>{isAr&&s.name_ar?s.name_ar:s.name}</option>)}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-erp-muted mb-1">{isAr?'اسم المورد (إذا لم يكن في القائمة)':'Supplier name (if not listed)'}</label>
              <input type="text" value={purchaseForm.supplier_name} onChange={e=>setPurchaseForm(f=>({...f,supplier_name:e.target.value,supplier_id:''}))} placeholder={isAr?'اسم المورد':'Supplier name'} className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            </div>
            <div>
              <label className="block text-xs font-medium text-erp-muted mb-1">{isAr?'رقم فاتورة المورد':'Supplier Invoice #'}</label>
              <input type="text" value={purchaseForm.supplier_ref} onChange={e=>setPurchaseForm(f=>({...f,supplier_ref:e.target.value}))} placeholder={isAr?'اختياري':'Optional'} className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            </div>
            <div>
              <label className="block text-xs font-medium text-erp-muted mb-1">{isAr?'تاريخ الفاتورة':'Invoice Date'} *</label>
              <input type="date" value={purchaseForm.invoice_date} onChange={e=>setPurchaseForm(f=>({...f,invoice_date:e.target.value}))} className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            </div>
            <div>
              <label className="block text-xs font-medium text-erp-muted mb-1">{isAr?'تاريخ الاستحقاق':'Due Date'}</label>
              <input type="date" value={purchaseForm.due_date} onChange={e=>setPurchaseForm(f=>({...f,due_date:e.target.value}))} className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary" />
            </div>
          </div>
          {/* Excel upload */}
          <div className="rounded-lg border border-dashed border-erp-border p-4">
            <p className="text-erp-muted mb-2">{isAr?'1. حمّل قالب Excel، أدخل الكمية والتكلفة، ثم ارفعه.':'1. Download the Excel template, fill quantity and unit cost, then upload.'}</p>
            <div className="flex gap-2 flex-wrap">
              <button type="button" onClick={exportPurchaseTemplate} disabled={loading||!!error} className="rounded-lg border border-erp-border px-3 py-1.5 text-xs">{isAr?'تحميل قالب Excel':'Download Excel Template'}</button>
              <label className="rounded-lg border border-erp-border px-3 py-1.5 text-xs cursor-pointer">{isAr?'رفع ملف Excel':'Upload Excel File'}<input type="file" accept=".xlsx,.xls" className="hidden" onChange={e=>{const f=e.target.files?.[0];if(f)void parsePurchaseExcel(f);e.target.value='';}} /></label>
            </div>
          </div>
          {purchaseError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{purchaseError}</p>}
          {/* Preview */}
          {purchasePreview.length>0&&(
            <div className="overflow-x-auto rounded-lg border border-erp-border">
              <table className="w-full text-sm">
                <thead className="bg-gray-50"><tr>
                  {[isAr?'الرمز':'SKU',isAr?'المستودع':'Warehouse',isAr?'الكمية':'Qty',isAr?'تكلفة الوحدة (ر.ق)':'Unit Cost (QAR)',isAr?'الإجمالي (ر.ق)':'Total (QAR)'].map(h=><th key={h} className="p-2 text-start font-medium text-erp-muted">{h}</th>)}
                </tr></thead>
                <tbody>
                  {purchasePreview.map(r=>(
                    <tr key={r.id} className="border-t">
                      <td className="p-2 font-mono text-xs">{r.sku}</td>
                      <td className="p-2">{r.warehouse}</td>
                      <td className="p-2 text-end">{r.quantity}</td>
                      <td className="p-2 text-end">{fmtQAR(r.unit_cost_qar)}</td>
                      <td className="p-2 text-end font-semibold">{fmtQAR(r.quantity*r.unit_cost_qar)}</td>
                    </tr>
                  ))}
                  <tr className="border-t bg-gray-50 font-semibold">
                    <td colSpan={4} className="p-2 text-end">{isAr?'المجموع:':'Total:'}</td>
                    <td className="p-2 text-end">{fmtQAR(purchasePreview.reduce((s,r)=>s+r.quantity*r.unit_cost_qar,0))}</td>
                  </tr>
                </tbody>
              </table>
              <p className="text-xs text-erp-muted p-3">{isAr?'سيتم إنشاء: قيد محاسبي (مدين مخزون / دائن ذمم دائنة) + فاتورة مورد قابلة للدفع.':'Creates: journal entry (Dr Inventory / Cr AP) + payable supplier invoice.'}</p>
            </div>
          )}
        </div>
      </Modal>

      <Modal
        open={!!adjustTarget}
        onClose={()=>{if(!adjusting){setAdjustTarget(null);setAdjustQty('');setAdjustNote('');setAdjustError('');}}}
        title={isAr?'تعديل الكمية':'Adjust Quantity'}
        size="sm"
        footer={<>
          <button type="button" disabled={adjusting} onClick={()=>{setAdjustTarget(null);setAdjustQty('');setAdjustNote('');setAdjustError('');}} className="px-4 py-2 rounded-lg border border-erp-border text-sm">{isAr?'إلغاء':'Cancel'}</button>
          <button type="button" disabled={adjusting} onClick={()=>void applyAdjust()} className="px-4 py-2 rounded-lg bg-erp-primary hover:bg-erp-primary-hover text-white text-sm disabled:opacity-40">
            {adjusting?(isAr?'جارٍ التعديل…':'Saving…'):(isAr?'حفظ التعديل':'Save Adjustment')}
          </button>
        </>}>
        <div className="space-y-4 text-sm">
          <div className="flex gap-4 text-erp-muted">
            <span>{isAr?'المنتج:':'Product:'} <strong className="text-erp-text">{adjustTarget&&(isAr?(adjustTarget.product_name_ar||adjustTarget.product_name):adjustTarget.product_name)} {adjustTarget?.size}</strong></span>
            <span>{isAr?'الكمية الحالية:':'Current qty:'} <strong className="text-erp-text">{adjustTarget?.quantity_on_hand}</strong></span>
          </div>
          <div>
            <label className="block text-xs font-medium text-erp-muted mb-1">{isAr?'الكمية الجديدة':'New Quantity'} *</label>
            <input
              type="number" min="0" step="0.001"
              value={adjustQty}
              onChange={e=>setAdjustQty(e.target.value)}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-erp-muted mb-1">{isAr?'ملاحظة (اختياري)':'Note (optional)'}</label>
            <input
              type="text"
              value={adjustNote}
              onChange={e=>setAdjustNote(e.target.value)}
              placeholder={isAr?'مثال: تسوية بضاعة تجريبية':'e.g. Test stock correction'}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
            />
          </div>
          {adjustError&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-red-700">{adjustError}</p>}
          <p className="text-xs text-erp-muted">{isAr?'يُسجَّل التعديل كحركة مخزنية (adjustment). للحذف النهائي: صفِّر الكمية أولًا ثم اضغط "حذف الصنف".':'The adjustment is recorded as a stock transaction. To fully delete: zero the quantity first, then press "Delete SKU".'}</p>
        </div>
      </Modal>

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
