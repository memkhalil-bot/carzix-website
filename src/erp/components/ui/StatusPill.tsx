import { clsx } from 'clsx';

const colorMap: Record<string, string> = {
  draft:              'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  pending:            'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200',
  approved:           'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  confirmed:          'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  cancelled:          'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  rejected:           'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  active:             'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  inactive:           'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400',
  invited:            'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  suspended:          'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
  new:                'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200',
  low:                'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  ordered:            'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  received:           'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  partially_received: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200',
  paid:               'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  overdue:            'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  sent:               'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  accepted:           'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  expired:            'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400',
  pending_approval:   'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200',
  in_transit:         'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  inspected:          'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200',
  completed:          'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  portal_viewed:      'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  portal_accepted:    'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  portal_rejected:    'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  archived:           'bg-gray-100 text-gray-500 dark:bg-gray-700 dark:text-gray-400',
  delivered:          'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  dispatched:         'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  picking:            'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200',
  packed:             'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200',
  partial_return:     'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
};

const labelMap: Record<string, { en: string; ar: string }> = {
  draft:              { en: 'Draft',             ar: 'مسودة' },
  pending:            { en: 'Pending',           ar: 'معلق' },
  approved:           { en: 'Approved',          ar: 'مُعتمد' },
  confirmed:          { en: 'Confirmed',         ar: 'مؤكد' },
  cancelled:          { en: 'Cancelled',         ar: 'ملغي' },
  rejected:           { en: 'Rejected',          ar: 'مرفوض' },
  active:             { en: 'Active',            ar: 'نشط' },
  inactive:           { en: 'Inactive',          ar: 'غير نشط' },
  invited:            { en: 'Invited',           ar: 'مدعو' },
  suspended:          { en: 'Suspended',         ar: 'موقوف' },
  new:                { en: 'New',               ar: 'جديد' },
  low:                { en: 'Low',               ar: 'منخفض' },
  ordered:            { en: 'Ordered',           ar: 'مطلوب' },
  received:           { en: 'Received',          ar: 'مستلم' },
  partially_received: { en: 'Partial',           ar: 'مستلم جزئياً' },
  paid:               { en: 'Paid',              ar: 'مدفوع' },
  overdue:            { en: 'Overdue',           ar: 'متأخر' },
  sent:               { en: 'Sent',              ar: 'مُرسل' },
  accepted:           { en: 'Accepted',          ar: 'مقبول' },
  expired:            { en: 'Expired',           ar: 'منتهي' },
  pending_approval:   { en: 'Pending Approval',  ar: 'بانتظار الموافقة' },
  in_transit:         { en: 'In Transit',        ar: 'قيد الاستلام' },
  inspected:          { en: 'Inspected',         ar: 'تم الفحص' },
  completed:          { en: 'Completed',         ar: 'مكتمل' },
  portal_viewed:      { en: 'Viewed',            ar: 'فُتح' },
  portal_accepted:    { en: 'Accepted (Portal)', ar: 'قبل عبر البوابة' },
  portal_rejected:    { en: 'Rejected (Portal)', ar: 'رفض عبر البوابة' },
  archived:           { en: 'Closed',            ar: 'مغلق' },
  delivered:          { en: 'Delivered',         ar: 'مُسلَّم' },
  dispatched:         { en: 'Dispatched',        ar: 'مُرسَل' },
  picking:            { en: 'Picking',           ar: 'قيد الجمع' },
  packed:             { en: 'Packed',            ar: 'مُعبَّأ' },
  partial_return:     { en: 'Partial Return',    ar: 'إرجاع جزئي' },
};

interface Props {
  status: string;
  label?: string;
  lang?: 'en' | 'ar';
}

export function StatusPill({ status, label, lang }: Props) {
  const key = status.toLowerCase();
  let displayLabel = label ?? status;
  if (!label && lang) {
    displayLabel = lang === 'ar'
      ? (labelMap[key]?.ar ?? status)
      : (labelMap[key]?.en ?? status);
  }
  return (
    <span className={clsx(
      'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium',
      colorMap[key] ?? 'bg-gray-100 text-gray-700'
    )}>
      {displayLabel}
    </span>
  );
}
