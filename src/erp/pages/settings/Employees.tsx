import { useEffect, useState } from 'react';
import { Mail, PauseCircle, PlayCircle, UserCog } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { ROLE_OPTIONS, roleLabel, isFullAccess } from '../../lib/roleAccess';
import { t } from '../../i18n';

interface Employee {
  id: string;
  employee_number: string;
  full_name: string;
  full_name_ar: string | null;
  email: string;
  job_title: string | null;
  status: string;
  hire_date: string | null;
  roles?: string[];
}

export function EmployeeList() {
  const { lang, isAr } = useLang();
  const ar = lang === 'ar';
  const { employee: currentEmployee } = useAuth();
  const ownRoles = currentEmployee?.roles ?? [];
  const canManage = isFullAccess(ownRoles);
  const roleOptions = ROLE_OPTIONS.filter(r => r.value !== 'admin' || ownRoles.includes('owner'));
  const [editing, setEditing] = useState<Employee|null>(null);
  const [editRoles, setEditRoles] = useState<string[]>([]);

  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Suspend / reactivate confirmation
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingAction, setPendingAction] = useState<{ id: string; newStatus: 'suspended' | 'active'; name: string } | null>(null);

  const [inviteForm, setInviteForm] = useState({
    full_name: '',
    full_name_ar: '',
    email: '',
    job_title: '',
    roles: ['sales_rep'] as string[],
  });

  const load = () => {
    setLoading(true);
    supabase
      .from('employees')
      .select('id, employee_number, full_name, full_name_ar, email, job_title, status, hire_date, employee_roles!employee_roles_employee_id_fkey(roles(name))')
      .order('full_name')
      .then(({ data, error }) => {
        if (error) setMsg(error.message);
        if (data) {
          setEmployees(data.map((e: any) => ({
            ...e,
            roles: (e.employee_roles ?? []).map((r: any) => r.roles?.name).filter(Boolean),
          })));
        }
        setLoading(false);
      });
  };
  useEffect(load, []);

  const handleInvite = async () => {
    setMsg('');
    if (!inviteForm.full_name.trim() || !inviteForm.email.trim() || !inviteForm.roles.length) {
      setMsg(ar ? 'الاسم والبريد الإلكتروني ودور واحد على الأقل مطلوبون' : 'Name, email and at least one role are required');
      return;
    }
    setSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke('invite-employee', {
        body: {
          full_name: inviteForm.full_name.trim(),
          full_name_ar: inviteForm.full_name_ar.trim() || null,
          email: inviteForm.email.trim().toLowerCase(),
          job_title: inviteForm.job_title.trim() || null,
          roles: inviteForm.roles,
        },
      });

      if (error) {
        // Try to extract the error message from the edge function response body
        let errMsg = error.message;
        try {
          const ctx = (error as any).context;
          if (ctx) {
            const body = await ctx.json();
            if (body?.error) errMsg = body.error;
          }
        } catch {}
        throw new Error(errMsg);
      }
      if (data?.error) throw new Error(data.error);

      setInviteOpen(false);
      setInviteForm({ full_name: '', full_name_ar: '', email: '', job_title: '', roles: ['sales_rep'] });
      setSuccessMsg(t('auth.inviteSent', lang));
      setTimeout(() => setSuccessMsg(''), 6000);
      load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const confirmStatusChange = (emp: Employee, newStatus: 'suspended' | 'active') => {
    setPendingAction({ id: emp.id, newStatus, name: isAr ? (emp.full_name_ar || emp.full_name) : emp.full_name });
    setConfirmOpen(true);
  };

  const executeStatusChange = async () => {
    if (!pendingAction) return;
    setConfirmOpen(false);
    setSaving(true);
    try {
      const { error } = await supabase
        .from('employees')
        .update({ status: pendingAction.newStatus })
        .eq('id', pendingAction.id);
      if (error) throw error;
      load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
      setPendingAction(null);
    }
  };

  const saveRoles = async () => {
    if (!editing || !editRoles.length) return;
    setSaving(true); setMsg('');
    try {
      const { error } = await supabase.rpc('erp_set_employee_roles',{p_employee_id:editing.id,p_roles:editRoles});
      if (error) throw error;
      setEditing(null); setSuccessMsg(ar?'تم حفظ الأدوار':'Roles saved'); load();
    } catch (e) { setMsg(e instanceof Error ? e.message : String((e as {message?:string})?.message ?? e)); }
    finally { setSaving(false); }
  };
  const rolePicker = (values: string[], onChange: (v:string[])=>void) => (
    <fieldset className="space-y-2 border border-erp-border rounded-lg p-3">
      <legend className="font-medium text-sm px-1">{ar?'الأدوار والصلاحيات (يمكن اختيار أكثر من دور)':'Roles (select one or more)'}</legend>
      {roleOptions.map(role=><label key={role.value} className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={values.includes(role.value)} onChange={e=>onChange(e.target.checked?[...values,role.value]:values.filter(v=>v!==role.value))}/>
        {ar?role.ar:role.en}
      </label>)}
    </fieldset>
  );

  const columns: Column<Employee>[] = [
    { key: 'employee_number', header: ar ? 'كود الموظف' : 'Employee code', sortable: true, className: 'w-24' },
    {
      key: 'full_name',
      header: t('employees.name', lang),
      sortable: true,
      render: e => isAr ? (e.full_name_ar || e.full_name) : e.full_name,
    },
    { key: 'email', header: t('auth.email', lang) },
    {
      key: 'job_title',
      header: lang === 'ar' ? 'المسمى الوظيفي' : 'Job Title',
      render: e => e.job_title ?? '—',
    },
    {
      key: 'roles',
      header: t('employees.role', lang),
      render: e => e.roles?.length ? (
        <div className="flex flex-wrap gap-1">
          {e.roles.map((r: string) => (
            <span key={r} className="text-xs bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded">{roleLabel(r,ar)}</span>
          ))}
        </div>
      ) : '—',
    },
    {
      key: 'status',
      header: t('employees.status', lang),
      align: 'center',
      render: e => <StatusPill status={e.status} label={t(`employees.${e.status}`, lang)} />,
    },
    {
      key: 'actions',
      header: '',
      render: (e) => {
        const isSelf = e.id === currentEmployee?.id;
        const isOwner = e.roles?.includes('owner');
        // Don't allow self-suspension or owner lockout
        if (!canManage || isSelf || isOwner || (e.roles?.includes('admin') && !ownRoles.includes('owner'))) return null;

        return <div className="flex flex-wrap gap-3 items-center"><button disabled={saving} onClick={()=>{setMsg('');setEditing(e);setEditRoles(e.roles??[])}} className="flex items-center gap-1 text-xs text-erp-primary"><UserCog size={14}/>{ar?'تعديل الأدوار':'Edit roles'}</button>{e.status === 'active' ? (
          <button
            onClick={() => confirmStatusChange(e, 'suspended')}
            disabled={saving}
            className="flex items-center gap-1 text-xs text-orange-600 hover:text-orange-800 disabled:opacity-40"
            title={t('employees.suspend', lang)}
          >
            <PauseCircle size={14} />
            {t('employees.suspend', lang)}
          </button>
        ) : e.status === 'suspended' ? (
          <button
            onClick={() => confirmStatusChange(e, 'active')}
            disabled={saving}
            className="flex items-center gap-1 text-xs text-green-600 hover:text-green-800 disabled:opacity-40"
            title={t('employees.reactivate', lang)}
          >
            <PlayCircle size={14} />
            {t('employees.reactivate', lang)}
          </button>
        ) : null}</div>;
      },
    },
  ];

  const confirmMsg = pendingAction
    ? (pendingAction.newStatus === 'suspended'
      ? (ar
        ? `هل أنت متأكد من إيقاف حساب "${pendingAction.name}"؟ لن يتمكن من تسجيل الدخول.`
        : `Suspend "${pendingAction.name}"? They will no longer be able to log in.`)
      : (ar
        ? `هل تريد إعادة تفعيل حساب "${pendingAction.name}"؟`
        : `Reactivate "${pendingAction.name}"? They will regain access immediately.`))
    : '';

  return (
    <Shell title={t('settings.employees', lang)}>
      <div className="space-y-4">
        {successMsg && (
          <div className="p-3 bg-green-50 dark:bg-green-900/20 text-green-700 dark:text-green-400 rounded-lg text-sm">
            {successMsg}
          </div>
        )}
        {msg && (
          <div className="p-3 bg-red-50 dark:bg-red-900/20 text-red-700 dark:text-red-400 rounded-lg text-sm">
            {msg}
          </div>
        )}

        <div className="flex justify-end">
          <button
            onClick={() => { setMsg(''); setSuccessMsg(''); setInviteOpen(true); }}
            className="inline-flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
            <Mail size={16} />
            {t('employees.invite', lang)}
          </button>
        </div>

        <DataTable
          data={employees as any[]}
          columns={columns as any}
          keyField="id"
          loading={loading}
          emptyMessage={t('common.noData', lang)}
          stickyHeader
          defaultPageSize={25}
          lang={lang}
        />
      </div>

      <Drawer open={!!editing} onClose={()=>{if(!saving)setEditing(null)}} title={ar?'تعديل أدوار الموظف':'Edit employee roles'}>
        <div className="space-y-4"><p className="font-medium">{editing?.full_name}</p>{rolePicker(editRoles,setEditRoles)}{msg&&<p className="text-red-700 text-sm">{msg}</p>}<button disabled={saving||!editRoles.length} onClick={saveRoles} className="w-full bg-erp-primary text-white rounded-lg py-2 disabled:opacity-50">{ar?'حفظ الأدوار':'Save roles'}</button></div>
      </Drawer>
      {/* Invite drawer */}
      <Drawer
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={t('employees.invite', lang)}
      >
        <div className="flex flex-col gap-4">
          <FormField label={ar ? 'الاسم الكامل (إنجليزي)' : 'Full Name (English)'}
              type="text"
              value={inviteForm.full_name}
              onChange={e => setInviteForm(f => ({ ...f, full_name: e.target.value }))}
              placeholder={ar ? 'الاسم بالإنجليزية' : 'Full name in English'}
            />

          <FormField label={ar ? 'الاسم الكامل (عربي)' : 'Full Name (Arabic)'}
              type="text"
              dir="rtl"
              value={inviteForm.full_name_ar}
              onChange={e => setInviteForm(f => ({ ...f, full_name_ar: e.target.value }))}
              placeholder="الاسم بالعربية (اختياري)"
            />

          <FormField label={ar ? 'البريد الإلكتروني' : 'Email'}
              type="email"
              value={inviteForm.email}
              onChange={e => setInviteForm(f => ({ ...f, email: e.target.value }))}
              placeholder="employee@company.com"
            />

          <FormField label={ar ? 'المسمى الوظيفي' : 'Job Title'}
              type="text"
              value={inviteForm.job_title}
              onChange={e => setInviteForm(f => ({ ...f, job_title: e.target.value }))}
              placeholder={ar ? 'اختياري' : 'Optional'}
            />

          {rolePicker(inviteForm.roles, roles=>setInviteForm(f=>({...f,roles})))}

          {msg && <p className="text-sm text-red-600 dark:text-red-400">{msg}</p>}

          <p className="text-xs text-gray-500 dark:text-gray-400 bg-gray-50 dark:bg-gray-800 rounded-lg px-3 py-2">
            {ar
              ? 'سيتلقى الموظف بريداً إلكترونياً يحتوي على رابط لتعيين كلمة المرور وتفعيل الحساب.'
              : 'The employee will receive an email with a link to set their password and activate their account.'}
          </p>

          <button
            onClick={handleInvite}
            disabled={saving}
            className="w-full py-2 bg-erp-primary text-white rounded text-sm font-medium hover:bg-erp-primary-hover disabled:opacity-50"
          >
            {saving ? (ar ? 'جارٍ الإرسال…' : 'Sending…') : t('employees.invite', lang)}
          </button>
        </div>
      </Drawer>

      {/* Suspend / reactivate confirmation */}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => { setConfirmOpen(false); setPendingAction(null); }}
        onConfirm={executeStatusChange}
        title={pendingAction?.newStatus === 'suspended'
          ? t('employees.suspend', lang)
          : t('employees.reactivate', lang)}
        message={confirmMsg}
        confirmClass={pendingAction?.newStatus === 'suspended'
          ? 'bg-orange-600 hover:bg-orange-700'
          : 'bg-green-600 hover:bg-green-700'}
        loading={saving}
      />
    </Shell>
  );
}
