import { describe, it, expect } from 'vitest';
import { canAccessPath, homeForRoles } from '../roleAccess';
const check = (...resources:string[]) => (resource:string,action:string)=>resources.includes(resource)&&action==='view';
describe('employee workspace isolation',()=>{
 it('restricts field sales to personal routes even when the group is visible',()=>{
  const roles=['sales_rep'], allowed=check('field_sales');
  expect(homeForRoles(roles,allowed)).toBe('/erp/field-sales/my-workspace');
  for(const path of ['/erp','/erp/field-sales','/erp/field-sales/reps','/erp/field-sales/territories','/erp/field-sales/commissions','/erp/field-sales/stock-transfers','/erp/settings','/erp/finance/journals','/erp/inventory']) expect(canAccessPath(path,roles,allowed)).toBe(false);
  for(const path of ['/erp/field-sales/my-workspace','/erp/field-sales/my-invoice','/erp/field-sales/my-stock','/erp/field-sales/visits','/erp/field-sales/daily-closing']) expect(canAccessPath(path,roles,allowed)).toBe(true);
 });
 it('warehouse sees inventory and procurement, not finance',()=>{
  const roles=['warehouse'], allowed=check('inventory','procurement','products');
  expect(homeForRoles(roles,allowed)).toBe('/erp/inventory');
  expect(canAccessPath('/erp/procurement/purchase-orders',roles,allowed)).toBe(true);
  expect(canAccessPath('/erp/finance/journals',roles,allowed)).toBe(false);
 });
 it('accountant sees accounting and inventory, not sales administration',()=>{
  const roles=['finance'], allowed=check('finance','inventory','sales','reports','procurement');
  expect(canAccessPath('/erp/finance/journals',roles,allowed)).toBe(true);
  expect(canAccessPath('/erp/sales/payments',roles,allowed)).toBe(true);
  expect(canAccessPath('/erp/sales/targets',roles,allowed)).toBe(false);
  expect(canAccessPath('/erp/procurement/purchase-orders',roles,allowed)).toBe(false);
 });
 it('combines additional roles without granting management',()=>{
  const roles=['finance','warehouse','sales_rep'], allowed=check('finance','inventory','procurement','field_sales');
  expect(canAccessPath('/erp/finance/journals',roles,allowed)).toBe(true);
  expect(canAccessPath('/erp/procurement/purchase-orders',roles,allowed)).toBe(true);
  expect(canAccessPath('/erp/field-sales/my-workspace',roles,allowed)).toBe(true);
  expect(canAccessPath('/erp/field-sales/reps',roles,allowed)).toBe(false);
 });
 it('manager has full access while an unauthorized session fails closed',()=>{
  expect(homeForRoles(['admin'],check('settings'))).toBe('/erp');
  expect(canAccessPath('/erp/settings/permissions',['admin'],check('settings'))).toBe(true);
  expect(canAccessPath('/erp/field-sales/reps',['admin'],check('field_sales'))).toBe(true);
  expect(homeForRoles([],check('settings'))).toBe('/erp/no-access');
  expect(canAccessPath('/erp/settings',[],check('settings'))).toBe(false);
 });
});

describe('HR and executive access',()=>{
 it('uses real HR permission and denies default accountant/representative',()=>{
  expect(canAccessPath('/erp/hr/payroll',['owner'],check('employees'))).toBe(true);
  expect(canAccessPath('/erp/hr/payroll',['finance'],check('finance'))).toBe(false);
  expect(canAccessPath('/erp/hr/employees',['finance'],check('employees'))).toBe(true);
  expect(canAccessPath('/erp/hr',['sales_rep'],check('field_sales'))).toBe(false);
 });
 it('permits invoice detail and website catalogue only with the actual permissions',()=>{
  expect(canAccessPath('/erp/sales/invoices/abc',['finance'],check('sales'))).toBe(true);
  expect(canAccessPath('/erp/procurement/supplier-invoices/abc',['finance'],check('procurement'))).toBe(true);
  expect(canAccessPath('/erp/website/catalog',['sales'],check('website'))).toBe(true);
  expect(canAccessPath('/erp/website/catalog',['sales_rep'],check('field_sales'))).toBe(false);
  expect(canAccessPath('/erp/procurement/shipments',['finance'],check('procurement','finance'))).toBe(true);
  expect(canAccessPath('/erp/procurement/shipments',['sales_rep'],check('field_sales'))).toBe(false);
 });
 it('keeps sensitive executive reports restricted',()=>{
  expect(canAccessPath('/erp/reports/executive',['finance'],check('finance','reports'))).toBe(false);
  expect(canAccessPath('/erp/reports/executive',['admin'],check('finance','reports'))).toBe(true);
  expect(canAccessPath('/erp/reports/executive',['admin'],check('reports'))).toBe(false);
 });
});
