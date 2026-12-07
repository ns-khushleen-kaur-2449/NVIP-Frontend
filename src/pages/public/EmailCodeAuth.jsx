import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/lib/AuthContext';
import { errorDetail } from '@/lib/api';
import { afterSignInPath, signInPath } from '@/lib/afterSignIn';
import {
  currentSupabaseToken, isSupabaseConfigured, sendEmailCode, supabaseErrorMessage, verifyEmailCode,
} from '@/lib/supabase';
import { Button, Panel } from '../../components/primitives';
import Field from '../../components/Field';

/** Seconds before another code can be requested (Supabase's own limit is about one per minute). */
export const RESEND_COOLDOWN_SECONDS = 60;
const EMAIL_PATTERN = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const CODE_PATTERN = /^\d{6,10}$/;

const COPY = {
  signup: { title: 'Create your NVIP workspace', subtitle: "We'll email you a code to confirm your address." },
  signin: { title: 'Sign in with an email code', subtitle: "We'll email you a one-time code. No password needed." },
};

const browserTimezone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
};

/**
 * Email-code sign-up (`mode="signup"`) and sign-in (`mode="signin"`), Book a Demo Phase 1.
 *
 * Supabase sends and checks the code; the NVIP backend then creates the workspace (sign-up) or the session (sign-in)
 * from the verified Supabase token. Nothing counts as done until the backend has answered: the app opens only after
 * the NVIP session exists. The password sign-in at /login is unchanged.
 */
