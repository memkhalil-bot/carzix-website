import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fetchNotices } from '../notifications';
const mock=vi.hoisted(()=>({from:vi.fn(),rpc:vi.fn(),filters:[] as Array<[string,string,unknown]>}));
vi.mock('../../lib/supabase',()=>({supabase:{from:mock.from,rpc:mock.rpc}}));
function query(table:string,result:{data:unknown;error:unknown}){
 const q:Record<string,unknown>={then:(resolve:(v:unknown)=>unknown)=>Promise.resolve(result).then(resolve)};
 for(const method of ['select','order','limit','eq','is','in','gte']){
  q[method]=(...args:unknown[])=>{mock.filters.push([table,method,args]);return q;};
 }
 return q;
}
beforeEach(()=>{
 mock.filters.length=0;mock.from.mockReset();mock.rpc.mockReset();
 mock.from.mockImplementation((table:string)=>query(table,{data:[{id:'1',updated_at:'2026-12-29',status:'pending',expense_number:'E-1',transfer_number:'T-1',closing_date:'2026-12-29'}],error:null}));
 mock.rpc.mockResolvedValue({data:[],error:null});
});
describe('permission-scoped operational notifications',()=>{
 it('limits a field representative to own work events',async()=>{
  const r=await fetchNotices('rep-1',false,true,(resource,action)=>resource==='field_sales'&&action==='view');
  expect(mock.from.mock.calls.map(x=>x[0])).toEqual(['daily_closings','rep_stock_transfers']);
  expect(mock.filters.filter(x=>x[1]==='eq'&&Array.isArray(x[2])&&x[2][0]==='employee_id')).toHaveLength(2);
  expect(r.events).toHaveLength(2);
 });
 it('does not let a failed source suppress successful authorized notifications',async()=>{
  mock.from.mockImplementation((table:string)=>query(table,table==='payment_submissions'?{data:null,error:'offline'}:{data:[{id:'1',expense_number:'E-1',status:'pending',updated_at:'2026-12-29'}],error:null}));
  const r=await fetchNotices('accountant',false,false,(resource)=>resource==='finance');
  expect(r.partial).toBe(true);
  expect(r.events.map(x=>x.href)).toEqual(['/erp/finance/expenses/1']);
  expect(mock.from).not.toHaveBeenCalledWith('product_requests');
 });
});
