import { useState, useEffect } from 'react';
import { useParams, Link } from 'wouter';
import {
  ArrowLeft, Plus, Pencil, Trash2, Star, Mail,
  MessageSquare, Calendar, FileText, CheckSquare,
  PhoneCall,
} from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { EmptyState } from '../../components/ui/EmptyState';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';
import { fetchCustomer } from '../../api/customers';
import { fetchContacts, upsertContact, deleteContact, setPrimaryContact } from '../../api/contacts';
import { fetchActivities, createActivity, deleteActivity } from '../../api/activities';
import { fmtQAR } from '../../lib/format';
import type { Customer, CustomerContact, CustomerActivity, ActivityType } from '../../api/types';

type TabId = 'profile' | 'contacts' | 'activities';

const ACTIVITY_TYPES: { value: ActivityType; labelEn: string; labelAr: string; icon: React.ElementType }[] = [
  { value: 'call',      labelEn: 'Phone Call',  labelAr: 'مكالمة هاتفية', icon: PhoneCall },
  { value: 'email',     labelEn: 'Email',       labelAr: 'بريد إلكتروني', icon: Mail },
  { value: 'meeting',   labelEn: 'Meeting',     labelAr: 'اجتماع',         icon: Calendar },
  { value: 'note',      labelEn: 'Note',        labelAr: 'ملاحظة',         icon: FileText },
  { value: 'task',      labelEn: 'Task',        labelAr: 'مهمة',           icon: CheckSquare },
  { value: 'whatsapp',  labelEn: 'WhatsApp',    labelAr: 'واتساب',         icon: MessageSquare },
];

function activityLabel(type: ActivityType, ar: boolean) {
  const found = ACTIVITY_TYPES.find(t => t.value === type);
  return found ? (ar ? found.labelAr : found.labelEn) : type;
}

function activityIcon(type: ActivityType) {
  return ACTIVITY_TYPES.find(t => t.value === type)?.icon ?? FileText;
}

