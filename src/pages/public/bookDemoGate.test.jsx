// Public "Book a demo" buttons lead to /request-demo: booking needs an account, so signed-out visitors sign in first
// and land on Book a Demo afterwards.
import { screen } from '@testing-library/react';
import { Route, useLocation } from 'react-router-dom';
import BookDemoGate from '@/pages/public/BookDemoGate';
import { afterSignInPath, BOOK_DEMO, clearIntent, pendingIntent, rememberIntent, signInPath } from '@/lib/afterSignIn';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';

function Where() {
  const location = useLocation();
  return <p data-testid="where">{location.pathname + location.search}</p>;
}
const ROUTES = [
  <Route key="r" path="/request-demo" element={<BookDemoGate />} />,
  <Route key="l" path="/login" element={<Where />} />,
  <Route key="b" path="/book-demo" element={<Where />} />,
];
const openGate = (user) => renderWithAuth(<Where />, { user, path: '/request-demo', routes: ROUTES });

beforeEach(() => { sessionStorage.clear(); });

test('a signed-out visitor is sent to sign in, remembering the demo', () => {
  openGate(null);
  expect(screen.getByTestId('where')).toHaveTextContent('/login?intent=demo');
  expect(pendingIntent()).toBe(BOOK_DEMO);
});

test('a signed-in Tenant Admin goes straight to Book a Demo', () => {
  openGate(USERS.tenant_admin);
  expect(screen.getByTestId('where')).toHaveTextContent('/book-demo');
  expect(pendingIntent()).toBeNull();
});

test.each(['manager', 'rep'])('a signed-in %s is told their admin books demos', (role) => {
  openGate(USERS[role]);
  expect(screen.getByTestId('book-demo-admin-only')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Go to your workspace' })).toBeInTheDocument();
});

describe('afterSignInPath', () => {
  test('sends a Tenant Admin to Book a Demo while the intent is pending, and home once it is cleared', () => {
    rememberIntent(BOOK_DEMO);
    expect(afterSignInPath(USERS.tenant_admin)).toBe('/book-demo');
    clearIntent();
    expect(afterSignInPath(USERS.tenant_admin)).not.toBe('/book-demo');
  });

  test('ignores the intent for roles that cannot book a demo', () => {
    rememberIntent(BOOK_DEMO);
    expect(afterSignInPath(USERS.super_admin)).toBe('/admin/overview');
    rememberIntent(BOOK_DEMO);
    expect(afterSignInPath(USERS.rep)).not.toBe('/book-demo');
  });

  test('a role that cannot book a demo drops the intent, so a later Tenant Admin sign-in goes home', () => {
    rememberIntent(BOOK_DEMO);
    afterSignInPath(USERS.super_admin);
    expect(pendingIntent()).toBeNull();
    expect(afterSignInPath(USERS.tenant_admin)).not.toBe('/book-demo');
  });

  test('signInPath keeps a pending demo on links back to sign-in', () => {
    expect(signInPath()).toBe('/login');
    rememberIntent(BOOK_DEMO);
    expect(signInPath()).toBe('/login?intent=demo');
  });

  test('an old intent expires', () => {
    sessionStorage.setItem('nvip_after_sign_in', JSON.stringify({ intent: BOOK_DEMO, at: Date.now() - 31 * 60 * 1000 }));
    expect(pendingIntent()).toBeNull();
    expect(afterSignInPath(USERS.tenant_admin)).not.toBe('/book-demo');
  });

  test('only known destinations are remembered', () => {
    rememberIntent('/somewhere-else');
    expect(pendingIntent()).toBeNull();
  });
});
