import { useEffect, useState, useRef, useCallback } from 'react';
import { Plus, Eye, MapPin, Camera, Loader2, AlertCircle, UserPlus, Image } from 'lucide-react';

const MAX_PHOTO_BYTES = 5 * 1024 * 1024; // 5 MB
const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif', 'image/heic'];
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { supabase } from '../../lib/supabase';
import { fmtDate } from '../../lib/format';

interface Visit {
  id: string;
  visit_number: string;
  employee_id: string;
  rep_name: string;
  customer_name: string;
  visit_date: string;
  purpose: string;
  outcome: string | null;
  notes: string | null;
  lat: number | null;
  lng: number | null;
  address_snapshot: string | null;
  next_visit_date: string | null;
  photo_count: number;
}

type Purpose = 'sales' | 'collection' | 'delivery' | 'prospecting' | 'service' | 'other';
type Outcome = 'order_placed' | 'payment_collected' | 'follow_up' | 'not_interested' | 'not_available' | 'other';
interface Customer { id: string; name: string; name_ar: string | null; phone: string | null }

export function CustomerVisits() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const { employee } = useAuth();
  const isManager = employee?.roles.some(role => role === 'owner' || role === 'admin') ?? false;
  const isRep = employee?.roles.includes('sales_rep') ?? false;
  const [visitReady,setVisitReady] = useState(false);
  const [requestId,setRequestId] = useState(()=>crypto.randomUUID());

  const [rows, setRows]           = useState<Visit[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [msg, setMsg]             = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailVisit, setDetailVisit] = useState<Visit | null>(null);
  const [creating, setCreating]   = useState(false);
  const [saving, setSaving]       = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [registerNew, setRegisterNew] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);
  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState('');
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [visitPhotos, setVisitPhotos] = useState<{ id: string; storage_path: string; signed_url: string | null; caption: string | null }[]>([]);
  const [loadingPhotos, setLoadingPhotos] = useState(false);

  const [form, setForm] = useState({
    customer_id: '',
    purpose: 'sales' as Purpose,
    notes: '',
    outcome: '' as Outcome | '',
    next_visit_date: '',
    lat: '',
    lng: '',
    address_snapshot: '',
    purchase_requirements: '',
    competitor_name: '',
    competitor_notes: '',
  });

  // New customer registration form
  const [newCust, setNewCust] = useState({
    name: '', name_ar: '', phone: '', whatsapp: '', city: '', address: '', contact_name: '',
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('customer_visits')
        .select(`
          id, visit_number, employee_id, customer_name,
          visit_date, purpose, outcome,
          notes, lat, lng, address_snapshot, next_visit_date,
          employees!customer_visits_employee_id_fkey(full_name, full_name_ar),
          visit_photos(id)
        `)
        .order('visit_time', { ascending: false })
        .limit(100);
      if (error) { setMsg(error.message); return; }
      setRows((data ?? []).map((v: any) => ({
        ...v,
        rep_name: ar
          ? (v.employees?.full_name_ar || v.employees?.full_name || '—')
          : (v.employees?.full_name ?? '—'),
        photo_count: (v.visit_photos ?? []).length,
      })));
    } finally {
      setLoading(false);
    }
    if(isManager){
      const [catalog,capability]=await Promise.all([supabase.from('customers').select('id,name,name_ar,phone').eq('is_active',true).order('name'),supabase.rpc('erp_field_sales_capabilities')]);
      setCustomers(catalog.data??[]);
      setVisitReady(!capability.error&&capability.data?.visits===true&&!catalog.error);
      if(catalog.error||capability.error) setMsg(ar?'تعذر تحميل صلاحية تسجيل الزيارة أو العملاء.':'Could not load visit permissions or customers.');
    } else if(isRep){
      const [catalog,capability]=await Promise.all([supabase.rpc('erp_field_invoice_catalog'),supabase.rpc('erp_field_sales_capabilities')]);
      setCustomers(catalog.data?.customers??[]);
      setVisitReady(!capability.error&&capability.data?.visits===true&&!catalog.error);
    } else setVisitReady(false);
  }, [ar,isRep,isManager]);

  useEffect(() => { load(); }, [load]);

  // Load signed photo URLs when a visit detail is opened
  useEffect(() => {
    if (!detailVisit || detailVisit.photo_count === 0) {
      setVisitPhotos([]);
      return;
    }
    setLoadingPhotos(true);
    supabase
      .from('visit_photos')
      .select('id, storage_path, caption')
      .eq('visit_id', detailVisit.id)
      .order('created_at', { ascending: true })
      .then(async ({ data }) => {
        if (!data) { setLoadingPhotos(false); return; }
        const withUrls = await Promise.all(
          data.map(async (p) => {
            const { data: signed } = await supabase.storage
              .from('erp-visit-photos')
              .createSignedUrl(p.storage_path, 3600);
            return { ...p, signed_url: signed?.signedUrl ?? null };
          })
        );
        setVisitPhotos(withUrls);
        setLoadingPhotos(false);
      });
  }, [detailVisit]);

  const captureGPS = async () => {
    if (!navigator.geolocation) {
      setMsg(ar ? 'GPS غير متاح في هذا الجهاز' : 'GPS not available on this device');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setForm(f => ({
          ...f,
          lat: pos.coords.latitude.toFixed(6),
          lng: pos.coords.longitude.toFixed(6),
        }));
        setGpsLoading(false);
      },
      err => {
        setMsg(ar ? `تعذّر الحصول على الموقع: ${err.message}` : `Location error: ${err.message}`);
        setGpsLoading(false);
      },
      { timeout: 10_000, enableHighAccuracy: true }
    );
  };

  const handleCreate = async () => {
    if(!visitReady || saving) return;
    if(registerNew&&(!newCust.name.trim()||!newCust.phone.trim())) {setMsg(ar?'اسم العميل ورقم الهاتف مطلوبان':'Customer name and phone required');return;}
    if(!registerNew&&!form.customer_id){setMsg(ar?'اختر العميل':'Select customer');return;}
    setMsg('');setSaving(true);
    try {
      const {data:visitId,error}=await supabase.rpc('record_field_visit',{
        p_request_id:requestId,p_customer_id:registerNew?null:form.customer_id,p_new_customer:registerNew?newCust:null,
        p_purpose:form.purpose,p_outcome:form.outcome||null,p_notes:buildNotes(),p_next_date:form.next_visit_date||null,
        p_lat:form.lat?Number(form.lat):null,p_lng:form.lng?Number(form.lng):null,p_address:form.address_snapshot||null,
        p_competitor:form.competitor_name||null,p_competitor_notes:form.competitor_notes||null,
      });
      if(error)throw error;
      if(photoFile&&visitId){
        setUploadingPhoto(true);
        try{
          const ext=({'image/jpeg':'jpg','image/jpg':'jpg','image/png':'png','image/webp':'webp','image/gif':'gif','image/heic':'heic'} as Record<string,string>)[photoFile.type]||'jpg';
          const path='visits/'+visitId+'/'+requestId+'.'+ext;
          const {error:uploadError}=await supabase.storage.from('erp-visit-photos').upload(path,photoFile,{upsert:false});
          const {error:attachError}=await supabase.rpc('attach_field_visit_photo',{p_visit_id:visitId,p_path:path,p_caption:ar?'صورة واجهة':'Storefront photo'});
          if(attachError)throw new Error((ar?'تم حفظ الزيارة، تعذر إرفاق الصورة. أعد المحاولة بنفس البيانات: ':'Visit saved, photo not attached. Retry with same details: ')+(uploadError?.message||attachError.message));
        }finally{setUploadingPhoto(false);}
      }
      setMsg(registerNew?(ar?'تم تسجيل الزيارة وإرسال العميل الجديد للاعتماد':'Visit recorded; customer submitted for approval'):(ar?'تم تسجيل الزيارة بنجاح':'Visit recorded successfully'));setDrawerOpen(false);setCreating(false);resetForm();load();
    }catch(e:any){setMsg(e.message??String(e));}finally{setSaving(false);}
  };

  const buildNotes = () => {
    const parts: string[] = [];
    if (form.notes) parts.push(form.notes);
    if (form.purchase_requirements) {
      parts.push(`${ar ? 'متطلبات الشراء' : 'Purchase requirements'}: ${form.purchase_requirements}`);
    }
    return parts.join('\n') || null;
  };

  const resetForm = () => {
    setForm({ customer_id: '', purpose: 'sales', notes: '', outcome: '', next_visit_date: '', lat: '', lng: '', address_snapshot: '', purchase_requirements: '', competitor_name: '', competitor_notes: '' });
    setNewCust({ name: '', name_ar: '', phone: '', whatsapp: '', city: '', address: '', contact_name: '' });
    setRequestId(crypto.randomUUID());
    setRegisterNew(false);
    setPhotoFile(null);
    setPhotoError('');
  };

  const purposeLabel = (p: string) => {
    const map: Record<string, { en: string; ar: string }> = {
      sales: { en: 'Sales', ar: 'مبيعات' }, collection: { en: 'Collection', ar: 'تحصيل' },
      delivery: { en: 'Delivery', ar: 'توصيل' }, prospecting: { en: 'Prospecting', ar: 'استكشاف' },
      service: { en: 'Service', ar: 'خدمة' }, other: { en: 'Other', ar: 'أخرى' },
    };
    return ar ? (map[p]?.ar ?? p) : (map[p]?.en ?? p);
  };

  const outcomeStatus = (o: string | null): 'active' | 'cancelled' | 'pending' | null => {
    if (!o) return null;
    if (o === 'order_placed') return 'active';
    if (o === 'not_interested' || o === 'not_available') return 'cancelled';
    return 'pending';
  };

  const filtered = rows.filter(r =>
    (r.customer_name??'').toLowerCase().includes(search.toLowerCase()) ||
    r.rep_name.toLowerCase().includes(search.toLowerCase()) ||
    (r.visit_number??'').toLowerCase().includes(search.toLowerCase())
  );

  const columns: Column<Visit>[] = [
    { key: 'visit_number', header: ar ? 'رقم الزيارة' : 'Visit #', render: r => <span className="font-mono text-xs">{r.visit_number}</span> },
    { key: 'rep_name', header: ar ? 'المندوب' : 'Rep', render: r => <span className="text-sm">{r.rep_name}</span> },
    { key: 'customer_name', header: ar ? 'العميل' : 'Customer', render: r => <span className="text-sm">{r.customer_name}</span> },
    { key: 'visit_date', header: ar ? 'التاريخ' : 'Date', render: r => <span className="text-xs text-erp-muted">{fmtDate(r.visit_date)}</span> },
    { key: 'purpose', header: ar ? 'الغرض' : 'Purpose', render: r => <span className="text-xs">{purposeLabel(r.purpose)}</span> },
    {
      key: 'outcome',
      header: ar ? 'النتيجة' : 'Outcome',
      render: r => {
        const s = outcomeStatus(r.outcome);
        return s ? <StatusPill status={s} /> : <span className="text-erp-muted text-xs">—</span>;
      },
    },
    {
      key: 'photo_count',
      header: ar ? 'صور' : 'Photos',
      className: 'text-end',
      render: r => r.photo_count > 0
        ? <span className="flex items-center gap-1 justify-end text-xs"><Camera className="w-3 h-3" />{r.photo_count}</span>
        : <span className="text-erp-muted text-xs">—</span>,
    },
    {
      key: 'lat',
      header: 'GPS',
      className: 'text-end',
      render: r => r.lat != null
        ? <span className="flex items-center gap-1 justify-end text-xs text-green-600"><MapPin className="w-3 h-3" /></span>
        : <span className="text-erp-muted text-xs">—</span>,
    },
    {
      key: 'id',
      header: '',
      render: r => (
        <button
          onClick={() => { setDetailVisit(r); setCreating(false); setDrawerOpen(true); }}
          className="p-1.5 hover:text-erp-primary text-erp-muted transition-colors"
        >
          <Eye className="w-4 h-4" />
        </button>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'زيارات العملاء' : 'Customer Visits'}>
      <div className="space-y-4">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h1 className="text-xl font-bold text-erp-text">{ar ? 'زيارات العملاء' : 'Customer Visits'}</h1>
          <button
            disabled={!visitReady}
            onClick={() => { resetForm(); setDetailVisit(null); setCreating(true); setDrawerOpen(true); }}
            className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {ar ? 'تسجيل زيارة' : 'Log Visit'}
          </button>
        </div>

        {msg && (
          <div className="bg-green-50 border border-green-200 text-green-700 rounded-lg px-4 py-3 text-sm">{msg}</div>
        )}

        <div className="bg-white rounded-xl border border-erp-border">
          <div className="p-4 border-b border-erp-border">
            <SearchBar value={search} onChange={setSearch} placeholder={ar ? 'بحث عن زيارة...' : 'Search visits...'} />
          </div>
          {!loading && filtered.length === 0 ? (
            <EmptyState
              icon={MapPin}
              title={ar ? 'لا توجد زيارات' : 'No visits'}
              description={ar ? 'سجّل أول زيارة للعملاء' : 'Log the first customer visit'}
              action={
                <button
                  disabled={!visitReady}
            onClick={() => { resetForm(); setCreating(true); setDrawerOpen(true); }}
                  className="bg-erp-primary hover:bg-erp-primary-hover text-white px-3 py-1.5 rounded-lg text-sm"
                >
                  {ar ? 'تسجيل زيارة' : 'Log Visit'}
                </button>
              }
            />
          ) : (
            <DataTable keyField="id" columns={columns} data={filtered} loading={loading} emptyMessage={ar ? 'لا توجد زيارات' : 'No visits'} />
          )}
        </div>
      </div>

      {/* Hidden photo input */}
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={e => {
          setPhotoError('');
          const file = e.target.files?.[0];
          if (!file) return;
          if (!ALLOWED_PHOTO_TYPES.includes(file.type)) {
            setPhotoError(ar ? 'نوع الملف غير مدعوم. الرجاء اختيار صورة (JPEG، PNG، WebP)' : 'Unsupported file type. Please choose an image (JPEG, PNG, WebP)');
            e.target.value = '';
            return;
          }
          if (file.size > MAX_PHOTO_BYTES) {
            setPhotoError(ar ? `حجم الصورة يتجاوز الحد المسموح (5 MB)` : `Image exceeds 5 MB limit`);
            e.target.value = '';
            return;
          }
          setPhotoFile(file);
        }}
      />

      <Drawer
        open={drawerOpen}
        onClose={() => { setDrawerOpen(false); setCreating(false); setDetailVisit(null); resetForm(); setMsg(''); }}
        title={creating ? (ar ? 'تسجيل زيارة جديدة' : 'Log New Visit') : (ar ? 'تفاصيل الزيارة' : 'Visit Details')}
        footer={creating ? (
          <div className="flex gap-3 justify-end">
            <button
              onClick={() => { setDrawerOpen(false); resetForm(); setMsg(''); }}
              className="px-4 py-2 border border-erp-border rounded-lg text-sm text-erp-text hover:bg-gray-50"
            >
              {ar ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              onClick={handleCreate}
              disabled={!visitReady || saving || uploadingPhoto}
              className="px-4 py-2 bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg text-sm font-medium disabled:opacity-50"
            >
              {saving ? (ar ? 'جارٍ الحفظ...' : 'Saving...') : (ar ? 'تسجيل الزيارة' : 'Log Visit')}
            </button>
          </div>
        ) : undefined}
      >
        {creating ? (
          <div className="space-y-4">
            {msg && (
              <div className="bg-red-50 border border-red-200 text-red-700 rounded-lg px-3 py-2 text-xs flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
                <span>{msg}</span>
              </div>
            )}

            {/* Customer selection / new customer */}
            <div className="bg-erp-workspace rounded-lg p-3 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-erp-text">{ar ? 'العميل' : 'Customer'}</span>
                <button
                  onClick={() => { setRegisterNew(r => !r); setForm(f => ({ ...f, customer_id: '' })); }}
                  className="text-xs text-erp-primary hover:underline flex items-center gap-1"
                >
                  <UserPlus className="w-3 h-3" />
                  {registerNew ? (ar ? 'عميل موجود' : 'Existing customer') : (ar ? 'عميل جديد' : 'New customer')}
                </button>
              </div>

              {registerNew ? (
                <div className="space-y-2">
                  <div className="grid grid-cols-2 gap-2">
                    <FormField as="custom" label={ar ? 'الاسم التجاري' : 'Business name'} required>
            <input
                        value={newCust.name}
                        onChange={e => setNewCust(p => ({ ...p, name: e.target.value }))}
                        className="w-full border border-erp-border rounded-lg px-2 py-1.5 text-sm"
                        placeholder={ar ? 'اسم المحل' : 'Store name'}
                      />
                    </FormField>
                    <FormField as="custom" label={ar ? 'الاسم بالعربية' : 'Arabic name'}>
            <input
                        value={newCust.name_ar}
                        onChange={e => setNewCust(p => ({ ...p, name_ar: e.target.value }))}
                        className="w-full border border-erp-border rounded-lg px-2 py-1.5 text-sm"
                        dir="rtl"
                      />
                    </FormField>
                  </div>
                  <FormField as="custom" label={ar ? 'الشخص المسؤول' : 'Contact person'}><input value={newCust.contact_name} onChange={e=>setNewCust(p=>({...p,contact_name:e.target.value}))} className="w-full border border-erp-border rounded-lg px-2 py-1.5 text-sm" /></FormField>
                  <div className="grid grid-cols-2 gap-2">
                    <FormField as="custom" label={ar ? 'هاتف' : 'Phone'}>
            <input
                        value={newCust.phone}
                        onChange={e => setNewCust(p => ({ ...p, phone: e.target.value }))}
                        className="w-full border border-erp-border rounded-lg px-2 py-1.5 text-sm"
                        type="tel"
                        placeholder="+974 ..."
                      />
                    </FormField>
                    <FormField as="custom" label={ar ? 'واتساب' : 'WhatsApp'}>
            <input
                        value={newCust.whatsapp}
                        onChange={e => setNewCust(p => ({ ...p, whatsapp: e.target.value }))}
                        className="w-full border border-erp-border rounded-lg px-2 py-1.5 text-sm"
                        type="tel"
                        placeholder="+974 ..."
                      />
                    </FormField>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <FormField as="custom" label={ar ? 'المنطقة' : 'Region'}>
            <input
                        value={newCust.city}
                        onChange={e => setNewCust(p => ({ ...p, city: e.target.value }))}
                        className="w-full border border-erp-border rounded-lg px-2 py-1.5 text-sm"
                        placeholder={ar ? 'الدوحة، الوكرة...' : 'Doha, Wakra...'}
                      />
                    </FormField>
                    <FormField as="custom" label={ar ? 'العنوان' : 'Address'}>
            <input
                        value={newCust.address}
                        onChange={e => setNewCust(p => ({ ...p, address: e.target.value }))}
                        className="w-full border border-erp-border rounded-lg px-2 py-1.5 text-sm"
                      />
                    </FormField>
                  </div>
                </div>
              ) : (
                <select
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
                  value={form.customer_id}
                  onChange={e => setForm(f => ({ ...f, customer_id: e.target.value }))}
                >
                  <option value="">{ar ? 'اختر العميل' : 'Select customer'}</option>
                  {customers.map(c => (
                    <option key={c.id} value={c.id}>
                      {ar ? (c.name_ar || c.name) : c.name}
                      {c.phone ? ` — ${c.phone}` : ''}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {/* Purpose and outcome */}
            <div className="grid grid-cols-2 gap-3">
              <FormField as="custom" label={ar ? 'الغرض' : 'Purpose'} required>
            <select
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
                  value={form.purpose}
                  onChange={e => setForm(f => ({ ...f, purpose: e.target.value as Purpose }))}
                >
                  {(['sales', 'collection', 'delivery', 'prospecting', 'service', 'other'] as Purpose[]).map(p => (
                    <option key={p} value={p}>{purposeLabel(p)}</option>
                  ))}
                </select>
              </FormField>
              <FormField as="custom" label={ar ? 'النتيجة' : 'Outcome'}>
            <select
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
                  value={form.outcome}
                  onChange={e => setForm(f => ({ ...f, outcome: e.target.value as Outcome | '' }))}
                >
                  <option value="">{ar ? '—' : '—'}</option>
                  <option value="order_placed">{ar ? 'تم الطلب' : 'Order placed'}</option>
                  <option value="payment_collected">{ar ? 'تم التحصيل' : 'Payment collected'}</option>
                  <option value="follow_up">{ar ? 'متابعة' : 'Follow up'}</option>
                  <option value="not_interested">{ar ? 'غير مهتم' : 'Not interested'}</option>
                  <option value="not_available">{ar ? 'غير متاح' : 'Not available'}</option>
                  <option value="other">{ar ? 'أخرى' : 'Other'}</option>
                </select>
              </FormField>
            </div>

            {/* GPS section */}
            <div className="bg-erp-workspace rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-erp-text flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-erp-primary" />
                  {ar ? 'الموقع الجغرافي' : 'Location'}
                </span>
                <button
                  onClick={captureGPS}
                  disabled={gpsLoading}
                  className="flex items-center gap-1 text-xs text-erp-primary hover:underline disabled:opacity-50"
                >
                  {gpsLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <MapPin className="w-3 h-3" />}
                  {ar ? 'تحديد الموقع' : 'Get GPS'}
                </button>
              </div>
              {form.lat && form.lng && (
                <p className="text-xs text-green-600 font-medium">
                  ✓ {form.lat}, {form.lng}
                </p>
              )}
              <input
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
                value={form.address_snapshot}
                onChange={e => setForm(f => ({ ...f, address_snapshot: e.target.value }))}
                placeholder={ar ? 'العنوان أو وصف الموقع' : 'Address or location description'}
              />
            </div>

            {/* Photo capture */}
            <div className="bg-erp-workspace rounded-lg p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium text-erp-text flex items-center gap-1.5">
                  <Camera className="w-4 h-4 text-erp-primary" />
                  {ar ? 'صورة الواجهة' : 'Storefront Photo'}
                </span>
                <button
                  onClick={() => photoInputRef.current?.click()}
                  className="text-xs text-erp-primary hover:underline flex items-center gap-1"
                >
                  <Camera className="w-3 h-3" />
                  {photoFile ? (ar ? 'تغيير الصورة' : 'Change photo') : (ar ? 'التقاط صورة' : 'Take photo')}
                </button>
              </div>
              {photoError && (
                <p className="text-xs text-red-600 flex items-start gap-1"><AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0" />{photoError}</p>
              )}
              {photoFile && !photoError && (
                <p className="text-xs text-green-600">✓ {photoFile.name} ({(photoFile.size / 1024).toFixed(0)} KB)</p>
              )}
              {uploadingPhoto && (
                <p className="text-xs text-erp-muted flex items-center gap-1">
                  <Loader2 className="w-3 h-3 animate-spin" />
                  {ar ? 'جاري الرفع...' : 'Uploading...'}
                </p>
              )}
            </div>

            {/* Notes and requirements */}
            <FormField as="custom" label={ar ? 'ملاحظات الزيارة' : 'Visit notes'}>
            <textarea rows={2}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm resize-none"
                value={form.notes}
                onChange={e => setForm(f => ({ ...f, notes: e.target.value }))}
                placeholder={ar ? 'ما تم مناقشته...' : 'What was discussed...'}
              />
            </FormField>

            <FormField as="custom" label={ar ? 'متطلبات الشراء' : 'Purchase requirements'}>
            <textarea rows={2}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm resize-none"
                value={form.purchase_requirements}
                onChange={e => setForm(f => ({ ...f, purchase_requirements: e.target.value }))}
                placeholder={ar ? 'احتياجات العميل من المنتجات' : 'Products the customer needs'}
              />
            </FormField>

            {/* Competitor intelligence */}
            <div className="border border-erp-border rounded-lg p-3 space-y-2">
              <p className="text-xs font-medium text-erp-muted">{ar ? 'ملاحظات المنافسين (اختياري)' : 'Competitor observations (optional)'}</p>
              <FormField as="custom" label={ar ? 'اسم المنافس' : 'Competitor name'}>
            <input
                  value={form.competitor_name}
                  onChange={e => setForm(f => ({ ...f, competitor_name: e.target.value }))}
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
                  placeholder={ar ? 'اسم المنافس الملاحَظ' : 'Competitor observed'}
                />
              </FormField>
              {form.competitor_name && (
                <FormField as="custom" label={ar ? 'الملاحظات' : 'Notes'}>
            <input
                    value={form.competitor_notes}
                    onChange={e => setForm(f => ({ ...f, competitor_notes: e.target.value }))}
                    className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
                    placeholder={ar ? 'سعر، منتج، ملاحظة' : 'Price, product, observation'}
                  />
                </FormField>
              )}
            </div>

            <FormField as="custom" label={ar ? 'الزيارة القادمة' : 'Next visit date'}>
            <input type="date"
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm"
                value={form.next_visit_date}
                onChange={e => setForm(f => ({ ...f, next_visit_date: e.target.value }))}
              />
            </FormField>
          </div>
        ) : detailVisit && (
          <div className="space-y-4">
            <div className="bg-erp-workspace rounded-lg p-4 space-y-1">
              <p className="text-xs text-erp-muted font-mono">{detailVisit.visit_number}</p>
              <p className="font-semibold text-erp-text text-lg">{detailVisit.customer_name}</p>
              <p className="text-sm text-erp-muted">{detailVisit.rep_name}</p>
            </div>
            <div className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <p className="text-xs text-erp-muted mb-1">{ar ? 'التاريخ' : 'Date'}</p>
                <p className="text-erp-text">{fmtDate(detailVisit.visit_date)}</p>
              </div>
              <div>
                <p className="text-xs text-erp-muted mb-1">{ar ? 'الغرض' : 'Purpose'}</p>
                <p className="text-erp-text">{purposeLabel(detailVisit.purpose)}</p>
              </div>
              {detailVisit.outcome && (
                <div>
                  <p className="text-xs text-erp-muted mb-1">{ar ? 'النتيجة' : 'Outcome'}</p>
                  <StatusPill status={outcomeStatus(detailVisit.outcome) ?? 'pending'} />
                </div>
              )}
              {detailVisit.next_visit_date && (
                <div>
                  <p className="text-xs text-erp-muted mb-1">{ar ? 'الزيارة القادمة' : 'Next Visit'}</p>
                  <p className="text-erp-text">{fmtDate(detailVisit.next_visit_date)}</p>
                </div>
              )}
            </div>
            {detailVisit.lat != null && (
              <div className="flex items-center gap-2 text-sm text-green-700">
                <MapPin className="w-4 h-4" />
                <span>{detailVisit.lat}, {detailVisit.lng}</span>
                <a
                  href={`https://www.google.com/maps?q=${detailVisit.lat},${detailVisit.lng}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-erp-primary hover:underline ms-1"
                >
                  {ar ? 'عرض الخريطة' : 'View map'}
                </a>
              </div>
            )}
            {detailVisit.address_snapshot && (
              <p className="text-sm text-erp-muted">{detailVisit.address_snapshot}</p>
            )}
            {detailVisit.notes && (
              <div>
                <p className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</p>
                <p className="text-sm text-erp-text bg-erp-workspace rounded p-3">{detailVisit.notes}</p>
              </div>
            )}
            {detailVisit.photo_count > 0 && (
              <div className="space-y-2">
                <p className="text-xs text-erp-muted font-medium flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5" />
                  {ar ? `الصور (${detailVisit.photo_count})` : `Photos (${detailVisit.photo_count})`}
                </p>
                {loadingPhotos ? (
                  <div className="flex items-center gap-2 text-xs text-erp-muted">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {ar ? 'جاري تحميل الصور...' : 'Loading photos...'}
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {visitPhotos.map(p => (
                      <div key={p.id} className="relative aspect-square rounded-lg overflow-hidden bg-gray-100 border border-erp-border">
                        {p.signed_url ? (
                          <a href={p.signed_url} target="_blank" rel="noopener noreferrer">
                            <img
                              src={p.signed_url}
                              alt={p.caption ?? ''}
                              className="w-full h-full object-cover hover:opacity-90 transition-opacity"
                            />
                          </a>
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Image className="w-6 h-6 text-gray-300" />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </Drawer>
    </Shell>
  );
}