function fmtDateTime(iso: string, ar: boolean) {
  return new Date(iso).toLocaleString(ar ? 'ar-QA' : 'en-GB', {
    year: 'numeric', month: 'short', day: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

// ─── Profile Tab ──────────────────────────────────────────────────────────────
function ProfileTab({ customer, ar }: { customer: Customer; ar: boolean }) {
  const field = (label: string, labelAr: string, value: React.ReactNode) => (
    value ? (
      <div key={label} className="py-3 border-b border-erp-border last:border-0 flex items-start gap-4">
        <span className="w-40 flex-shrink-0 text-xs text-erp-muted text-start">{ar ? labelAr : label}</span>
        <span className="text-sm text-erp-text text-start">{value}</span>
      </div>
    ) : null
  );
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
      <div className="bg-white rounded-xl border border-erp-border p-6">
        <h3 className="text-sm font-semibold text-erp-text mb-4">{ar ? 'معلومات أساسية' : 'Basic Information'}</h3>
        {field('Customer #',    'رقم العميل',           customer.customer_number)}
        {field('Type',          'النوع',                customer.type === 'business' ? (ar ? 'شركة' : 'Business') : (ar ? 'فرد' : 'Individual'))}
        {field('Status',        'الحالة',               <StatusPill status={customer.is_active ? 'active' : 'inactive'} lang={ar ? 'ar' : 'en'} />)}
        {field('Phone',         'الهاتف',               customer.phone)}
        {field('Email',         'البريد الإلكتروني',   customer.email)}
        {field('CR Number',     'رقم السجل التجاري',   customer.cr_number)}
        {field('VAT Number',    'الرقم الضريبي',       customer.vat_number)}
      </div>
      <div className="bg-white rounded-xl border border-erp-border p-6">
        <h3 className="text-sm font-semibold text-erp-text mb-4">{ar ? 'الشروط التجارية' : 'Commercial Terms'}</h3>
        {field('Credit Limit',   'حد الائتمان',   fmtQAR(customer.credit_limit))}
        {field('Payment Terms',  'شروط الدفع',   ar ? `${customer.payment_terms} يوم` : `${customer.payment_terms} days`)}
        {field('City',           'المدينة',       customer.city)}
        {field('Country',        'الدولة',        customer.country)}
        {customer.address_line1 && field('Address', 'العنوان', [customer.address_line1, customer.address_line2].filter(Boolean).join(', '))}
        {customer.notes && field('Notes', 'ملاحظات', customer.notes)}
      </div>
    </div>
  );
}

// ─── Contacts Tab ─────────────────────────────────────────────────────────────
function ContactsTab({ customerId, ar }: { customerId: string; ar: boolean }) {
  const { lang } = useLang();
  const [contacts, setContacts] = useState<CustomerContact[]>([]);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Partial<CustomerContact>>({});
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    fetchContacts(customerId).then(setContacts).catch(e => setMsg(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, [customerId]);

  const openNew = () => {
    setEditing({ customer_id: customerId, is_primary: false });
    setDrawerOpen(true);
  };
  const openEdit = (c: CustomerContact) => { setEditing(c); setDrawerOpen(true); };

  const handleSave = async () => {
    if (!editing.full_name?.trim()) return;
    setSaving(true);
    try {
      await upsertContact({ ...editing, customer_id: customerId });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try { await deleteContact(deleteId); setDeleteId(null); load(); }
    catch (e: any) { setMsg(e.message); }
    finally { setDeleting(false); }
  };

  const handleSetPrimary = async (c: CustomerContact) => {
    try { await setPrimaryContact(c.id, customerId); load(); }
    catch (e: any) { setMsg(e.message); }
  };

  const columns: Column<CustomerContact>[] = [
    {
      key: 'full_name', header: ar ? 'الاسم' : 'Name',
      render: c => (
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-full bg-erp-primary/10 text-erp-primary flex items-center justify-center text-xs font-semibold flex-shrink-0">
            {c.full_name[0]?.toUpperCase()}
          </div>
          <div>
            <p className="text-sm font-medium text-erp-text">{c.full_name}</p>
            {c.job_title && <p className="text-xs text-erp-muted">{c.job_title}</p>}
          </div>
          {c.is_primary && (
            <span className="text-xs bg-erp-gold/20 text-erp-gold px-1.5 py-0.5 rounded font-medium ms-1">
              {ar ? 'رئيسي' : 'Primary'}
            </span>
          )}
        </div>
      ),
    },
    {
      key: 'phone', header: ar ? 'الهاتف' : 'Phone',
      render: c => c.phone ? (
        <a href={`tel:${c.phone}`} className="text-sm text-erp-primary hover:underline">{c.phone}</a>
      ) : <span className="text-erp-muted text-xs">—</span>,
    },
    {
      key: 'email', header: ar ? 'البريد' : 'Email',
      render: c => c.email ? (
        <span className="text-sm text-erp-text truncate max-w-[180px] block">{c.email}</span>
      ) : <span className="text-erp-muted text-xs">—</span>,
    },
    {
      key: 'actions', header: '',
      render: c => (
        <div className="flex items-center gap-1 justify-end">
          {!c.is_primary && (
            <button
              onClick={() => handleSetPrimary(c)}
              title={ar ? 'تعيين كرئيسي' : 'Set as primary'}
              className="p-1.5 text-erp-muted hover:text-erp-gold rounded"
            >
              <Star size={14} />
            </button>
          )}
          <button onClick={() => openEdit(c)} className="p-1.5 text-erp-muted hover:text-erp-primary rounded">
            <Pencil size={14} />
          </button>
          <button onClick={() => setDeleteId(c.id)} className="p-1.5 text-erp-muted hover:text-red-600 rounded">
            <Trash2 size={14} />
          </button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {msg && <p className="text-xs text-red-600">{msg}</p>}
      <div className="flex justify-end">
        <button
          onClick={openNew}
          className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium"
        >
          <Plus size={16} />
          {ar ? 'إضافة جهة اتصال' : 'Add Contact'}
        </button>
      </div>
      <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
        <DataTable
          columns={columns}
          data={contacts}
          keyField="id"
          loading={loading}
          emptyMessage={ar ? 'لا توجد جهات اتصال بعد' : 'No contacts yet'}
        />
      </div>

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={editing.id ? (ar ? 'تعديل جهة الاتصال' : 'Edit Contact') : (ar ? 'إضافة جهة اتصال' : 'Add Contact')}
      >
        <div className="space-y-4 p-4">
          <FormField as="custom" label={ar ? 'الاسم الكامل' : 'Full Name'} required>
            <input
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              value={editing.full_name ?? ''}
              onChange={e => setEditing(p => ({ ...p, full_name: e.target.value }))}
            />
          </FormField>
          <FormField as="custom" label={ar ? 'المسمى الوظيفي' : 'Job Title'}>
            <input
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              value={editing.job_title ?? ''}
              onChange={e => setEditing(p => ({ ...p, job_title: e.target.value }))}
            />
          </FormField>
          <FormField as="custom" label={ar ? 'الهاتف' : 'Phone'}>
            <input
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              value={editing.phone ?? ''}
              onChange={e => setEditing(p => ({ ...p, phone: e.target.value }))}
            />
          </FormField>
          <FormField as="custom" label={ar ? 'البريد الإلكتروني' : 'Email'}>
            <input
              type="email"
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              value={editing.email ?? ''}
              onChange={e => setEditing(p => ({ ...p, email: e.target.value }))}
            />
          </FormField>
          <label className="flex items-center gap-2 text-sm cursor-pointer">
            <input
              type="checkbox"
              checked={editing.is_primary ?? false}
              onChange={e => setEditing(p => ({ ...p, is_primary: e.target.checked }))}
              className="w-4 h-4 accent-erp-primary"
            />
            {ar ? 'جهة الاتصال الرئيسية' : 'Primary contact'}
          </label>
          <div className="flex justify-end gap-3 pt-2">
            <button
              onClick={() => setDrawerOpen(false)}
              className="border border-erp-border text-erp-text px-4 py-2 rounded-lg text-sm"
            >
              {t('common.cancel', lang)}
            </button>
            <button
              onClick={handleSave}
              disabled={saving || !editing.full_name?.trim()}
              className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm disabled:opacity-50"
            >
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {t('common.saving', lang)}
                </span>
              ) : t('common.save', lang)}
            </button>
          </div>
        </div>
      </Drawer>

      <ConfirmDialog
        open={!!deleteId}
        title={ar ? 'حذف جهة الاتصال' : 'Delete Contact'}
        message={ar ? 'هل أنت متأكد من حذف جهة الاتصال؟' : 'Are you sure you want to delete this contact?'}
        confirmLabel={ar ? 'حذف' : 'Delete'}
        onConfirm={handleDelete}
        onClose={() => setDeleteId(null)}
        loading={deleting}
      />
    </div>
  );
}

// ─── Activities Tab ───────────────────────────────────────────────────────────
function ActivitiesTab({ customerId, ar }: { customerId: string; ar: boolean }) {
  const { lang } = useLang();
  const [activities, setActivities] = useState<CustomerActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [form, setForm] = useState<Partial<CustomerActivity>>({});
  const [saving, setSaving] = useState(false);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [msg, setMsg] = useState('');

  const load = () => {
    setLoading(true);
    fetchActivities(customerId).then(setActivities).catch(e => setMsg(e.message)).finally(() => setLoading(false));
  };
  useEffect(load, [customerId]);

  const openNew = () => {
    setForm({
      customer_id: customerId,
      activity_type: 'note',
      activity_date: new Date().toISOString().slice(0, 16),
    });
    setDrawerOpen(true);
  };

  const handleSave = async () => {
    if (!form.subject?.trim()) return;
    setSaving(true);
    try {
      await createActivity({ ...form, customer_id: customerId });
      setDrawerOpen(false);
      load();
    } catch (e: any) { setMsg(e.message); }
    finally { setSaving(false); }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    setDeleting(true);
    try { await deleteActivity(deleteId); setDeleteId(null); load(); }
    catch (e: any) { setMsg(e.message); }
    finally { setDeleting(false); }
  };

  return (
    <div className="space-y-4">
      {msg && <p className="text-xs text-red-600">{msg}</p>}
      <div className="flex justify-end">
        <button
          onClick={openNew}
          className="flex items-center gap-2 bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium"
        >
          <Plus size={16} />
          {ar ? 'تسجيل نشاط' : 'Log Activity'}
        </button>
      </div>

      {loading ? (
        <div className="bg-white rounded-xl border border-erp-border p-8 flex justify-center">
          <div className="w-6 h-6 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" />
        </div>
      ) : activities.length === 0 ? (
        <div className="bg-white rounded-xl border border-erp-border">
          <EmptyState
            icon={FileText}
            title={ar ? 'لا توجد أنشطة بعد' : 'No activities yet'}
            description={ar ? 'سجّل أول نشاط مع هذا العميل' : 'Log the first activity with this customer'}
            action={
              <button
                onClick={openNew}
                className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm font-medium"
              >
                {ar ? 'تسجيل نشاط' : 'Log Activity'}
              </button>
            }
          />
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-erp-border overflow-hidden">
          <div className="divide-y divide-erp-border">
            {activities.map(act => {
              const Icon = activityIcon(act.activity_type);
              return (
                <div key={act.id} className="p-4 flex items-start gap-4 hover:bg-gray-50">
                  <div className="w-9 h-9 rounded-full bg-erp-primary/10 text-erp-primary flex items-center justify-center flex-shrink-0 mt-0.5">
                    <Icon size={16} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-0.5">
                      <span className="text-xs font-medium text-erp-primary bg-erp-primary/10 px-2 py-0.5 rounded">
                        {activityLabel(act.activity_type, ar)}
                      </span>
                      <span className="text-xs text-erp-muted">{fmtDateTime(act.activity_date, ar)}</span>
                    </div>
                    <p className="text-sm font-medium text-erp-text">{act.subject}</p>
                    {act.body && <p className="text-xs text-erp-muted mt-1 leading-relaxed">{act.body}</p>}
                    {act.employees && (
                      <p className="text-xs text-erp-muted mt-1">
                        {ar ? 'بواسطة:' : 'By:'} {ar ? (act.employees.full_name_ar || act.employees.full_name) : act.employees.full_name}
                      </p>
                    )}
                  </div>
                  <button
                    onClick={() => setDeleteId(act.id)}
                    className="p-1.5 text-erp-muted hover:text-red-600 rounded flex-shrink-0"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      <Drawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        title={ar ? 'تسجيل نشاط' : 'Log Activity'}
      >
        <div className="space-y-4 p-4">
          <FormField as="custom" label={ar ? 'نوع النشاط' : 'Activity Type'} required>
            <select
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary bg-white"
              value={form.activity_type ?? 'note'}
              onChange={e => setForm(p => ({ ...p, activity_type: e.target.value as ActivityType }))}
            >
              {ACTIVITY_TYPES.map(at => (
                <option key={at.value} value={at.value}>{ar ? at.labelAr : at.labelEn}</option>
              ))}
            </select>
          </FormField>
          <FormField as="custom" label={ar ? 'الموضوع' : 'Subject'} required>
            <input
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              value={form.subject ?? ''}
              onChange={e => setForm(p => ({ ...p, subject: e.target.value }))}
            />
          </FormField>
          <FormField as="custom" label={ar ? 'التاريخ والوقت' : 'Date & Time'}>
            <input
              type="datetime-local"
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary"
              value={form.activity_date?.slice(0, 16) ?? ''}
              onChange={e => setForm(p => ({ ...p, activity_date: e.target.value }))}
            />
          </FormField>
          <FormField as="custom" label={ar ? 'الملاحظات' : 'Notes'}>
            <textarea
              rows={4}
              className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-erp-primary resize-none"
              value={form.body ?? ''}
              onChange={e => setForm(p => ({ ...p, body: e.target.value }))}
            />
          </FormField>
          <div className="flex justify-end gap-3 pt-2">
            <button
              onClick={() => setDrawerOpen(false)}
              className="border border-erp-border text-erp-text px-4 py-2 rounded-lg text-sm"
            >
              {t('common.cancel', lang)}
            </button>
            <button
              onClick={handleSave}
              disabled={saving || !form.subject?.trim()}
              className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm disabled:opacity-50"
            >
              {saving ? (
                <span className="flex items-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {t('common.saving', lang)}
                </span>
              ) : (ar ? 'تسجيل' : 'Log')}
            </button>
          </div>
        </div>
      </Drawer>

      <ConfirmDialog
        open={!!deleteId}
        title={ar ? 'حذف النشاط' : 'Delete Activity'}
        message={ar ? 'هل أنت متأكد من حذف هذا النشاط؟' : 'Are you sure you want to delete this activity?'}
        confirmLabel={ar ? 'حذف' : 'Delete'}
        onConfirm={handleDelete}
        onClose={() => setDeleteId(null)}
        loading={deleting}
      />
    </div>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────
export function CustomerDetail() {
  const { isAr: ar } = useLang();
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [customer, setCustomer] = useState<Customer | null>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<TabId>('profile');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (!id) return;
    setLoading(true);
    fetchCustomer(id)
      .then(c => setCustomer(c))
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  const tabs: { id: TabId; labelEn: string; labelAr: string }[] = [
    { id: 'profile',    labelEn: 'Profile',       labelAr: 'الملف الشخصي' },
    { id: 'contacts',   labelEn: 'Contacts',      labelAr: 'جهات الاتصال' },
    { id: 'activities', labelEn: 'Activity Log',  labelAr: 'سجل النشاط' },
  ];

  const title = customer ? (ar ? (customer.name_ar || customer.name) : customer.name) : (ar ? 'تفاصيل العميل' : 'Customer Detail');

  return (
    <Shell title={title}>
      <div className="p-6 space-y-6">
        {/* Header */}
        <div className="flex items-start gap-4">
          <Link href="/erp/customers">
            <a className="mt-1 p-2 text-erp-muted hover:text-erp-primary hover:bg-erp-primary/10 rounded-lg transition-colors">
              <ArrowLeft size={18} />
            </a>
          </Link>
          <div className="flex-1">
            {loading ? (
              <div className="h-7 w-48 bg-gray-200 rounded animate-pulse" />
            ) : customer ? (
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="text-xl font-bold text-erp-text">
                  {ar ? (customer.name_ar || customer.name) : customer.name}
                </h1>
                <span className="font-mono text-xs bg-erp-primary/10 text-erp-primary px-2 py-0.5 rounded">
                  {customer.customer_number}
                </span>
                <StatusPill status={customer.is_active ? 'active' : 'inactive'} lang={ar ? 'ar' : 'en'} />
              </div>
            ) : (
              <p className="text-sm text-red-600">{msg || (ar ? 'العميل غير موجود' : 'Customer not found')}</p>
            )}
          </div>
        </div>

        {customer && (
          <>
            {/* Tabs */}
            <div className="border-b border-erp-border">
              <div className="flex gap-1 -mb-px">
                {tabs.map(tb => (
                  <button
                    key={tb.id}
                    onClick={() => setTab(tb.id)}
                    className={`px-4 py-2.5 text-sm font-medium border-b-2 transition-colors ${
                      tab === tb.id
                        ? 'border-erp-primary text-erp-primary'
                        : 'border-transparent text-erp-muted hover:text-erp-text'
                    }`}
                  >
                    {ar ? tb.labelAr : tb.labelEn}
                  </button>
                ))}
              </div>
            </div>

            {/* Tab content */}
            {tab === 'profile'    && <ProfileTab    customer={customer} ar={ar} />}
            {tab === 'contacts'   && <ContactsTab   customerId={id!} ar={ar} />}
            {tab === 'activities' && <ActivitiesTab customerId={id!} ar={ar} />}
          </>
        )}
      </div>
    </Shell>
  );
}
