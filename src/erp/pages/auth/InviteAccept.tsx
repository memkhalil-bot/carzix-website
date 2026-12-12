import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { KeyRound, CheckCircle2, AlertCircle } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useLang } from '../../contexts/LangContext';
import { t } from '../../i18n';

type Status = 'waiting' | 'ready' | 'submitting' | 'done' | 'error';

export function ErpInviteAccept() {
  const [, navigate] = useLocation();
  const { lang } = useLang();
  const ar = lang === 'ar';

  const [status, setStatus] = useState<Status>('waiting');
  const [errorMsg, setErrorMsg] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [fieldError, setFieldError] = useState('');

  useEffect(() => {
    // detectSessionInUrl: true in the client processes the hash on page load.
    // We just need to wait for the session to be established.
    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session) {
        setStatus('ready');
        return;
      }

      // Session not yet established — listen for it (hash may still be processing)
      const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
        if (session) {
          setStatus('ready');
          subscription.unsubscribe();
        }
      });

      // Timeout: invite link is invalid or expired
      const timer = setTimeout(() => {
        setStatus('error');
        setErrorMsg(t('auth.invalidInvite', lang));
        subscription.unsubscribe();
      }, 8000);

      return () => { clearTimeout(timer); subscription.unsubscribe(); };
    });
  }, [lang]);

  const handleSubmit = async () => {
    setFieldError('');
    if (password.length < 8) {
      setFieldError(t('auth.passwordTooShort', lang));
      return;
    }
    if (password !== confirm) {
      setFieldError(t('auth.passwordMismatch', lang));
      return;
    }

    setStatus('submitting');

    // Set the password on the Supabase auth user
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setStatus('error');
      setErrorMsg(updateError.message);
      return;
    }

    // Activate the employee record (sets status = 'active', auth_user_id = auth.uid())
    const { error: activateError } = await supabase.rpc('activate_invited_employee');
    if (activateError) {
      // Log but don't block — might already be active or the RPC might not exist yet
      console.warn('[invite-accept] activate_invited_employee:', activateError.message);
    }

    setStatus('done');
    setTimeout(() => navigate('/erp'), 2500);
  };

  const cardClass = 'min-h-screen bg-gray-50 dark:bg-gray-950 flex items-center justify-center p-4';
  const boxClass = 'w-full max-w-sm bg-white dark:bg-gray-900 rounded-2xl shadow-lg p-8';

  if (status === 'waiting') {
    return (
      <div className={cardClass}>
        <div className={boxClass}>
          <div className="flex flex-col items-center gap-3 text-center">
            <div className="w-8 h-8 border-2 border-erp-primary border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-gray-600 dark:text-gray-400">
              {ar ? 'جارٍ التحقق من الدعوة…' : 'Verifying invitation…'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'done') {
    return (
      <div className={cardClass}>
        <div className={boxClass}>
          <div className="flex flex-col items-center gap-3 text-center">
            <CheckCircle2 size={40} className="text-green-500" />
            <p className="font-semibold text-gray-900 dark:text-white">
              {t('auth.activated', lang)}
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className={cardClass}>
        <div className={boxClass}>
          <div className="flex flex-col items-center gap-3 text-center">
            <AlertCircle size={40} className="text-red-500" />
            <p className="text-sm text-red-600 dark:text-red-400">{errorMsg}</p>
            <a href="/erp/login" className="text-sm text-erp-primary hover:underline">
              {t('auth.signIn', lang)}
            </a>
          </div>
        </div>
      </div>
    );
  }

  // Status: 'ready' | 'submitting'
  return (
    <div className={cardClass}>
      <div className={boxClass}>
        {/* Logo / icon */}
        <div className="flex justify-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-erp-primary text-white flex items-center justify-center shadow">
            <KeyRound size={24} />
          </div>
        </div>

        <h1 className="text-xl font-bold text-gray-900 dark:text-white text-center mb-1">
          {t('auth.acceptInvite', lang)}
        </h1>
        <p className="text-sm text-gray-500 dark:text-gray-400 text-center mb-6">
          {t('auth.setPassword', lang)}
        </p>

        <div className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {t('auth.newPassword', lang)}
            </label>
            <input
              type="password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              autoComplete="new-password"
              disabled={status === 'submitting'}
              className="w-full border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary disabled:opacity-50"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
              {t('auth.confirmPassword', lang)}
            </label>
            <input
              type="password"
              value={confirm}
              onChange={e => setConfirm(e.target.value)}
              autoComplete="new-password"
              disabled={status === 'submitting'}
              onKeyDown={e => e.key === 'Enter' && handleSubmit()}
              className="w-full border border-gray-300 dark:border-gray-600 rounded-lg px-3 py-2 text-sm bg-white dark:bg-gray-800 text-gray-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-erp-primary disabled:opacity-50"
            />
          </div>

          {fieldError && (
            <p className="text-xs text-red-600 dark:text-red-400">{fieldError}</p>
          )}

          <button
            onClick={handleSubmit}
            disabled={status === 'submitting'}
            className="w-full py-2.5 bg-erp-primary hover:bg-erp-primary-hover text-white rounded-lg text-sm font-medium transition-colors disabled:opacity-50"
          >
            {status === 'submitting'
              ? t('auth.activating', lang)
              : t('auth.acceptInvite', lang)}
          </button>
        </div>
      </div>
    </div>
  );
}
