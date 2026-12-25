import { useEffect, useState } from 'react';
import { Mail, MailOpen } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { SearchBar } from '../../components/ui/SearchBar';
import { Modal } from '../../components/ui/Modal';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchContactMessages, markMessageRead } from '../../api/website';
import type { ContactMessage } from '../../api/types';
import { fmtDate } from '../../lib/format';

export function ContactMessages() {
  const { lang } = useLang();
  const [rows, setRows] = useState<ContactMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<ContactMessage | null>(null);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    fetchContactMessages()
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    return !q || r.name?.toLowerCase().includes(q) || r.email?.toLowerCase().includes(q) || r.message?.toLowerCase().includes(q);
  });

  const handleOpen = async (row: ContactMessage) => {
    setSelected(row);
    if (!row.is_read) {
      try { await markMessageRead(row.id); load(); }
      catch {}
    }
  };

  const unreadCount = rows.filter(r => !r.is_read).length;

  const columns: Column<ContactMessage>[] = [
    { key: 'is_read', header: '', render: r => r.is_read ? <MailOpen size={14} className="text-gray-400" /> : <Mail size={14} className="text-blue-500" /> },
    { key: 'created_at', header: lang === 'ar' ? 'التاريخ' : 'Date', render: r => fmtDate(r.created_at) },
    { key: 'name', header: lang === 'ar' ? 'الاسم' : 'Name', render: r => <span className={r.is_read ? '' : 'font-semibold'}>{r.name || '—'}</span> },
    { key: 'email', header: lang === 'ar' ? 'البريد الإلكتروني' : 'Email', render: r => <a href={`mailto:${r.email}`} className="text-erp-primary hover:underline text-xs">{r.email}</a> },
    { key: 'subject', header: lang === 'ar' ? 'الموضوع' : 'Subject', render: r => r.subject || '—' },
    { key: 'message', header: lang === 'ar' ? 'الرسالة' : 'Message', render: r => <span className="text-xs text-gray-600 dark:text-gray-400 line-clamp-1">{r.message}</span> },
  ];

  return (
    <Shell title={lang === 'ar' ? 'رسائل التواصل' : 'Contact Messages'}>
      <div className="space-y-4">
        {msg && <div className="text-sm text-red-600 bg-red-50 dark:bg-red-900/20 px-4 py-2 rounded-lg">{msg}</div>}
        {unreadCount > 0 && (
          <div className="bg-blue-50 dark:bg-blue-900/20 rounded-lg p-3 text-xs text-blue-700 dark:text-blue-300">
            {lang === 'ar' ? `${unreadCount} رسالة غير مقروءة` : `${unreadCount} unread message${unreadCount > 1 ? 's' : ''}`}
          </div>
        )}
        <SearchBar value={search} onChange={setSearch} />
        <DataTable data={filtered as any[]} columns={columns as any} keyField="id" loading={loading}
          emptyMessage={t('common.noData', lang)} stickyHeader
          onRowClick={row => handleOpen(row as unknown as ContactMessage)}
          defaultPageSize={25} lang={lang} />
      </div>

      <Modal open={!!selected} onClose={() => setSelected(null)} title={selected?.subject || (lang === 'ar' ? 'رسالة' : 'Message')} size="md">
        {selected && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div><span className="text-gray-500">{lang === 'ar' ? 'الاسم:' : 'Name:'}</span> <strong>{selected.name}</strong></div>
              <div><span className="text-gray-500">{lang === 'ar' ? 'البريد:' : 'Email:'}</span> <a href={`mailto:${selected.email}`} className="text-erp-primary hover:underline">{selected.email}</a></div>
              <div><span className="text-gray-500">{lang === 'ar' ? 'التاريخ:' : 'Date:'}</span> {fmtDate(selected.created_at)}</div>
              {selected.phone && <div><span className="text-gray-500">{lang === 'ar' ? 'الهاتف:' : 'Phone:'}</span> {selected.phone}</div>}
            </div>
            <div className="border-t border-gray-100 dark:border-gray-700 pt-3">
              <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{selected.message}</p>
            </div>
            <div className="flex gap-2 pt-2">
              <a href={`mailto:${selected.email}?subject=Re: ${selected.subject || ''}`} className="px-3 py-1.5 text-xs bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg">
                {lang === 'ar' ? 'رد بالبريد' : 'Reply via Email'}
              </a>
            </div>
          </div>
        )}
      </Modal>
    </Shell>
  );
}
