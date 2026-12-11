import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { SearchBar } from '../../components/ui/SearchBar';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchJournalEntries } from '../../api/finance';
import type { JournalEntry } from '../../api/types';
import { fmtQAR, fmtDate } from '../../lib/format';

export function JournalList() {
  const { lang } = useLang();
  const [rows, setRows] = useState<JournalEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<string | null>(null);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    setLoading(true);
    fetchJournalEntries()
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    return !q || r.entry_number?.toLowerCase().includes(q) || r.description?.toLowerCase().includes(q) || r.reference?.toLowerCase().includes(q);
  });

  const columns: Column<JournalEntry>[] = [
    { key: 'id', header: '', render: r => (
      <button onClick={() => setExpanded(expanded === r.id ? null : r.id)} className="text-gray-400 hover:text-gray-600">
        {expanded === r.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
      </button>
    ), align: 'center' },
    { key: 'entry_number', header: lang === 'ar' ? 'رقم القيد' : 'Entry #', sortable: true },
    { key: 'entry_date', header: lang === 'ar' ? 'التاريخ' : 'Date', render: r => fmtDate(r.entry_date), sortable: true },
    { key: 'description', header: t('common.description', lang) },
    { key: 'reference', header: t('common.reference', lang), render: r => r.reference || '—' },
    { key: 'total_debit', header: lang === 'ar' ? 'مجموع المدين' : 'Total Dr', align: 'right', render: r => fmtQAR(r.total_debit || 0) },
    { key: 'posted_by', header: lang === 'ar' ? 'بواسطة' : 'Posted By', render: r => (r.employees as any)?.full_name || '—' },
  ];

  return (
    <Shell title={lang === 'ar' ? 'القيود المحاسبية' : 'Journal Entries'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}

        <div className="bg-amber-50 dark:bg-amber-900/20 rounded-lg p-3 text-xs text-amber-700 dark:text-amber-300">
          {lang === 'ar' ? 'القيود تُنشأ تلقائياً من التعاملات. للقراءة فقط.' : 'Journal entries are auto-posted by transactions. Read-only view.'}
        </div>

        <SearchBar value={search} onChange={setSearch} />

        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-gray-500">{t('common.loading', lang)}</div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center text-sm text-gray-500">{t('common.noData', lang)}</div>
          ) : (
            <table className="w-full text-sm">
              <thead className="bg-gray-50 dark:bg-gray-800 text-xs text-gray-600 dark:text-gray-400 uppercase tracking-wide">
                <tr>
                  <th className="w-8 px-4 py-3" />
                  {columns.slice(1).map(c => (
                    <th key={c.key as string} className={`px-4 py-3 font-medium text-left ${c.align === 'right' ? 'text-right' : ''}`}>{c.header}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {filtered.map(row => (
                  <>
                    <tr key={row.id} className="hover:bg-gray-50 dark:hover:bg-gray-800/50">
                      <td className="px-4 py-3 text-center">
                        <button onClick={() => setExpanded(expanded === row.id ? null : row.id)} className="text-gray-400 hover:text-gray-600">
                          {expanded === row.id ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-blue-600">{row.entry_number}</td>
                      <td className="px-4 py-3">{fmtDate(row.entry_date)}</td>
                      <td className="px-4 py-3 text-gray-700 dark:text-gray-300">{row.description}</td>
                      <td className="px-4 py-3 text-gray-500">{row.reference || '—'}</td>
                      <td className="px-4 py-3 text-right font-mono">{fmtQAR(row.total_debit || 0)}</td>
                      <td className="px-4 py-3 text-gray-500">{(row.employees as any)?.full_name || '—'}</td>
                    </tr>
                    {expanded === row.id && (
                      <tr key={`${row.id}-lines`} className="bg-blue-50/30 dark:bg-blue-900/10">
                        <td colSpan={7} className="px-8 py-3">
                          <table className="w-full text-xs">
                            <thead>
                              <tr className="text-gray-500">
                                <th className="text-left pb-1">{lang === 'ar' ? 'الحساب' : 'Account'}</th>
                                <th className="text-right pb-1">{lang === 'ar' ? 'مدين' : 'Debit'}</th>
                                <th className="text-right pb-1">{lang === 'ar' ? 'دائن' : 'Credit'}</th>
                              </tr>
                            </thead>
                            <tbody>
                              {((row.journal_lines as any[]) || []).map((line: any, i: number) => (
                                <tr key={i} className="border-t border-gray-200/50">
                                  <td className="py-1 text-gray-700 dark:text-gray-300">{line.chart_of_accounts?.account_name_en || line.account_id}</td>
                                  <td className="py-1 text-right font-mono text-green-700">{line.debit_qar > 0 ? fmtQAR(line.debit_qar) : ''}</td>
                                  <td className="py-1 text-right font-mono text-red-700">{line.credit_qar > 0 ? fmtQAR(line.credit_qar) : ''}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Shell>
  );
}
