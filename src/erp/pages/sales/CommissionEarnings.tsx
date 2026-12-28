import { useEffect, useState } from 'react';
import { useParams, useLocation } from 'wouter';
import { ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { EmptyState } from '../../components/ui/EmptyState';
import { useLang } from '../../contexts/LangContext';
import { fmtQAR, fmtDate } from '../../lib/format';
import {
  fetchEarnings, fetchLineItems,
  type CommissionEarning, type CommissionLineItem,
} from '../../api/commissionEngine';

export function CommissionEarnings() {
  const { isAr, lang } = useLang();
  const { periodId } = useParams<{ periodId: string }>();
  const [, navigate] = useLocation();
  const [earnings, setEarnings] = useState<CommissionEarning[]>([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [selectedEarning, setSelectedEarning] = useState<CommissionEarning | null>(null);
  const [lineItems, setLineItems] = useState<CommissionLineItem[]>([]);
  const [lineLoading, setLineLoading] = useState(false);

  useEffect(() => {
    if (!periodId) return;
    setLoading(true);
    fetchEarnings(periodId)
      .then(setEarnings)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, [periodId]);

  const handleSelectEarning = async (e: CommissionEarning) => {
    setSelectedEarning(e);
    setLineLoading(true);
    try {
      const items = await fetchLineItems(e.id);
      setLineItems(items);
    } catch (err: any) {
      setMsg(err.message);
    } finally {
      setLineLoading(false);
    }
  };

  const repName = (e: CommissionEarning) =>
    isAr ? (e.rep?.full_name_ar || e.rep?.full_name || '—') : (e.rep?.full_name || '—');

  const earningCols: Column<CommissionEarning>[] = [
    {
      key: 'rep_id',
      header: isAr ? 'المندوب' : 'Sales Rep',
      render: r => <span className="font-medium">{repName(r)}</span>,
    },
    {
      key: 'rule_id',
      header: isAr ? 'القاعدة' : 'Rule',
      render: r => <span className="text-xs text-erp-muted">{isAr ? (r.rule?.name_ar || r.rule?.name) : r.rule?.name}</span>,
    },
    {
      key: 'base_amount',
      header: isAr ? 'الأساس' : 'Base Amount',
      render: r => <span className="font-mono text-sm">{fmtQAR(r.base_amount)}</span>,
    },
    {
      key: 'commission_amount',
      header: isAr ? 'العمولة' : 'Commission',
      render: r => <span className="font-mono text-sm font-semibold text-green-700">{fmtQAR(r.commission_amount)}</span>,
    },
    {
      key: 'status',
      header: isAr ? 'الحالة' : 'Status',
      render: r => <StatusPill status={r.status} />,
    },
    {
      key: 'actions',
      header: '',
      render: r => (
        <button
          onClick={() => handleSelectEarning(r)}
          title={isAr ? 'عرض التفاصيل' : 'View details'}
          className="p-1.5 rounded hover:bg-erp-primary/10 text-erp-muted hover:text-erp-primary transition-colors"
        >
          <ChevronRight size={14} />
        </button>
      ),
    },
  ];

  const lineCols: Column<CommissionLineItem>[] = [
    {
      key: 'invoice_id',
      header: isAr ? 'رقم الفاتورة' : 'Invoice',
      render: r => <span className="font-mono text-xs">{r.invoice?.invoice_number || '—'}</span>,
    },
    {
      key: 'created_at',
      header: isAr ? 'التاريخ' : 'Date',
      render: r => <span className="text-xs text-erp-muted">{r.invoice?.invoice_date ? fmtDate(r.invoice.invoice_date) : '—'}</span>,
    },
    {
      key: 'invoice_amount',
      header: isAr ? 'مبلغ الفاتورة' : 'Invoice Amount',
      render: r => <span className={`font-mono text-sm ${r.is_reversal ? 'text-red-600' : ''}`}>{r.is_reversal ? '(' : ''}{fmtQAR(r.invoice_amount)}{r.is_reversal ? ')' : ''}</span>,
    },
    {
      key: 'commission_amount',
      header: isAr ? 'العمولة' : 'Commission',
      render: r => <span className={`font-mono text-sm ${r.is_reversal ? 'text-red-600' : 'text-green-700'}`}>{fmtQAR(r.commission_amount)}</span>,
    },
    {
      key: 'is_reversal',
      header: isAr ? 'نوع' : 'Type',
      render: r => r.is_reversal
        ? <StatusPill status="reversed" />
        : <StatusPill status="active" />,
    },
  ];

  const totalCommission = earnings.reduce((s, e) => s + e.commission_amount, 0);

  return (
    <Shell title={isAr ? 'تفاصيل العمولات' : 'Commission Earnings'}>
      <div className="space-y-5">
        {msg && (
          <div className="rounded-lg bg-red-50 border border-red-200 px-4 py-3 text-sm text-red-700">
            {msg}
            <button onClick={() => setMsg('')} className="ms-2 underline">{isAr ? 'إغلاق' : 'Close'}</button>
          </div>
        )}

        {/* Back + summary */}
        <div className="flex items-center gap-4">
          <button
            onClick={() => navigate('/erp/commission/periods')}
            className="flex items-center gap-1 text-sm text-erp-muted hover:text-erp-primary transition-colors"
          >
            {isAr ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
            {isAr ? 'الفترات' : 'Periods'}
          </button>
          {earnings.length > 0 && (
            <div className="text-sm text-erp-muted">
              {isAr
                ? `${earnings.length} مندوب · إجمالي العمولات: ${fmtQAR(totalCommission)}`
                : `${earnings.length} rep(s) · Total commissions: ${fmtQAR(totalCommission)}`}
            </div>
          )}
        </div>

        {selectedEarning ? (
          <>
            {/* Line items panel */}
            <div className="bg-white rounded-xl border border-erp-border p-5">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-semibold text-erp-text">
                  {repName(selectedEarning)} — {fmtQAR(selectedEarning.commission_amount)}
                </h2>
                <button
                  onClick={() => setSelectedEarning(null)}
                  className="text-sm text-erp-muted hover:text-erp-text"
                >
                  {isAr ? 'عودة للقائمة' : 'Back to list'}
                </button>
              </div>
              {lineItems.length === 0 && !lineLoading
                ? <EmptyState icon={FileText} title={isAr ? 'لا توجد فواتير' : 'No invoices'} />
                : <DataTable columns={lineCols} data={lineItems} loading={lineLoading} keyField="id" defaultPageSize={50} lang={lang} />
              }
            </div>
          </>
        ) : (
          <>
            {earnings.length === 0 && !loading
              ? <EmptyState icon={FileText} title={isAr ? 'لا توجد عمولات محسوبة بعد' : 'No earnings calculated yet'}
                  description={isAr ? 'ارجع إلى الفترة وقم باحتساب العمولات أولاً' : 'Go back to the period and run a calculation first'}
                />
              : <DataTable columns={earningCols} data={earnings} loading={loading} keyField="id" defaultPageSize={25} lang={lang} />
            }
          </>
        )}
      </div>
    </Shell>
  );
}
