import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Eye, EyeOff, ArrowRight, Mail, LockKeyhole, Info, CalendarCheck } from 'lucide-react';
import { toast } from 'sonner';
import { useAuth } from '@/lib/AuthContext';
import AuthLayout, { Spinner, fieldClass, fieldIconClass, linkButton, primaryButton } from '@/components/auth/AuthLayout';
import useSignupAvailability from '@/hooks/useSignupAvailability';
import { cn } from '@/lib/utils';
import { afterSignInPath, BOOK_DEMO, clearIntent, pendingIntent } from '@/lib/afterSignIn';
import { CONTACT_EMAIL } from '@/config/platform';
import { AGENTS, TIERS } from '@/config/agents';
import { CodeInput, codeError } from '@/components/auth/MfaParts';
import { apiErrorCode, completionOutcome, signInErrorMessage } from '@/lib/signup';
import { describeSupabaseError, holdAccessToken, signInWithPassword, supabaseConfigured } from '@/lib/supabaseAuth';

// "Remember me" keeps the email address on this device so the field is filled
// in next time. Sign-in itself always persists (see AuthContext), so this
// never stores the password or the session.
const REMEMBERED_EMAIL_KEY = 'nvip_login_email';
const LEGACY_REMEMBERED_EMAIL_KEY = 'smartsdr_login_email';

const readRememberedEmail = () => {
  try {
    const email = localStorage.getItem(REMEMBERED_EMAIL_KEY) || localStorage.getItem(LEGACY_REMEMBERED_EMAIL_KEY) || '';
    if (email) {
      localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
      localStorage.removeItem(LEGACY_REMEMBERED_EMAIL_KEY);
    }
    return email;
  } catch { return ''; }
};
const writeRememberedEmail = (email) => {
  try {
    if (email) localStorage.setItem(REMEMBERED_EMAIL_KEY, email);
    else localStorage.removeItem(REMEMBERED_EMAIL_KEY);
    localStorage.removeItem(LEGACY_REMEMBERED_EMAIL_KEY);
  } catch { /* storage unavailable: nothing to remember */ }
};

/**
 * The toast for a visitor sent here by a public "Book a demo" button, or by a Pricing "Choose <tier>" button
 * (?agent=<slug>&tier=<id>). Only names from config/agents.js are shown, never text from the address.
 */
export function intentToast(agentSlug, tierId) {
  const agent = agentSlug && AGENTS.find((a) => a.slug === agentSlug);
  const tier = agent && tierId && (TIERS[agent.type] || []).find((t) => t.id === tierId);
  if (tier) {
    return { title: `Sign in to get ${tier.name}`, description: `${agent.name}. We'll call you to set it up.` };
  }
  return { title: 'Sign in to book your demo', description: 'We\'ll call you to pick a time.' };
}

// The intent toast: top centre, near the form, with larger type and high contrast in both themes.
const INTENT_TOAST_STYLE = {
  toast: '!gap-3 !rounded-2xl !border !border-[rgba(254,119,37,0.45)] !bg-white !px-4 !py-3.5 !text-[#141A33] !shadow-xl dark:!bg-[#15171E] dark:!text-[#F2F3F7]',
  title: '!text-[0.95rem] !font-semibold !leading-snug',
  description: '!mt-0.5 !text-[0.875rem] !leading-snug !text-[#535B70] dark:!text-[#C9CDD8]',
  icon: '!text-[#E4580B] dark:!text-[#FF8A45]',
};

