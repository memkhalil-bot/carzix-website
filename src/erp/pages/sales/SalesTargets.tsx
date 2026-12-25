import { useEffect, useState } from 'react';
import { Target, RefreshCw, CheckCircle, Plus } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import {
  fetchTargets, createTarget, refreshTargetAchievement,
  fetchCommissions, calculateCommission, approveCommission,
  type SalesTarget, type Commission,
} from '../../api/commissions';
import { supabase } from '../../lib/supabase';
import { fmtQAR, fmtDate, todayISO } from '../../lib/format';

type Tab = 'targets' | 'commissions';

export function SalesTargets() {
  const { lang, isAr } = useLang();
  const [tab, setTab] = useState<Tab>('targets');
  const [reps,setReps]=useState<{id:string;full_name:string;full_name_ar:string|null}[]>([]);
  const [targets, setTargets] = useState<SalesTarget[]>([]);
  const [commissions, setCommissions] = useState<Commission[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [form, setForm] = useState({
    employee_id: '', period: 'monthly' as string,
    period_start: todayISO().slice(0, 7) + '-01',
    period_end: todayISO().slice(0, 7) + '-' + new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate(),
    target_qar: '', notes: '',
  });

  const withTimeout = <T,>(p: Promise<T>, ms = 15000): Promise<T> =>
    Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error('Request timed out')), ms))]);

  const load = () => {
    setLoading(true);
    setMsg('');
    Promise.all([withTimeout(fetchTargets()), withTimeout(fetchCommissions())])
      .then(([tgt, com]) => { setTargets(tgt); setCommissions(com); })
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);
  useEffect(()=>{let active=true;supabase.from('employees').select('id,full_name,full_name_ar,employee_roles!employee_roles_employee_id_fkey!inner(roles!inner(name))').eq('employee_roles.roles.name','sales_rep').eq('status','active').order('full_name').then(({data,error})=>{if(active){if(error)setMsg(isAr?'تعذر تحميل المناديب.':'Unable to load representatives.');else setReps(data??[]);}});return()=>{active=false;};},[isAr]);

  const empName = (row: { employees?: { full_name: string; full_name_ar: string | null } }) =>
    isAr ? (row.employees?.full_name_ar || row.employees?.full_name || '—') : (row.employees?.full_name || '—');

  const pct = (t: SalesTarget) =>
    t.target_qar > 0 ? Math.min(100, Math.round(t.achieved_qar / t.target_qar * 100)) : 0;

  const targetCols: Column<SalesTarget>[] = [
    {
      key: 'employee', header: lang === 'ar' ? 'الموظف' : 'Employee',
      render: r => <span className="font-medium">{empName(r)}</span>,
    },
    {
      key: 'period', header: lang === 'ar' ? 'الفترة' : 'Period',
      render: r => <span className="text-xs">{fmtDate(r.period_start)} – {fmtDate(r.period_end)}</span>,
    },
    { key: 'period_type', header: lang === 'ar' ? 'نوع' : 'Type', render: r => <StatusPill status={r.period} /> },
    {
      key: 'target_qar', header: lang === 'ar' ? 'الهدف' : 'Target',
      render: r => <span className="font-mono">{fmtQAR(r.target_qar)}</span>,
    },
    {
      key: 'achieved_qar', header: lang === 'ar' ? 'المحقق' : 'Achieved',
      render: r => <span className="font-mono">{fmtQAR(r.achieved_qar)}</span>,
    },
    {key:'remaining',header:isAr?'المتبقي':'Remaining',render:r=>fmtQAR(Math.max(0,Number(r.target_qar)-Number(r.achieved_qar)))},
    {
      key: 'progress', header: lang === 'ar' ? 'الإنجاز' : 'Progress',
      render: r => {
        const p = pct(r);
        return (
          <div className="flex items-center gap-2">
            <div className="flex-1 h-2 bg-gray-100 dark:bg-gray-700 rounded-full overflow-hidden min-w-[60px]">
              <div
                className={`h-full rounded-full transition-all ${p >= 100 ? 'bg-green-500' : p >= 75 ? 'bg-blue-500' : p >= 50 ? 'bg-yellow-500' : 'bg-red-400'}`}
                style={{ width: `${p}%` }}
              />
            </div>
            <span className="text-xs font-mono w-9 text-right">{p}%</span>
          </div>
        );
      },
    },
    {
      key: 'actions', header: '',
      render: r => (
        <div className="flex gap-1">
          <button
            onClick={() => { refreshTargetAchievement(r.id).then(load).catch(e => setMsg(e.message)); }}
            className="p-1 text-gray-400 hover:text-erp-primary rounded"
            title={lang === 'ar' ? 'تحديث المحقق' : 'Refresh achieved'}
          >
            <RefreshCw size={14} />
          </button>
          <button
            onClick={() => {
              calculateCommission(r.id, 'revenue')
                .then(load)
                .catch(e => setMsg(e.message));
            }}
            className="p-1 text-gray-400 hover:text-green-600 rounded"
            title={lang === 'ar' ? 'احتساب العمولة' : 'Calculate commission'}
          >
            <CheckCircle size={14} />
          </button>
        </div>
      ),
    },
  ];

  const commCols: Column<Commission>[] = [
    {
      key: 'commission_number', header: lang === 'ar' ? 'رقم' : 'Number',
      render: r => <span className="font-mono text-sm">{r.commission_number}</span>,
    },
    {
      key: 'employee', header: lang === 'ar' ? 'الموظف' : 'Employee',
      render: r => <span>{empName(r)}</span>,
    },
    {
      key: 'period', header: lang === 'ar' ? 'الفترة' : 'Period',
      render: r => <span className="text-xs">{fmtDate(r.period_start)} – {fmtDate(r.period_end)}</span>,
    },
    {
      key: 'base_amount_qar', header: lang === 'ar' ? 'أساس الحساب' : 'Base',
      render: r => <span className="font-mono">{fmtQAR(r.base_amount_qar)}</span>,
    },
    {
      key: 'rate_pct', header: lang === 'ar' ? 'النسبة' : 'Rate',
      render: r => <span className="font-mono">{r.rate_pct}%</span>,
    },
    {
      key: 'commission_qar', header: lang === 'ar' ? 'العمولة' : 'Commission',
      render: r => <span className="font-mono font-semibold text-green-700 dark:text-green-400">{fmtQAR(r.commission_qar)}</span>,
    },
    { key: 'status', header: lang === 'ar' ? 'الحالة' : 'Status', render: r => <StatusPill status={r.status} /> },
    {
      key: 'actions', header: '',
      render: r => r.status === 'pending' ? (
        <button
          onClick={() => approveCommission(r.id).then(load).catch(e => setMsg(e.message))}
          className="text-xs text-green-700 dark:text-green-400 hover:underline"
        >
          {lang === 'ar' ? 'اعتماد' : 'Approve'}
        </button>
      ) : null,
    },
  ];

  const filteredTargets = targets.filter(r => {
    const q = search.toLowerCase();
    return !q || empName(r).toLowerCase().includes(q);
  });
  const filteredComms = commissions.filter(r => {
    const q = search.toLowerCase();
    return !q || empName(r).toLowerCase().includes(q) || r.commission_number.toLowerCase().includes(q);
  });

  const handleCreate = async () => {
    if (!reps.some(r=>r.id===form.employee_id)||!Number.isFinite(Number(form.target_qar))||Number(form.target_qar)<=0||!form.period_start||!form.period_end||form.period_end<form.period_start){setMsg(isAr?'اختر مندوبًا وهدفًا موجبًا وفترة صحيحة.':'Choose a rep, positive target and valid dates.');return;}
    setSaving(true);
    try {
      await createTarget({ ...form, target_qar: parseFloat(form.target_qar) });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  return (
    <Shell title={lang === 'ar' ? 'الأهداف والعمولات' : 'Targets & Commissions'}>
      <div className="space-y-4">
        {msg && (
          <div className="rounded-lg bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 px-4 py-3 text-sm text-red-700 dark:text-red-300">
            {msg}
            <button onClick={() => setMsg('')} className="ml-2 underline">{t('common.close', lang)}</button>
          </div>
        )}

        {/* Tabs */}
        <div className="flex gap-1 border-b border-gray-200 dark:border-gray-700">
          {(['targets', 'commissions'] as Tab[]).map(tb => (
            <button
              key={tb}
              onClick={() => setTab(tb)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                tab === tb
                  ? 'border-erp-primary text-erp-primary'
                  : 'border-transparent text-gray-500 hover:text-gray-700 dark:hover:text-gray-200'
              }`}
            >
              {tb === 'targets'
                ? (lang === 'ar' ? 'الأهداف' : 'Sales Targets')
                : (lang === 'ar' ? 'العمولات' : 'Commissions')}
            </button>
          ))}
        </div>

        <div className="flex items-center justify-between gap-3">
          <SearchBar value={search} onChange={setSearch} placeholder={t('common.search', lang)} />
          {tab === 'targets' && (
            <button
              onClick={() => setDrawerOpen(true)}
              className="flex items-center gap-2 px-4 py-2 bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg text-sm font-medium"
            >
              <Plus size={16} />
              {lang === 'ar' ? 'هدف جديد' : 'New Target'}
            </button>
          )}
        </div>

        {tab === 'targets' && (
          filteredTargets.length === 0 && !loading
            ? <EmptyState icon={Target} title={lang === 'ar' ? 'لا توجد أهداف' : 'No targets yet'} />
            : <DataTable columns={targetCols} data={filteredTargets} loading={loading} keyField="id" defaultPageSize={25} lang={lang} />
        )}

        {tab === 'commissions' && (
          filteredComms.length === 0 && !loading
            ? <EmptyState icon={Target} title={lang === 'ar' ? 'لا توجد عمولات' : 'No commissions yet'} />
            : <DataTable columns={commCols} data={filteredComms} loading={loading} keyField="id" defaultPageSize={25} lang={lang} />
        )}
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={lang === 'ar' ? 'هدف مبيعات جديد' : 'New Sales Target'}
        footer={
          <div className="flex gap-2 justify-end">
            <button onClick={() => setDrawerOpen(false)} className="px-4 py-2 text-sm border border-erp-border dark:border-gray-700 rounded-lg hover:bg-gray-50 dark:hover:bg-gray-800">
              {t('common.cancel', lang)}
            </button>
            <button
              onClick={handleCreate}
              disabled={saving}
              className="px-4 py-2 text-sm bg-erp-primary text-white rounded-lg hover:bg-erp-primary-hover disabled:opacity-50"
            >
              {saving ? t('common.loading', lang) : t('common.save', lang)}
            </button>
          </div>
        }
      >
        <div className="space-y-4">
          <FormField as="select" required label={isAr?'مندوب المبيعات':'Sales representative'} value={form.employee_id} onChange={e=>setForm(f=>({...f,employee_id:e.target.value}))}><option value="">—</option>{reps.map(r=><option key={r.id} value={r.id}>{isAr?r.full_name_ar||r.full_name:r.full_name}</option>)}</FormField>
          <FormField as="select" label={lang === 'ar' ? 'الفترة' : 'Period'}
            value={form.period} onChange={e => setForm(f => ({ ...f, period: e.target.value }))}>
            <option value="monthly">{lang === 'ar' ? 'شهري' : 'Monthly'}</option>
            <option value="quarterly">{lang === 'ar' ? 'ربع سنوي' : 'Quarterly'}</option>
            <option value="annual">{lang === 'ar' ? 'سنوي' : 'Annual'}</option>
          </FormField>
          <FormField as="input" type="date" label={lang === 'ar' ? 'بداية الفترة' : 'Period Start'}
            value={form.period_start} onChange={e => setForm(f => ({ ...f, period_start: e.target.value }))} />
          <FormField as="input" type="date" label={lang === 'ar' ? 'نهاية الفترة' : 'Period End'}
            value={form.period_end} onChange={e => setForm(f => ({ ...f, period_end: e.target.value }))} />
          <FormField as="input" type="number" label={lang === 'ar' ? 'الهدف (ر.ق)' : 'Target (QAR)'}
            value={form.target_qar} onChange={e => setForm(f => ({ ...f, target_qar: e.target.value }))} />
          <FormField as="textarea" label={t('common.notes', lang) || 'Notes'}
            value={form.notes} onChange={e => setForm(f => ({ ...f, notes: e.target.value }))} />
        </div>
      </Drawer>
    </Shell>
  );
}
