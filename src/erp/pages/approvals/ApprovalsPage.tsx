import { useState, useEffect, useCallback } from 'react';
import { CheckCircle, XCircle, Clock, AlertTriangle } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { DataTable } from '../../components/ui/DataTable';
import { Modal } from '../../components/ui/Modal';
import { EmptyState } from '../../components/ui/EmptyState';
import {
  fetchApprovalRequests,
  fetchApprovalRules,
  decideApprovalRequest,
  cancelApprovalRequest,
  saveApprovalRule,
  type ApprovalRequest,
  type ApprovalRule,
  type ApprovalStatus,
} from '../../api/approvals';

type Tab = 'pending' | 'all' | 'rules';

const MODULE_LABELS: Record<string, { en: string; ar: string }> = {
  discounts:    { en: 'Discounts',         ar: 'الخصومات' },
  expenses:     { en: 'Expenses',          ar: 'المصاريف' },
  returns:      { en: 'Returns',           ar: 'المرتجعات' },
  transfers:    { en: 'Stock Transfers',   ar: 'تحويلات المخزون' },
  credit_notes: { en: 'Credit Notes',      ar: 'إشعارات الدائن' },
  price_override:{ en: 'Price Override',   ar: 'تعديل السعر' },
  cancellations:{ en: 'Cancellations',     ar: 'الإلغاءات' },
  credit_limit: { en: 'Credit Limit',      ar: 'الحد الائتماني' },
  inventory:    { en: 'Inventory',         ar: 'المخزون' },
};

function moduleLabel(module: string, ar: boolean) {
  const m = MODULE_LABELS[module];
  if (!m) return module;
  return ar ? m.ar : m.en;
}

function statusConfig(status: ApprovalStatus, ar: boolean) {
  switch (status) {
    case 'pending':   return { label: ar ? 'بانتظار الاعتماد' : 'Pending',   cls: 'bg-yellow-100 text-yellow-700' };
    case 'approved':  return { label: ar ? 'معتمد'            : 'Approved',  cls: 'bg-green-100 text-green-700' };
    case 'rejected':  return { label: ar ? 'مرفوض'            : 'Rejected',  cls: 'bg-red-100 text-red-700' };
    case 'cancelled': return { label: ar ? 'ملغى'             : 'Cancelled', cls: 'bg-gray-100 text-gray-500' };
    case 'expired':   return { label: ar ? 'منتهي'            : 'Expired',   cls: 'bg-gray-100 text-gray-500' };
  }
}

