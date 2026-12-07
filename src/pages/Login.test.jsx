import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route } from 'react-router-dom';
import { renderWithAuth } from '@/test/renderWithAuth';
import LoginPage from './Login';

// Decorative visuals (3D canvas, marketing cards) are not what this test is about.
jest.mock('@/components/marketing/HeroWave3D', () => () => null);
jest.mock('@/components/marketing/ProductVisuals', () => ({ VoiceCard: () => null }));
jest.mock('@/components/shared/HelperCharacter', () => () => null);
jest.mock('@/components/shared/ThemeToggle', () => () => null);
jest.mock('@/lib/supabaseAuth', () => ({
  ...jest.requireActual('@/lib/supabaseAuth'),
  supabaseConfigured: jest.fn(() => false),
  signInWithPassword: jest.fn(),
  holdAccessToken: jest.fn(),
}));

it('shows the sign-in form', () => {
  renderWithAuth(<LoginPage />, { path: '/login' });
  expect(screen.getByTestId('login-email-input')).toBeInTheDocument();
  expect(screen.getByTestId('login-password-input')).toHaveAttribute('type', 'password');
  expect(screen.getByTestId('login-submit-btn')).toBeEnabled();
});

it('never shows an account or password on the page', () => {
  const { container } = renderWithAuth(<LoginPage />, { path: '/login' });
  const text = container.textContent;
  expect(screen.queryByText(/demo account/i)).not.toBeInTheDocument();
  // No "someone@example.com / something" pair anywhere, whatever the account.
  expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+\s*\/\s*\S+/);
  expect(screen.getByTestId('login-email-input')).toHaveValue('');
  expect(screen.getByTestId('login-password-input')).toHaveValue('');
});

it('signs in with what the person typed', async () => {
  const login = jest.fn().mockResolvedValue({});
  renderWithAuth(<LoginPage />, { path: '/login', auth: { login } });
  fireEvent.change(screen.getByTestId('login-email-input'), { target: { value: 'person@company.com' } });
  fireEvent.change(screen.getByTestId('login-password-input'), { target: { value: 'typed-by-the-person' } });
  fireEvent.click(screen.getByTestId('login-submit-btn'));
  await waitFor(() => expect(login).toHaveBeenCalledWith('person@company.com', 'typed-by-the-person'));
});

it.each([
  ['super_admin', 'admin-overview'],
  ['tenant_admin', 'agents'],
])('after signing in, a %s lands on the %s page', async (role, page) => {
  const login = jest.fn().mockResolvedValue({ user: { id: 9, role } });
  const routes = [
    <Route key="admin" path="/admin/overview" element={<div>admin-overview</div>} />,
    <Route key="agents" path="/agents" element={<div>agents</div>} />,
  ];
  renderWithAuth(<LoginPage />, { path: '/login', auth: { login }, routes });
  fireEvent.change(screen.getByTestId('login-email-input'), { target: { value: 'person@company.com' } });
  fireEvent.change(screen.getByTestId('login-password-input'), { target: { value: 'typed-by-the-person' } });
  fireEvent.click(screen.getByTestId('login-submit-btn'));
  expect(await screen.findByText(page)).toBeInTheDocument();
});

