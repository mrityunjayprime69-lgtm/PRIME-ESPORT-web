import { useState, useEffect, FormEvent } from 'react';
import { Smartphone, Mail, Lock, CheckCircle2 } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  isInIframe,
  isMobileBrowser,
  signInWithEmailPassword,
  registerWithEmailPassword,
  sendPasswordRecoveryEmail,
  formatAuthError,
} from '../lib/firebase';
import { PrimeWordmark } from '../components/BrandLogo';
import { GoogleSignInButton } from '../components/GoogleSignInButton';

type AuthMode = 'signin' | 'signup' | 'reset';

export function AuthPage() {
  const { user, signInGoogle, authError, clearAuthError, navigate } = useApp();
  const [mode, setMode] = useState<AuthMode>('signin');
  const [loading, setLoading] = useState<string | null>(null);
  const [localError, setLocalError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const embedded = isInIframe();
  const mobile = isMobileBrowser();

  useEffect(() => {
    if (user) {
      navigate('/dashboard');
    }
  }, [user, navigate]);

  const handleGoogle = async (googleMode: 'auto' | 'redirect') => {
    setLoading(googleMode);
    setLocalError(null);
    setNotice(null);
    clearAuthError();
    try {
      const result = await signInGoogle(googleMode);
      if (!result.redirected) {
        navigate('/dashboard');
      }
    } catch (err: unknown) {
      setLocalError(err instanceof Error ? err.message : 'Sign-in was cancelled or blocked.');
    } finally {
      setLoading(null);
    }
  };

  const handleEmailSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLoading('email');
    setLocalError(null);
    setNotice(null);
    clearAuthError();
    try {
      if (mode === 'reset') {
        await sendPasswordRecoveryEmail(email);
        setNotice('Password reset instructions have been sent to your email address if an account exists.');
      } else if (mode === 'signup') {
        if (password.length < 8) {
          throw new Error('Password must be at least 8 characters.');
        }
        await registerWithEmailPassword(email, password, displayName);
        setNotice('Account created! Please check your inbox to verify your email address.');
        navigate('/dashboard');
      } else {
        await signInWithEmailPassword(email, password);
        navigate('/dashboard');
      }
    } catch (err: unknown) {
      setLocalError(formatAuthError(err));
    } finally {
      setLoading(null);
    }
  };

  const displayError = localError || authError;
  const inputCls =
    'w-full bg-[#050505] border border-white/15 focus:border-[#FF1E32] px-3.5 py-2.5 text-sm text-white placeholder:text-[#71717A] outline-none';

  return (
    <div className="min-h-[calc(100vh-140px)] flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md bg-[#111114] border border-white/15 p-7 sm:p-8 chamfer-card space-y-6">
        <div className="flex flex-col items-center text-center">
          <PrimeWordmark className="mb-4" />
          <h1
            className="text-3xl font-bold uppercase text-white"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            {mode === 'signup'
              ? 'Create Account'
              : mode === 'reset'
                ? 'Reset Password'
                : 'Sign In to PRIME'}
          </h1>
          <p className="mt-1.5 text-xs text-[#A1A1AA] leading-relaxed">
            Private, server-verified authentication with Google or PRIME Email/Password.
          </p>
        </div>

        {/* Mode Toggle */}
        <div className="grid grid-cols-3 border border-white/15 bg-[#050505] p-0.5 text-xs font-medium">
          {(
            [
              ['signin', 'Sign In'],
              ['signup', 'Create'],
              ['reset', 'Recover'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setMode(id);
                setLocalError(null);
                setNotice(null);
              }}
              className={`py-2 cursor-pointer transition-colors ${
                mode === id ? 'bg-[#FF1E32] text-white font-semibold' : 'text-[#A1A1AA] hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Email / Password Form */}
        <form onSubmit={(e) => void handleEmailSubmit(e)} className="space-y-3">
          {mode === 'signup' && (
            <div>
              <label className="block text-[11px] text-[#A1A1AA] mb-1">Display Name</label>
              <input
                required
                minLength={2}
                maxLength={80}
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Your name or gamer tag"
                className={inputCls}
              />
            </div>
          )}
          <div>
            <label className="block text-[11px] text-[#A1A1AA] mb-1">Email Address</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#71717A] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className={`${inputCls} ps-9`}
              />
            </div>
          </div>
          {mode !== 'reset' && (
            <div>
              <label className="block text-[11px] text-[#A1A1AA] mb-1">Password</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-[#71717A] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="password"
                  required
                  minLength={mode === 'signup' ? 8 : 6}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === 'signup' ? 'At least 8 characters' : 'Enter password'}
                  className={`${inputCls} ps-9`}
                />
              </div>
            </div>
          )}
          <button
            type="submit"
            disabled={loading !== null}
            className="w-full py-2.5 bg-[#FF1E32] hover:bg-[#B80020] text-white text-sm font-semibold chamfer-sm cursor-pointer disabled:opacity-60"
          >
            {loading === 'email'
              ? 'Processing...'
              : mode === 'signup'
                ? 'Create PRIME Account'
                : mode === 'reset'
                  ? 'Send Reset Link'
                  : 'Sign In with Email'}
          </button>
        </form>

        <div className="flex items-center gap-3 text-[10px] uppercase tracking-widest text-[#71717A]">
          <span className="h-px bg-white/10 flex-1" />
          <span>Or continue with</span>
          <span className="h-px bg-white/10 flex-1" />
        </div>

        {/* Social Providers */}
        <div className="space-y-2.5">
          <GoogleSignInButton
            onClick={() => void handleGoogle('auto')}
            loading={loading === 'auto'}
            className="w-full justify-center"
          />

          {!embedded && (
            <button
              type="button"
              onClick={() => void handleGoogle('redirect')}
              disabled={loading !== null}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 bg-[#050505] hover:bg-white/5 text-[#A1A1AA] hover:text-white border border-white/15 text-[11px] font-medium transition-colors cursor-pointer disabled:opacity-60"
            >
              <Smartphone className="w-3.5 h-3.5 shrink-0" />
              <span>
                {loading === 'redirect'
                  ? 'Redirecting...'
                  : `Redirect Sign-In${mobile ? ' (Mobile Active)' : ' (Android Chrome)'}`}
              </span>
            </button>
          )}
        </div>

        {notice && (
          <div className="p-3 bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-300 flex items-start gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{notice}</span>
          </div>
        )}

        {displayError && (
          <div
            role="alert"
            className="p-3 bg-[#FF1E32]/10 border border-[#FF1E32]/30 text-xs text-[#FF1E32] leading-relaxed"
          >
            {displayError}
          </div>
        )}

        <p className="text-[11px] text-[#71717A] text-center leading-relaxed">
          By signing in, you agree to our{' '}
          <button type="button" onClick={() => navigate('/terms-of-service')} className="text-white hover:underline cursor-pointer">
            Terms of Service
          </button>{' '}
          and{' '}
          <button type="button" onClick={() => navigate('/privacy-policy')} className="text-white hover:underline cursor-pointer">
            Privacy Policy
          </button>
          .
        </p>
      </div>
    </div>
  );
}
