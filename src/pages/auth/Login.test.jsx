import { fireEvent, screen, waitFor } from '@testing-library/react';
import { Route } from 'react-router-dom';
import { renderWithAuth } from '@/test/renderWithAuth';
import { toast } from 'sonner';
import LoginPage, { intentToast } from './Login';

jest.mock('sonner', () => ({ toast: Object.assign(jest.fn(), { success: jest.fn(), error: jest.fn(), message: jest.fn() }) }));

// Decorative visuals (3D canvas, marketing cards) are not what this test is about.
jest.mock('@/components/marketing/HeroWave3D', () => () => null);
jest.mock('@/components/marketing/ProductVisuals', () => ({ VoiceCard: () => null }));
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
  beforeEach(() => { sessionStorage.clear(); jest.clearAllMocks(); });

  it('says why in a toast (the page keeps its usual welcome), and a Tenant Admin lands on the agents page', async () => {
    const { rememberIntent, BOOK_DEMO } = jest.requireActual('@/lib/afterSignIn');
    rememberIntent(BOOK_DEMO);
    const login = jest.fn().mockResolvedValue({ user: { id: 9, role: 'tenant_admin' } });
    const routes = [<Route key="demo" path="/book-demo" element={<div>book-demo</div>} />,
      <Route key="agents" path="/agents" element={<div>agents-page</div>} />];
    renderWithAuth(<LoginPage />, { path: '/login?intent=demo', auth: { login }, routes });
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(toast.message).toHaveBeenCalledWith('Sign in to book your demo', expect.objectContaining({ id: 'login-intent' }));
    fireEvent.change(screen.getByTestId('login-email-input'), { target: { value: 'person@company.com' } });
    fireEvent.change(screen.getByTestId('login-password-input'), { target: { value: 'typed-by-the-person' } });
    fireEvent.click(screen.getByTestId('login-submit-btn'));
    expect(await screen.findByText('agents-page')).toBeInTheDocument();
    expect(screen.queryByText('book-demo')).not.toBeInTheDocument();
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

  it('names the plan chosen on Pricing in the toast', () => {
    const { rememberIntent, BOOK_DEMO } = jest.requireActual('@/lib/afterSignIn');
    rememberIntent(BOOK_DEMO);
    renderWithAuth(<LoginPage />, { path: '/login?intent=demo&agent=inbound-voice-sdr&tier=growth' });
    expect(toast.message).toHaveBeenCalledWith('Sign in to get Growth',
      expect.objectContaining({ id: 'login-intent', description: "Inbound Voice SDR. We'll call you to set it up." }));
  });

  it('shows no toast without a pending demo, even with ?intent=demo in the address', () => {
    renderWithAuth(<LoginPage />, { path: '/login?intent=demo' });
    expect(screen.getByRole('heading', { name: 'Welcome back' })).toBeInTheDocument();
    expect(toast.message).not.toHaveBeenCalled();
  });

  it('never shows an unknown plan from the address, only the demo message', () => {
    expect(intentToast('no-such-agent', 'growth').title).toBe('Sign in to book your demo');
    expect(intentToast('inbound-voice-sdr', '<b>x</b>').title).toBe('Sign in to book your demo');
  });
});

// Keep the saved email through the product-name change without retaining passwords.
it('migrates a remembered email to the NVIP storage key', () => {
  localStorage.setItem('smartsdr_login_email', 'person@example.test');
  try {
    renderWithAuth(<LoginPage />, { path: '/login' });
    expect(screen.getByTestId('login-email-input')).toHaveValue('person@example.test');
    expect(localStorage.getItem('nvip_login_email')).toBe('person@example.test');
    expect(localStorage.getItem('smartsdr_login_email')).toBeNull();
  } finally {
    localStorage.removeItem('nvip_login_email');
    localStorage.removeItem('smartsdr_login_email');
  }
});
