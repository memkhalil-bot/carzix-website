export type PermissionCheck = (resource: string, action: string) => boolean;
export const ROLE_OPTIONS = [
  { value: 'sales_rep', ar: 'مندوب مبيعات', en: 'Field sales representative' },
  { value: 'warehouse', ar: 'مسؤول الإمدادات والمخزون', en: 'Supply & warehouse officer' },
  { value: 'finance', ar: 'محاسب', en: 'Accountant' },
  { value: 'sales', ar: 'موظف المبيعات الداخلية', en: 'Sales staff' },
  { value: 'viewer', ar: 'اطلاع فقط', en: 'Read-only viewer' },
  { value: 'admin', ar: 'مدير بصلاحيات كاملة', en: 'Full-access manager' },
] as const;
export const isFullAccess = (roles: string[]) => roles.includes('owner') || roles.includes('admin');
export const roleLabel = (role: string, ar: boolean) => role === 'owner' ? (ar ? 'مالك النظام' : 'Owner') : ROLE_OPTIONS.find(r => r.value === role)?.[ar ? 'ar' : 'en'] ?? role;
const ownFieldRoutes = new Set(['/erp/field-sales/my-workspace','/erp/field-sales/my-invoice','/erp/field-sales/my-stock','/erp/field-sales/visits','/erp/field-sales/daily-closing']);
export function canAccessPath(path: string, roles: string[], allowed: PermissionCheck): boolean {
  if (!roles.length) return false;
  if (path === '/erp' || path === '/erp/reports/dashboard') return isFullAccess(roles);
  if (path.startsWith('/erp/field-sales')) return allowed('field_sales','view') && (isFullAccess(roles) || (roles.includes('sales_rep') && ownFieldRoutes.has(path)));
  if (path === '/erp/employees') return isFullAccess(roles) && allowed('employees','view');
  if (path.startsWith('/erp/hr')) return allowed('employees','view');
  if (path === '/erp/reports/executive') return isFullAccess(roles) && allowed('finance','view') && allowed('reports','view');
  if (path.startsWith('/erp/assets')) return allowed('finance','view') && (isFullAccess(roles) || roles.includes('finance'));
  if (path.startsWith('/erp/budgets')) return allowed('finance','view') && (isFullAccess(roles) || roles.includes('finance'));
  if (path.startsWith('/erp/settings')) return isFullAccess(roles) && allowed('settings','view');
  if (path === '/erp/suppliers') return allowed('procurement','view') && (isFullAccess(roles) || roles.includes('warehouse') || roles.includes('viewer'));
  if (path.startsWith('/erp/procurement')) return allowed('procurement','view') && (isFullAccess(roles) || roles.includes('warehouse') || roles.includes('viewer') || (roles.includes('finance') && (path === '/erp/procurement/shipments' || path === '/erp/procurement/supplier-invoices' || path.startsWith('/erp/procurement/supplier-invoices/'))));
  if (path.startsWith('/erp/sales')) return allowed('sales','view') && (isFullAccess(roles) || roles.includes('sales') || roles.includes('viewer') || (roles.includes('finance') && (['/erp/sales/invoices','/erp/sales/payments'].includes(path) || path.startsWith('/erp/sales/invoices/'))));
  if (path.startsWith('/erp/requests') || path.startsWith('/erp/website/')) return allowed('website','view');
  const resource = path.split('/')[2];
  if (!['products','inventory','customers','finance','reports'].includes(resource)) return false;
  return allowed(resource,'view');
}
export function homeForRoles(roles: string[], allowed: PermissionCheck): string {
  if (isFullAccess(roles)) return '/erp';
  const preferred = roles.includes('sales_rep') ? '/erp/field-sales/my-workspace' : roles.includes('finance') ? '/erp/finance/journals' : roles.includes('warehouse') ? '/erp/inventory' : roles.includes('sales') ? '/erp/sales/invoices' : '';
  if (preferred && canAccessPath(preferred,roles,allowed)) return preferred;
  const paths = ['/erp/field-sales/my-workspace','/erp/inventory','/erp/finance/journals','/erp/sales/invoices','/erp/products','/erp/customers','/erp/reports/trial-balance','/erp/procurement/purchase-orders','/erp/hr','/erp/website/catalog'];
  return paths.find(p => canAccessPath(p,roles,allowed)) ?? '/erp/no-access';
}
