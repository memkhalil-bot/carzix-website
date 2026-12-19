import { useEffect, useState } from 'react';
import { CheckCircle, XCircle } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchProductRequests, updateRequestStatus } from '../../api/website';
import type { ProductRequest } from '../../api/types';
import { fmtDate } from '../../lib/format';

export function ProductRequests() {
  const { lang } = useLang();
  const [rows, setRows] = useState<ProductRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    setMsg('');
    fetchProductRequests()
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    return !q || r.product_name?.toLowerCase().includes(q) || r.requester_name?.toLowerCase().includes(q) || r.requester_email?.toLowerCase().includes(q);
  });

  const handleStatus = async (id: string, status: string) => {
    try { await updateRequestStatus(id, status); load(); }
    catch (e: any) { setMsg(e.message); }
  };

  const columns: Column<ProductRequest>[] = [
    { key: 'created_at', header: lang === 'ar' ? 'التاريخ' : 'Date', render: r => fmtDate(r.created_at) },
    { key: 'requester_name', header: lang === 'ar' ? 'الاسم' : 'Name', render: r => r.requester_name || '—' },
    { key: 'requester_email', header: lang === 'ar' ? 'البريد الإلكتروني' : 'Email', render: r => <a href={`mailto:${r.requester_email}`} className="text-erp-primary hover:underline text-xs">{r.requester_email}</a> },
    { key: 'product_name', header: lang === 'ar' ? 'المنتج المطلوب' : 'Product Requested', render: r => r.product_name || '—' },
    { key: 'notes', header: lang === 'ar' ? 'الملاحظات' : 'Notes', render: r => r.notes ? <span className="text-xs text-gray-600 dark:text-gray-400 line-clamp-2">{r.notes}</span> : '—' },
    { key: 'status', header: t('common.status', lang), render: r => <StatusPill status={r.status} label={r.status} /> },
    { key: 'id', header: t('common.actions', lang), render: r => r.status === 'new' ? (
      <div className="flex gap-2">
        <button onClick={e => { e.stopPropagation(); handleStatus(r.id, 'contacted'); }} className="inline-flex items-center gap-1 text-xs text-green-600 hover:underline"><CheckCircle size={12} />{lang === 'ar' ? 'تم التواصل' : 'Contacted'}</button>
        <button onClick={e => { e.stopPropagation(); handleStatus(r.id, 'closed'); }} className="inline-flex items-center gap-1 text-xs text-red-500 hover:underline"><XCircle size={12} />{lang === 'ar' ? 'إغلاق' : 'Close'}</button>
      </div>
    ) : null },
  ];

  return (
    <Shell title={lang === 'ar' ? 'طلبات المنتجات' : 'Product Requests'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        <SearchBar value={search} onChange={setSearch} />
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading} emptyMessage={t('common.noData', lang)} stickyHeader defaultPageSize={25} lang={lang} />
      </div>
    </Shell>
  );
}
