import { useEffect, useState } from 'react';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { DataTable } from '../../components/ui/DataTable';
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

function flatten(nodes:AccountNode[],depth=0): (AccountNode & { depth:number })[] {return nodes.flatMap(node=>[{...node,depth},...flatten(node.children,depth+1)]);}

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

        <DataTable data={flatten(accounts)} keyField="id" loading={loading} stickyHeader columns={[
          {key:'code',header:lang==='ar'?'كود الحساب':'Account code',sortable:true},
          {key:'name',header:lang==='ar'?'اسم الحساب':'Account name',exportValue:r=>lang==='ar'?r.name_ar||r.name:r.name,render:r=><span style={{paddingInlineStart:r.depth*12}} className={r.depth===0?'font-semibold':''}>{lang==='ar'?r.name_ar||r.name:r.name}</span>},
          {key:'account_type',header:lang==='ar'?'النوع':'Type',sortable:true},
          {key:'is_control',header:lang==='ar'?'نوع الحساب':'Class',render:r=>r.is_control?(lang==='ar'?'حساب رقابي':'Control'):'—'}
        ]} />
      </div>
    </Shell>
  );
}
