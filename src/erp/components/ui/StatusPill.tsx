import { clsx } from 'clsx';

const colorMap: Record<string, string> = {
  draft:     'bg-gray-100 text-gray-700 dark:bg-gray-700 dark:text-gray-200',
  pending:   'bg-yellow-100 text-yellow-800 dark:bg-yellow-900/40 dark:text-yellow-200',
  approved:  'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  confirmed: 'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  cancelled: 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  rejected:  'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
  active:    'bg-green-100 text-green-800 dark:bg-green-900/40 dark:text-green-200',
  invited:   'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200',
  suspended: 'bg-orange-100 text-orange-800 dark:bg-orange-900/40 dark:text-orange-200',
  new:       'bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-200',
  low:       'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
};

interface Props {
  status: string;
  label?: string;
}

export function StatusPill({ status, label }: Props) {
  return (
    <span className={clsx(
      'inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium',
      colorMap[status.toLowerCase()] ?? 'bg-gray-100 text-gray-700'
    )}>
      {label ?? status}
    </span>
  );
}
