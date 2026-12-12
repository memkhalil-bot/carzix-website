import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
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
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteOpen, setInviteOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [inviteForm, setInviteForm] = useState({
    full_name: '',
    full_name_ar: '',
    email: '',
    job_title: '',
  });

  const load = () => {
    setLoading(true);
    supabase
      .from('employees')
      .select('id, employee_number, full_name, full_name_ar, email, job_title, status, hire_date, employee_roles(roles(name))')
      .order('full_name')
      .then(({ data }) => {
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
    if (!inviteForm.full_name.trim() || !inviteForm.email.trim()) {
      setMsg(ar ? 'الاسم والبريد الإلكتروني مطلوبان' : 'Full name and email are required');
      return;
    }
    setSaving(true);
    setMsg('');
    try {
      const { error } = await supabase.from('employees').insert({
        full_name: inviteForm.full_name.trim(),
        full_name_ar: inviteForm.full_name_ar.trim() || null,
        email: inviteForm.email.trim().toLowerCase(),
        job_title: inviteForm.job_title.trim() || null,
        status: 'invited',
        hire_date: new Date().toISOString().slice(0, 10),
      });
      if (error) throw error;
      setInviteOpen(false);
      setInviteForm({ full_name: '', full_name_ar: '', email: '', job_title: '' });
      load();
    } catch (e: unknown) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  const columns: Column<Employee>[] = [
    { key: 'employee_number', header: '#', sortable: true, className: 'w-24' },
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
            <span key={r} className="text-xs bg-gray-100 dark:bg-gray-700 px-2 py-0.5 rounded">{r}</span>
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
  ];

  return (
    <Shell title={t('settings.employees', lang)}>
      <div className="space-y-4">
        <div className="flex justify-end">
          <button
            onClick={() => { setMsg(''); setInviteOpen(true); }}
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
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
        />
      </div>

      <Drawer
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={t('employees.invite', lang)}
      >
        <div className="flex flex-col gap-4">
          <FormField label={ar ? 'الاسم الكامل (إنجليزي)' : 'Full Name'}>
            <input
              type="text"
              value={inviteForm.full_name}
              onChange={e => setInviteForm(f => ({ ...f, full_name: e.target.value }))}
              className="w-full border rounded px-3 py-2 text-sm"
              placeholder={ar ? 'الاسم الكامل بالإنجليزية' : 'Full name in English'}
            />
          </FormField>

          <FormField label={ar ? 'الاسم الكامل (عربي)' : 'Full Name (Arabic)'}>
            <input
              type="text"
              dir="rtl"
              value={inviteForm.full_name_ar}
              onChange={e => setInviteForm(f => ({ ...f, full_name_ar: e.target.value }))}
              className="w-full border rounded px-3 py-2 text-sm"
              placeholder="الاسم الكامل بالعربية (اختياري)"
            />
          </FormField>

          <FormField label={ar ? 'البريد الإلكتروني' : 'Email'}>
            <input
              type="email"
              value={inviteForm.email}
              onChange={e => setInviteForm(f => ({ ...f, email: e.target.value }))}
              className="w-full border rounded px-3 py-2 text-sm"
              placeholder="employee@company.com"
            />
          </FormField>

          <FormField label={ar ? 'المسمى الوظيفي' : 'Job Title'}>
            <input
              type="text"
              value={inviteForm.job_title}
              onChange={e => setInviteForm(f => ({ ...f, job_title: e.target.value }))}
              className="w-full border rounded px-3 py-2 text-sm"
              placeholder={ar ? 'اختياري' : 'Optional'}
            />
          </FormField>

          {msg && <p className="text-sm text-red-600">{msg}</p>}

          <button
            onClick={handleInvite}
            disabled={saving}
            className="w-full py-2 bg-blue-600 text-white rounded text-sm font-medium hover:bg-blue-700 disabled:opacity-50"
          >
            {saving ? (ar ? 'جارٍ الحفظ…' : 'Saving…') : t('employees.invite', lang)}
          </button>
        </div>
      </Drawer>
    </Shell>
  );
}
