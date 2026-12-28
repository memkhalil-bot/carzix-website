import { supabase } from '../lib/supabase';

// ─── Types ───────────────────────────────────────────────────────────────────

export interface EmployeeHR {
  id: string;
  employee_number: string;
  full_name: string;
  full_name_ar: string | null;
  email: string;
  job_title: string | null;
  job_title_ar: string | null;
  department: string | null;
  status: string;
  hire_date: string | null;
  contract_type: string | null;
  nationality: string | null;
  basic_salary: number | null;
  housing_allowance: number | null;
  transport_allowance: number | null;
  phone_allowance: number | null;
  other_allowances: number | null;
  iqama_number: string | null;
  iqama_expiry: string | null;
  passport_number: string | null;
  passport_expiry: string | null;
  bank_name: string | null;
  bank_iban: string | null;
}

export interface LeaveType {
  id: string;
  name: string;
  name_ar: string;
  days_per_year: number;
  is_paid: boolean;
  is_active: boolean;
}

export interface LeaveRequest {
  id: string;
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  days_count: number;
  status: string;
  reason: string | null;
  approved_by: string | null;
  approved_at: string | null;
  notes: string | null;
  created_at: string;
  employees?: { full_name: string; full_name_ar: string | null; employee_number: string; job_title: string | null };
  leave_types?: { name: string; name_ar: string };
  approver?: { full_name: string } | null;
}

export interface PayrollRun {
  id: string;
  period: string;
  payment_date: string;
  status: string;
  total_gross: number;
  total_net: number;
  headcount: number;
  notes: string | null;
  created_at: string;
  approved_at: string | null;
  created_by_emp?: { full_name: string } | null;
  approved_by_emp?: { full_name: string } | null;
}

export interface PayrollItem {
  id: string;
  run_id: string;
  employee_id: string;
  basic_salary: number;
  housing_allowance: number;
  transport_allowance: number;
  phone_allowance: number;
  other_allowances: number;
  gross_salary: number;
  absent_deductions: number;
  other_deductions: number;
  net_salary: number;
  notes: string | null;
  employees?: { full_name: string; full_name_ar: string | null; employee_number: string; job_title: string | null };
}

// ─── Employees (HR view) ──────────────────────────────────────────────────────

export async function fetchEmployeesHR(): Promise<EmployeeHR[]> {
  const { data, error } = await supabase
    .from('employees')
    .select('id,employee_number,full_name,full_name_ar,email,job_title,job_title_ar,department,status,hire_date,contract_type,nationality,basic_salary,housing_allowance,transport_allowance,phone_allowance,other_allowances,iqama_number,iqama_expiry,passport_number,passport_expiry,bank_name,bank_iban')
    .order('full_name');
  if (error) throw error;
  return (data ?? []) as EmployeeHR[];
}

export async function updateEmployeeSalary(employeeId: string, patch: {
  basic_salary?: number | null;
  housing_allowance?: number | null;
  transport_allowance?: number | null;
  phone_allowance?: number | null;
  other_allowances?: number | null;
  nationality?: string | null;
  iqama_number?: string | null;
  iqama_expiry?: string | null;
  passport_number?: string | null;
  passport_expiry?: string | null;
  bank_name?: string | null;
  bank_iban?: string | null;
  contract_type?: string | null;
  department?: string | null;
  job_title?: string | null;
  job_title_ar?: string | null;
}): Promise<void> {
  const { error } = await supabase.from('employees').update(patch).eq('id', employeeId);
  if (error) throw error;
}

export async function fetchGratuity(employeeId: string): Promise<{ years_service: number; gratuity_amount: number; basic_salary: number; hire_date: string }> {
  const { data, error } = await supabase.rpc('calculate_gratuity', { p_employee_id: employeeId });
  if (error) throw error;
  return data as any;
}

// ─── Leave Types ──────────────────────────────────────────────────────────────

export async function fetchLeaveTypes(): Promise<LeaveType[]> {
  const { data, error } = await supabase
    .from('leave_types')
    .select('*')
    .eq('is_active', true)
    .order('name');
  if (error) throw error;
  return (data ?? []) as LeaveType[];
}

// ─── Leave Requests ───────────────────────────────────────────────────────────

export async function fetchLeaveRequests(filters?: { status?: string; employeeId?: string }): Promise<LeaveRequest[]> {
  let q = supabase
    .from('leave_requests')
    .select('*,employees:employee_id(full_name,full_name_ar,employee_number,job_title),leave_types:leave_type_id(name,name_ar),approver:approved_by(full_name)')
    .order('created_at', { ascending: false });
  if (filters?.status) q = q.eq('status', filters.status);
  if (filters?.employeeId) q = q.eq('employee_id', filters.employeeId);
  const { data, error } = await q;
  if (error) throw error;
  return (data ?? []) as unknown as LeaveRequest[];
}

export async function createLeaveRequest(req: {
  employee_id: string;
  leave_type_id: string;
  start_date: string;
  end_date: string;
  days_count: number;
  reason?: string;
}): Promise<string> {
  const { data, error } = await supabase
    .from('leave_requests')
    .insert(req)
    .select('id')
    .single();
  if (error) throw error;
  return (data as any).id;
}

export async function approveLeaveRequest(id: string, notes?: string): Promise<void> {
  const { data: emp } = await supabase.from('employees').select('id').eq('auth_user_id', (await supabase.auth.getUser()).data.user?.id ?? '').single();
  const { error } = await supabase.from('leave_requests').update({
    status: 'approved',
    approved_by: emp?.id ?? null,
    approved_at: new Date().toISOString(),
    notes: notes ?? null,
  }).eq('id', id);
  if (error) throw error;
}

export async function rejectLeaveRequest(id: string, notes?: string): Promise<void> {
  const { error } = await supabase.from('leave_requests').update({
    status: 'rejected',
    notes: notes ?? null,
  }).eq('id', id);
  if (error) throw error;
}

// ─── Payroll Runs ─────────────────────────────────────────────────────────────

export async function fetchPayrollRuns(): Promise<PayrollRun[]> {
  const { data, error } = await supabase
    .from('payroll_runs')
    .select('*,created_by_emp:created_by(full_name),approved_by_emp:approved_by(full_name)')
    .order('period', { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as PayrollRun[];
}

export async function createPayrollRunFn(period: string, paymentDate: string, notes?: string): Promise<string> {
  const { data, error } = await supabase.rpc('create_payroll_run', {
    p_period: period,
    p_payment_date: paymentDate,
    p_notes: notes ?? null,
  });
  if (error) throw error;
  return data as string;
}

export async function approvePayrollRunFn(runId: string): Promise<void> {
  const { error } = await supabase.rpc('approve_payroll_run', { p_run_id: runId });
  if (error) throw error;
}

export async function fetchPayrollItems(runId: string): Promise<PayrollItem[]> {
  const { data, error } = await supabase
    .from('payroll_items')
    .select('*,employees:employee_id(full_name,full_name_ar,employee_number,job_title)')
    .eq('run_id', runId)
    .order('employees(full_name)');
  if (error) throw error;
  return (data ?? []) as unknown as PayrollItem[];
}

export async function updatePayrollItem(id: string, patch: {
  absent_deductions?: number;
  other_deductions?: number;
  net_salary?: number;
  notes?: string | null;
}): Promise<void> {
  const { error } = await supabase.from('payroll_items').update(patch).eq('id', id);
  if (error) throw error;
}