export default function LoginPage() {
  const { login, completeMfaLogin, signInWithSupabase, user, token } = useAuth();
  const navigate = useNavigate();
  const signup = useSignupAvailability();
  // Arrived from a public "Book a demo" button (BookDemoGate): say why they are signing in.
  const [params] = useSearchParams();
  const viaDemo = params.get('intent') === 'demo';
  const forDemo = viaDemo && pendingIntent() === BOOK_DEMO;
  const [email,        setEmail]        = useState(readRememberedEmail);
  const [password,     setPassword]     = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading,      setLoading]      = useState(false);
  const [remember,     setRemember]     = useState(() => Boolean(readRememberedEmail()));
  const [showResetHelp, setShowResetHelp] = useState(false);
  // A Super Admin's second step: { token } from the password step; recovery: typing a recovery code instead.
  const [mfa, setMfa] = useState(null);
  const [mfaCode, setMfaCode] = useState('');
  const [useRecovery, setUseRecovery] = useState(false);
  const [mfaError, setMfaError] = useState(null);

  // Opened some other way (a plain "Sign in" link): an earlier, abandoned "Book a demo" click must not take over.
  // Declared before the redirect below, so it runs first.
  useEffect(() => { if (!viaDemo) clearIntent(); }, [viaDemo]);
  useEffect(() => { if (user || token) navigate(afterSignInPath(user), { replace: true }); }, [user, token, navigate]);
  // Say why they are signing in. The fixed id keeps it to one toast (StrictMode runs effects twice).
  const planAgent = params.get('agent');
  const planTier = params.get('tier');
  useEffect(() => {
    if (!forDemo) return;
    const { title, description } = intentToast(planAgent, planTier);
    toast.message(title, {
      id: 'login-intent', description, duration: 6000, position: 'top-center',
      icon: <CalendarCheck className="h-5 w-5" aria-hidden="true" />, classNames: INTENT_TOAST_STYLE,
    });
  }, [forDemo, planAgent, planTier]);

  /**
   * A company that signed itself up (/register) has its password in Supabase, not in NVIP, so the NVIP password
   * sign-in refuses it. Try the same credentials with Supabase and swap that session for an NVIP one. When the email
   * is confirmed but the company was never created (setup was interrupted), finish sign-up at /auth/callback.
   * → true when this handled the sign-in (or said why it can't), false when these aren't Supabase credentials either.
   */
  const signInThroughSupabase = async () => {
    let supabaseToken;
    try {
      supabaseToken = await signInWithPassword(email.trim().toLowerCase(), password);
    } catch (error) {
      if (error.code !== 'email_not_confirmed' && error.code !== 'network') return false;
      toast.error(describeSupabaseError(error));
      return true;
    }
    try {
      const signedIn = await signInWithSupabase(supabaseToken);
      writeRememberedEmail(remember ? email.trim() : '');
      toast.success('Welcome back!');
      navigate(afterSignInPath(signedIn?.user));
    } catch (error) {
      if (apiErrorCode(error) === 'registration_incomplete') {
        holdAccessToken(supabaseToken);
        toast.message('Let\'s finish setting up your workspace.');
        navigate('/auth/callback');
      } else toast.error(completionOutcome(error).message || signInErrorMessage(error));
    }
    return true;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) { toast.error('Please fill in all fields'); return; }
    setLoading(true);
    try {
      const signedIn = await login(email, password);
      writeRememberedEmail(remember ? email.trim() : '');
      if (signedIn?.mfa_required) {
        setMfa({ token: signedIn.mfa_token });
        setPassword('');
        return;
      }
      toast.success('Welcome back!');
      navigate(afterSignInPath(signedIn?.user));
    } catch (err) {
      const handled = err.response?.status === 401 && supabaseConfigured() && await signInThroughSupabase();
      if (!handled) toast.error(signInErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const handleMfa = async (e) => {
    e.preventDefault();
    if (!mfaCode.trim()) return;
    setLoading(true);
    setMfaError(null);
    try {
      const signedIn = await completeMfaLogin(mfa.token, useRecovery ? { recoveryCode: mfaCode.trim() } : { code: mfaCode });
      toast.success('Welcome back!');
      navigate(afterSignInPath(signedIn?.user));
    } catch (err) {
      const message = codeError(err);
      setMfaCode('');
      if (err.response?.status === 401 && err.response?.data?.detail === 'Sign in again') {
        setMfa(null);  // the challenge expired or was used: start again from the password
        toast.error(message);
      } else setMfaError(message);
    } finally {
      setLoading(false);
    }
  };

  const restart = () => { setMfa(null); setMfaCode(''); setMfaError(null); setUseRecovery(false); };

  return (
    <AuthLayout>
      {mfa ? (
        <form onSubmit={handleMfa} className="space-y-5" data-testid="login-mfa-form">
          <div>
            <h1 className="text-[1.65rem] font-semibold leading-tight tracking-[-0.03em]">Two-factor check</h1>
            <p className="mt-1.5 text-[0.95rem] text-[var(--l-muted)]">
              {useRecovery ? 'Enter one of your recovery codes. Each works once.'
                : 'Enter the 6-digit code from your authenticator app.'}
            </p>
          </div>
          {useRecovery ? (
            <input id="login-recovery-code" value={mfaCode} onChange={(e) => setMfaCode(e.target.value)}
              autoComplete="off" autoFocus placeholder="abcde-12345" aria-label="Recovery code" maxLength={20}
              className={cn(fieldClass, 'pl-4 font-mono tracking-wider')} />
          ) : (
            <CodeInput id="login-mfa-code" value={mfaCode} onChange={setMfaCode} disabled={loading} />
          )}
          {mfaError && <p role="alert" className="text-sm text-red-500">{mfaError}</p>}
          <button type="submit" disabled={loading || (useRecovery ? !mfaCode.trim() : mfaCode.length !== 6)}
            className={primaryButton} data-testid="login-mfa-submit">
            {loading ? 'Checking…' : 'Verify'}
          </button>
          <div className="flex items-center justify-between text-sm">
            <button type="button" onClick={() => { setUseRecovery((v) => !v); setMfaCode(''); setMfaError(null); }}
              className={linkButton}>
              {useRecovery ? 'Use my authenticator app' : 'Use a recovery code'}
            </button>
            <button type="button" onClick={restart} className="text-[var(--l-muted)] hover:text-[var(--l-ink)]">Start over</button>
          </div>
        </form>
      ) : (<>
      <h1 className="text-[1.65rem] font-semibold leading-tight tracking-[-0.03em] sm:text-[1.8rem]">Welcome back</h1>
      <p className="mt-1.5 text-[0.95rem] text-[var(--l-muted)]">Sign in to your NVIP workspace.</p>

      <form onSubmit={handleSubmit} className="mt-8 space-y-5">
        <div className="space-y-2">
          <label htmlFor="login-email" className="block text-[0.85rem] font-medium">Email address</label>
          <div className="relative">
            <input id="login-email" type="email" autoComplete="email" placeholder="Enter your email" value={email}
              onChange={e => setEmail(e.target.value)}
              className={fieldClass} data-testid="login-email-input" required />
            <Mail className={fieldIconClass} aria-hidden="true" />
          </div>
        </div>

        <div className="space-y-2">
          <label htmlFor="login-password" className="block text-[0.85rem] font-medium">Password</label>
          <div className="relative">
            <input id="login-password" type={showPassword ? 'text' : 'password'} autoComplete="current-password"
              placeholder="Enter your password" value={password}
              onChange={e => setPassword(e.target.value)}
              className={cn(fieldClass, 'pr-12', 'no-native-reveal')} data-testid="login-password-input" required />
            <LockKeyhole className={fieldIconClass} aria-hidden="true" />
            <button type="button" onClick={() => setShowPassword(!showPassword)}
              aria-label={showPassword ? 'Hide password' : 'Show password'} aria-pressed={showPassword}
              className="absolute right-2 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--l-muted)] transition-colors hover:text-[var(--l-ink)]">
              {showPassword ? <EyeOff className="h-[18px] w-[18px]" /> : <Eye className="h-[18px] w-[18px]" />}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-4 text-sm">
          <label className="flex cursor-pointer select-none items-center gap-2.5 text-[var(--l-muted)] transition-colors hover:text-[var(--l-ink)]">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)}
              className="h-4 w-4 cursor-pointer rounded accent-[#FE7725]" data-testid="login-remember-checkbox" />
            Remember me
          </label>
          <button type="button" onClick={() => setShowResetHelp((v) => !v)} aria-expanded={showResetHelp}
            aria-controls="login-reset-help" className={linkButton}>
            Forgot password?
          </button>
        </div>

        {showResetHelp && (
          <p id="login-reset-help" role="status"
            className="flex gap-2.5 rounded-xl border border-[rgba(254,119,37,0.3)] bg-[var(--l-tile)] px-3.5 py-3 text-[0.85rem] leading-relaxed">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-[var(--l-orange-text)]" aria-hidden="true" />
            Passwords are managed by your workspace admin. Ask them for a new temporary password — you'll choose your own the next time you sign in.
          </p>
        )}

        <button type="submit" disabled={loading} className={cn(primaryButton, 'mt-2')} data-testid="login-submit-btn">
          {loading ? (
            <>
              <Spinner />
              Signing in...
            </>
          ) : (
            <>
              Sign In
              <ArrowRight className="h-[18px] w-[18px] transition-transform duration-200 group-hover:translate-x-0.5" aria-hidden="true" />
            </>
          )}
        </button>
      </form>
      <p className="mt-7 border-t border-[var(--l-field-line)] pt-6 text-center text-sm text-[var(--l-muted)]">
        New to NVIP?{' '}
        {signup.status === 'open' ? (
          <Link to="/register" className="font-semibold text-[var(--l-link)] underline-offset-4 transition-colors hover:underline"
            data-testid="login-signup-link">
            Create an account
          </Link>
        ) : (
          // Booking a demo needs an account, so with sign-up closed a new visitor contacts the team instead.
          <a href={`mailto:${CONTACT_EMAIL}`} className="font-semibold text-[var(--l-link)] underline-offset-4 transition-colors hover:underline">
            Contact us
          </a>
        )}
      </p>
      </>)}
    </AuthLayout>
  );
}
