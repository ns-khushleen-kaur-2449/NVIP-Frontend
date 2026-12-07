/**
 * Where to go after signing in or signing up, when the visitor was on their way somewhere that needs an account.
 *
 * Booking a demo needs an account: the public "Book a demo" buttons go to /request-demo (BookDemoGate), which
 * remembers the intent here and sends a signed-out visitor to the sign-in page. Sign-in, email-code sign-in and
 * sign-up (through /auth/callback) then land on Book a Demo instead of the usual home page.
 *
 * The intent lives in sessionStorage (this tab only) so it survives the sign-up email round trip, and it expires so
 * an abandoned click does not hijack a later, unrelated sign-in. It is also dropped when the visitor opens the sign-in
 * page some other way (a plain "Sign in" link: Login.js), signs out (AuthContext), or signs in with a role that may
 * not open the destination. Only destinations listed in DESTINATIONS are
 * honoured, each for the roles that may open it: nothing from the URL is ever used as a redirect target.
 */
import { homePath } from '@/lib/rbac';

const KEY = 'nvip_after_sign_in';
const MAX_AGE_MS = 30 * 60 * 1000;

export const BOOK_DEMO = 'book-demo';

// Only the Tenant Admin may book a demo (the backend refuses every other role).
const DESTINATIONS = {
  [BOOK_DEMO]: { path: '/book-demo', allows: (user) => user?.role === 'tenant_admin' },
};

/** Remember that the visitor wants `intent` (a DESTINATIONS key) once they are signed in. */
export function rememberIntent(intent) {
  if (!DESTINATIONS[intent]) return;
  try { sessionStorage.setItem(KEY, JSON.stringify({ intent, at: Date.now() })); } catch { /* storage blocked */ }
}

/** The pending intent, or null when there is none or it has expired. */
export function pendingIntent() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (saved && DESTINATIONS[saved.intent] && Date.now() - saved.at < MAX_AGE_MS) return saved.intent;
  } catch { /* unreadable: treat as none */ }
  return null;
}

/** Forget the intent (called once the visitor reaches the destination). */
export function clearIntent() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

/** The sign-in page, keeping a pending intent (links back to sign-in from sign-up and the email-code pages). */
export function signInPath() {
  return pendingIntent() === BOOK_DEMO ? '/login?intent=demo' : '/login';
}

/**
 * Where `user` should go now: the pending destination when their role may open it, otherwise their home page.
 * An allowed intent is kept (several effects may ask during one sign-in; the destination page clears it); one this
 * user may not use is dropped, so it cannot carry over to a later sign-in by someone else in the same tab.
 */
export function afterSignInPath(user) {
  const destination = DESTINATIONS[pendingIntent()];
  if (destination && destination.allows(user)) return destination.path;
  if (destination && user) clearIntent();
  return homePath(user);
}
