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
    // Existing salesperson account actions. Only the authenticated owner/admin may
    // manage a non-privileged sales representative, never their own account.
    const action=clean(body?.action)||'invite';
    if (action!=='invite') {
      if (!['resend','reactivate','suspend','remove'].includes(action)) return json({error:'Invalid account action'},400);
      const id=clean(body?.employee_id);
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)||id===actor.id) return json({error:'Invalid employee account'},400);
      const {data:target,error:targetError}=await admin.from('employees')
        .select('id,email,status,auth_user_id,employee_roles!employee_roles_employee_id_fkey(roles(name))').eq('id',id).maybeSingle();
      if (targetError || !target) return json({error:'Employee not found'},404);
      const targetRoles=target.employee_roles?.map((r:any)=>r.roles?.name)??[];
      if (!targetRoles.includes('sales_rep')||targetRoles.some((r:string)=>['owner','admin','manager'].includes(r))) return json({error:'Only non-administrative sales representatives can be managed here'},403);
      if (!target.email) return json({error:'Employee email is missing'},400);
      let linkedUser=null;
      if (target.auth_user_id) {
        const {data,error}=await admin.auth.admin.getUserById(target.auth_user_id);
        if (error||!data.user||data.user.id===user.id||data.user.email?.toLowerCase()!==target.email.toLowerCase()) return json({error:'Employee authentication link is invalid'},409);
        linkedUser=data.user;
      }
      if (action==='resend') {
        if (!['invited','active'].includes(target.status)) return json({error:'Reactivate this account before sending a link'},409);
        if (linkedUser?.email_confirmed_at) {
          // Auth already exists: send a recovery link rather than a duplicate invite.
          const {error}=await admin.auth.resetPasswordForEmail(target.email,{redirectTo:origin+'/erp/auth/accept'});
          if (error) return json({error:error.message},400);
        } else {
          const {data,error}=await admin.auth.admin.inviteUserByEmail(target.email,{redirectTo:origin+'/erp/auth/accept',data:{employee_id:id}});
          if (error||!data.user) return json({error:error?.message||'Invitation could not be sent'},400);
          if (target.auth_user_id&&target.auth_user_id!==data.user.id) return json({error:'Employee authentication link mismatch'},409);
          if (!target.auth_user_id) {
            const {data:linked,error:linkError}=await admin.from('employees').update({auth_user_id:data.user.id}).eq('id',id).eq('status','invited').is('auth_user_id',null).select('id').maybeSingle();
            if (linkError||!linked) return json({error:'Invitation sent but linking failed'},409);
          }
        }
        return json({success:true});
      }
      let status=action==='remove'?'terminated':action==='suspend'?'suspended':'active';
      if (action==='reactivate') {
        if (!['invited','suspended','terminated'].includes(target.status)) return json({error:'Account is already active'},409);
        if (!linkedUser?.email_confirmed_at) status='invited';
        if (linkedUser) {
          const {error}=await admin.auth.admin.updateUserById(linkedUser.id,{ban_duration:'none'});
          if (error) return json({error:error.message},400);
        }
      } else {
        if (target.status==='terminated') return json({error:'Account already removed'},409);
        if (action==='remove') {
          const [stock,work]=await Promise.all([
            admin.from('rep_stock_custody').select('id').eq('employee_id',id).gt('quantity_held',0).limit(1),
            admin.from('rep_work_sessions').select('id').eq('employee_id',id).is('end_time',null).limit(1),
          ]);
          if (stock.error||work.error) return json({error:'Could not verify outstanding custody or work sessions'},500);
          if (stock.data?.length||work.data?.length) return json({error:'Return outstanding stock and close work sessions before removal'},409);
        }
      }
      // Optimistic transition prevents overwriting a concurrently changed employee.
      const {data:changed,error:changeError}=await admin.from('employees').update({status}).eq('id',id).eq('status',target.status).select('id').maybeSingle();
      if (changeError||!changed) return json({error:'Account status changed; refresh and try again'},409);
      if (action!=='reactivate'&&linkedUser) {
        const {error}=await admin.auth.admin.updateUserById(linkedUser.id,{ban_duration:'876000h'});
        if (error) return json({error:'ERP access disabled; authentication suspension could not be confirmed'},500);
      }
      // Keep historic employee ID, invoices, visits and commissions intact.
      return json({success:true,status});
    }
    const name=clean(body?.full_name), email=clean(body?.email).toLowerCase(), title=clean(body?.job_title);
    // Legacy UI can identify an explicitly named sales representative via job title.
    const inferred = /^(sales[ _-]?(rep|representative)|مندوب( مبيعات)?|مندوب المبيعات)$/i.test(title) ? 'sales_rep' : '';
    const selected = Array.isArray(body?.roles) ? [...new Set(body.roles.map(clean))] : [clean(body?.role) || inferred];
    if (!name || name.length>200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length>254) return json({error:'Valid name and email required'},400);
    if (!selected.length || selected.some(r=>!['sales_rep','viewer','sales','finance','warehouse','admin'].includes(r))) return json({error:'Select at least one valid employee role'},400);
    if (selected.includes('admin') && !roles.includes('owner')) return json({error:'Only the owner can invite a full-access manager'},403);
    const {data:existing,error:lookupError} = await admin.from('employees').select('id').ilike('email',email.replace(/[%_\\]/g,'\\$&')).maybeSingle();
    if (lookupError) return json({error:'Could not check existing employees'},500);
    if (existing) return json({error:'Employee already exists'},409);
    const {data:roleRows,error:roleError} = await admin.from('roles').select('id').in('name',selected);
    if (roleError || roleRows?.length!==selected.length) return json({error:'Role is not configured'},500);
    const id=crypto.randomUUID();
    const {error:empError} = await admin.from('employees').insert({
      id,full_name:name,full_name_ar:clean(body?.full_name_ar)||null,
      email,job_title:title||null,status:'invited',hire_date:new Date().toISOString().slice(0,10),
    });
    if (empError) { console.error('invite employee insert',empError.code); return json({error:empError.code==='23505'?'Employee already exists':'Could not create employee'},empError.code==='23505'?409:500); }
    const {error:grantError}=await admin.from('employee_roles').insert(roleRows.map(r=>({employee_id:id,role_id:r.id,granted_by:actor.id})));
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