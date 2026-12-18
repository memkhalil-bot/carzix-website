import { useEffect, useState } from 'react';
import { Eye, UserCheck, MapPin } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { EmptyState } from '../../components/ui/EmptyState';
import { useLang } from '../../contexts/LangContext';
import { supabase } from '../../lib/supabase';

interface SalesRep {
  id: string;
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
          id, full_name, full_name_ar, email, phone,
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
        if (failure) { setMsg(failure.message); setRows([]); return; }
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
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, [ar]);

  const filtered = rows.filter(r => {
    const name = ar ? (r.full_name_ar || r.full_name) : r.full_name;
    return name.toLowerCase().includes(search.toLowerCase()) ||
           (r.email ?? '').toLowerCase().includes(search.toLowerCase());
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

  const columns: Column<SalesRep>[] = [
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
      render: r => <StatusPill status={r.status} />,
    },
    {
      key: 'id',
      header: '',
      render: r => (
        <button
          onClick={() => { setDetailRep(r); setSelectedTerritories([]); setDrawerOpen(true); }}
          className="p-1.5 hover:text-erp-primary text-erp-muted transition-colors"
        >
          <Eye size={16} />
        </button>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'مندوبو المبيعات' : 'Sales Representatives'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <h1 className="text-2xl font-bold text-erp-text">{ar ? 'مندوبو المبيعات' : 'Sales Representatives'}</h1>
        </div>

        {msg && (
          <div className="bg-green-50 border border-green-200 text-green-700 rounded-lg px-4 py-3 text-sm">{msg}</div>
        )}

        <div className="bg-white rounded-xl border border-erp-border">
          <div className="p-4 border-b border-erp-border">
            <SearchBar value={search} onChange={setSearch} placeholder={ar ? 'بحث عن مندوب...' : 'Search representatives...'} />
          </div>

          {!loading && filtered.length === 0 ? (
            <EmptyState icon={UserCheck} title={ar ? 'لا يوجد مندوبون' : 'No representatives'} description={ar ? 'أضف موظفين من قسم الموارد البشرية' : 'Add employees via the HR module'} />
          ) : (
            <DataTable keyField="id" columns={columns} data={filtered} loading={loading} emptyMessage={ar ? 'لا يوجد مندوبون' : 'No representatives'} />
          )}
        </div>
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={ar ? 'تعيين منطقة' : 'Assign Territory'}
      >
        {detailRep && (
          <div className="p-6 space-y-6">
            <div className="bg-erp-workspace rounded-lg p-4 space-y-2">
              <p className="font-semibold text-erp-text">{ar ? (detailRep.full_name_ar || detailRep.full_name) : detailRep.full_name}</p>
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
