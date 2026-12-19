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
  permissions: string[];
}

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  employee: Employee | null;
  loading: boolean;
  dbMissing: boolean;
  signIn: (email: string, password: string) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  hasPermission: (resource: string, action: string) => boolean;
}

const AuthContext = createContext<AuthContextValue>({
  user: null, session: null, employee: null, loading: true, dbMissing: false,
  signIn: async () => ({ error: null }),
  signOut: async () => {},
  hasPermission: () => false,
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [loading, setLoading] = useState(true);
  const [dbMissing, setDbMissing] = useState(false);

  useEffect(() => {
    let disposed = false;
    let generation = 0;
    let pending: ReturnType<typeof setTimeout> | undefined;
    const refresh = (nextSession: Session | null) => {
      const version = ++generation;
      clearTimeout(pending);
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      setEmployee(null);
      setDbMissing(false);
      setLoading(!!nextSession?.user);
      if (!nextSession?.user) return;
      const uid = nextSession.user.id;
      // Do not run Supabase queries inside the auth callback's session lock.
      pending = setTimeout(async () => {
        try {
          const { data, error } = await supabase.from('employees')
            .select('id,full_name,full_name_ar,email,job_title,avatar_url,employee_roles!employee_roles_employee_id_fkey(roles(name))')
            .eq('auth_user_id', uid).eq('status','active').maybeSingle();
          if (disposed || version !== generation) return;
          if (error || !data) {
            setDbMissing(error?.code === '42P01');
            return;
          }
          const roles = (data.employee_roles as unknown as {roles?:{name:string}}[]).map(r=>r.roles?.name).filter((r):r is string=>!!r);
          const { data: permissions, error: permissionError } = await supabase.rpc('erp_current_permissions');
          if (disposed || version !== generation) return;
          if (permissionError || !Array.isArray(permissions)) return;
          setEmployee({...data,roles,permissions:permissions.filter((p):p is string=>typeof p==='string')});
        } catch {
          // Fail closed: no stale identity or permissions survive a failed request.
        } finally {
          if (!disposed && version === generation) setLoading(false);
        }
      },0);
    };
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => refresh(nextSession));
    return () => { disposed=true; ++generation; clearTimeout(pending); subscription.unsubscribe(); };
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    return { error: error?.message ?? null };
  };

  const signOut = async () => {
    await supabase.auth.signOut();
    setEmployee(null);
  };

  // Exact effective server permissions; field sales uses existing server-side role checks.
  const hasPermission = (resource: string, action: string): boolean => {
    if (!employee) return false;
    if (resource === 'field_sales') return employee.roles.some(r => ['owner','admin','sales_rep'].includes(r));
    return employee.permissions.includes(resource+'.'+action);
  };

  return (
    <AuthContext.Provider value={{ user, session, employee, loading, dbMissing, signIn, signOut, hasPermission }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
