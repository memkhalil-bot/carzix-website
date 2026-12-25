import { ReactNode } from 'react';
import { ShieldOff } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useLang } from '../contexts/LangContext';
import { t } from '../i18n';

interface Props {
  resource: string;
  action?: string;
  children: ReactNode;
}

function AccessDenied() {
  const { lang } = useLang();
  return (
    <div className="flex flex-col items-center justify-center h-64 gap-3 text-center px-4">
      <ShieldOff size={36} className="text-gray-300 dark:text-gray-600" />
      <h2 className="text-base font-semibold text-gray-700 dark:text-gray-300">
        {t('common.accessDenied', lang)}
      </h2>
      <p className="text-sm text-gray-500 dark:text-gray-400 max-w-sm">
        {t('common.unauthorized', lang)}
      </p>
    </div>
  );
}

/**
 * Client-side route guard. UI supplement only — backend RLS is authoritative.
 * Renders children when the authenticated employee has the required permission,
 * otherwise renders an access-denied message.
 */
export function PermissionGuard({ resource, action = 'view', children }: Props) {
  const { hasPermission, loading } = useAuth();

  // While auth is loading, render nothing (GuardedRoutes already shows a spinner)
  if (loading) return null;

  if (!hasPermission(resource, action)) return <AccessDenied />;

  return <>{children}</>;
}
