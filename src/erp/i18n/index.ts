export type Lang = 'en' | 'ar';

type Dict = Record<string, Record<Lang, string>>;

const dict: Dict = {
  // Navigation
  'nav.dashboard':     { en: 'Dashboard',       ar: 'لوحة التحكم' },
  'nav.products':      { en: 'Products',         ar: 'المنتجات' },
  'nav.inventory':     { en: 'Inventory',        ar: 'المخزون' },
  'nav.sales':         { en: 'Sales',            ar: 'المبيعات' },
  'nav.procurement':   { en: 'Procurement',      ar: 'المشتريات' },
  'nav.finance':       { en: 'Finance',          ar: 'المالية' },
  'nav.customers':     { en: 'Customers',        ar: 'العملاء' },
  'nav.requests':      { en: 'Requests',         ar: 'الطلبات' },
  'nav.employees':     { en: 'Employees',        ar: 'الموظفون' },
  'nav.settings':      { en: 'Settings',         ar: 'الإعدادات' },
  'nav.reports':       { en: 'Reports',          ar: 'التقارير' },

  // Auth
  'auth.signIn':       { en: 'Sign In',          ar: 'تسجيل الدخول' },
  'auth.signOut':      { en: 'Sign Out',         ar: 'تسجيل الخروج' },
  'auth.email':        { en: 'Email',            ar: 'البريد الإلكتروني' },
  'auth.password':     { en: 'Password',         ar: 'كلمة المرور' },
  'auth.forgotPassword':{ en: 'Forgot password?',ar: 'نسيت كلمة المرور؟' },
  'auth.welcome':      { en: 'Welcome back',     ar: 'أهلاً وسهلاً' },
  'auth.signInSubtitle':{ en: 'Sign in to CARZIX ERP',ar: 'تسجيل الدخول إلى نظام كارزيكس' },

  // Common
  'common.save':       { en: 'Save',             ar: 'حفظ' },
  'common.cancel':     { en: 'Cancel',           ar: 'إلغاء' },
  'common.delete':     { en: 'Delete',           ar: 'حذف' },
  'common.edit':       { en: 'Edit',             ar: 'تعديل' },
  'common.add':        { en: 'Add',              ar: 'إضافة' },
  'common.search':     { en: 'Search',           ar: 'بحث' },
  'common.filter':     { en: 'Filter',           ar: 'تصفية' },
  'common.export':     { en: 'Export',           ar: 'تصدير' },
  'common.approve':    { en: 'Approve',          ar: 'اعتماد' },
  'common.reject':     { en: 'Reject',           ar: 'رفض' },
  'common.status':     { en: 'Status',           ar: 'الحالة' },
  'common.date':       { en: 'Date',             ar: 'التاريخ' },
  'common.amount':     { en: 'Amount',           ar: 'المبلغ' },
  'common.total':      { en: 'Total',            ar: 'الإجمالي' },
  'common.actions':    { en: 'Actions',          ar: 'الإجراءات' },
  'common.loading':    { en: 'Loading…',         ar: 'جاري التحميل…' },
  'common.noData':     { en: 'No data yet',      ar: 'لا توجد بيانات بعد' },
  'common.required':   { en: 'Required',         ar: 'مطلوب' },
  'common.yes':        { en: 'Yes',              ar: 'نعم' },
  'common.no':         { en: 'No',               ar: 'لا' },
  'common.close':      { en: 'Close',            ar: 'إغلاق' },
  'common.confirm':    { en: 'Confirm',          ar: 'تأكيد' },
  'common.back':       { en: 'Back',             ar: 'رجوع' },
  'common.new':        { en: 'New',              ar: 'جديد' },
  'common.view':       { en: 'View',             ar: 'عرض' },
  'common.download':   { en: 'Download',         ar: 'تنزيل' },
  'common.print':      { en: 'Print',            ar: 'طباعة' },
  'common.qar':        { en: 'QAR',              ar: 'ر.ق' },
  'common.usd':        { en: 'USD',              ar: 'دولار' },

  // Dashboard
  'dashboard.title':          { en: 'Dashboard',          ar: 'لوحة التحكم' },
  'dashboard.inventoryValue': { en: 'Inventory Value',    ar: 'قيمة المخزون' },
  'dashboard.lowStock':       { en: 'Low Stock',          ar: 'مخزون منخفض' },
  'dashboard.pendingRequests':{ en: 'Pending Requests',   ar: 'طلبات معلقة' },
  'dashboard.unpaidInvoices': { en: 'Unpaid Invoices',    ar: 'فواتير غير مدفوعة' },
  'dashboard.expensesYTD':    { en: 'Expenses YTD',       ar: 'المصاريف حتى الآن' },
  'dashboard.draftInvoices':  { en: 'Draft Invoices',     ar: 'فواتير مسودة' },

  // Inventory
  'inventory.sku':            { en: 'SKU',                ar: 'رمز المنتج' },
  'inventory.product':        { en: 'Product',            ar: 'المنتج' },
  'inventory.size':           { en: 'Size',               ar: 'الحجم' },
  'inventory.onHand':         { en: 'On Hand',            ar: 'المتوفر' },
  'inventory.minStock':       { en: 'Min. Stock',         ar: 'الحد الأدنى' },
  'inventory.costUSD':        { en: 'Cost (USD)',         ar: 'التكلفة (USD)' },
  'inventory.valueUSD':       { en: 'Value (USD)',        ar: 'القيمة (USD)' },
  'inventory.lowStock':       { en: 'Low Stock',          ar: 'مخزون منخفض' },

  // Settings
  'settings.company':         { en: 'Company Settings',  ar: 'إعدادات الشركة' },
  'settings.employees':       { en: 'Employees',         ar: 'الموظفون' },
  'settings.roles':           { en: 'Roles & Permissions',ar: 'الأدوار والصلاحيات' },
  'settings.companyName':     { en: 'Company Name',      ar: 'اسم الشركة' },
  'settings.companyNameAr':   { en: 'Company Name (Arabic)',ar: 'اسم الشركة (عربي)' },
  'settings.crNumber':        { en: 'CR Number',         ar: 'رقم السجل التجاري' },
  'settings.vatNumber':       { en: 'VAT Number',        ar: 'الرقم الضريبي' },
  'settings.phone':           { en: 'Phone',             ar: 'الهاتف' },
  'settings.email':           { en: 'Email',             ar: 'البريد الإلكتروني' },
  'settings.website':         { en: 'Website',           ar: 'الموقع الإلكتروني' },
  'settings.currency':        { en: 'Base Currency',     ar: 'العملة الأساسية' },
  'settings.usdRate':         { en: 'USD → QAR Rate',   ar: 'سعر الدولار' },
  'settings.savedOk':         { en: 'Settings saved',    ar: 'تم حفظ الإعدادات' },

  // Employees
  'employees.invite':         { en: 'Invite Employee',   ar: 'دعوة موظف' },
  'employees.name':           { en: 'Full Name',         ar: 'الاسم الكامل' },
  'employees.role':           { en: 'Role',              ar: 'الدور' },
  'employees.status':         { en: 'Status',            ar: 'الحالة' },
  'employees.active':         { en: 'Active',            ar: 'نشط' },
  'employees.invited':        { en: 'Invited',           ar: 'مدعو' },
  'employees.suspended':      { en: 'Suspended',         ar: 'موقوف' },
};

export function t(key: string, lang: Lang): string {
  return dict[key]?.[lang] ?? key;
}
