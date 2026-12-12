import { Modal } from './Modal';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';

interface Props {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: string;
  confirmLabel?: string;
  confirmClass?: string;
  loading?: boolean;
}

export function ConfirmDialog({
  open, onClose, onConfirm, title, message,
  confirmLabel, confirmClass = 'bg-red-600 hover:bg-red-700', loading,
}: Props) {
  const { lang } = useLang();
  const resolvedConfirmLabel = confirmLabel ?? t('common.confirm', lang);
  return (
    <Modal open={open} onClose={onClose} title={title} size="sm"
      footer={
        <>
          <button onClick={onClose} disabled={loading}
            className="px-4 py-2 text-sm rounded-lg border border-gray-300 dark:border-gray-600 text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 transition-colors">
            {t('common.cancel', lang)}
          </button>
          <button onClick={onConfirm} disabled={loading}
            className={`px-4 py-2 text-sm rounded-lg text-white font-medium transition-colors disabled:opacity-50 ${confirmClass}`}>
            {loading ? (
              <span className="flex items-center gap-2">
                <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                {lang === 'ar' ? 'جارٍ المعالجة…' : 'Processing…'}
              </span>
            ) : resolvedConfirmLabel}
          </button>
        </>
      }
    >
      <p className="text-sm text-gray-600 dark:text-gray-300">{message}</p>
    </Modal>
  );
}
