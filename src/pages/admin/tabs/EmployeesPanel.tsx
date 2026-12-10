import { useCallback, useEffect, useState } from "react";
import { Users2, Plus, Pencil, Loader2 } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Database } from "@/lib/types";
import { C, type Lang } from "@/components/admin/theme";
import { AdminCard } from "@/components/admin/AdminCard";
import { inputStyle } from "@/components/admin/formControls";

type Employee = Database["public"]["Tables"]["carzix_employees"]["Row"];
const modules = [
  ["requests","Customer requests","طلبات العملاء",["view","create","edit","delete"]],
  ["quotations","Quotations","عروض الأسعار",["view","create","edit","approve","print"]],
  ["invoices","Invoices","الفواتير",["view","create","edit","print"]],
  ["payments","Payments","التحصيل",["view","create","approve","print"]],
  ["inventory","Inventory","المخزون",["view","edit","cost"]],
  ["dispatch","Stock release","أذون الصرف",["view","create","approve","dispatch","print"]],
  ["delivery","Delivery notes","أذون التسليم",["view","create","edit","print"]],
  ["reports","Reports","التقارير",["view","cost"]],
] as const;
const labels: Record<string,[string,string]> = {view:["View","عرض"],create:["Create","إضافة"],edit:["Edit","تعديل"],delete:["Delete","حذف"],approve:["Approve","اعتماد"],print:["Print","طباعة"],cost:["Costs","التكاليف"],dispatch:["Dispatch","صرف"]};
const presets:Record<string,string[]> = {
 sales:["requests.view","requests.create","requests.edit","quotations.view","quotations.create","quotations.edit","quotations.print","invoices.view","invoices.create","invoices.print","payments.create","inventory.view","delivery.view"],
 finance:["quotations.view","invoices.view","invoices.print","payments.view","payments.create","payments.approve","payments.print","inventory.view","inventory.cost","dispatch.view","dispatch.approve","delivery.view","reports.view","reports.cost"],
 warehouse:["inventory.view","dispatch.view","dispatch.dispatch","dispatch.print","delivery.view","delivery.create","delivery.edit","delivery.print"],
 custom:[],
};
const blank = {employee_number:"",full_name:"",email:"",phone:"",job_title:"",department:"",role:"sales",permissions:presets.sales,status:"pending"};
export function EmployeesPanel({lang}:{lang:Lang}) {
 const ar=lang==="ar";
 const [rows,setRows]=useState<Employee[]>([]);
 const [form,setForm]=useState({...blank});
 const [editing,setEditing]=useState<string|null>(null);
 const [open,setOpen]=useState(false);
 const [loading,setLoading]=useState(true);
 const [saving,setSaving]=useState(false);
 const [message,setMessage]=useState("");
 const load=useCallback(async()=>{setLoading(true);const {data,error}=await supabase.from("carzix_employees").select("*").order("created_at",{ascending:false});setRows(data??[]);if(error)setMessage(error.message);setLoading(false);},[]);
 useEffect(()=>{void load();},[load]);
 function edit(row:Employee){setEditing(row.id);setForm({employee_number:row.employee_number,full_name:row.full_name,email:row.email,phone:row.phone,job_title:row.job_title,department:row.department,role:row.role,permissions:row.permissions,status:row.status});setOpen(true);setMessage("");}
 async function save(){
  if(!form.full_name.trim() || !form.employee_number.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())){setMessage(ar?"أدخل الاسم والرقم الوظيفي والبريد الصحيح":"Enter name, employee number and a valid email");return;}
  setSaving(true);setMessage("");
  const payload={...form,email:form.email.trim().toLowerCase(),full_name:form.full_name.trim(),employee_number:form.employee_number.trim(),updated_at:new Date().toISOString()};
  const {error}=editing?await supabase.from("carzix_employees").update(payload).eq("id",editing):await supabase.from("carzix_employees").insert(payload);
  setSaving(false);if(error){setMessage(error.message);return;}setOpen(false);setMessage(ar?"تم حفظ سجل الموظف والصلاحيات المقترحة":"Employee and proposed permissions saved");void load();
 }
 const fields=[["employee_number","Employee number","الرقم الوظيفي"],["full_name","Full name","الاسم"],["email","Email","البريد الإلكتروني"],["phone","Phone","الهاتف"],["job_title","Job title","المسمى الوظيفي"],["department","Department","القسم"]] as const;
 return <AdminCard style={{marginTop:16}}>
   <div className="flex items-center justify-between gap-2 mb-3"><h2 className="flex items-center gap-2 text-sm font-semibold"><Users2 size={16}/>{ar?"الموظفون والصلاحيات":"Employees & permissions"}</h2><button className="flex gap-1 items-center px-3 py-2 rounded text-xs" style={{background:C.action,color:"#fff"}} onClick={()=>{setEditing(null);setForm({...blank});setOpen(true);setMessage("");}}><Plus size={12}/>{ar?"إضافة موظف":"Add employee"}</button></div>
   <p className="text-xs mb-3" style={{color:C.muted}}>{ar?"حفظ بيانات الموظف ومصفوفة الصلاحيات فقط. تفعيل الدخول والدعوات متوقف حتى اكتمال عزل صلاحيات قاعدة البيانات.":"Employee directory and permission configuration only. Login and invitations remain disabled pending database access isolation."}</p>
   {message && <p className="text-xs mb-3" role="status">{message}</p>}
   {open && <div className="space-y-3 rounded border p-3 mb-4" style={{borderColor:C.border}}>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">{fields.map(([key,en,arabic])=><label key={key} className="text-xs">{ar?arabic:en}<input style={inputStyle()} type={key==="email"?"email":"text"} value={form[key]} onChange={e=>setForm(old=>({...old,[key]:e.target.value}))}/></label>)}</div>
    <label className="text-xs">{ar?"الدور الوظيفي":"Role"}<select style={inputStyle()} value={form.role} onChange={e=>setForm(old=>({...old,role:e.target.value,permissions:[...(presets[e.target.value]??[])]}))}>{[["sales","Sales","المبيعات"],["finance","Finance","المالية"],["warehouse","Warehouse","المستودع"],["custom","Custom","مخصص"]].map(([id,en,arabic])=><option key={id} value={id}>{ar?arabic:en}</option>)}</select></label>
    <div className="space-y-2">{modules.map(([id,en,arabic,actions])=><div className="rounded border p-2" style={{borderColor:C.border}} key={id}><p className="text-xs font-semibold mb-2">{ar?arabic:en}</p><div className="flex flex-wrap gap-3">{actions.map(action=>{const code=id+"."+action;return <label className="flex items-center gap-1 text-xs" key={code}><input type="checkbox" checked={form.permissions.includes(code)} onChange={e=>setForm(old=>({...old,permissions:e.target.checked?[...old.permissions,code]:old.permissions.filter(p=>p!==code)}))}/>{labels[action][ar?1:0]}</label>})}</div></div>)}</div>
    <label className="text-xs">{ar?"حالة السجل":"Record status"}<select style={inputStyle()} value={form.status} onChange={e=>setForm(old=>({...old,status:e.target.value}))}><option value="pending">{ar?"بانتظار تفعيل الدخول":"Pending access"}</option><option value="disabled">{ar?"موقوف":"Disabled"}</option></select></label>
    <div className="flex gap-2"><button disabled={saving} onClick={save} className="px-3 py-2 rounded text-xs" style={{background:C.action,color:"#fff"}}>{saving?<Loader2 size={13} className="animate-spin"/>:ar?"حفظ":"Save"}</button><button disabled={saving} onClick={()=>setOpen(false)} className="text-xs">{ar?"إلغاء":"Cancel"}</button></div>
   </div>}
   {loading?<Loader2 size={16} className="animate-spin"/>:rows.length===0?<p className="text-xs" style={{color:C.muted}}>{ar?"لا يوجد موظفون":"No employees yet"}</p>:<div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr>{(ar?["الرقم","الاسم","البريد","الدور","الصلاحيات","الحالة",""]:["No.","Name","Email","Role","Permissions","Status",""]).map((s,i)=><th key={i} className="p-2 text-start" style={{borderBottom:"1px solid "+C.border}}>{s}</th>)}</tr></thead><tbody>{rows.map(row=><tr key={row.id} style={{borderBottom:"1px solid "+C.border}}><td className="p-2">{row.employee_number}</td><td className="p-2">{row.full_name}</td><td className="p-2">{row.email}</td><td className="p-2">{row.role}</td><td className="p-2">{row.permissions.length}</td><td className="p-2">{row.status==="disabled"?(ar?"موقوف":"Disabled"):(ar?"بانتظار التفعيل":"Pending access")}</td><td><button aria-label={ar?"تعديل":"Edit"} onClick={()=>edit(row)}><Pencil size={13}/></button></td></tr>)}</tbody></table></div>}
 </AdminCard>;
}
