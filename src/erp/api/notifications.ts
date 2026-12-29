import { supabase } from '../lib/supabase';
export interface Notice {key:string; ar:string; en:string; href:string; at:string}
type PermissionCheck=(resource:string,action:string)=>boolean;
type EventRow={id:string;updated_at?:string;created_at?:string;status?:string;[key:string]:unknown};
type QueryResult={data:unknown;error:unknown};
type Source={id:string;query:PromiseLike<QueryResult>;map:(row:EventRow)=>Notice};

export async function fetchNotices(employeeId:string,manager:boolean,rep:boolean,can:PermissionCheck) {
  const recent=new Date(Date.now()-7*86400000).toISOString();
  const sources:Source[]=[];
  const add=(id:string,query:PromiseLike<QueryResult>,labels:(row:EventRow)=>[string,string],href:(row:EventRow)=>string)=>{
    sources.push({id,query,map:r=>{
      const at=r.updated_at??r.created_at??'';
      const [ar,en]=labels(r);
      return {key:id+':'+r.id+':'+(r.status??'')+':'+at,ar,en,href:href(r),at};
    }});
  };
  const view=(resource:string)=>can(resource,'view');
  const approve=(resource:string)=>view(resource)&&can(resource,'approve');
  const list=(table:string,columns:string)=>supabase.from(table).select(columns).order('updated_at',{ascending:false}).limit(50);
  if(view('website')){
    add('request',list('product_requests','id,request_number,status,updated_at').eq('status','new').eq('is_test',false),r=>['طلب منتج جديد: '+r.request_number,'New product request: '+r.request_number],()=>'/erp/requests/products');
    add('message',supabase.from('contact_messages').select('id,created_at').eq('is_read',false).order('created_at',{ascending:false}).limit(50),()=>['رسالة جديدة من الموقع','New website message'],()=>'/erp/requests/messages');
  }
  if(approve('finance')){
    add('expense',list('expenses','id,expense_number,status,updated_at').eq('status','pending').is('journal_entry_id',null),r=>['مصروف ينتظر الاعتماد: '+r.expense_number,'Expense awaiting approval: '+r.expense_number],r=>'/erp/finance/expenses/'+r.id);
  }
  if(view('finance')||view('sales')){
    if(approve('finance')||approve('sales')||manager){
      add('payment',list('payment_submissions','id,reference_number,status,updated_at').in('status',['pending','verified']),r=>['دفعة تحتاج مراجعة: '+r.reference_number,'Payment requires review: '+r.reference_number],r=>view('finance')?'/erp/finance/payments/'+r.id:'/erp/sales/payments');
    }
    if(view('sales')){
      add('invoice',list('sales_invoices','id,invoice_number,status,updated_at').eq('status','confirmed').eq('is_test',false).gte('updated_at',recent),r=>['فاتورة مبيعات مؤكدة: '+r.invoice_number,'Sales invoice confirmed: '+r.invoice_number],()=>'/erp/sales/invoices');
    }
  }
  if(approve('procurement')){
    add('purchase',list('purchase_orders','id,po_number,status,updated_at').eq('status','pending'),r=>['طلب شراء ينتظر الاعتماد: '+r.po_number,'Purchase order awaiting approval: '+r.po_number],r=>'/erp/procurement/purchase-orders/'+r.id);
  }
  if(approve('employees')){
    add('leave',list('leave_requests','id,status,updated_at').eq('status','pending'),()=>['طلب إجازة ينتظر الاعتماد','Leave request awaiting approval'],()=>'/erp/hr/leaves');
  }
  if(approve('customers')){
    sources.push({id:'registration',query:supabase.rpc('erp_customer_registration_queue'),map:r=>({key:'registration:'+r.visit_id,ar:'عميل جديد ينتظر الاعتماد: '+r.visit_number,en:'Customer registration awaiting approval: '+r.visit_number,href:'/erp/customers',at:String(r.visit_date??'')})});
  }
  if(manager&&view('field_sales')){
    add('closing',list('daily_closings','id,closing_date,status,updated_at').eq('status','submitted'),r=>['إغلاق يومي ينتظر الاعتماد: '+r.closing_date,'Daily close pending approval: '+r.closing_date],()=>'/erp/field-sales/daily-closing');
    add('transfer',list('rep_stock_transfers','id,transfer_number,status,updated_at').eq('status','pending'),r=>['نقل عهدة ينتظر التأكيد: '+r.transfer_number,'Stock custody transfer awaiting confirmation: '+r.transfer_number],()=>'/erp/field-sales/stock-transfers');
  }
  if(rep&&!manager&&view('field_sales')){
    add('approved',list('daily_closings','id,closing_date,status,updated_at').eq('employee_id',employeeId).eq('status','approved').gte('updated_at',recent),r=>['تم اعتماد الإغلاق: '+r.closing_date,'Daily close approved: '+r.closing_date],()=>'/erp/field-sales/daily-closing');
    add('rep-transfer',list('rep_stock_transfers','id,transfer_number,status,updated_at').eq('employee_id',employeeId).eq('status','confirmed').gte('updated_at',recent),r=>['تم تأكيد نقل عهدتك: '+r.transfer_number,'Your stock custody transfer was confirmed: '+r.transfer_number],()=>'/erp/field-sales/my-stock');
  }
  const results=await Promise.allSettled(sources.map(async source=>{
    const {data,error}=await source.query;
    if(error)throw error;
    const rows=(Array.isArray(data)?data:[]) as EventRow[];
    return rows.filter(r=>source.id!=='registration'||r.status==='pending').map(source.map);
  }));
  const events=results.flatMap(r=>r.status==='fulfilled'?r.value:[]).sort((a,b)=>b.at.localeCompare(a.at));
  return {events,partial:results.some(r=>r.status==='rejected')};
}
