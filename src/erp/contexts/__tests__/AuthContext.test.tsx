import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useState } from 'react';
import { AuthProvider, useAuth } from '../AuthContext';
import type { Session } from '@supabase/supabase-js';

const mocked=vi.hoisted(()=>({
  callback:null as null|((event:string,session:Session|null)=>void),
  employee:vi.fn(), permissions:vi.fn(), unsubscribe:vi.fn(),
}));
vi.mock('../../lib/supabase',()=>({
 supabase:{
  auth:{onAuthStateChange:(cb:typeof mocked.callback)=>{mocked.callback=cb;return {data:{subscription:{unsubscribe:mocked.unsubscribe}}};}},
  from:()=>({select:()=>({eq:()=>({eq:()=>({maybeSingle:mocked.employee})})})}),
  rpc:mocked.permissions,
 }
}));
const session=(id='user-1')=>({user:{id,email:'test@example.invalid'},access_token:'test'} as Session);
const row={id:'employee-1',full_name:'Test',email:'test@example.invalid',employee_roles:[]};
function Form(){
 const [value,setValue]=useState('');
 return <input aria-label="draft" value={value} onChange={e=>setValue(e.target.value)}/>;
}
function Guard(){
 const {loading,user,employee}=useAuth();
 return loading?<div>Loading</div>:!user?<div>Signed out</div>:!employee?<div>Denied</div>:<Form/>;
}
const emit=(event:string,s:Session|null)=>act(()=>mocked.callback?.(event,s));
beforeEach(()=>{
 mocked.employee.mockReset().mockResolvedValue({data:row,error:null,status:200});
 mocked.permissions.mockReset().mockResolvedValue({data:['finance.view'],error:null,status:200});
});
afterEach(cleanup);
describe('ERP authentication continuity',()=>{
 it('preserves an unsaved input when the same user refocuses or refreshes their token',async()=>{
  render(<AuthProvider><Guard/></AuthProvider>);
  emit('INITIAL_SESSION',session());
  const input=await screen.findByRole('textbox',{name:'draft'});
  fireEvent.change(input,{target:{value:'Unsaved expense'}});
  emit('SIGNED_IN',session());
  expect(screen.getByRole('textbox',{name:'draft'})).toBe(input);
  await waitFor(()=>expect(mocked.permissions).toHaveBeenCalledTimes(2));
  emit('TOKEN_REFRESHED',session());
  await waitFor(()=>expect(mocked.permissions).toHaveBeenCalledTimes(3));
  expect(screen.getByRole('textbox',{name:'draft'})).toHaveValue('Unsaved expense');
  mocked.employee.mockResolvedValueOnce({data:null,error:{message:'offline'},status:0});
  emit('TOKEN_REFRESHED',session());
  await waitFor(()=>expect(mocked.employee).toHaveBeenCalledTimes(4));
  expect(screen.getByRole('textbox',{name:'draft'})).toHaveValue('Unsaved expense');
  emit('SIGNED_OUT',null);
  expect(screen.getByText('Signed out')).toBeInTheDocument();
 });
 it('unmounts the old identity on account change and removes access when the employee is inactive',async()=>{
  render(<AuthProvider><Guard/></AuthProvider>);
  emit('INITIAL_SESSION',session());
  fireEvent.change(await screen.findByRole('textbox',{name:'draft'}),{target:{value:'Private draft'}});
  emit('SIGNED_IN',session('user-2'));
  expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  expect(await screen.findByRole('textbox',{name:'draft'})).toHaveValue('');
  mocked.employee.mockResolvedValueOnce({data:null,error:null,status:200});
  emit('TOKEN_REFRESHED',session('user-2'));
  expect(await screen.findByText('Denied')).toBeInTheDocument();
 });
});
