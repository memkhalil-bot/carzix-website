import { createContext, useContext, useEffect, useState, ReactNode } from 'react';
import type { User, Session } from '@supabase/supabase-js';
import { supabase } from '../lib/supabase';

interface Employee {
  id: string;
  full_name: string;
  full_name_ar: string | null;
  email: string;
  job_title: string | null;
  avatar_url: string | null;
  roles: string[];
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  employee: Employee | null;
  loading: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  hasPermission: (resource: string, action: string) => boolean;
}

const AuthContext = createContext<AuthContextValue>({
  user: null, session: null, employee: null, loading: true,
  signIn: async () => ({ error: null }),
  signOut: async () => {},
  hasPermission: () => false,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadEmployee(userId: string) {
    const { data } = await supabase
      .from('employees')
      .select(`
        id, full_name, full_name_ar, email, job_title, avatar_url,
        employee_roles!employee_roles_employee_id_fkey( roles ( name ) )
      `)
      .eq('auth_user_id', userId)
      .eq('status', 'active')
      .single();

    if (data) {
      setEmployee({
        ...data,
        roles: (data.employee_roles as any[]).map((r: any) => r.roles?.name).filter(Boolean),
      });
    }
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) loadEmployee(session.user.id).finally(() => setLoading(false));
      else setLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
      setUser(session?.user ?? null);
      if (session?.user) loadEmployee(session.user.id);
      else setEmployee(null);
    });

    return () => subscription.unsubscribe();
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setEmployee(null);
  };

  // Client-side permission check (coarse guide for UI visibility only — server RLS is authoritative)
  const hasPermission = (resource: string, action: string): boolean => {
    if (!employee) return false;
    if (employee.roles.includes('owner') || employee.roles.includes('admin')) return true;
    const roleMap: Record<string, string[]> = {
      finance:    ['finance','reports','sales','procurement','inventory','products','customers','settings','employees'],
      sales:      ['sales','customers','products','inventory','finance','website','reports'],
      warehouse:  ['inventory','procurement','products','reports'],
      viewer:     ['products','inventory','sales','procurement','finance','customers','employees','settings','reports'],
      sales_rep:  ['field_sales'],
      manager:    ['field_sales','sales','customers','inventory','products','finance','procurement','reports','employees','settings'],
    };
    return employee.roles.some(role => {
      const resources = roleMap[role];
      if (!resources?.includes(resource)) return false;
      // viewer role is read-only; all other named roles may perform write actions on their resources
      if (role === 'viewer') return action === 'view';
      return true;
    });
  };

  return (
    <AuthContext.Provider value={{ user, session, employee, loading, signIn, signOut, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
