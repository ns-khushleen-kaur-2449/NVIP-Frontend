import { createClient } from '@supabase/supabase-js';

/**
 * Supabase Auth, used only to prove an email address with a one-time code (Book a Demo, Phase 1).
 *
 * Supabase signs the user up / in with a numeric email code; the NVIP backend then exchanges the Supabase access token
 * for a normal NVIP session (/api/auth/supabase/*), which is what the app uses everywhere. Only the public anon key
 * belongs here, never the service-role key.
 *
 *   REACT_APP_SUPABASE_URL        https://<project>.supabase.co
 *   REACT_APP_SUPABASE_ANON_KEY   the project's public anon key; Supabase's dashboard now calls it the publishable
 *                                 key, so REACT_APP_SUPABASE_PUBLISHABLE_KEY is read too (either name works)
 *
 * Either missing: email-code sign-up and sign-in are hidden or explained as unavailable. Create React App reads these
 * when the dev server starts, so restart `npm start` after changing them.
 */
const URL = (process.env.REACT_APP_SUPABASE_URL || '').trim();
const ANON_KEY = (process.env.REACT_APP_SUPABASE_ANON_KEY || process.env.REACT_APP_SUPABASE_PUBLISHABLE_KEY || '').trim();

let client = null;

export const isSupabaseConfigured = () => Boolean(URL && ANON_KEY);

function supabase() {
  if (!isSupabaseConfigured()) throw new Error('Email sign-in is not available right now.');
  if (!client) {
    client = createClient(URL, ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'nvip_supabase_auth' },
    });
  }
  return client;
}

// Supabase answers `otp_expired` ("Token has expired or is invalid") for a code that expired, was already used, or was
// replaced by a newer one: the message must not claim it simply expired.
export const CODE_NO_LONGER_VALID = 'This code is no longer valid. Request a new code and use the latest one.';

/** A plain-language message for a Supabase Auth error. */
export function supabaseErrorMessage(error) {
  const text = `${error?.message || ''}`.toLowerCase();
  const code = error?.code || '';
  if (code === 'otp_expired' || text.includes('expired')) return CODE_NO_LONGER_VALID;
  if (text.includes('invalid') && (text.includes('otp') || text.includes('token'))) return 'That code is not correct. Check it and try again.';
  if (code === 'otp_disabled' || text.includes('signups not allowed')) {
    return 'There is no NVIP account for this email yet. Create one instead.';
  }
  if (code === 'over_email_send_rate_limit' || error?.status === 429 || text.includes('rate limit')) {
    return 'Too many codes requested. Wait a minute, then try again.';
  }
  if (text.includes('email') && text.includes('invalid')) return 'Enter a valid email address.';
  return error?.message || 'Something went wrong. Please try again.';
}

/**
 * Email a one-time code. `createUser`: sign-up (true) or sign-in only (false: an unknown email is refused).
 * The Supabase project's email templates must show {{ .Token }} so the email carries a code, not only a link.
 */
export async function sendEmailCode(email, { createUser }) {
  const { error } = await supabase().auth.signInWithOtp({
    email: email.trim(),
    options: { shouldCreateUser: Boolean(createUser) },
  });
  if (error) throw error;
}

/** Check the code; returns the Supabase access token for the NVIP exchange. */
export async function verifyEmailCode(email, code) {
  const { data, error } = await supabase().auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  if (error) throw error;
  const token = data?.session?.access_token;
  if (!token) throw new Error('Supabase did not start a session. Please try again.');
  return token;
}

/** The current Supabase access token (refreshed by the client when needed), or null. */
export async function currentSupabaseToken() {
  if (!isSupabaseConfigured()) return null;
  const { data } = await supabase().auth.getSession();
  return data?.session?.access_token || null;
}

/** End the Supabase session too (NVIP's own session is ended by /api/auth/logout). Never throws. */
export async function signOutSupabase() {
  if (!isSupabaseConfigured()) return;
  try {
    await supabase().auth.signOut();
  } catch {
    /* the NVIP session is already gone; nothing else to do */
  }
}
