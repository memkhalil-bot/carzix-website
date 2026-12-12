import { Menu, Globe, Bell, ChevronDown, LogOut, User } from 'lucide-react';
import { useState, useRef, useEffect } from 'react';
import { useLang } from '../../contexts/LangContext';
import { useAuth } from '../../contexts/AuthContext';
import { t } from '../../i18n';

interface Props {
  title: string;
  onMenuClick: () => void;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
}

export function TopBar({ title, onMenuClick, icon, actions }: Props) {
  const { setLang, isAr, lang } = useLang();
  const { employee, signOut } = useAuth();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    }
    if (dropdownOpen) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [dropdownOpen]);

  const displayName = isAr
    ? (employee?.full_name_ar || employee?.full_name || '—')
    : (employee?.full_name || '—');

  const initials = (employee?.full_name || '?')
    .split(' ')
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <header className="sticky top-0 z-10 h-16 flex items-center justify-between px-4 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-700/50">
      {/* Left: menu + title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 flex-shrink-0"
        >
          <Menu size={20} />
        </button>
        {icon && <span className="text-gray-400 flex-shrink-0">{icon}</span>}
        <h1 className="text-base font-semibold text-gray-900 dark:text-white truncate">{title}</h1>
      </div>

      {/* Right: actions + lang toggle + notifications + user dropdown */}
      <div className="flex items-center gap-1">
        {actions}

        {/* Language toggle */}
        <button
          onClick={() => setLang(isAr ? 'en' : 'ar')}
          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          title="Toggle language"
        >
          <Globe size={15} />
          <span className="font-medium text-xs">{isAr ? 'EN' : 'عربي'}</span>
        </button>

        {/* Notifications placeholder */}
        <button
          className="relative p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          title={lang === 'ar' ? 'الإشعارات' : 'Notifications'}
        >
          <Bell size={18} />
          {/* Dot placeholder — wired up in P2+ */}
          <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 bg-red-500 rounded-full" />
        </button>

        {/* User dropdown */}
        {employee && (
          <div className="relative" ref={dropdownRef}>
            <button
              onClick={() => setDropdownOpen(v => !v)}
              className="flex items-center gap-2 px-2 py-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
            >
              {/* Avatar */}
              {employee.avatar_url ? (
                <img src={employee.avatar_url} alt={displayName}
                  className="w-7 h-7 rounded-full object-cover" />
              ) : (
                <div className="w-7 h-7 rounded-full bg-erp-primary text-white text-xs font-bold flex items-center justify-center select-none">
                  {initials}
                </div>
              )}
              <div className="hidden sm:flex flex-col items-start">
                <span className="text-sm font-medium text-gray-900 dark:text-white leading-tight max-w-[120px] truncate">
                  {displayName}
                </span>
              </div>
              <ChevronDown size={14} className="text-gray-400 hidden sm:block" />
            </button>

            {dropdownOpen && (
              <div className="absolute end-0 mt-1 w-56 bg-white dark:bg-gray-900 border border-erp-border dark:border-gray-700 rounded-xl shadow-lg z-50 py-1">
                {/* Identity block */}
                <div className="px-4 py-3 border-b border-gray-100 dark:border-gray-700">
                  <p className="text-sm font-semibold text-gray-900 dark:text-white truncate">{displayName}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate">{employee.email}</p>
                  {employee.job_title && (
                    <p className="text-xs text-gray-400 mt-0.5">{employee.job_title}</p>
                  )}
                </div>

                {/* Sign out */}
                <button
                  onClick={() => { setDropdownOpen(false); signOut(); }}
                  className="w-full flex items-center gap-2.5 px-4 py-2.5 text-sm text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 transition-colors"
                >
                  <LogOut size={15} />
                  {t('auth.signOut', lang)}
                </button>
              </div>
            )}
          </div>
        )}

        {/* Fallback if no employee loaded */}
        {!employee && (
          <div className="w-7 h-7 rounded-full bg-gray-200 dark:bg-gray-700 flex items-center justify-center">
            <User size={14} className="text-gray-400" />
          </div>
        )}
      </div>
    </header>
  );
}
