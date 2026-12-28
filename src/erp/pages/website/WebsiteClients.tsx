import { useEffect, useState, useMemo } from 'react';
import { Download, Mail, Phone, Building2 } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { useLang } from '../../contexts/LangContext';
import { DataTable } from '../../components/ui/DataTable';
import { exportCsv } from '../../lib/export';
import { fetchWebsiteClients, type WebsiteClient } from '../../api/website';

export function WebsiteClients() {
  const { lang } = useLang();
  const ar = lang === 'ar';

  const [clients, setClients] = useState<WebsiteClient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');

  useEffect(() => {
    setLoading(true);
    fetchWebsiteClients()
      .then(setClients)
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    if (!search) return clients;
    const q = search.toLowerCase();
    return clients.filter(c =>
      (c.name ?? '').toLowerCase().includes(q) ||
      (c.email ?? '').toLowerCase().includes(q) ||
      (c.company ?? '').toLowerCase().includes(q) ||
      (c.city ?? '').toLowerCase().includes(q) ||
      (c.source ?? '').toLowerCase().includes(q)
    );
  }, [clients, search]);

  const handleExport = () => {
    const headers = [
      ar ? 'الاسم' : 'Name',
      ar ? 'البريد الإلكتروني' : 'Email',
      ar ? 'الهاتف' : 'Phone',
      ar ? 'الشركة' : 'Company',
      ar ? 'المدينة' : 'City',
      ar ? 'الدولة' : 'Country',
      ar ? 'المصدر' : 'Source',
      ar ? 'تاريخ التسجيل' : 'Date',
    ];
    const rows = filtered.map(c => [
      c.name ?? '', c.email ?? '', c.phone ?? '',
      c.company ?? '', c.city ?? '', c.country ?? '',
      c.source ?? '',
      c.created_at ? new Date(c.created_at).toLocaleDateString() : '',
    ]);
    exportCsv(headers, rows, 'website-clients');
  };

  const columns = [
    {
      key: 'name',
      header: ar ? 'الاسم' : 'Name',
      render: (c: WebsiteClient) => (
        <div>
          <div className="font-medium text-erp-text">{c.name ?? '—'}</div>
          {c.company && (
            <div className="flex items-center gap-1 text-xs text-erp-muted">
              <Building2 size={11} />
              {c.company}
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'contact',
      header: ar ? 'معلومات التواصل' : 'Contact',
      render: (c: WebsiteClient) => (
        <div className="space-y-0.5">
          {c.email && (
            <div className="flex items-center gap-1.5 text-sm text-erp-muted">
              <Mail size={12} className="shrink-0" />
              <span className="font-mono text-xs">{c.email}</span>
            </div>
          )}
          {c.phone && (
            <div className="flex items-center gap-1.5 text-sm text-erp-muted">
              <Phone size={12} className="shrink-0" />
              <span className="font-mono text-xs">{c.phone}</span>
            </div>
          )}
        </div>
      ),
    },
    {
      key: 'location',
      header: ar ? 'الموقع' : 'Location',
      render: (c: WebsiteClient) => {
        const parts = [c.city, c.country].filter(Boolean);
        return <span className="text-sm text-erp-muted">{parts.join(', ') || '—'}</span>;
      },
    },
    {
      key: 'source',
      header: ar ? 'المصدر' : 'Source',
      render: (c: WebsiteClient) => (
        <span className="inline-flex items-center rounded-full bg-gray-100 px-2 py-0.5 text-xs text-erp-muted capitalize">
          {c.source ?? ar ? 'غير محدد' : 'unknown'}
        </span>
      ),
    },
    {
      key: 'created_at',
      header: ar ? 'تاريخ التسجيل' : 'Registered',
      className: 'text-end text-sm tabular-nums text-erp-muted',
      render: (c: WebsiteClient) =>
        c.created_at ? new Date(c.created_at).toLocaleDateString(ar ? 'ar-QA' : 'en-GB') : '—',
    },
  ];

  return (
    <Shell title={ar ? 'عملاء الموقع' : 'Website Clients'}>
      <div className="space-y-4">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-2">
            {error}
          </div>
        )}

        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3">
            <input
              type="search"
              value={search}
              onChange={e => setSearch(e.target.value)}
              placeholder={ar ? 'بحث...' : 'Search...'}
              className="border border-erp-border rounded-lg px-3 py-2 text-sm w-60 focus:outline-none focus:ring-2 focus:ring-erp-primary"
            />
            {!loading && (
              <span className="text-xs text-erp-muted">
                {ar ? `${filtered.length} عميل` : `${filtered.length} clients`}
              </span>
            )}
          </div>
          <button
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-erp-border text-sm text-erp-text hover:bg-gray-50"
          >
            <Download size={14} />
            {ar ? 'تصدير' : 'Export'}
          </button>
        </div>

        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          <DataTable
            columns={columns}
            data={filtered}
            loading={loading}
            keyField="id"
            lang={lang}
            defaultPageSize={25}
            emptyMessage={ar ? 'لا يوجد عملاء من الموقع حتى الآن' : 'No website clients yet'}
          />
        </div>
      </div>
    </Shell>
  );
}
