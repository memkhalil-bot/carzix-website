// CARZIX ERP employee invitations. Service role stays server-side.
import { createClient } from 'npm:@supabase/supabase-js@2.95.0';
const origin = 'https://erp.carzix.qa';
const headers = {
  'Access-Control-Allow-Origin': origin,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Vary': 'Origin',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status, headers: { ...headers, 'Content-Type': 'application/json' },
});
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
  try {
    const url = Deno.env.get('SUPABASE_URL')!;
    const admin = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {auth:{autoRefreshToken:false,persistSession:false}});
    const token = req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
    if (!token) return json({error:'Unauthorized'},401);
    const {data:{user},error:authError} = await admin.auth.getUser(token);
    if (authError || !user) return json({error:'Unauthorized'},401);
    const {data:actor,error:actorError} = await admin.from('employees')
      .select('id, employee_roles!employee_roles_employee_id_fkey(roles(name))')
      .eq('auth_user_id',user.id).eq('status','active').maybeSingle();
    if (actorError) { console.error('invite actor lookup',actorError.code); return json({error:'Could not verify permissions'},500); }
    const roles = actor?.employee_roles?.map((r: any)=>r.roles?.name) ?? [];
    if (!actor || !roles.some((r:string)=>r==='owner'||r==='admin')) return json({error:'Owner or admin permission required'},403);
    let body;
    try { body = await req.json(); } catch { return json({error:'Invalid request'},400); }
    const clean = (v:unknown) => typeof v==='string' ? v.trim() : '';
    const name=clean(body?.full_name), email=clean(body?.email).toLowerCase(), title=clean(body?.job_title);
    // Legacy UI can identify an explicitly named sales representative via job title.
    const inferred = /^(sales[ _-]?(rep|representative)|مندوب( مبيعات)?|مندوب المبيعات)$/i.test(title) ? 'sales_rep' : '';
    const role = clean(body?.role) || inferred;
    if (!name || name.length>200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254) return json({error:'Valid name and email required'},400);
    if (!['sales_rep','viewer','sales','finance','warehouse'].includes(role)) return json({error:'Select a valid non-administrative employee role'},400);
    const {data:existing,error:lookupError} = await admin.from('employees').select('id').ilike('email',email.replace(/[%_\\]/g,'\\$&')).maybeSingle();
    if (lookupError) return json({error:'Could not check existing employees'},500);
    if (existing) return json({error:'Employee already exists'},409);
    const {data:roleRow,error:roleError} = await admin.from('roles').select('id').eq('name',role).single();
    if (roleError || !roleRow) return json({error:'Role is not configured'},500);
    const id=crypto.randomUUID();
    const {error:empError} = await admin.from('employees').insert({
      id,employee_number:'EMP-'+id.toUpperCase(),full_name:name,full_name_ar:clean(body?.full_name_ar)||null,
      email,job_title:title||null,status:'invited',hire_date:new Date().toISOString().slice(0,10),
    });
    if (empError) { console.error('invite employee insert',empError.code); return json({error:empError.code==='23505'?'Employee already exists':'Could not create employee'},empError.code==='23505'?409:500); }
    const {error:grantError}=await admin.from('employee_roles').insert({employee_id:id,role_id:roleRow.id,granted_by:actor.id});
    if (grantError) { await admin.from('employees').delete().eq('id',id).eq('status','invited'); return json({error:'Could not assign role'},500); }
    const {data:invited,error:inviteError}=await admin.auth.admin.inviteUserByEmail(email,{
      redirectTo:origin+'/erp/auth/accept',
      data:{employee_id:id},
    });
    if (inviteError || !invited.user) {
      await admin.from('employees').delete().eq('id',id).eq('status','invited').is('auth_user_id',null);
      return json({error:inviteError?.message || 'Invitation could not be sent'},400);
    }
    const {error:linkError}=await admin.from('employees').update({auth_user_id:invited.user.id}).eq('id',id).eq('status','invited');
    if (linkError) { console.error('invite link failed',linkError.code); return json({error:'Invitation sent but employee linking failed; contact administrator'},500); }
    return json({success:true,employee_id:id});
  } catch (err) { console.error('invite employee unexpected failure',err instanceof Error?err.name:'unknown'); return json({error:'Employee invitation failed'},500); }
});