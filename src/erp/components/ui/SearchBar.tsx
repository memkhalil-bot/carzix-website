import { useLang } from '../../contexts/LangContext';
import { Search, X } from 'lucide-react';
import { useState, useEffect, useRef } from 'react';

interface Props {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  debounceMs?: number;
  className?: string;
}

export function SearchBar({ value, onChange, placeholder, debounceMs = 300, className }: Props) {
  const { isAr } = useLang();
  const [local, setLocal] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    setLocal(value);
  }, [value]);

  const handleChange = (v: string) => {
    setLocal(v);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => onChange(v), debounceMs);
  };

  return (
    <div className={`relative flex items-center ${className ?? ''}`}>
      <Search size={15} className="absolute start-3 text-gray-400 pointer-events-none" />
      <input
        type="search"
        value={local}
        onChange={e => handleChange(e.target.value)}
        placeholder={placeholder ?? (isAr ? 'بحث…' : 'Search…')}
        className="ps-9 pe-8 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary w-56"
      />
      {local && (
        <button onClick={() => handleChange('')} className="absolute end-2 text-gray-400 hover:text-gray-600">
          <X size={14} />
        </button>
      )}
    </div>
  );
}
