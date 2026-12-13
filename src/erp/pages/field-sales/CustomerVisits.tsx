import { useEffect, useState } from 'react';
import { Plus, Eye, MapPin, Camera } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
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

interface Customer { id: string; name: string; }

export function CustomerVisits() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const [rows, setRows]           = useState<Visit[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [msg, setMsg]             = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailVisit, setDetailVisit] = useState<Visit | null>(null);
  const [creating, setCreating]   = useState(false);
  const [saving, setSaving]       = useState(false);

  const [form, setForm] = useState({
    customer_id: '',
    purpose: 'sales' as Purpose,
    notes: '',
    outcome: '' as Outcome | '',
    next_visit_date: '',
    lat: '',
    lng: '',
    address_snapshot: '',
  });

  const load = async () => {
    setLoading(true);
    try {
      const { data, error } = await supabase
        .from('customer_visits')
        .select(`
          id, visit_number, employee_id, customer_name,
          visit_date, purpose, outcome,
          notes, lat, lng, address_snapshot, next_visit_date,
          employees(full_name_en, full_name_ar),
          visit_photos(id)
        `)
        .order('visit_time', { ascending: false })
        .limit(100);
      if (error) { setMsg(error.message); return; }
      setRows((data ?? []).map((v: any) => ({
        ...v,
        rep_name: ar ? (v.employees?.full_name_ar || v.employees?.full_name_en) : (v.employees?.full_name_en ?? '—'),
        photo_count: (v.visit_photos ?? []).length,
      })));
    } finally {
      setLoading(false);
    }

    supabase
      .from('customers')
      .select('id, name')
      .eq('status', 'active')
      .order('name')
      .limit(200)
      .then(({ data }) => setCustomers((data ?? []).map((c: any) => ({ id: c.id, name: c.name }))));
  };

  useEffect(() => { load(); }, [ar]);

  const filtered = rows.filter(r =>
    r.customer_name.toLowerCase().includes(search.toLowerCase()) ||
    r.rep_name.toLowerCase().includes(search.toLowerCase()) ||
    r.visit_number.toLowerCase().includes(search.toLowerCase())
  );

  const handleCreate = async () => {
    if (!form.customer_id) return;
    setSaving(true);
    try {
      const cust = customers.find(c => c.id === form.customer_id);
      const visitNumber = `VIS-${Date.now().toString(36).toUpperCase()}`;
      const { error } = await supabase.from('customer_visits').insert({
        visit_number: visitNumber,
        customer_id: form.customer_id,
        customer_name: cust?.name ?? '',
        purpose: form.purpose,
        notes: form.notes || null,
        outcome: form.outcome || null,
        next_visit_date: form.next_visit_date || null,
        lat: form.lat ? parseFloat(form.lat) : null,
        lng: form.lng ? parseFloat(form.lng) : null,
        address_snapshot: form.address_snapshot || null,
      });
      if (error) throw error;
      setMsg(ar ? 'تم تسجيل الزيارة' : 'Visit recorded');
      setDrawerOpen(false);
      setCreating(false);
      setForm({ customer_id: '', purpose: 'sales', notes: '', outcome: '', next_visit_date: '', lat: '', lng: '', address_snapshot: '' });
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const purposeLabel = (p: string) => {
    const map: Record<string, { en: string; ar: string }> = {
      sales: { en: 'Sales', ar: 'مبيعات' },
      collection: { en: 'Collection', ar: 'تحصيل' },
      delivery: { en: 'Delivery', ar: 'توصيل' },
      prospecting: { en: 'Prospecting', ar: 'استكشاف' },
      service: { en: 'Service', ar: 'خدمة' },
      other: { en: 'Other', ar: 'أخرى' },
    };
    return ar ? (map[p]?.ar ?? p) : (map[p]?.en ?? p);
  };

  const outcomeStatus = (o: string | null) => {
    if (!o) return null;
    if (o === 'order_placed') return 'active';
    if (o === 'not_interested' || o === 'not_available') return 'cancelled';
    return 'pending';
  };

  const columns: Column<Visit>[] = [
    { key: 'visit_number', header: ar ? 'رقم الزيارة' : 'Visit #', render: r => <span className="font-mono text-xs">{r.visit_number}</span> },
    { key: 'rep_name', header: ar ? 'المندوب' : 'Rep' },
    { key: 'customer_name', header: ar ? 'العميل' : 'Customer' },
    {
      key: 'visit_date',
      header: ar ? 'التاريخ' : 'Date',
      render: r => <span className="text-xs text-erp-muted">{fmtDate(r.visit_date)}</span>,
    },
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
      align: 'end',
      render: r => r.photo_count > 0
        ? <span className="flex items-center gap-1 justify-end text-xs"><Camera size={12} />{r.photo_count}</span>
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
          <Eye size={16} />
        </button>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'زيارات العملاء' : 'Customer Visits'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h1 className="text-2xl font-bold text-erp-text">{ar ? 'زيارات العملاء' : 'Customer Visits'}</h1>
          <button
            onClick={() => { setDetailVisit(null); setCreating(true); setDrawerOpen(true); }}
            className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <Plus size={16} />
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
            <EmptyState icon={MapPin} title={ar ? 'لا توجد زيارات' : 'No visits'} description={ar ? 'سجّل أول زيارة للعملاء' : 'Log the first customer visit'} />
          ) : (
            <DataTable keyField="id" columns={columns} data={filtered} loading={loading} emptyMessage={ar ? 'لا توجد زيارات' : 'No visits'} />
          )}
        </div>
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => { setDrawerOpen(false); setCreating(false); setDetailVisit(null); }}
        title={creating ? (ar ? 'تسجيل زيارة جديدة' : 'Log New Visit') : (ar ? 'تفاصيل الزيارة' : 'Visit Details')}
      >
        {creating ? (
          <div className="p-6 space-y-4">
            <FormField label={ar ? 'العميل' : 'Customer'} required>
              <select
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={form.customer_id}
                onChange={e => setForm(f => ({ ...f, customer_id: e.target.value }))}
              >
                <option value="">{ar ? 'اختر العميل' : 'Select customer'}</option>
                {customers.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </FormField>

            <FormField label={ar ? 'الغرض' : 'Purpose'} required>
              <select
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={form.purpose}
                onChange={e => setForm(f => ({ ...f, purpose: e.target.value as Purpose }))}
              >
                {(['sales', 'collection', 'delivery', 'prospecting', 'service', 'other'] as Purpose[]).map(p => (
                  <option key={p} value={p}>{purposeLabel(p)}</option>
                ))}
              </select>
            </FormField>

            <FormField label={ar ? 'النتيجة' : 'Outcome'}>
              <select
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={form.outcome}
                onChange={e => setForm(f => ({ ...f, outcome: e.target.value as Outcome | '' }))}
              >
                <option value="">{ar ? 'اختر النتيجة' : 'Select outcome'}</option>
                <option value="order_placed">{ar ? 'تم الطلب' : 'Order placed'}</option>
                <option value="payment_collected">{ar ? 'تم التحصيل' : 'Payment collected'}</option>
                <option value="follow_up">{ar ? 'متابعة لاحقة' : 'Follow up'}</option>
                <option value="not_interested">{ar ? 'غير مهتم' : 'Not interested'}</option>
                <option value="not_available">{ar ? 'غير متاح' : 'Not available'}</option>
                <option value="other">{ar ? 'أخرى' : 'Other'}</option>
              </select>
            </FormField>

            <FormField label={ar ? 'الموقع (عنوان)' : 'Location (address)'}>
              <input
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={form.address_snapshot}
                onChange={e => setForm(f => ({ ...f, address_snapshot: e.target.value }))}
                placeholder={ar ? 'العنوان أو الموقع' : 'Address or location'}
              />
            </FormField>

            <div className="grid grid-cols-2 gap-3">
              <FormField label={ar ? 'خط العرض' : 'Latitude'}>
                <input type="number" step="0.000001"
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  value={form.lat} onChange={e => setForm(f => ({ ...f, lat: e.target.value }))} placeholder="24.000000" />
              </FormField>
              <FormField label={ar ? 'خط الطول' : 'Longitude'}>
                <input type="number" step="0.000001"
                  className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                  value={form.lng} onChange={e => setForm(f => ({ ...f, lng: e.target.value }))} placeholder="51.000000" />
              </FormField>
            </div>

            <FormField label={ar ? 'الزيارة القادمة' : 'Next Visit Date'}>
              <input type="date"
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
                value={form.next_visit_date} onChange={e => setForm(f => ({ ...f, next_visit_date: e.target.value }))} />
            </FormField>

            <FormField label={ar ? 'ملاحظات' : 'Notes'}>
              <textarea rows={3}
                className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary resize-none"
                value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
            </FormField>

            <button onClick={handleCreate} disabled={saving || !form.customer_id}
              className="w-full bg-erp-primary hover:bg-erp-primary-hover text-white py-2.5 rounded-lg font-medium transition-colors disabled:opacity-50">
              {saving ? (ar ? 'جارٍ الحفظ...' : 'Saving...') : (ar ? 'تسجيل الزيارة' : 'Log Visit')}
            </button>
          </div>
        ) : detailVisit && (
          <div className="p-6 space-y-5">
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

            {(detailVisit.lat && detailVisit.lng) && (
              <div className="flex items-center gap-2 text-sm text-erp-muted">
                <MapPin size={14} />
                <span>{detailVisit.lat}, {detailVisit.lng}</span>
              </div>
            )}

            {detailVisit.address_snapshot && (
              <div className="text-sm text-erp-muted">{detailVisit.address_snapshot}</div>
            )}

            {detailVisit.notes && (
              <div>
                <p className="text-xs text-erp-muted mb-1">{ar ? 'ملاحظات' : 'Notes'}</p>
                <p className="text-sm text-erp-text bg-erp-workspace rounded p-3">{detailVisit.notes}</p>
              </div>
            )}

            {detailVisit.photo_count > 0 && (
              <div className="flex items-center gap-2 text-sm text-erp-muted">
                <Camera size={14} />
                <span>{detailVisit.photo_count} {ar ? 'صورة' : 'photos'}</span>
              </div>
            )}
          </div>
        )}
      </Drawer>
    </Shell>
  );
}
