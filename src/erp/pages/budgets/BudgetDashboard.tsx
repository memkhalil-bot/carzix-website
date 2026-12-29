import { useMinuteRefresh } from '../../lib/useMinuteRefresh';
import { useState } from 'react';
import { Shell } from '../../components/layout/Shell';
import { StatCard } from '../../components/ui/StatCard';
import { DataTable } from '../../components/ui/DataTable';

import { useLang } from '../../contexts/LangContext';
import { fmtQAR } from '../../lib/format';
import { fetchAllBudgetVsActual, type BudgetVsActual } from '../../api/budgets';
import { PieChart, TrendingUp, TrendingDown, AlertCircle } from 'lucide-react';

interface BudgetSummary {
  budget_id: string;
  budget_number: string;
  budget_name: string;
  budgeted: number;
  actual: number;
  remaining: number;
  pct: number;
}

export function BudgetDashboard() {
  const { lang, isAr } = useLang();
  const [rows, setRows] = useState<BudgetVsActual[]>([]);
  const [loading, setLoading] = useState(true);

  const [error,setError]=useState(false);
  useMinuteRefresh(async () => {
    await fetchAllBudgetVsActual()
      .then(data=>{setRows(data);setError(false);}).catch(()=>setError(true))
      .finally(() => setLoading(false));
  });

  // Aggregate by budget
  const summaries = Object.values(
    rows.reduce<Record<string, BudgetSummary>>((acc, r) => {
      if (!acc[r.budget_id]) {
        acc[r.budget_id] = {
          budget_id: r.budget_id,
          budget_number: r.budget_number,
          budget_name: r.budget_name,
          budgeted: 0, actual: 0, remaining: 0, pct: 0,
        };
      }
      acc[r.budget_id].budgeted  += r.budgeted;
      acc[r.budget_id].actual    += r.actual;
      acc[r.budget_id].remaining += r.remaining;
      return acc;
    }, {})
  ).map(s => ({
    ...s,
    pct: s.budgeted > 0 ? Math.min(100, Math.round((s.actual / s.budgeted) * 100)) : 0,
  }));

  const totalBudgeted  = summaries.reduce((s, r) => s + r.budgeted,  0);
  const totalActual    = summaries.reduce((s, r) => s + r.actual,    0);
  const totalRemaining = summaries.reduce((s, r) => s + r.remaining, 0);
  const overBudget     = rows.filter(r => r.actual > r.budgeted).length;

  // Top overspent lines
  const overspent = [...rows]
    .filter(r => r.actual > r.budgeted)
    .sort((a, b) => (a.actual - a.budgeted) - (b.actual - b.budgeted))
    .slice(0, 10);

  const overspentCols = [
    { key: 'account_code', header: isAr ? 'الحساب' : 'Account',
      render: (r: BudgetVsActual) => <span className="font-mono text-xs">{r.account_code}</span> },
    { key: 'account_name', header: isAr ? 'الاسم' : 'Name',
      render: (r: BudgetVsActual) => isAr && (r as any).account_name_ar ? (r as any).account_name_ar : r.account_name },
    { key: 'budget_name', header: isAr ? 'الميزانية' : 'Budget',
      render: (r: BudgetVsActual) => <span className="text-xs text-erp-muted">{r.budget_number}</span> },
    { key: 'budgeted', header: isAr ? 'المخطط' : 'Budgeted', className: 'text-end tabular-nums',
      render: (r: BudgetVsActual) => fmtQAR(r.budgeted) },
    { key: 'actual', header: isAr ? 'الفعلي' : 'Actual', className: 'text-end tabular-nums',
      render: (r: BudgetVsActual) => <span className="text-red-600 font-medium">{fmtQAR(r.actual)}</span> },
    { key: 'remaining', header: isAr ? 'الفارق' : 'Over By', className: 'text-end tabular-nums',
      render: (r: BudgetVsActual) => <span className="text-red-600">{fmtQAR(r.actual - r.budgeted)}</span> },
  ];

  return (
    <Shell title={isAr ? 'لوحة الميزانيات' : 'Budget Dashboard'}>
      {error&&<p role="alert" className="text-red-700 text-sm">{isAr?'تعذر تحديث الميزانيات':'Unable to refresh budgets'}</p>}
      <div className="p-6 space-y-6">
        <h1 className="text-2xl font-bold text-erp-text">
          {isAr ? 'لوحة الميزانيات' : 'Budget Dashboard'}
        </h1>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard title={isAr ? 'إجمالي الميزانية' : 'Total Budgeted'}
            value={fmtQAR(totalBudgeted)} icon={PieChart} color="blue" />
          <StatCard title={isAr ? 'الإنفاق الفعلي' : 'Actual Spent'}
            value={fmtQAR(totalActual)} icon={TrendingUp} color="green" />
          <StatCard title={isAr ? 'المتبقي' : 'Remaining'}
            value={fmtQAR(totalRemaining)}
            subtitle={totalBudgeted > 0 ? `${Math.round((totalRemaining / totalBudgeted) * 100)}%` : undefined}
            icon={TrendingDown} color={totalRemaining < 0 ? 'red' : 'orange'} />
          <StatCard title={isAr ? 'بنود تجاوزت الميزانية' : 'Over-Budget Lines'}
            value={overBudget} icon={AlertCircle} color={overBudget > 0 ? 'red' : 'gray'} />
        </div>

        {/* Utilization bars per budget */}
        {summaries.length > 0 && (
          <div className="bg-white rounded-xl border border-erp-border p-6 space-y-4">
            <h2 className="text-lg font-semibold text-erp-text">
              {isAr ? 'استخدام الميزانيات المعتمدة' : 'Approved Budget Utilization'}
            </h2>
            <div className="space-y-4">
              {summaries.map(s => (
                <div key={s.budget_id} className="space-y-1">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-erp-text">{s.budget_name}</span>
                    <span className="text-erp-muted tabular-nums">
                      {fmtQAR(s.actual)} / {fmtQAR(s.budgeted)} ({s.pct}%)
                    </span>
                  </div>
                  <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all ${
                        s.pct >= 100 ? 'bg-red-500' :
                        s.pct >= 80  ? 'bg-yellow-500' : 'bg-erp-primary'
                      }`}
                      style={{ width: `${Math.min(100, s.pct)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Over-budget lines */}
        {overspent.length > 0 && (
          <div className="bg-white rounded-xl border border-red-200 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-red-700 flex items-center gap-2">
              <AlertCircle size={18} />
              {isAr ? 'بنود تجاوزت الميزانية' : 'Over-Budget Line Items'}
            </h2>
            <DataTable
              columns={overspentCols}
              data={overspent}
              loading={loading}
              keyField="line_id"
              lang={lang}
              defaultPageSize={10}
              emptyMessage={isAr ? 'لا توجد بنود متجاوزة' : 'No over-budget items'}
            />
          </div>
        )}

        {!loading && summaries.length === 0 && (
          <div className="bg-white rounded-xl border border-erp-border p-12 text-center text-erp-muted">
            {isAr ? 'لا توجد ميزانيات معتمدة بعد' : 'No approved budgets yet'}
          </div>
        )}
      </div>
    </Shell>
  );
}
