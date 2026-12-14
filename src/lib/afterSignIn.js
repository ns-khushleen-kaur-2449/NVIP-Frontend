/**
 * Why a visitor is signing in, when a public button sent them.
 *
 * Booking a demo or choosing a plan needs an account: those public buttons go to /request-demo (BookDemoGate), which
 * remembers the intent here and sends a signed-out visitor to the sign-in page. The sign-in page then shows a toast
 * saying why (Login.jsx), and sign-up mentions it (Register.jsx). Once signed in, everyone lands on their usual home page
 * (a Tenant Admin's is /agents, which has the "Book a Demo" button), and the intent is forgotten.
 *
 * The intent lives in sessionStorage (this tab only) so it survives the sign-up email round trip, and it expires so
 * an abandoned click does not linger. It is also dropped when the visitor opens the sign-in page some other way
 * (a plain "Sign in" link: Login.jsx), signs in, or signs out (AuthContext).
 */
import { homePath } from '@/lib/rbac';

const KEY = 'nvip_after_sign_in';
const MAX_AGE_MS = 30 * 60 * 1000;

export const BOOK_DEMO = 'book-demo';

const INTENTS = new Set([BOOK_DEMO]);

/** Remember that the visitor came for `intent` (one of INTENTS). */
export function rememberIntent(intent) {
  if (!INTENTS.has(intent)) return;
  try { sessionStorage.setItem(KEY, JSON.stringify({ intent, at: Date.now() })); } catch { /* storage blocked */ }
}

/** The pending intent, or null when there is none or it has expired. */
export function pendingIntent() {
  try {
    const saved = JSON.parse(sessionStorage.getItem(KEY) || 'null');
    if (saved && INTENTS.has(saved.intent) && Date.now() - saved.at < MAX_AGE_MS) return saved.intent;
  } catch { /* unreadable: treat as none */ }
  return null;
}

/** Forget the intent. */
export function clearIntent() {
  try { sessionStorage.removeItem(KEY); } catch { /* storage blocked */ }
}

/** The sign-in page, keeping a pending intent (links back to sign-in from sign-up and the email-code pages). */
export function signInPath() {
  return pendingIntent() === BOOK_DEMO ? '/login?intent=demo' : '/login';
}

/** Where `user` goes once signed in: always their home page (a Tenant Admin's is /agents). The intent is done with. */
export function afterSignInPath(user) {
  clearIntent();
  return homePath(user);
}
