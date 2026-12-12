// Supabase Edge Function: invite-employee
// Sends an authentication invitation to a new employee.
// Requires the caller to be an authenticated owner or admin.
// Never exposes the service role key to the browser.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  });
}

serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS });
  }

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;

    // Service-role client for admin operations (never sent to browser)
    const admin = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Caller-scoped client for authorization verification
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Missing Authorization header' }, 401);

    const caller = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: { user: callerUser }, error: callerErr } = await caller.auth.getUser();
    if (callerErr || !callerUser) return json({ error: 'Unauthorized' }, 401);

    // Verify caller is an active owner or admin
    const { data: callerEmp } = await admin
      .from('employees')
      .select('id, employee_roles(roles(name))')
      .eq('auth_user_id', callerUser.id)
      .eq('status', 'active')
      .single();

    if (!callerEmp) return json({ error: 'Caller employee record not found' }, 403);

    const callerRoles: string[] = (callerEmp.employee_roles as Array<{ roles: { name: string } }>)
      .map(r => r.roles?.name)
      .filter(Boolean);

    if (!callerRoles.includes('owner') && !callerRoles.includes('admin')) {
      return json({ error: 'Insufficient permissions: owner or admin role required' }, 403);
    }

    // Parse and validate request body
    const body = await req.json();
    const { full_name, full_name_ar, email, job_title } = body;

    if (!full_name?.trim() || !email?.trim()) {
      return json({ error: 'full_name and email are required' }, 400);
    }

    const normalizedEmail = email.trim().toLowerCase();

    // Check for duplicate
    const { data: existing } = await admin
      .from('employees')
      .select('id, status')
      .eq('email', normalizedEmail)
      .maybeSingle();

    if (existing) {
      return json({ error: `An employee with email ${normalizedEmail} already exists (status: ${existing.status})` }, 409);
    }

    // Create employee record first
    const { data: employee, error: empError } = await admin
      .from('employees')
      .insert({
        full_name: full_name.trim(),
        full_name_ar: full_name_ar?.trim() || null,
        email: normalizedEmail,
        job_title: job_title?.trim() || null,
        status: 'invited',
        hire_date: new Date().toISOString().slice(0, 10),
      })
      .select('id')
      .single();

    if (empError) return json({ error: empError.message }, 500);

    // Determine redirect URL for the invitation email
    const siteUrl = Deno.env.get('SITE_URL') ||
      Deno.env.get('SUPABASE_URL')?.replace(/\.supabase\.co.*/, '') + '.vercel.app' ||
      'https://carzix.com';

    // Send invitation via Supabase Auth admin
    const { data: inviteData, error: inviteError } = await admin.auth.admin.inviteUserByEmail(
      normalizedEmail,
      {
        redirectTo: `${siteUrl}/erp/auth/accept`,
        data: { employee_id: employee.id },
      }
    );

    if (inviteError) {
      // Roll back employee record if invite fails
      await admin.from('employees').delete().eq('id', employee.id);
      return json({ error: inviteError.message }, 500);
    }

    // Link the auth user id to the employee record immediately
    await admin
      .from('employees')
      .update({ auth_user_id: inviteData.user.id })
      .eq('id', employee.id);

    return json({ success: true, employee_id: employee.id });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    return json({ error: msg }, 500);
  }
});