function fmtDate(iso: string, ar: boolean) {
  return new Date(iso).toLocaleDateString(ar ? 'ar-QA' : 'en-GB', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

interface DecideModalProps {
  request: ApprovalRequest;
  decision: 'approved' | 'rejected';
  onConfirm: (note: string) => void;
  onClose: () => void;
  saving: boolean;
  ar: boolean;
}
function DecideModal({ request, decision, onConfirm, onClose, saving, ar }: DecideModalProps) {
  const [note, setNote] = useState('');
  return (
    <Modal
      open
      onClose={onClose}
      title={ar
        ? (decision === 'approved' ? 'اعتماد الطلب' : 'رفض الطلب')
        : (decision === 'approved' ? 'Approve Request' : 'Reject Request')
      }
    >
      <div className="space-y-4">
        <div className="rounded-lg bg-erp-workspace border border-erp-border p-3 text-sm">
          <div className="font-medium text-erp-text">{ar ? request.module : request.action_type}</div>
          {request.entity_number && (
            <div className="text-erp-muted mt-1">{request.entity_number}</div>
          )}
          {request.request_note && (
            <div className="text-erp-muted mt-1">{request.request_note}</div>
          )}
        </div>
        <div className="space-y-1">
          <label className="text-sm font-medium text-erp-text">
            {ar ? 'ملاحظات القرار (اختياري)' : 'Decision Note (optional)'}
          </label>
          <textarea
            rows={3}
            className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary resize-none"
            value={note}
            onChange={e => setNote(e.target.value)}
            placeholder={ar ? 'سبب القرار...' : 'Reason for decision...'}
          />
        </div>
        <div className="flex gap-2 justify-end">
          <button
            onClick={onClose}
            className="px-4 py-2 text-sm border border-erp-border rounded-lg hover:bg-gray-50"
          >
            {ar ? 'إلغاء' : 'Cancel'}
          </button>
          <button
            onClick={() => onConfirm(note)}
            disabled={saving}
            className={`px-4 py-2 text-sm text-white rounded-lg disabled:opacity-50 ${
              decision === 'approved'
                ? 'bg-green-600 hover:bg-green-700'
                : 'bg-red-600 hover:bg-red-700'
            }`}
          >
            {saving
              ? (ar ? 'جارٍ...' : 'Saving...')
              : decision === 'approved'
                ? (ar ? 'اعتماد' : 'Approve')
                : (ar ? 'رفض' : 'Reject')
            }
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function ApprovalsPage() {
  const { lang } = useLang();
  const { hasPermission } = useAuth();
  const ar = lang === 'ar';

  const [tab, setTab] = useState<Tab>('pending');
  const [requests, setRequests] = useState<ApprovalRequest[]>([]);
  const [rules, setRules] = useState<ApprovalRule[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const [decideModal, setDecideModal] = useState<{
    request: ApprovalRequest;
    decision: 'approved' | 'rejected';
  } | null>(null);

  const [filterStatus, setFilterStatus] = useState<ApprovalStatus | 'all'>('all');

  const canDecide = hasPermission('finance', 'edit') || hasPermission('admin', 'edit');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [reqs, ruleList] = await Promise.all([
        fetchApprovalRequests(),
        fetchApprovalRules(),
      ]);
      setRequests(reqs);
      setRules(ruleList);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const pending = requests.filter(r => r.status === 'pending');
  const filtered = filterStatus === 'all' ? requests : requests.filter(r => r.status === filterStatus);

  const handleDecide = async (note: string) => {
    if (!decideModal) return;
    setSaving(true);
    try {
      await decideApprovalRequest(decideModal.request.id, decideModal.decision, note);
      setDecideModal(null);
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleCancel = async (id: string) => {
    setSaving(true);
    try {
      await cancelApprovalRequest(id);
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleRule = async (rule: ApprovalRule) => {
    try {
      await saveApprovalRule({ id: rule.id, is_active: !rule.is_active });
      await load();
    } catch (e) {
      setMsg((e as Error).message);
    }
  };

  const requestCols = [
    {
      key: 'requested_at',
      header: ar ? 'التاريخ' : 'Date',
      render: (r: ApprovalRequest) => (
        <span className="text-xs text-erp-muted">{fmtDate(r.requested_at, ar)}</span>
      ),
    },
    {
      key: 'module',
      header: ar ? 'القسم' : 'Module',
      render: (r: ApprovalRequest) => (
        <span className="text-sm font-medium text-erp-text">{moduleLabel(r.module, ar)}</span>
      ),
    },
    {
      key: 'entity_number',
      header: ar ? 'المرجع' : 'Reference',
      render: (r: ApprovalRequest) => (
        <span className="text-sm font-mono">{r.entity_number ?? r.entity_id.slice(0, 8)}</span>
      ),
    },
    {
      key: 'request_note',
      header: ar ? 'ملاحظات' : 'Note',
      render: (r: ApprovalRequest) => (
        <span className="text-sm text-erp-muted">{r.request_note ?? '—'}</span>
      ),
    },
    {
      key: 'metadata',
      header: ar ? 'التفاصيل' : 'Details',
      render: (r: ApprovalRequest) => {
        const m = r.metadata as Record<string, unknown>;
        if (m.amount) return (
          <span className="text-sm font-medium tabular-nums">
            QAR {Number(m.amount).toLocaleString('en', { minimumFractionDigits: 2 })}
          </span>
        );
        if (m.percentage) return (
          <span className="text-sm font-medium tabular-nums">{String(m.percentage)}%</span>
        );
        return <span className="text-sm text-erp-muted">—</span>;
      },
    },
    {
      key: 'status',
      header: ar ? 'الحالة' : 'Status',
      render: (r: ApprovalRequest) => {
        const sc = statusConfig(r.status, ar);
        return (
          <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${sc.cls}`}>
            {sc.label}
          </span>
        );
      },
    },
    {
      key: 'actions',
      header: '',
      render: (r: ApprovalRequest) => {
        if (r.status !== 'pending') {
          return (
            <span className="text-xs text-erp-muted">
              {r.decided_at ? fmtDate(r.decided_at, ar) : null}
            </span>
          );
        }
        return (
          <div className="flex items-center gap-1 justify-end">
            {canDecide && (
              <>
                <button
                  onClick={() => setDecideModal({ request: r, decision: 'approved' })}
                  className="p-1.5 rounded hover:bg-green-50 text-green-600"
                  title={ar ? 'اعتماد' : 'Approve'}
                >
                  <CheckCircle size={16} />
                </button>
                <button
                  onClick={() => setDecideModal({ request: r, decision: 'rejected' })}
                  className="p-1.5 rounded hover:bg-red-50 text-red-600"
                  title={ar ? 'رفض' : 'Reject'}
                >
                  <XCircle size={16} />
                </button>
              </>
            )}
            <button
              onClick={() => handleCancel(r.id)}
              className="p-1.5 rounded hover:bg-gray-50 text-erp-muted"
              title={ar ? 'إلغاء' : 'Cancel'}
            >
              <XCircle size={14} />
            </button>
          </div>
        );
      },
    },
  ];

  const ruleCols = [
    {
      key: 'module',
      header: ar ? 'القسم' : 'Module',
      render: (r: ApprovalRule) => (
        <span className="text-sm font-medium">{moduleLabel(r.module, ar)}</span>
      ),
    },
    {
      key: 'label',
      header: ar ? 'الوصف' : 'Description',
      render: (r: ApprovalRule) => (
        <span className="text-sm">{ar ? r.label_ar : r.label}</span>
      ),
    },
    {
      key: 'condition',
      header: ar ? 'الشرط' : 'Condition',
      render: (r: ApprovalRule) => {
        if (!r.condition_key) return <span className="text-sm text-erp-muted">{ar ? 'دائماً' : 'Always'}</span>;
        const unit = r.condition_key === 'percentage' ? '%' : ' QAR';
        return (
          <span className="text-sm tabular-nums">
            {r.condition_key === 'percentage' ? '>' : '>'}{' '}
            {r.min_threshold}{unit}
          </span>
        );
      },
    },
    {
      key: 'required_role',
      header: ar ? 'المعتمد' : 'Approver',
      render: (r: ApprovalRule) => (
        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-erp-primary/10 text-erp-primary capitalize">
          {r.required_role}
        </span>
      ),
    },
    {
      key: 'is_active',
      header: ar ? 'مفعّل' : 'Active',
      render: (r: ApprovalRule) => (
        <button
          onClick={() => handleToggleRule(r)}
          disabled={!canDecide}
          className={`w-10 h-5 rounded-full transition-colors ${r.is_active ? 'bg-green-500' : 'bg-gray-300'} disabled:cursor-not-allowed`}
        >
          <span className={`block w-4 h-4 mx-0.5 rounded-full bg-white shadow transition-transform ${r.is_active ? 'translate-x-5' : 'translate-x-0'}`} />
        </button>
      ),
    },
  ];

  return (
    <div className="p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-erp-text">
            {ar ? 'الاعتمادات والموافقات' : 'Approvals'}
          </h1>
          <p className="text-sm text-erp-muted mt-0.5">
            {ar ? 'إدارة طلبات الاعتماد وقواعد الصلاحيات' : 'Manage approval requests and rules'}
          </p>
        </div>
        {pending.length > 0 && (
          <span className="flex items-center gap-1.5 bg-yellow-50 text-yellow-700 border border-yellow-200 px-3 py-1.5 rounded-full text-sm font-medium">
            <Clock size={14} />
            {pending.length} {ar ? 'بانتظار الاعتماد' : 'pending'}
          </span>
        )}
      </div>

      {msg && (
        <div className="bg-red-50 border border-red-200 text-red-700 text-sm rounded-lg px-4 py-2 flex items-center gap-2">
          <AlertTriangle size={14} />
          {msg}
          <button onClick={() => setMsg('')} className="ms-auto text-red-400 hover:text-red-600">×</button>
        </div>
      )}

      {/* Stats */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {([
          { label: ar ? 'بانتظار الاعتماد' : 'Pending',   count: requests.filter(r => r.status === 'pending').length,   cls: 'text-yellow-600' },
          { label: ar ? 'معتمد'            : 'Approved',  count: requests.filter(r => r.status === 'approved').length,  cls: 'text-green-600' },
          { label: ar ? 'مرفوض'            : 'Rejected',  count: requests.filter(r => r.status === 'rejected').length,  cls: 'text-red-600' },
          { label: ar ? 'الإجمالي'          : 'Total',     count: requests.length,                                        cls: 'text-erp-primary' },
        ] as const).map(s => (
          <div key={s.label} className="bg-white rounded-xl border border-erp-border p-4">
            <div className={`text-2xl font-bold tabular-nums ${s.cls}`}>{s.count}</div>
            <div className="text-xs text-erp-muted mt-1">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <div className="flex gap-1 border-b border-erp-border">
        {([
          { key: 'pending' as Tab, label: ar ? 'معلقة' : 'Pending', badge: pending.length },
          { key: 'all' as Tab,     label: ar ? 'الكل'  : 'All Requests', badge: null },
          { key: 'rules' as Tab,   label: ar ? 'قواعد الاعتماد' : 'Approval Rules', badge: null },
        ]).map(({ key, label, badge }) => (
          <button
            key={key}
            onClick={() => setTab(key)}
            className={`flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
              tab === key
                ? 'border-erp-primary text-erp-primary'
                : 'border-transparent text-erp-muted hover:text-erp-text'
            }`}
          >
            {label}
            {badge != null && badge > 0 && (
              <span className="bg-yellow-100 text-yellow-700 text-xs px-1.5 py-0.5 rounded-full">
                {badge}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Content */}
      {tab === 'pending' && (
        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          {pending.length === 0 && !loading ? (
            <EmptyState
              icon={CheckCircle}
              title={ar ? 'لا توجد طلبات معلقة' : 'No pending approvals'}
              description={ar ? 'جميع الطلبات تمت معالجتها' : 'All requests have been processed'}
            />
          ) : (
            <DataTable columns={requestCols} data={pending} keyField="id" loading={loading} />
          )}
        </div>
      )}

      {tab === 'all' && (
        <div className="space-y-3">
          {/* Filter */}
          <div className="flex items-center gap-2">
            <span className="text-sm text-erp-muted">{ar ? 'الحالة:' : 'Status:'}</span>
            {(['all', 'pending', 'approved', 'rejected', 'cancelled'] as const).map(s => (
              <button
                key={s}
                onClick={() => setFilterStatus(s)}
                className={`px-3 py-1 text-xs rounded-full border transition-colors ${
                  filterStatus === s
                    ? 'bg-erp-primary text-white border-erp-primary'
                    : 'border-erp-border text-erp-muted hover:border-erp-primary hover:text-erp-primary'
                }`}
              >
                {s === 'all' ? (ar ? 'الكل' : 'All')
                  : statusConfig(s as ApprovalStatus, ar).label}
              </button>
            ))}
          </div>
          <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
            <DataTable columns={requestCols} data={filtered} keyField="id" loading={loading} />
          </div>
        </div>
      )}

      {tab === 'rules' && (
        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          <div className="px-4 py-3 border-b border-erp-border flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-erp-text">
                {ar ? 'قواعد الاعتماد' : 'Approval Rules'}
              </h3>
              <p className="text-xs text-erp-muted mt-0.5">
                {ar ? 'تحديد العمليات التي تتطلب اعتماداً مسبقاً' : 'Define which operations require prior approval'}
              </p>
            </div>
          </div>
          <DataTable columns={ruleCols} data={rules} keyField="id" loading={loading} />
        </div>
      )}

      {/* Decide Modal */}
      {decideModal && (
        <DecideModal
          request={decideModal.request}
          decision={decideModal.decision}
          onConfirm={handleDecide}
          onClose={() => setDecideModal(null)}
          saving={saving}
          ar={ar}
        />
      )}
    </div>
  );
}
