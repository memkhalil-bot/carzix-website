import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchChartOfAccounts } from '../../api/finance';
import type { ChartAccount } from '../../api/types';

type AccountNode = ChartAccount & { children: AccountNode[] };

function buildTree(accounts: ChartAccount[]): AccountNode[] {
  const map = new Map<string, AccountNode>();
  accounts.forEach(a => map.set(a.id, { ...a, children: [] }));
  const roots: AccountNode[] = [];
  map.forEach(node => {
    if (node.parent_id && map.has(node.parent_id)) {
      map.get(node.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  });
  return roots;
}

function AccountRow({ node, depth, lang }: { node: AccountNode; depth: number; lang: string }) {
  const [open, setOpen] = useState(depth < 1);
  const isAr = lang === 'ar';
  const hasChildren = node.children.length > 0;
  const typeColors: Record<string, string> = {
    asset: 'text-blue-600 bg-blue-50 dark:bg-blue-900/30 dark:text-blue-300',
    liability: 'text-red-600 bg-red-50 dark:bg-red-900/30 dark:text-red-300',
    equity: 'text-purple-600 bg-purple-50 dark:bg-purple-900/30 dark:text-purple-300',
    revenue: 'text-green-600 bg-green-50 dark:bg-green-900/30 dark:text-green-300',
    expense: 'text-orange-600 bg-orange-50 dark:bg-orange-900/30 dark:text-orange-300',
  };

  return (
    <>
      <tr className="hover:bg-gray-50 dark:hover:bg-gray-800/40">
        <td className="px-4 py-2.5" style={{ paddingLeft: `${16 + depth * 20}px` }}>
          <div className="flex items-center gap-1.5">
            {hasChildren ? (
              <button onClick={() => setOpen(!open)} className="text-gray-400 hover:text-gray-600 flex-shrink-0">
                {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
              </button>
            ) : <span className="w-4" />}
            <span className="font-mono text-xs text-gray-500 w-16 flex-shrink-0">{node.account_code}</span>
            <span className={`text-sm ${depth === 0 ? 'font-semibold text-gray-900 dark:text-white' : 'text-gray-700 dark:text-gray-300'}`}>
              {isAr ? node.account_name_ar || node.account_name_en : node.account_name_en}
            </span>
          </div>
        </td>
        <td className="px-4 py-2.5">
          <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${typeColors[node.account_type] || 'text-gray-500 bg-gray-100'}`}>
            {node.account_type}
          </span>
        </td>
        <td className="px-4 py-2.5 text-xs text-gray-500">{node.is_control_account ? (isAr ? 'حساب رقابي' : 'Control') : ''}</td>
        <td className="px-4 py-2.5 text-xs text-gray-500">{node.currency}</td>
      </tr>
      {open && node.children.map(child => <AccountRow key={child.id} node={child} depth={depth + 1} lang={lang} />)}
    </>
  );
}

export function ChartOfAccounts() {
  const { lang } = useLang();
  const [accounts, setAccounts] = useState<AccountNode[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    setLoading(true);
    fetchChartOfAccounts()
      .then(data => setAccounts(buildTree(data)))
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Shell title={lang === 'ar' ? 'دليل الحسابات' : 'Chart of Accounts'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <div className="bg-amber-50 dark:bg-amber-900/20 rounded-lg p-3 text-xs text-amber-700 dark:text-amber-300">
          {lang === 'ar' ? 'للقراءة فقط. لا يمكن تعديل الحسابات مباشرة.' : 'Read-only. Accounts are managed via migrations only.'}
        </div>

        <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-700 overflow-hidden">
          {loading ? (
            <div className="p-8 text-center text-sm text-gray-500">{t('common.loading', lang)}</div>
          ) : (
            <table className="w-full">
              <thead className="bg-gray-50 dark:bg-gray-800 text-xs text-gray-600 dark:text-gray-400 uppercase tracking-wide">
                <tr>
                  <th className="px-4 py-3 text-left font-medium">{lang === 'ar' ? 'اسم الحساب' : 'Account Name'}</th>
                  <th className="px-4 py-3 text-left font-medium">{lang === 'ar' ? 'النوع' : 'Type'}</th>
                  <th className="px-4 py-3 text-left font-medium">{lang === 'ar' ? 'نوع الحساب' : 'Class'}</th>
                  <th className="px-4 py-3 text-left font-medium">{lang === 'ar' ? 'العملة' : 'Currency'}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                {accounts.map(node => <AccountRow key={node.id} node={node} depth={0} lang={lang} />)}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </Shell>
  );
}