export default function EmailCodeAuth({ mode }) {
  const navigate = useNavigate();
  const { user, token, signInWithEmailCode, registerWithEmailCode } = useAuth();
  const copy = COPY[mode];
  const [step, setStep] = useState('details'); // details -> code -> (company) -> app
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [accountExists, setAccountExists] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => { if (user && token) navigate(afterSignInPath(user), { replace: true }); }, [user, token, navigate]);
  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((left) => left - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  if (!isSupabaseConfigured()) {
    return (
      <Shell copy={copy}>
        <p role="alert" className="text-sm text-[var(--nv-muted)]">
          Signing in with an email code is not available right now. <Link to={signInPath()} className="underline">Sign in with your password</Link>.
        </p>
      </Shell>
    );
  }

  const fail = (message) => { setError(message); setBusy(false); };

  /** Send (or resend) the code. */
  const requestCode = async () => {
    setError(null);
    setAccountExists(false);
    if (!EMAIL_PATTERN.test(email.trim())) return fail('Enter a valid email address.');
    if (mode === 'signup' && (!fullName.trim() || !companyName.trim())) return fail('Enter your name and company.');
    setBusy(true);
    try {
      await sendEmailCode(email, { createUser: mode === 'signup' });
      setCode('');
      setStep('code');
      setCooldown(RESEND_COOLDOWN_SECONDS);
      setBusy(false);
    } catch (err) {
      fail(supabaseErrorMessage(err));
    }
    return undefined;
  };

  /** The backend's answer to a finished verification: the session, or what is still needed. */
  const finish = async (supabaseToken) => {
    try {
      const signedIn = mode === 'signup' || step === 'company'
        ? await registerWithEmailCode(supabaseToken, { fullName, companyName, timezone: browserTimezone() })
        : await signInWithEmailCode(supabaseToken);
      navigate(afterSignInPath(signedIn?.user), { replace: true });
    } catch (err) {
      const { code: refusal, message } = errorDetail(err);
      if (refusal === 'company_name_taken' || refusal === 'registration_incomplete') {
        setStep('company');
        return fail(message);
      }
      if (refusal === 'account_exists') {
        setAccountExists(true);
        return fail(message);
      }
      return fail(message || 'We could not finish signing you in. Please try again.');
    }
    return undefined;
  };

  const submitCode = async (e) => {
    e.preventDefault();
    setError(null);
    if (!CODE_PATTERN.test(code.trim())) return fail('Enter the code from the email (numbers only).');
    setBusy(true);
    let supabaseToken;
    try {
      supabaseToken = await verifyEmailCode(email, code);
    } catch (err) {
      return fail(supabaseErrorMessage(err));
    }
    return finish(supabaseToken);
  };

  const submitCompany = async (e) => {
    e.preventDefault();
    setError(null);
    if (!fullName.trim() || !companyName.trim()) return fail('Enter your name and company.');
    setBusy(true);
    const supabaseToken = await currentSupabaseToken();
    if (!supabaseToken) {
      setStep('details');
      return fail('Your code has expired. Request a new one.');
    }
    return finish(supabaseToken);
  };

  const details = (e) => { e.preventDefault(); requestCode(); };

  return (
    <Shell copy={copy}>
      {step === 'details' && (
        <form onSubmit={details} className="grid gap-5" noValidate data-testid="email-code-details">
          {mode === 'signup' && (
            <>
              <Field label="Full name" name="full_name" required autoComplete="name" value={fullName}
                onChange={(e) => setFullName(e.target.value)} />
              <Field label="Company name" name="company_name" required autoComplete="organization" value={companyName}
                onChange={(e) => setCompanyName(e.target.value)} />
            </>
          )}
          <Field label="Work email" name="email" type="email" required autoComplete="email" value={email}
            onChange={(e) => setEmail(e.target.value)} />
          <Feedback error={error} accountExists={accountExists} />
          <Button type="submit" size="lg" disabled={busy}>{busy ? 'Sending…' : 'Email me a code'}</Button>
        </form>
      )}

      {step === 'code' && (
        <form onSubmit={submitCode} className="grid gap-5" noValidate data-testid="email-code-verify">
          <p className="text-sm text-[var(--nv-muted)]">
            We sent a code to <strong>{email}</strong>. It expires soon, so enter it now.
          </p>
          <Field label="Code" name="code" inputMode="numeric" autoComplete="one-time-code" required value={code}
            maxLength={10} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <Feedback error={error} accountExists={accountExists} />
          <Button type="submit" size="lg" disabled={busy}>{busy ? 'Checking…' : 'Verify and continue'}</Button>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <button type="button" className="underline disabled:no-underline disabled:opacity-60" disabled={busy || cooldown > 0}
              onClick={requestCode}>
              {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
            </button>
            <button type="button" className="underline" disabled={busy}
              onClick={() => { setStep('details'); setError(null); setCode(''); }}>
              Use a different email
            </button>
          </div>
        </form>
      )}

      {step === 'company' && (
        <form onSubmit={submitCompany} className="grid gap-5" noValidate data-testid="email-code-company">
          <p className="text-sm text-[var(--nv-muted)]">Your email is verified. Tell us who you are to finish setting up.</p>
          <Field label="Full name" name="full_name" required autoComplete="name" value={fullName}
            onChange={(e) => setFullName(e.target.value)} />
          <Field label="Company name" name="company_name" required autoComplete="organization" value={companyName}
            onChange={(e) => setCompanyName(e.target.value)} />
          <Feedback error={error} accountExists={accountExists} />
          <Button type="submit" size="lg" disabled={busy}>{busy ? 'Creating…' : 'Create my workspace'}</Button>
        </form>
      )}

      <p className="mt-6 text-center text-sm text-[var(--nv-muted)]">
        {mode === 'signup'
          ? <>Already have an account? <Link to={signInPath()} className="font-semibold underline">Sign in</Link></>
          : <>New to NVIP? <Link to="/signup" className="font-semibold underline">Create an account</Link> · <Link to={signInPath()} className="underline">Use a password</Link></>}
      </p>
    </Shell>
  );
}

function Shell({ copy, children }) {
  return (
    <div className="mx-auto max-w-md px-4 py-14 sm:px-6">
      <h1 className="text-3xl font-bold tracking-tight">{copy.title}</h1>
      <p className="mt-2 text-[var(--nv-muted)]">{copy.subtitle}</p>
      <Panel className="mt-8 bg-white p-6 sm:p-8 dark:bg-[#0E0C0B]">{children}</Panel>
    </div>
  );
}

function Feedback({ error, accountExists }) {
  if (!error) return null;
  return (
    <p className="text-sm text-[var(--nv-danger)]" role="alert">
      {error}
      {accountExists && <> <Link to={signInPath()} className="font-semibold underline">Sign in</Link></>}
    </p>
  );
}
