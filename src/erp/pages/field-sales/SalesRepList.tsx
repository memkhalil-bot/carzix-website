import { useEffect, useState } from 'react';
import { Eye, UserCheck, MapPin, Mail, PauseCircle, PlayCircle, Trash2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import { supabase } from '../../lib/supabase';

interface SalesRep {
  id: string;
  employee_number: string;
  full_name: string;
  full_name_ar: string | null;
  email: string | null;
  phone: string | null;
  status: string;
  job_title: string | null;
  hire_date: string | null;
  territory_names: string;
  today_visits: number;
}

interface Territory {
  id: string;
  name: string;
  name_ar: string | null;
  code: string;
}

export function SalesRepList() {
  const { lang } = useLang();
  const ar = lang === 'ar';
  const { employee } = useAuth();
  const canManage = employee?.roles.some(r => r === 'owner' || r === 'admin') ?? false;
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invite, setInvite] = useState({ full_name: '', full_name_ar: '', email: '' });
  const [showRemoved, setShowRemoved] = useState(false);
  const [failure, setFailure] = useState('');
  const [pending, setPending] = useState<{ rep: SalesRep; action: 'resend' | 'reactivate' | 'suspend' | 'remove' } | null>(null);
  const [rows, setRows]           = useState<SalesRep[]>([]);
  const [territories, setTerritories] = useState<Territory[]>([]);
  const [loading, setLoading]     = useState(true);
  const [search, setSearch]       = useState('');
  const [msg, setMsg]             = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [detailRep, setDetailRep] = useState<SalesRep | null>(null);
  const [saving, setSaving]       = useState(false);
  const [selectedTerritories, setSelectedTerritories] = useState<string[]>([]);

  const load = () => {
    setLoading(true);
    const today = new Date().toISOString().slice(0, 10);

    Promise.all([
      supabase
        .from('employees')
        .select(`
          id, employee_number, full_name, full_name_ar, email, phone,
          status, job_title, hire_date,
          rep_territories(territory_id, territories(name, name_ar, code)),
          employee_roles!employee_roles_employee_id_fkey!inner(roles!inner(name))
        `)
        .eq('employee_roles.roles.name', 'sales_rep')
        .order('full_name'),
      supabase
        .from('customer_visits')
        .select('employee_id')
        .eq('visit_date', today),
      supabase.from('territories').select('id, name, name_ar, code').eq('is_active', true).order('name'),
    ])
      .then(([empRes, visitRes, terrRes]) => {
        const failure = empRes.error ?? visitRes.error ?? terrRes.error;
        if (failure) { setFailure(failure.message); setRows([]); return; }
        const visitCount: Record<string, number> = {};
        for (const v of (visitRes.data ?? [])) {
          visitCount[v.employee_id] = (visitCount[v.employee_id] ?? 0) + 1;
        }

        const repRows: SalesRep[] = (empRes.data ?? []).map((e: any) => {
          const terrNames = (e.rep_territories ?? [])
            .map((rt: any) => ar ? (rt.territories?.name_ar || rt.territories?.name) : rt.territories?.name)
            .filter(Boolean)
            .join(', ');
          return {
            id: e.id,
            employee_number: e.employee_number,
            full_name: e.full_name,
            full_name_ar: e.full_name_ar,
            email: e.email,
            phone: e.phone,
            status: e.status,
            job_title: e.job_title,
            hire_date: e.hire_date,
            territory_names: terrNames || (ar ? 'غير محدد' : 'Unassigned'),
            today_visits: visitCount[e.id] ?? 0,
          };
        });

        setRows(repRows);
        setTerritories(terrRes.data ?? []);
      })
      .catch(e => setFailure(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [ar]);

  const filtered = rows.filter(r => {
    if (!showRemoved && r.status === 'terminated') return false;
    const name = ar ? (r.full_name_ar || r.full_name) : r.full_name;
    return name.toLowerCase().includes(search.toLowerCase()) ||
           (r.email ?? '').toLowerCase().includes(search.toLowerCase()) ||
           (r.employee_number ?? '').toLowerCase().includes(search.toLowerCase());
  });

  const assignTerritory = async () => {
    if (!detailRep || !selectedTerritories.length) return;
    setSaving(true);
    try {
      const inserts = selectedTerritories.map(tid => ({ employee_id: detailRep.id, territory_id: tid }));
      const { error } = await supabase.from('rep_territories').upsert(inserts, { onConflict: 'employee_id,territory_id' });
      if (error) throw error;
      setMsg(ar ? 'تم تعيين المنطقة' : 'Territory assigned');
      setDrawerOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const invokeAccount = async (body: Record<string, unknown>) => {
    const { data, error } = await supabase.functions.invoke('invite-employee', { body });
    if (error) {
      let message = error.message;
      try {
        const response = (error as { context?: Response }).context;
        const result = await response?.json();
        if (result?.error) message = result.error;
      } catch { /* retain network error */ }
      throw new Error(message);
    }
    if (!data?.success) throw new Error(data?.error || (ar ? 'لم تكتمل العملية' : 'Operation failed'));
    return data;
  };

  const sendInvite = async () => {
    setFailure(''); setMsg('');
    if (!invite.full_name.trim() || !invite.email.trim()) {
      setFailure(ar ? 'الاسم والبريد الإلكتروني مطلوبان' : 'Name and email are required'); return;
    }
    setSaving(true);
    try {
      await invokeAccount({ ...invite, role: 'sales_rep', job_title: 'Sales Representative' });
      setInviteOpen(false); setInvite({ full_name: '', full_name_ar: '', email: '' });
      setMsg(ar ? 'تم إرسال الدعوة' : 'Invitation sent'); load();
    } catch (e) { setFailure(e instanceof Error ? e.message : String(e)); }
    finally { setSaving(false); }
  };

  const actionLabel = (action: 'resend' | 'reactivate' | 'suspend' | 'remove') => ({
    resend: ar ? 'إعادة إرسال رابط التفعيل' : 'Resend access link',
    reactivate: ar ? 'إعادة تفعيل الحساب' : 'Reactivate account',
    suspend: ar ? 'إيقاف الحساب' : 'Suspend account',
    remove: ar ? 'حذف من قائمة المناديب' : 'Remove representative',
  }[action]);

  const performAction = async () => {
    if (!pending) return;
    setSaving(true); setFailure(''); setMsg('');
    try {
      const result = await invokeAccount({ action: pending.action, employee_id: pending.rep.id });
      setMsg(pending.action === 'reactivate' && result.status === 'invited'
        ? (ar ? 'أعيد فتح الدعوة؛ أرسل رابط التفعيل الآن' : 'Invitation reopened; resend the access link now')
        : (ar ? 'تمت العملية بنجاح' : 'Operation completed'));
      setPending(null); load();
    } catch (e) { setFailure(e instanceof Error ? e.message : String(e)); setPending(null); load(); }
    finally { setSaving(false); }
  };

  const columns: Column<SalesRep>[] = [
    { key: 'employee_number', header: ar ? 'كود الموظف' : 'Employee code', sortable: true, render: r => <span dir="ltr" className="text-xs font-mono break-all">{r.employee_number || '—'}</span> },
    { key: 'email', header: ar ? 'البريد الإلكتروني' : 'Email' },
    {
      key: 'full_name',
      header: ar ? 'المندوب' : 'Representative',
      render: r => (
        <div>
          <div className="font-medium text-erp-text">{ar ? (r.full_name_ar || r.full_name) : r.full_name}</div>
          <div className="text-xs text-erp-muted">{r.job_title || (ar ? 'مندوب مبيعات' : 'Sales Rep')}</div>
        </div>
      ),
    },
    { key: 'territory_names', header: ar ? 'المناطق' : 'Territories', render: r => <span className="text-sm text-erp-muted">{r.territory_names}</span> },
    {
      key: 'today_visits',
      header: ar ? 'زيارات اليوم' : 'Today',
      align: 'end',
      render: r => <span className="tabular-nums font-medium">{r.today_visits}</span>,
    },
    {
      key: 'status',
      header: ar ? 'الحالة' : 'Status',
      render: r => <StatusPill status={r.status} label={ar ? ({active:'نشط',invited:'بانتظار التفعيل',suspended:'موقوف',terminated:'محذوف'} as Record<string,string>)[r.status] ?? r.status : r.status} />,
    },
    {
      key: 'id',
      header: '',
      render: r => (
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {r.status !== 'terminated' && <button title={ar ? 'عرض وتعيين المناطق' : 'View and assign territories'} onClick={() => { setDetailRep(r); setSelectedTerritories([]); setDrawerOpen(true); }} className="inline-flex gap-1 items-center text-erp-primary"><Eye size={15} />{ar ? 'عرض' : 'View'}</button>}
          {canManage && r.id !== employee?.id && <>
            {['invited','active'].includes(r.status) && <button disabled={saving} onClick={() => setPending({rep:r,action:'resend'})} className="inline-flex gap-1 items-center text-erp-primary disabled:opacity-50"><Mail size={15} />{actionLabel('resend')}</button>}
            {['invited','suspended','terminated'].includes(r.status) && <button disabled={saving} onClick={() => setPending({rep:r,action:'reactivate'})} className="inline-flex gap-1 items-center text-green-700 disabled:opacity-50"><PlayCircle size={15} />{actionLabel('reactivate')}</button>}
            {r.status === 'active' && <button disabled={saving} onClick={() => setPending({rep:r,action:'suspend'})} className="inline-flex gap-1 items-center text-orange-700 disabled:opacity-50"><PauseCircle size={15} />{actionLabel('suspend')}</button>}
            {r.status !== 'terminated' && <button disabled={saving} onClick={() => setPending({rep:r,action:'remove'})} className="inline-flex gap-1 items-center text-red-700 disabled:opacity-50"><Trash2 size={15} />{ar ? 'حذف' : 'Remove'}</button>}
          </>}
        </div>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'مندوبو المبيعات' : 'Sales Representatives'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h1 className="text-2xl font-bold text-erp-text">{ar ? 'مندوبو المبيعات' : 'Sales Representatives'}</h1>
          {canManage && <button onClick={() => {setFailure('');setInviteOpen(true);}} className="inline-flex gap-2 items-center bg-erp-primary text-white rounded-lg px-4 py-2 text-sm"><Mail size={16}/>{ar ? 'دعوة مندوب جديد' : 'Invite representative'}</button>}
        </div>

        {failure && <div role="alert" className="bg-red-50 border border-red-200 text-red-800 rounded-lg px-4 py-3 text-sm">{failure}</div>}
        {msg && (
          <div className="bg-green-50 border border-green-200 text-green-700 rounded-lg px-4 py-3 text-sm">{msg}</div>
        )}

        <div className="bg-white rounded-xl border border-erp-border">
          <div className="p-4 border-b border-erp-border">
            <SearchBar value={search} onChange={setSearch} placeholder={ar ? 'بحث بالاسم أو البريد أو الكود...' : 'Search name, email or code...'} />
            {canManage && <label className="flex items-center gap-2 mt-3 text-sm"><input type="checkbox" checked={showRemoved} onChange={e => setShowRemoved(e.target.checked)} />{ar ? 'عرض المناديب المحذوفين' : 'Show removed representatives'}</label>}
          </div>

          {!loading && filtered.length === 0 ? (
            <EmptyState icon={UserCheck} title={ar ? 'لا يوجد مندوبون' : 'No representatives'} description={ar ? 'استخدم زر دعوة مندوب جديد لإضافة مندوب' : 'Use Invite representative to add a representative'} />
          ) : (
            <DataTable keyField="id" columns={columns} data={filtered} loading={loading} emptyMessage={ar ? 'لا يوجد مندوبون' : 'No representatives'} stickyHeader lang={lang} defaultPageSize={25} />
          )}
        </div>
      </div>

      <Drawer open={inviteOpen} onClose={() => {if(!saving)setInviteOpen(false);}} title={ar ? 'دعوة مندوب جديد' : 'Invite representative'}>
        <div className="space-y-4">
          <FormField label={ar?'الاسم الكامل':'Full name'} value={invite.full_name} onChange={e=>setInvite(f=>({...f,full_name:e.target.value}))}/>
          <FormField label={ar?'الاسم بالعربية (اختياري)':'Arabic name (optional)'} value={invite.full_name_ar} onChange={e=>setInvite(f=>({...f,full_name_ar:e.target.value}))}/>
          <FormField label={ar?'البريد الإلكتروني':'Email'} type="email" value={invite.email} onChange={e=>setInvite(f=>({...f,email:e.target.value}))}/>
          <p className="text-sm text-erp-muted">{ar?'يتم إنشاء كود الموظف تلقائيًا وإرسال رابط تعيين كلمة المرور.':'An employee code is generated automatically and a password setup link is emailed.'}</p>
          {failure && <p role="alert" className="text-sm text-red-700">{failure}</p>}
          <button disabled={saving} onClick={sendInvite} className="w-full py-2 bg-erp-primary text-white rounded-lg disabled:opacity-50">{saving?(ar?'جارٍ الإرسال…':'Sending…'):(ar?'إرسال الدعوة':'Send invitation')}</button>
        </div>
      </Drawer>
      <ConfirmDialog open={!!pending} onClose={()=>{if(!saving)setPending(null);}} onConfirm={performAction} loading={saving} title={pending?actionLabel(pending.action):''} message={pending ? (pending.action==='remove' ? (ar?'سيُوقف الحساب ويُخفى من القائمة، مع حفظ الفواتير والزيارات والعمولات. يجب تصفية العهدة أولًا.':'Disable account and hide from the list; invoices, visits and commissions are preserved. Outstanding custody must be returned first.') : (ar?'تأكيد العملية للمندوب: ':'Confirm action for: ')+pending.rep.full_name) : ''} confirmClass={pending?.action==='remove'?'bg-red-700 hover:bg-red-800':undefined} />
      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={ar ? 'تعيين منطقة' : 'Assign Territory'}
      >
        {detailRep && (
          <div className="p-6 space-y-6">
            <div className="bg-erp-workspace rounded-lg p-4 space-y-2">
              <p className="font-semibold text-erp-text">{ar ? (detailRep.full_name_ar || detailRep.full_name) : detailRep.full_name}</p>
              <p className="text-sm text-erp-muted" dir="ltr">{detailRep.employee_number}</p>
              <p className="text-sm text-erp-muted">{detailRep.email}</p>
              <p className="text-sm text-erp-muted">{detailRep.phone}</p>
              <div className="flex items-center gap-2 pt-1">
                <MapPin size={14} className="text-erp-muted" />
                <span className="text-sm text-erp-muted">{detailRep.territory_names}</span>
              </div>
            </div>

            <FormField as="custom" label={ar ? 'إضافة مناطق' : 'Add Territories'}>
            <div className="space-y-2 max-h-60 overflow-y-auto border border-erp-border rounded-lg p-3">
                {territories.map(t => (
                  <label key={t.id} className="flex items-center gap-3 cursor-pointer hover:bg-erp-workspace rounded px-2 py-1.5">
                    <input
                      type="checkbox"
                      className="rounded text-erp-primary"
                      checked={selectedTerritories.includes(t.id)}
                      onChange={e => {
                        setSelectedTerritories(prev => e.target.checked
                          ? [...prev, t.id]
                          : prev.filter(id => id !== t.id));
                      }}
                    />
                    <span className="text-sm text-erp-text">
                      {ar ? (t.name_ar || t.name) : t.name}
                      <span className="text-erp-muted ms-2 text-xs">{t.code}</span>
                    </span>
                  </label>
                ))}
                {territories.length === 0 && (
                  <p className="text-sm text-erp-muted text-center py-4">
                    {ar ? 'لا توجد مناطق. أنشئ مناطق أولاً.' : 'No territories. Create territories first.'}
                  </p>
                )}
              </div>
            </FormField>

            <button
              onClick={assignTerritory}
              disabled={saving || selectedTerritories.length === 0}
              className="w-full bg-erp-primary hover:bg-erp-primary-hover text-white py-2 rounded-lg font-medium transition-colors disabled:opacity-50"
            >
              {saving
                ? (ar ? 'جارٍ الحفظ...' : 'Saving...')
                : (ar ? 'تعيين المناطق' : 'Assign Territories')}
            </button>
          </div>
        )}
      </Drawer>
    </Shell>
  );
}