describe('two-factor sign-in for a Super Admin', () => {
  const signInWithPassword = () => {
    fireEvent.change(screen.getByTestId('login-email-input'), { target: { value: 'sam@x.co' } });
    fireEvent.change(screen.getByTestId('login-password-input'), { target: { value: 'typed-by-the-person' } });
    fireEvent.click(screen.getByTestId('login-submit-btn'));
  };

  it('asks for a code after the password, then signs in with it', async () => {
    const login = jest.fn().mockResolvedValue({ mfa_required: true, mfa_token: 'challenge' });
    const completeMfaLogin = jest.fn().mockResolvedValue({ user: { id: 1, role: 'super_admin' } });
    const routes = [<Route key="admin" path="/admin/overview" element={<div>admin-overview</div>} />];
    renderWithAuth(<LoginPage />, { path: '/login', auth: { login, completeMfaLogin }, routes });
    signInWithPassword();
    const code = await screen.findByLabelText('Authentication code');
    fireEvent.change(code, { target: { value: '12 34 56x' } });
    expect(code).toHaveValue('123456');
    fireEvent.click(screen.getByTestId('login-mfa-submit'));
    await waitFor(() => expect(completeMfaLogin).toHaveBeenCalledWith('challenge', { code: '123456' }));
    expect(await screen.findByText('admin-overview')).toBeInTheDocument();
  });

  it('takes a recovery code instead, and shows a wrong code inline', async () => {
    const login = jest.fn().mockResolvedValue({ mfa_required: true, mfa_token: 'challenge' });
    const completeMfaLogin = jest.fn().mockRejectedValue({ response: { status: 401, data: { detail: "That code didn't work." } } });
    renderWithAuth(<LoginPage />, { path: '/login', auth: { login, completeMfaLogin } });
    signInWithPassword();
    fireEvent.click(await screen.findByRole('button', { name: 'Use a recovery code' }));
    fireEvent.change(screen.getByLabelText('Recovery code'), { target: { value: ' abcde-12345 ' } });
    fireEvent.click(screen.getByTestId('login-mfa-submit'));
    await waitFor(() => expect(completeMfaLogin).toHaveBeenCalledWith('challenge', { recoveryCode: 'abcde-12345' }));
    expect(await screen.findByRole('alert')).toHaveTextContent("That code didn't work.");
  });

  it('says when sign-in is locked', async () => {
    const login = jest.fn().mockResolvedValue({ mfa_required: true, mfa_token: 'challenge' });
    const completeMfaLogin = jest.fn().mockRejectedValue({ response: { status: 429, data: { detail: 'Too many attempts.' } } });
    renderWithAuth(<LoginPage />, { path: '/login', auth: { login, completeMfaLogin } });
    signInWithPassword();
    fireEvent.change(await screen.findByLabelText('Authentication code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('login-mfa-submit'));
    expect(await screen.findByRole('alert')).toHaveTextContent('Too many attempts. Wait a few minutes');
  });

  it('goes back to the password when the challenge expired', async () => {
    const login = jest.fn().mockResolvedValue({ mfa_required: true, mfa_token: 'challenge' });
    const completeMfaLogin = jest.fn().mockRejectedValue({ response: { status: 401, data: { detail: 'Sign in again' } } });
    renderWithAuth(<LoginPage />, { path: '/login', auth: { login, completeMfaLogin } });
    signInWithPassword();
    fireEvent.change(await screen.findByLabelText('Authentication code'), { target: { value: '123456' } });
    fireEvent.click(screen.getByTestId('login-mfa-submit'));
    expect(await screen.findByTestId('login-password-input')).toBeInTheDocument();
  });
});

describe('self-service sign-up', () => {
  const supabase = jest.requireMock('@/lib/supabaseAuth');
  const wrongPassword = { response: { status: 401, data: { detail: 'Invalid email or password' } } };
  const signIn = () => {
    fireEvent.change(screen.getByTestId('login-email-input'), { target: { value: 'Owner@Acme.co' } });
    fireEvent.change(screen.getByTestId('login-password-input'), { target: { value: 'typed-by-the-person' } });
    fireEvent.click(screen.getByTestId('login-submit-btn'));
  };
  beforeEach(() => {
    supabase.supabaseConfigured.mockReturnValue(true);
    supabase.signInWithPassword.mockReset();
    supabase.holdAccessToken.mockReset();
  });

  it('signs a self-registered company in through Supabase', async () => {
    supabase.signInWithPassword.mockResolvedValue('sb-token');
    const login = jest.fn().mockRejectedValue(wrongPassword);
    const signInWithSupabase = jest.fn().mockResolvedValue({ user: { id: 9, role: 'tenant_admin' } });
    const routes = [<Route key="agents" path="/agents" element={<div>agents</div>} />];
    renderWithAuth(<LoginPage />, { path: '/login', auth: { login, signInWithSupabase }, routes });
    signIn();
    expect(await screen.findByText('agents')).toBeInTheDocument();
    expect(supabase.signInWithPassword).toHaveBeenCalledWith('owner@acme.co', 'typed-by-the-person');
    expect(signInWithSupabase).toHaveBeenCalledWith('sb-token');
  });

  it('finishes an interrupted sign-up instead of failing the sign-in', async () => {
    supabase.signInWithPassword.mockResolvedValue('sb-token');
    const login = jest.fn().mockRejectedValue(wrongPassword);
    const signInWithSupabase = jest.fn().mockRejectedValue(
      { response: { status: 409, data: { detail: { code: 'registration_incomplete' } } } });
    const routes = [<Route key="cb" path="/auth/callback" element={<div>callback-page</div>} />];
    renderWithAuth(<LoginPage />, { path: '/login', auth: { login, signInWithSupabase }, routes });
    signIn();
    expect(await screen.findByText('callback-page')).toBeInTheDocument();
    expect(supabase.holdAccessToken).toHaveBeenCalledWith('sb-token');
  });

  it('keeps the NVIP answer when Supabase does not know the credentials either', async () => {
    supabase.signInWithPassword.mockRejectedValue(new supabase.SupabaseAuthError('invalid_credentials', 'nope', 400));
    const login = jest.fn().mockRejectedValue(wrongPassword);
    const signInWithSupabase = jest.fn();
    renderWithAuth(<LoginPage />, { path: '/login', auth: { login, signInWithSupabase } });
    signIn();
    await waitFor(() => expect(supabase.signInWithPassword).toHaveBeenCalled());
    expect(signInWithSupabase).not.toHaveBeenCalled();
    expect(screen.getByTestId('login-password-input')).toBeInTheDocument();
  });

  it('links to sign-up when Supabase is set up, and not to an email-code sign-in', () => {
    renderWithAuth(<LoginPage />, { path: '/login' });
    expect(screen.getByTestId('login-signup-link')).toHaveAttribute('href', '/register');
    expect(screen.queryByText(/sign in with an email code/i)).not.toBeInTheDocument();
  });
});

describe('coming from a public "Book a demo" button', () => {
  beforeEach(() => sessionStorage.clear());

  it('says why they are signing in, and a Tenant Admin lands on Book a Demo', async () => {
    const { rememberIntent, BOOK_DEMO } = jest.requireActual('@/lib/afterSignIn');
    rememberIntent(BOOK_DEMO);
    const login = jest.fn().mockResolvedValue({ user: { id: 9, role: 'tenant_admin' } });
    const routes = [<Route key="demo" path="/book-demo" element={<div>book-demo</div>} />];
    renderWithAuth(<LoginPage />, { path: '/login?intent=demo', auth: { login }, routes });
    expect(screen.getByRole('heading', { name: 'Sign in to book your demo' })).toBeInTheDocument();
    expect(screen.getByTestId('login-demo-note')).toBeInTheDocument();
    fireEvent.change(screen.getByTestId('login-email-input'), { target: { value: 'person@company.com' } });
    fireEvent.change(screen.getByTestId('login-password-input'), { target: { value: 'typed-by-the-person' } });
    fireEvent.click(screen.getByTestId('login-submit-btn'));
    expect(await screen.findByText('book-demo')).toBeInTheDocument();
  });

  it('a plain sign-in (no ?intent=demo) forgets an earlier demo click and lands on the home page', async () => {
    const { rememberIntent, pendingIntent, BOOK_DEMO } = jest.requireActual('@/lib/afterSignIn');
    rememberIntent(BOOK_DEMO);
    const login = jest.fn().mockResolvedValue({ user: { id: 9, role: 'tenant_admin' } });
    const routes = [<Route key="demo" path="/book-demo" element={<div>book-demo</div>} />];
    renderWithAuth(<LoginPage />, { path: '/login', auth: { login }, routes });
    expect(pendingIntent()).toBeNull();
    fireEvent.change(screen.getByTestId('login-email-input'), { target: { value: 'person@company.com' } });
    fireEvent.change(screen.getByTestId('login-password-input'), { target: { value: 'typed-by-the-person' } });
    fireEvent.click(screen.getByTestId('login-submit-btn'));
    await waitFor(() => expect(login).toHaveBeenCalled());
    expect(screen.queryByText('book-demo')).not.toBeInTheDocument();
  });

  it('shows the usual welcome without a pending demo, even with ?intent=demo in the address', () => {
    renderWithAuth(<LoginPage />, { path: '/login?intent=demo' });
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(screen.queryByTestId('login-demo-note')).not.toBeInTheDocument();
  });
});
