import { useEffect, useState, useMemo } from 'react';
import { Play, ChevronDown, ChevronUp } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { useLang } from '../../contexts/LangContext';
import { fetchDepreciationEntries, runDepreciationPeriod, type AssetDepreciationEntry } from '../../api/assets';
import { fmtQAR, fmtDate } from '../../lib/format';

export function AssetDepreciation() {
  const { lang, isAr } = useLang();
  const [entries, setEntries] = useState<AssetDepreciationEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [runDialogOpen, setRunDialogOpen] = useState(false);
  const [period, setPeriod] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [runResult, setRunResult] = useState<{ period: string; posted: number; skipped: number } | null>(null);
  const [expandedPeriods, setExpandedPeriods] = useState<Set<string>>(new Set());

  const load = () => {
    setLoading(true);
    fetchDepreciationEntries()
      .then(setEntries)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  // Group entries by period
  const byPeriod = useMemo(() => {
    const map = new Map<string, AssetDepreciationEntry[]>();
    for (const e of entries) {
      const list = map.get(e.period) ?? [];
      list.push(e);
      map.set(e.period, list);
    }
    return map;
  }, [entries]);

  const periods = useMemo(() => Array.from(byPeriod.keys()).sort().reverse(), [byPeriod]);

  const togglePeriod = (p: string) => {
    setExpandedPeriods(prev => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p); else next.add(p);
      return next;
    });
  };

  const handleRun = async () => {
    setMsg('');
    try {
      const result = await runDepreciationPeriod(period);
      setRunResult(result);
      setRunDialogOpen(false);
      load();
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const detailCols: Column<AssetDepreciationEntry>[] = [
    { key: 'asset_num', header: isAr ? 'الأصل' : 'Asset',       render: r => <span>{r.asset?.asset_number} — {isAr && r.asset?.name_ar ? r.asset.name_ar : r.asset?.name}</span> },
    { key: 'dep_amt',   header: isAr ? 'الإهلاك' : 'Depreciation', className: 'text-end', render: r => fmtQAR(r.depreciation_amt) },
    { key: 'cum_amt',   header: isAr ? 'تراكمي' : 'Cumulative',   className: 'text-end', render: r => fmtQAR(r.cumulative_amt) },
    { key: 'bv_after',  header: isAr ? 'القيمة الدفترية' : 'Book Value After', className: 'text-end', render: r => fmtQAR(r.book_value_after) },
    { key: 'posted',    header: isAr ? 'تاريخ الترحيل' : 'Posted',  render: r => fmtDate(r.created_at) },
  ];

  return (
    <Shell title={isAr ? 'تشغيل الإهلاك' : 'Depreciation Runs'}>
      <div className="p-6 space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold text-erp-text">{isAr ? 'تشغيل الإهلاك الدوري' : 'Depreciation Runs'}</h1>
          <button onClick={() => setRunDialogOpen(true)} className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium transition-colors">
            <Play className="w-4 h-4" />
            {isAr ? 'تشغيل الإهلاك' : 'Run Depreciation'}
          </button>
        </div>

        {msg && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{msg}</div>}

        {runResult && (
          <div className="bg-green-50 border border-green-200 rounded-lg px-4 py-3 text-sm text-green-700">
            {isAr
              ? `تم ترحيل إهلاك الفترة ${runResult.period}: ${runResult.posted} أصل، ${runResult.skipped} مُخطى`
              : `Posted depreciation for ${runResult.period}: ${runResult.posted} assets posted, ${runResult.skipped} skipped`}
          </div>
        )}

        {loading && <div className="text-erp-muted text-sm">{isAr ? 'جارٍ التحميل...' : 'Loading...'}</div>}

        {!loading && periods.length === 0 && (
          <div className="bg-white rounded-xl border border-erp-border p-12 text-center text-erp-muted">
            {isAr ? 'لم يتم تشغيل الإهلاك بعد.' : 'No depreciation runs yet.'}
          </div>
        )}

        {periods.map(p => {
          const pEntries = byPeriod.get(p) ?? [];
          const totalDep = pEntries.reduce((s, e) => s + e.depreciation_amt, 0);
          const expanded = expandedPeriods.has(p);
          return (
            <div key={p} className="bg-white rounded-xl border border-erp-border overflow-hidden">
              <button className="w-full flex items-center justify-between px-6 py-4 hover:bg-gray-50 transition-colors" onClick={() => togglePeriod(p)}>
                <div className="flex items-center gap-4">
                  <span className="font-semibold text-erp-text font-mono">{p}</span>
                  <span className="text-sm text-erp-muted">{pEntries.length} {isAr ? 'أصل' : 'assets'}</span>
                  <span className="text-sm font-medium text-erp-primary">{fmtQAR(totalDep)}</span>
                </div>
                {expanded ? <ChevronUp className="w-4 h-4 text-erp-muted" /> : <ChevronDown className="w-4 h-4 text-erp-muted" />}
              </button>
              {expanded && (
                <div className="border-t border-erp-border">
                  <DataTable columns={detailCols} data={pEntries} loading={false} keyField="id" lang={lang} defaultPageSize={25}
                    emptyMessage={isAr ? 'لا توجد إدخالات' : 'No entries'} />
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Run depreciation dialog */}
      {runDialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-sm mx-4 p-6 space-y-4">
            <h2 className="text-lg font-semibold text-erp-text">{isAr ? 'تشغيل الإهلاك' : 'Run Depreciation'}</h2>
            <p className="text-sm text-erp-muted">
              {isAr
                ? 'سيتم احتساب وترحيل الإهلاك لجميع الأصول النشطة للفترة المحددة.'
                : 'This will calculate and post depreciation for all active assets for the selected period.'}
            </p>
            <div>
              <label className="block text-xs text-erp-muted mb-1">{isAr ? 'الفترة' : 'Period'}</label>
              <input
                type="month"
                className="border border-erp-border rounded-lg px-3 py-2 text-sm w-full"
                value={period}
                onChange={e => setPeriod(e.target.value)}
              />
            </div>
            {msg && <div className="text-sm text-red-600">{msg}</div>}
            <div className="flex justify-end gap-3">
              <button onClick={() => setRunDialogOpen(false)} className="border border-erp-border text-erp-text px-4 py-2 rounded-lg text-sm">{isAr ? 'إلغاء' : 'Cancel'}</button>
              <button onClick={handleRun} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm">{isAr ? 'تشغيل' : 'Run'}</button>
            </div>
          </div>
        </div>
      )}
    </Shell>
  );
}
