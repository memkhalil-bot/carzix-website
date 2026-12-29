import { useEffect, useState } from 'react';
import { Edit2, Calculator } from 'lucide-react';
import { Shell } from '../../components/layout/Shell';
import { DataTable, type Column } from '../../components/ui/DataTable';
import { StatusPill } from '../../components/ui/StatusPill';
import { SearchBar } from '../../components/ui/SearchBar';
import { Drawer } from '../../components/ui/Drawer';
import { FormField } from '../../components/ui/FormField';
import { Modal } from '../../components/ui/Modal';
import { useAuth } from '../../contexts/AuthContext';
import { useLang } from '../../contexts/LangContext';
import {
  fetchEmployeesHR, updateEmployeeSalary, fetchGratuity,
  type EmployeeHR,
} from '../../api/hr';
import { fmtQAR, fmtDate } from '../../lib/format';

export function EmployeeHRList() {
  const { lang, isAr } = useLang();
  const ar = isAr;
  const { hasPermission } = useAuth();

  const [rows, setRows] = useState<EmployeeHR[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [editing, setEditing] = useState<EmployeeHR | null>(null);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [gratuity, setGratuity] = useState<{ years_service: number; gratuity_amount: number } | null>(null);
  const [gratuityTarget, setGratuityTarget] = useState<EmployeeHR | null>(null);

  const [form, setForm] = useState({
    department: '', job_title: '', job_title_ar: '', contract_type: 'full_time',
    nationality: '', iqama_number: '', iqama_expiry: '', passport_number: '', passport_expiry: '',
    bank_name: '', bank_iban: '',
    basic_salary: '', housing_allowance: '', transport_allowance: '', phone_allowance: '', other_allowances: '',
  });

  const load = () => {
    setLoading(true);
    fetchEmployeesHR()
      .then(setRows)
      .catch(e => setMsg(e.message))
      .finally(() => setLoading(false));
  };
  useEffect(load, []);

  const filtered = rows.filter(r => {
    const q = search.toLowerCase();
    return !q || r.full_name.toLowerCase().includes(q) || r.employee_number.toLowerCase().includes(q) || (r.department ?? '').toLowerCase().includes(q);
  });

  const openEdit = (emp: EmployeeHR) => {
    setEditing(emp);
    setForm({
      department: emp.department ?? '',
      job_title: emp.job_title ?? '',
      job_title_ar: (emp as any).job_title_ar ?? '',
      contract_type: emp.contract_type ?? 'full_time',
      nationality: emp.nationality ?? '',
      iqama_number: emp.iqama_number ?? '',
      iqama_expiry: emp.iqama_expiry ?? '',
      passport_number: emp.passport_number ?? '',
      passport_expiry: emp.passport_expiry ?? '',
      bank_name: emp.bank_name ?? '',
      bank_iban: emp.bank_iban ?? '',
      basic_salary: emp.basic_salary != null ? String(emp.basic_salary) : '',
      housing_allowance: emp.housing_allowance != null ? String(emp.housing_allowance) : '',
      transport_allowance: emp.transport_allowance != null ? String(emp.transport_allowance) : '',
      phone_allowance: emp.phone_allowance != null ? String(emp.phone_allowance) : '',
      other_allowances: emp.other_allowances != null ? String(emp.other_allowances) : '',
    });
  };

  const handleSave = async () => {
    if (!editing || !hasPermission("employees","edit")) return;
    setSaving(true);
    try {
      await updateEmployeeSalary(editing.id, {
        department: form.department || null,
        job_title: form.job_title || null,
        job_title_ar: form.job_title_ar || null,
        contract_type: form.contract_type || null,
        nationality: form.nationality || null,
        iqama_number: form.iqama_number || null,
        iqama_expiry: form.iqama_expiry || null,
        passport_number: form.passport_number || null,
        passport_expiry: form.passport_expiry || null,
        bank_name: form.bank_name || null,
        bank_iban: form.bank_iban || null,
        basic_salary: form.basic_salary ? parseFloat(form.basic_salary) : null,
        housing_allowance: form.housing_allowance ? parseFloat(form.housing_allowance) : 0,
        transport_allowance: form.transport_allowance ? parseFloat(form.transport_allowance) : 0,
        phone_allowance: form.phone_allowance ? parseFloat(form.phone_allowance) : 0,
        other_allowances: form.other_allowances ? parseFloat(form.other_allowances) : 0,
      });
      setEditing(null);
      load();
    } catch (e: any) {
      setMsg(e.message);
    } finally {
      setSaving(false);
    }
  };

  const openGratuity = async (emp: EmployeeHR) => {
    setGratuityTarget(emp);
    setGratuity(null);
    try {
      const g = await fetchGratuity(emp.id);
      setGratuity(g);
    } catch (e: any) {
      setMsg(e.message);
    }
  };

  const gross = (emp: EmployeeHR) =>
    (emp.basic_salary ?? 0) + (emp.housing_allowance ?? 0) + (emp.transport_allowance ?? 0) + (emp.phone_allowance ?? 0) + (emp.other_allowances ?? 0);

  const cols: Column<EmployeeHR>[] = [
    { key: 'employee_number', header: ar ? 'الرقم' : '#', render: r => <span className="font-mono text-xs text-erp-muted">{r.employee_number}</span> },
    { key: 'full_name', header: ar ? 'الموظف' : 'Employee', render: r => <div><div className="font-medium">{ar && r.full_name_ar ? r.full_name_ar : r.full_name}</div><div className="text-xs text-erp-muted">{r.job_title}</div></div> },
    { key: 'department', header: ar ? 'القسم' : 'Department', render: r => r.department ?? '—' },
    { key: 'status', header: ar ? 'الحالة' : 'Status', render: r => <StatusPill status={r.status} lang={lang} /> },
    { key: 'gross', header: ar ? 'الراتب الإجمالي' : 'Gross Salary', className: 'text-end tabular-nums', render: r => gross(r) > 0 ? fmtQAR(gross(r)) : '—' },
    { key: 'iqama_expiry', header: ar ? 'انتهاء الإقامة' : 'Iqama Expiry', render: r => r.iqama_expiry ? fmtDate(r.iqama_expiry) : '—' },
    {
      key: 'actions', header: '',
      render: r => (
        <div className="flex items-center gap-2 justify-end">
          <button onClick={() => openGratuity(r)} className="p-1 hover:text-erp-primary text-erp-muted" title={ar ? 'مكافأة نهاية الخدمة' : 'Gratuity'}>
            <Calculator className="w-4 h-4" />
          </button>
          <button disabled={!hasPermission("employees","edit")} onClick={() => openEdit(r)} className="p-1 hover:text-erp-primary text-erp-muted">
            <Edit2 className="w-4 h-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <Shell title={ar ? 'بيانات الموظفين' : 'Employee Records'}>
      <div className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <h1 className="text-2xl font-bold text-erp-text">{ar ? 'بيانات الموظفين' : 'Employee Records'}</h1>
          <SearchBar value={search} onChange={setSearch} placeholder={ar ? 'بحث...' : 'Search...'} />
        </div>

        {msg && <div className="text-sm text-red-600 bg-red-50 rounded-lg px-4 py-2">{msg}</div>}

        <div className="bg-white rounded-xl border border-erp-border">
          <DataTable columns={cols} data={filtered} loading={loading} keyField="id" lang={lang} defaultPageSize={25}
            emptyMessage={ar ? 'لا يوجد موظفون' : 'No employees found'} />
        </div>
      </div>

      {/* Edit HR details drawer */}
      <Drawer open={!!editing} onClose={() => setEditing(null)} title={ar ? 'تعديل بيانات الموظف' : 'Edit Employee HR Data'}>
        {editing && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <FormField as="custom" label={ar ? 'المسمى الوظيفي (EN)' : 'Job Title (EN)'}>
                <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.job_title} onChange={e => setForm(p => ({ ...p, job_title: e.target.value }))} />
              </FormField>
              <FormField as="custom" label={ar ? 'المسمى الوظيفي (AR)' : 'Job Title (AR)'}>
                <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" dir="rtl" value={form.job_title_ar} onChange={e => setForm(p => ({ ...p, job_title_ar: e.target.value }))} />
              </FormField>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <FormField as="custom" label={ar ? 'القسم' : 'Department'}>
                <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.department} onChange={e => setForm(p => ({ ...p, department: e.target.value }))} />
              </FormField>
              <FormField as="select" label={ar ? 'نوع العقد' : 'Contract Type'} value={form.contract_type} onChange={e => setForm(p => ({ ...p, contract_type: e.target.value }))}>
                <option value="full_time">{ar ? 'دوام كامل' : 'Full Time'}</option>
                <option value="part_time">{ar ? 'دوام جزئي' : 'Part Time'}</option>
                <option value="contract">{ar ? 'عقد' : 'Contract'}</option>
                <option value="temporary">{ar ? 'مؤقت' : 'Temporary'}</option>
              </FormField>
            </div>

            <div className="pt-2 border-t border-erp-border">
              <p className="text-xs font-semibold text-erp-muted uppercase tracking-wide mb-3">{ar ? 'الراتب والبدلات (شهرياً - QAR)' : 'Salary & Allowances (Monthly – QAR)'}</p>
              <div className="grid grid-cols-2 gap-4">
                {[
                  { key: 'basic_salary', labelAr: 'الراتب الأساسي', labelEn: 'Basic Salary' },
                  { key: 'housing_allowance', labelAr: 'بدل السكن', labelEn: 'Housing Allowance' },
                  { key: 'transport_allowance', labelAr: 'بدل النقل', labelEn: 'Transport Allowance' },
                  { key: 'phone_allowance', labelAr: 'بدل الهاتف', labelEn: 'Phone Allowance' },
                  { key: 'other_allowances', labelAr: 'بدلات أخرى', labelEn: 'Other Allowances' },
                ].map(f => (
                  <FormField key={f.key} as="custom" label={ar ? f.labelAr : f.labelEn}>
                    <input type="number" min="0" step="0.01" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm text-end"
                      value={(form as any)[f.key]}
                      onChange={e => setForm(p => ({ ...p, [f.key]: e.target.value }))} />
                  </FormField>
                ))}
              </div>
            </div>

            <div className="pt-2 border-t border-erp-border">
              <p className="text-xs font-semibold text-erp-muted uppercase tracking-wide mb-3">{ar ? 'المعلومات الوثائقية' : 'Compliance & Documents'}</p>
              <div className="grid grid-cols-2 gap-4">
                <FormField as="custom" label={ar ? 'الجنسية' : 'Nationality'}>
                  <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.nationality} onChange={e => setForm(p => ({ ...p, nationality: e.target.value }))} />
                </FormField>
                <FormField as="custom" label={ar ? 'رقم الإقامة' : 'Iqama Number'}>
                  <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.iqama_number} onChange={e => setForm(p => ({ ...p, iqama_number: e.target.value }))} />
                </FormField>
                <FormField as="custom" label={ar ? 'انتهاء الإقامة' : 'Iqama Expiry'}>
                  <input type="date" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.iqama_expiry} onChange={e => setForm(p => ({ ...p, iqama_expiry: e.target.value }))} />
                </FormField>
                <FormField as="custom" label={ar ? 'رقم جواز السفر' : 'Passport Number'}>
                  <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.passport_number} onChange={e => setForm(p => ({ ...p, passport_number: e.target.value }))} />
                </FormField>
                <FormField as="custom" label={ar ? 'انتهاء الجواز' : 'Passport Expiry'}>
                  <input type="date" className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.passport_expiry} onChange={e => setForm(p => ({ ...p, passport_expiry: e.target.value }))} />
                </FormField>
              </div>
            </div>

            <div className="pt-2 border-t border-erp-border">
              <p className="text-xs font-semibold text-erp-muted uppercase tracking-wide mb-3">{ar ? 'معلومات البنك' : 'Bank Details'}</p>
              <div className="grid grid-cols-2 gap-4">
                <FormField as="custom" label={ar ? 'اسم البنك' : 'Bank Name'}>
                  <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm" value={form.bank_name} onChange={e => setForm(p => ({ ...p, bank_name: e.target.value }))} />
                </FormField>
                <FormField as="custom" label="IBAN">
                  <input className="w-full border border-erp-border rounded-lg px-3 py-2 text-sm font-mono" value={form.bank_iban} onChange={e => setForm(p => ({ ...p, bank_iban: e.target.value }))} />
                </FormField>
              </div>
            </div>

            {msg && <div className="text-sm text-red-600">{msg}</div>}

            <div className="flex justify-end gap-3 pt-4">
              <button onClick={() => setEditing(null)} className="border border-erp-border text-erp-text px-4 py-2 rounded-lg text-sm">{ar ? 'إلغاء' : 'Cancel'}</button>
              <button onClick={handleSave} disabled={saving} className="bg-erp-primary hover:bg-erp-primary-hover text-white px-4 py-2 rounded-lg text-sm disabled:opacity-50">
                {saving ? (ar ? 'جارٍ الحفظ...' : 'Saving...') : (ar ? 'حفظ' : 'Save')}
              </button>
            </div>
          </div>
        )}
      </Drawer>

      {/* Gratuity modal */}
      <Modal open={!!gratuityTarget} onClose={() => setGratuityTarget(null)} title={ar ? 'مكافأة نهاية الخدمة' : 'End of Service Gratuity'}>
        {gratuityTarget && (
          <div className="space-y-4">
            <p className="text-sm text-erp-muted">{gratuityTarget.full_name}</p>
            {gratuity ? (
              <div className="space-y-3">
                <div className="bg-erp-workspace rounded-lg p-4 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <div className="text-erp-muted text-xs">{ar ? 'سنوات الخدمة' : 'Years of Service'}</div>
                    <div className="font-semibold">{gratuity.years_service}</div>
                  </div>
                  <div>
                    <div className="text-erp-muted text-xs">{ar ? 'مكافأة نهاية الخدمة' : 'Gratuity Amount'}</div>
                    <div className="font-semibold text-erp-primary">{fmtQAR(gratuity.gratuity_amount)}</div>
                  </div>
                </div>
                <p className="text-xs text-erp-muted">{ar ? 'محتسبة وفق قانون العمل في دول الخليج (3 أسابيع للخمس سنوات الأولى، 4 أسابيع لما بعدها).' : 'Calculated per GCC labor law: 3 weeks/year for first 5 years, 4 weeks/year thereafter.'}</p>
              </div>
            ) : (
              <div className="text-center py-4 text-erp-muted text-sm">{ar ? 'جارٍ الحساب...' : 'Calculating...'}</div>
            )}
            <div className="flex justify-end">
              <button onClick={() => setGratuityTarget(null)} className="bg-erp-primary text-white px-4 py-2 rounded-lg text-sm">{ar ? 'إغلاق' : 'Close'}</button>
            </div>
          </div>
        )}
      </Modal>
    </Shell>
  );
}
