import { useState, FormEvent, useEffect } from 'react';
import { useLocation } from 'wouter';
import { Eye, EyeOff } from 'lucide-react';
import { useLang } from '../contexts/LangContext';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { t } from '../i18n';

const REMEMBER_KEY = 'erp-remember-email';

function mapAuthError(msg: string, lang: 'en' | 'ar'): string {
  const m = msg.toLowerCase();
  if (m.includes('invalid login') || m.includes('invalid credentials') || m.includes('wrong password')) {
    return t('auth.invalidCredentials', lang);
  }
  if (m.includes('email not confirmed')) return t('auth.emailNotConfirmed', lang);
  if (m.includes('too many requests') || m.includes('rate limit')) return t('auth.tooManyRequests', lang);
  if (m.includes('fetch') || m.includes('network') || m.includes('failed to fetch')) {
    return t('auth.networkError', lang);
  }
  return msg;
}

type Mode = 'signin' | 'forgot' | 'sent';

export function ErpLogin() {
  const { lang, setLang } = useLang();
  const { signIn } = useAuth();
  const [, navigate] = useLocation();
  const ar = lang === 'ar';

  const [mode, setMode] = useState<Mode>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  // Pre-fill remembered email on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(REMEMBER_KEY);
      if (saved) { setEmail(saved); setRememberMe(true); }
    } catch { /* ignore */ }
  }, []);

  const handleSignIn = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const { error: err } = await signIn(email, password);
    setLoading(false);
    if (err) {
      setError(mapAuthError(err, lang));
    } else {
      try {
        if (rememberMe) localStorage.setItem(REMEMBER_KEY, email);
        else localStorage.removeItem(REMEMBER_KEY);
      } catch { /* ignore */ }
      navigate('/erp');
    }
  };

  const handleForgot = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    const origin = window.location.origin;
    const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: `${origin}/erp/auth/reset-password`,
    });
    setLoading(false);
    if (err) {
      setError(mapAuthError(err.message, lang));
    } else {
      setMode('sent');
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

          {mode === 'signin' && (
            <>
              <h2 className="text-xl font-semibold text-erp-text">{t('auth.welcome', lang)}</h2>
              <p className="text-sm text-erp-muted mt-1">{t('auth.signInSubtitle', lang)}</p>
            </>
          )}
          {mode === 'forgot' && (
            <>
              <h2 className="text-xl font-semibold text-erp-text">{t('auth.forgotPasswordTitle', lang)}</h2>
              <p className="text-sm text-erp-muted mt-1">{t('auth.forgotPasswordSubtitle', lang)}</p>
            </>
          )}
          {mode === 'sent' && (
            <>
              <h2 className="text-xl font-semibold text-erp-text">{t('auth.resetLinkSent', lang)}</h2>
              <p className="text-sm text-erp-muted mt-1">{t('auth.resetLinkSentBody', lang)}</p>
            </>
          )}
        </div>

        {/* Sign-in form */}
        {mode === 'signin' && (
          <form
            onSubmit={handleSignIn}
            className="bg-white rounded-2xl border border-erp-border p-6 shadow-sm space-y-4"
            dir={ar ? 'rtl' : 'ltr'}
          >
            {error && (
              <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-erp-text mb-1">
                {t('auth.email', lang)}
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full rounded-lg border border-erp-border bg-white px-3 py-2.5 text-sm text-erp-text focus:outline-none focus:ring-2 focus:ring-erp-primary focus:border-transparent"
              />
            </div>

            <div>
              <label className="block text-sm font-medium text-erp-text mb-1">
                {t('auth.password', lang)}
              </label>
              <div className="relative">
                <input
                  type={showPw ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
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

            {/* Remember me + forgot */}
            <div className="flex items-center justify-between gap-2 text-sm">
              <label className="flex items-center gap-2 cursor-pointer select-none text-erp-muted">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={e => setRememberMe(e.target.checked)}
                  className="rounded border-erp-border accent-erp-primary"
                />
                {t('auth.rememberMe', lang)}
              </label>
              <button
                type="button"
                onClick={() => { setMode('forgot'); setError(''); }}
                className="text-erp-primary hover:underline"
              >
                {t('auth.forgotPassword', lang)}
              </button>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-erp-primary hover:bg-erp-primary-hover disabled:opacity-60 text-white font-medium py-2.5 px-4 rounded-lg text-sm transition-colors"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {t('common.loading', lang)}
                </span>
              ) : t('auth.signIn', lang)}
            </button>
          </form>
        )}

        {/* Forgot password form */}
        {mode === 'forgot' && (
          <form
            onSubmit={handleForgot}
            className="bg-white rounded-2xl border border-erp-border p-6 shadow-sm space-y-4"
            dir={ar ? 'rtl' : 'ltr'}
          >
            {error && (
              <div className="bg-red-50 border border-red-200 rounded-lg px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            <div>
              <label className="block text-sm font-medium text-erp-text mb-1">
                {t('auth.email', lang)}
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={e => setEmail(e.target.value)}
                className="w-full rounded-lg border border-erp-border bg-white px-3 py-2.5 text-sm text-erp-text focus:outline-none focus:ring-2 focus:ring-erp-primary focus:border-transparent"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-erp-primary hover:bg-erp-primary-hover disabled:opacity-60 text-white font-medium py-2.5 px-4 rounded-lg text-sm transition-colors"
            >
              {loading ? (
                <span className="flex items-center justify-center gap-2">
                  <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  {t('common.loading', lang)}
                </span>
              ) : t('auth.sendResetLink', lang)}
            </button>

            <button
              type="button"
              onClick={() => { setMode('signin'); setError(''); }}
              className="w-full text-sm text-erp-muted hover:text-erp-primary transition-colors text-center"
            >
              ← {t('auth.backToLogin', lang)}
            </button>
          </form>
        )}

        {/* Sent confirmation */}
        {mode === 'sent' && (
          <div
            className="bg-white rounded-2xl border border-erp-border p-6 shadow-sm space-y-4 text-center"
            dir={ar ? 'rtl' : 'ltr'}
          >
            <div className="w-12 h-12 mx-auto rounded-full bg-green-100 flex items-center justify-center">
              <svg className="w-6 h-6 text-green-600" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
              </svg>
            </div>
            <p className="text-sm text-erp-muted">{t('auth.resetLinkSentBody', lang)}</p>
            <button
              type="button"
              onClick={() => { setMode('signin'); setError(''); }}
              className="w-full text-sm text-erp-primary hover:underline"
            >
              {t('auth.backToLogin', lang)}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
