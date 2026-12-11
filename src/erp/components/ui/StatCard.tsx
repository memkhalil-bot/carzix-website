import { clsx } from 'clsx';
import type { LucideIcon } from 'lucide-react';

interface Props {
  title: string;
  value: string | number;
  subtitle?: string;
  icon: LucideIcon;
  color?: 'blue' | 'green' | 'orange' | 'red' | 'purple' | 'gray';
  onClick?: () => void;
}

const colorTokens = {
  blue:   { bg: 'bg-blue-50 dark:bg-blue-950/30',   icon: 'text-blue-600 dark:text-blue-400',  border: 'border-blue-100 dark:border-blue-900' },
  green:  { bg: 'bg-green-50 dark:bg-green-950/30', icon: 'text-green-600 dark:text-green-400',border: 'border-green-100 dark:border-green-900' },
  orange: { bg: 'bg-orange-50 dark:bg-orange-950/30',icon: 'text-orange-600 dark:text-orange-400',border: 'border-orange-100 dark:border-orange-900' },
  red:    { bg: 'bg-red-50 dark:bg-red-950/30',     icon: 'text-red-600 dark:text-red-400',    border: 'border-red-100 dark:border-red-900' },
  purple: { bg: 'bg-purple-50 dark:bg-purple-950/30',icon: 'text-purple-600 dark:text-purple-400',border: 'border-purple-100 dark:border-purple-900' },
  gray:   { bg: 'bg-gray-50 dark:bg-gray-800',      icon: 'text-gray-600 dark:text-gray-400',  border: 'border-gray-100 dark:border-gray-700' },
};

export function StatCard({ title, value, subtitle, icon: Icon, color = 'blue', onClick }: Props) {
  const c = colorTokens[color];
  return (
    <div
      onClick={onClick}
      className={clsx(
        'rounded-xl border p-5 flex items-start gap-4 transition-shadow',
        c.bg, c.border,
        onClick && 'cursor-pointer hover:shadow-md'
      )}
    >
      <div className={clsx('p-2.5 rounded-lg bg-white/60 dark:bg-black/20', c.icon)}>
        <Icon size={22} />
      </div>
      <div className="min-w-0">
        <p className="text-sm text-gray-500 dark:text-gray-400 truncate">{title}</p>
        <p className="text-2xl font-semibold text-gray-900 dark:text-white mt-0.5 tabular-nums">{value}</p>
        {subtitle && <p className="text-xs text-gray-400 dark:text-gray-500 mt-1">{subtitle}</p>}
      </div>
    </div>
  );
}
