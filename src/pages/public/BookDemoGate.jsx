import { useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { CalendarPlus } from 'lucide-react';
import { useAuth } from '@/lib/AuthContext';
import { homePath } from '@/lib/rbac';
import { BOOK_DEMO, rememberIntent } from '@/lib/afterSignIn';
import { ButtonLink } from '@/components/primitives';

const canBookDemo = (user) => user?.role === 'tenant_admin';

/**
 * /request-demo: where every public "Book a demo" button leads. Booking a demo needs an account (NVIP's AI
 * receptionist calls the signed-in Tenant Admin), so:
 *   signed out   → the sign-in page, remembering to open Book a Demo once they are in (lib/afterSignIn.js)
 *   Tenant Admin → Book a Demo
 *   anyone else  → a note that their workspace admin books demos
 */
export default function BookDemoGate() {
  const { user, token, loading } = useAuth();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const signedIn = Boolean(user || token);
  // A Pricing "Choose <tier>" button adds ?agent=&tier=: the sign-in page names that plan in its toast.
  const agent = params.get('agent');
  const tier = params.get('tier');

  useEffect(() => {
    if (loading) return;
    if (!signedIn) {
      rememberIntent(BOOK_DEMO);
      const plan = agent && tier ? `&${new URLSearchParams({ agent, tier })}` : '';
      navigate(`/login?intent=demo${plan}`, { replace: true });
    } else if (canBookDemo(user)) {
      navigate('/book-demo', { replace: true });
    }
  }, [loading, signedIn, user, navigate, agent, tier]);

  if (loading || !signedIn || !user || canBookDemo(user)) return null;

  return (
    <div className="mx-auto max-w-lg px-4 py-20 text-center" data-testid="book-demo-admin-only">
      <CalendarPlus className="mx-auto h-12 w-12 text-[var(--nv-orange)]" aria-hidden />
      <h1 className="mt-4 text-2xl font-bold">Demos are booked by your workspace admin</h1>
      <p className="mt-2 text-[var(--nv-muted)]">
        Ask the Tenant Admin of your NVIP workspace to book one from their dashboard.
      </p>
      <ButtonLink to={homePath(user)} variant="secondary" className="mt-8">Go to your workspace</ButtonLink>
    </div>
  );
}
