import { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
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
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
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
  }, []);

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
          <button className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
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
    </Shell>
  );
}
