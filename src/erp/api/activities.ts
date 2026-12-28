import { supabase } from '../lib/supabase';
import type { CustomerActivity } from './types';

export async function fetchActivities(customerId: string): Promise<CustomerActivity[]> {
  const { data, error } = await supabase
    .from('customer_activities')
    .select('*, employees(id, full_name, full_name_ar)')
    .eq('customer_id', customerId)
    .order('activity_date', { ascending: false });
  if (error) throw error;
  return (data ?? []) as CustomerActivity[];
}

export async function createActivity(activity: Partial<CustomerActivity>): Promise<CustomerActivity> {
  if (!activity.customer_id) throw new Error('Customer ID is required');
  if (!activity.subject?.trim()) throw new Error('Subject is required');
  if (!activity.activity_type) throw new Error('Activity type is required');

  const { data: session } = await supabase.auth.getSession();
  const userId = session.session?.user?.id;

  // Look up employee id from auth user
  let createdBy: string | null = null;
  if (userId) {
    const { data: emp } = await supabase
      .from('employees')
      .select('id')
      .eq('auth_user_id', userId)
      .single();
    createdBy = emp?.id ?? null;
  }

  const payload = {
    customer_id: activity.customer_id,
    activity_type: activity.activity_type,
    subject: activity.subject.trim(),
    body: activity.body?.trim() || null,
    activity_date: activity.activity_date ?? new Date().toISOString(),
    completed_at: activity.completed_at ?? null,
    created_by: createdBy,
  };

  const { data, error } = await supabase
    .from('customer_activities')
    .insert(payload)
    .select('*, employees(id, full_name, full_name_ar)')
    .single();
  if (error) throw error;
  return data as CustomerActivity;
}

export async function deleteActivity(id: string): Promise<void> {
  const { error } = await supabase.from('customer_activities').delete().eq('id', id);
  if (error) throw error;
}
