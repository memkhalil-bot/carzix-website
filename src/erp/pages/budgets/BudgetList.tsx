import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Shell } from '../../components/layout/Shell';
import { DataTable } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { useLang } from '../../contexts/LangContext';
import { fmtQAR } from '../../lib/format';
import { fetchBudgets, approveBudget, type Budget } from '../../api/budgets';
import { Plus, FileEdit, CheckCircle, ChevronRight } from 'lucide-react';

export function BudgetList() {
  const [, navigate] = useLocation();
  const { lang, isAr } = useLang();
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [approving, setApproving] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchBudgets()
      .then(setBudgets)
      .finally(() => setLoading(false));
  }, []);

  const filtered = budgets.filter(b =>
    b.budget_number.toLowerCase().includes(search.toLowerCase()) ||
    b.name.toLowerCase().includes(search.toLowerCase()) ||
    (b.name_ar ?? '').includes(search)
  );

  const handleApprove = async (id: string) => {
    setApproving(id);
    setError(null);
    try {
      await approveBudget(id);
      setBudgets(prev => prev.map(b => b.id === id ? { ...b, status: 'approved' } : b));
    } catch (e: any) {
      setError(e.message ?? 'Failed to approve');
    } finally {
      setApproving(null);
    }
  };

  const columns = [
    { key: 'budget_number', header: isAr ? 'الرقم' : 'Number',
      render: (r: Budget) => <span className="font-mono text-xs text-erp-muted">{r.budget_number}</span> },
    { key: 'name', header: isAr ? 'الاسم' : 'Name',
      render: (r: Budget) => (
        <div>
          <div className="font-medium text-erp-text">{isAr && r.name_ar ? r.name_ar : r.name}</div>
          {r.budget_periods && (
            <div className="text-xs text-erp-muted">{r.budget_periods.name}</div>
          )}
        </div>
      ) },
    { key: 'cost_center', header: isAr ? 'مركز التكلفة' : 'Cost Center',
      render: (r: Budget) => r.cost_centers
        ? (isAr && r.cost_centers.name_ar ? r.cost_centers.name_ar : r.cost_centers.name)
        : <span className="text-erp-muted text-xs">{isAr ? 'الكل' : 'All'}</span> },
    { key: 'total_amount', header: isAr ? 'الإجمالي' : 'Total', className: 'text-end tabular-nums',
      render: (r: Budget) => fmtQAR(r.total_amount) },
    { key: 'status', header: isAr ? 'الحالة' : 'Status',
      render: (r: Budget) => <StatusPill status={r.status} lang={lang} /> },
    { key: 'actions', header: '',
      render: (r: Budget) => (
        <div className="flex items-center gap-2 justify-end">
          {r.status === 'draft' && (
            <button
              onClick={() => handleApprove(r.id)}
              disabled={approving === r.id}
              className="p-1 hover:text-green-600 disabled:opacity-50 text-erp-muted transition-colors"
              title={isAr ? 'اعتماد' : 'Approve'}
            >
              <CheckCircle size={16} />
            </button>
          )}
          {r.status === 'draft' && (
            <button
              onClick={() => navigate(`/erp/budgets/editor/${r.id}`)}
              className="p-1 hover:text-erp-primary text-erp-muted transition-colors"
              title={isAr ? 'تعديل' : 'Edit'}
            >
              <FileEdit size={16} />
            </button>
          )}
          <button
            onClick={() => navigate(`/erp/budgets/editor/${r.id}`)}
            className="p-1 hover:text-erp-primary text-erp-muted transition-colors"
            title={isAr ? 'عرض' : 'View'}
          >
            <ChevronRight size={16} />
          </button>
        </div>
      ) },
  ];

  return (
    <Shell title={isAr ? 'خطط الميزانية' : 'Budget Plans'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <h1 className="text-2xl font-bold text-erp-text">
            {isAr ? 'خطط الميزانية' : 'Budget Plans'}
          </h1>
          <button
            onClick={() => navigate('/erp/budgets/editor')}
            className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors"
          >
            <Plus size={16} />
            {isAr ? 'ميزانية جديدة' : 'New Budget'}
          </button>
        </div>

        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg text-sm">
            {error}
          </div>
        )}

        <div className="bg-white rounded-xl border border-erp-border">
          <div className="p-4 border-b border-erp-border">
            <SearchBar
              value={search}
              onChange={setSearch}
              placeholder={isAr ? 'بحث...' : 'Search budgets...'}
            />
          </div>
          <DataTable
            columns={columns}
            data={filtered}
            loading={loading}
            keyField="id"
            lang={lang}
            defaultPageSize={25}
            emptyMessage={isAr ? 'لا توجد ميزانيات' : 'No budgets found'}
          />
        </div>
      </div>
    </Shell>
  );
}
