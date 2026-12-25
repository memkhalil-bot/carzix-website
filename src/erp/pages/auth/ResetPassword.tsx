import { useState, useEffect } from 'react';
import { useLocation } from 'wouter';
import { Eye, EyeOff } from 'lucide-react';
import { useLang } from '../../contexts/LangContext';
import { supabase } from '../../lib/supabase';
import { t } from '../../i18n';

type State = 'waiting' | 'ready' | 'submitting' | 'done' | 'expired';

export function ErpResetPassword() {
  const { lang, setLang } = useLang();
  const [, navigate] = useLocation();
  const ar = lang === 'ar';

  const [state, setState] = useState<State>('waiting');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    // Supabase processes the #access_token fragment automatically when detectSessionInUrl is true.
    // We listen for the PASSWORD_RECOVERY event to know the token was accepted.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'PASSWORD_RECOVERY') {
        setState('ready');
      }
      if (event === 'SIGNED_IN') {
        // already handled via PASSWORD_RECOVERY above
      }
    });

    // Fallback: if no event fires within 10 s the link is expired/invalid
    const timer = setTimeout(() => {
      setState(prev => prev === 'waiting' ? 'expired' : prev);
    }, 10_000);

    return () => {
      subscription.unsubscribe();
      clearTimeout(timer);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password.length < 8) {
      setError(t('auth.passwordTooShort', lang));
      return;
    }
    if (password !== confirm) {
      setError(t('auth.passwordMismatch', lang));
      return;
    }

    setState('submitting');
    const { error: err } = await supabase.auth.updateUser({ password });
    if (err) {
      setError(err.message);
      setState('ready');
    } else {
      setState('done');
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center bg-erp-workspace px-4 py-8">
      {/* Language toggle */}
      <button
        onClick={() => setLang(ar ? 'en' : 'ar')}
        className="fixed top-4 end-4 text-xs font-medium text-erp-muted hover:text-erp-primary transition-colors px-3 py-1.5 rounded-lg border border-erp-border bg-white"
        type="button"
      >
        {ar ? 'English' : 'عربي'}
      </button>

      <div className="w-full max-w-sm">
        {/* Logo */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center gap-2 mb-4">
            <span className="text-2xl font-bold text-erp-primary">CARZIX</span>
            <span className="text-xs bg-erp-primary/10 text-erp-primary px-2 py-1 rounded font-mono">ERP</span>
          </div>
        </div>

        {/* Waiting for token */}
        {state === 'waiting' && (
          <div className="bg-white rounded-2xl border border-erp-border p-6 shadow-sm text-center">
            <div className="w-6 h-6 border-2 border-erp-primary border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-sm text-erp-muted">{t('common.loading', lang)}</p>
          </div>
        )}

        {/* Expired / invalid link */}
        {state === 'expired' && (
          <div className="bg-white rounded-2xl border border-erp-border p-6 shadow-sm space-y-4 text-center" dir={ar ? 'rtl' : 'ltr'}>
            <div className="w-12 h-12 mx-auto rounded-full bg-red-100 flex items-center justify-center">
              <svg className="w-6 h-6 text-red-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-erp-text">{t('auth.expiredResetLink', lang)}</h2>
              <p className="text-sm text-erp-muted mt-1">{t('auth.expiredBody', lang)}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/erp/login')}
              className="w-full bg-erp-primary hover:bg-erp-primary-hover text-white font-medium py-2.5 px-4 rounded-lg text-sm transition-colors"
            >
              {t('auth.requestNewLink', lang)}
            </button>
          </div>
        )}

        {/* New password form */}
        {(state === 'ready' || state === 'submitting') && (
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-2xl border border-erp-border p-6 shadow-sm space-y-4"
            dir={ar ? 'rtl' : 'ltr'}
          >
            <div className="text-center mb-2">
              <h2 className="text-xl font-semibold text-erp-text">{t('auth.resetYourPassword', lang)}</h2>
              <p className="text-sm text-erp-muted mt-1">{t('auth.resetSubtitle', lang)}</p>
            </div>

            {error && (
              <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-erp-text mb-1">
                {t('auth.newPassword', lang)}
              </label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-erp-border bg-white px-3 py-2.5 pe-10 text-sm text-erp-text focus:outline-none focus:ring-2 focus:ring-erp-primary focus:border-transparent"
                />
                <button
                  type="button"
                  onClick={() => setShowPw(v => !v)}
                  aria-label={t(showPw ? 'auth.hidePassword' : 'auth.showPassword', lang)}
                  className="absolute inset-y-0 end-0 flex items-center pe-3 text-erp-muted hover:text-erp-primary"
                >
                  {showPw ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-erp-text mb-1">
                {t('auth.confirmPassword', lang)}
              </label>
              <div className="relative">
                <input
                  type={showConfirm ? 'text' : 'password'}
                  required
                  autoComplete="new-password"
                  value={confirm}
                  onChange={e => setConfirm(e.target.value)}
                  className="w-full rounded-lg border border-erp-border bg-white px-3 py-2.5 pe-10 text-sm text-erp-text focus:outline-none focus:ring-2 focus:ring-erp-primary focus:border-transparent"
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm(v => !v)}
                  aria-label={t(showConfirm ? 'auth.hidePassword' : 'auth.showPassword', lang)}
                  className="absolute inset-y-0 end-0 flex items-center pe-3 text-erp-muted hover:text-erp-primary"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={state === 'submitting'}
              className="w-full bg-erp-primary hover:bg-erp-primary-hover disabled:opacity-60 text-white font-medium py-2.5 px-4 rounded-lg text-sm transition-colors"
            >
              {state === 'submitting' ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {t('common.loading', lang)}
                </span>
              ) : t('auth.updatePassword', lang)}
            </button>
          </form>
        )}

        {/* Success */}
        {state === 'done' && (
          <div className="bg-white rounded-2xl border border-erp-border p-6 shadow-sm space-y-4 text-center" dir={ar ? 'rtl' : 'ltr'}>
            <div className="w-12 h-12 mx-auto rounded-full bg-green-100 flex items-center justify-center">
              <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <div>
              <h2 className="text-lg font-semibold text-erp-text">{t('auth.passwordUpdated', lang)}</h2>
              <p className="text-sm text-erp-muted mt-1">{t('auth.passwordUpdatedBody', lang)}</p>
            </div>
            <button
              type="button"
              onClick={() => navigate('/erp/login')}
              className="w-full bg-erp-primary hover:bg-erp-primary-hover text-white font-medium py-2.5 px-4 rounded-lg text-sm transition-colors"
            >
              {t('auth.signIn', lang)}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
