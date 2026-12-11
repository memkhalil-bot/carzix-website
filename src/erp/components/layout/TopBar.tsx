import { Menu, Globe } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';

interface Props {
  title: string;
  onMenuClick: () => void;
  icon?: React.ReactNode;
  actions?: React.ReactNode;
}

export function TopBar({ title, onMenuClick, icon, actions }: Props) {
  const { setLang, isAr } = useLang();

  return (
    <header className="sticky top-0 z-10 h-16 flex items-center justify-between px-4 bg-white dark:bg-gray-900 border-b border-gray-100 dark:border-gray-700/50">
      <div className="flex items-center gap-3">
        <button
          onClick={onMenuClick}
          className="lg:hidden p-2 rounded-lg text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          <Menu size={20} />
        </button>
        {icon && <span className="text-gray-400">{icon}</span>}
        <h1 className="text-base font-semibold text-gray-900 dark:text-white">{title}</h1>
      </div>

      <div className="flex items-center gap-2">
        {actions}
        <button
          onClick={() => setLang(isAr ? 'en' : 'ar')}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm text-gray-600 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800 transition-colors"
          title="Toggle language"
        >
          <Globe size={16} />
          <span className="font-medium">{isAr ? 'EN' : 'عربي'}</span>
        </button>
      </div>
    </header>
  );
}
