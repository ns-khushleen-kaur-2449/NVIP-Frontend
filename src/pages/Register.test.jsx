import { fireEvent, screen } from '@testing-library/react';
import { Route } from 'react-router-dom';
import { renderWithAuth } from '@/test/renderWithAuth';
import * as supabase from '@/lib/supabaseAuth';
import RegisterPage from './Register';

jest.mock('@/components/marketing/HeroWave3D', () => () => null);
jest.mock('@/components/shared/ThemeToggle', () => () => null);
jest.mock('@/lib/supabaseAuth', () => ({
  ...jest.requireActual('@/lib/supabaseAuth'),
  supabaseConfigured: jest.fn(() => true),
  signUp: jest.fn(),
  resendConfirmation: jest.fn(),
  holdAccessToken: jest.fn(),
  verifyEmailCode: jest.fn(),
}));

const routes = [<Route key="cb" path="/auth/callback" element={<div>callback-page</div>} />];

beforeEach(() => {
  sessionStorage.clear();
  supabase.supabaseConfigured.mockReturnValue(true);
});

const fill = (overrides = {}) => {
  const values = { name: 'Jane Doe', email: 'Jane@Acme.co', company: 'Acme Realty', password: 'Sup3r-secret', confirm: 'Sup3r-secret', ...overrides };
  fireEvent.change(screen.getByTestId('register-name-input'), { target: { value: values.name } });
  fireEvent.change(screen.getByTestId('register-email-input'), { target: { value: values.email } });
  fireEvent.change(screen.getByTestId('register-company-input'), { target: { value: values.company } });
  fireEvent.change(screen.getByTestId('register-password-input'), { target: { value: values.password } });
  fireEvent.change(screen.getByTestId('register-confirm-input'), { target: { value: values.confirm } });
};

it('is closed when this build has no Supabase project', () => {
  supabase.supabaseConfigured.mockReturnValue(false);
  renderWithAuth(<RegisterPage />, { path: '/register' });
  expect(screen.getByTestId('register-closed')).toBeInTheDocument();
  // Booking a demo needs an account, so a closed sign-up offers the team's contact address instead.
  expect(screen.getByRole('link', { name: /contact us/i })).toHaveAttribute('href', 'mailto:hello@netsmartz.com');
  expect(screen.queryByRole('link', { name: /book a demo/i })).not.toBeInTheDocument();
});

it('checks every field before creating anything', async () => {
  renderWithAuth(<RegisterPage />, { path: '/register' });
  await screen.findByTestId('register-form');
  fill({ email: 'not-an-email', password: 'weak', confirm: 'different' });
  fireEvent.click(screen.getByTestId('register-submit-btn'));
  expect(await screen.findByText('Enter a valid work email.')).toBeInTheDocument();
  expect(screen.getByText(/doesn't meet all the requirements/)).toBeInTheDocument();
  expect(screen.getByText("The passwords don't match.")).toBeInTheDocument();
  expect(screen.getByTestId('register-email-input')).toHaveAttribute('aria-invalid', 'true');
  expect(screen.getByTestId('register-email-input')).toHaveFocus();
  expect(supabase.signUp).not.toHaveBeenCalled();
});

it('creates the identity with the company details, then asks the person to confirm their email', async () => {
  supabase.signUp.mockResolvedValue({ accessToken: null, alreadyRegistered: false });
  renderWithAuth(<RegisterPage />, { path: '/register' });
  await screen.findByTestId('register-form');
  fill();
  fireEvent.click(screen.getByTestId('register-submit-btn'));

  expect(await screen.findByTestId('register-sent')).toBeInTheDocument();
  expect(supabase.signUp).toHaveBeenCalledWith({
    email: 'jane@acme.co', password: 'Sup3r-secret',
    metadata: expect.objectContaining({ full_name: 'Jane Doe', organization_name: 'Acme Realty', default_timezone: expect.any(String) }),
  });
  expect(screen.getByText('jane@acme.co')).toBeInTheDocument();
  // A resend has to wait for the cooldown.
  expect(screen.getByTestId('register-resend-btn')).toBeDisabled();
  // The password is never kept.
  expect(sessionStorage.getItem('nvip_pending_signup')).not.toMatch(/Sup3r/);
});

it('keeps the "check your inbox" screen across a reload', () => {
  sessionStorage.setItem('nvip_pending_signup', JSON.stringify({ email: 'jane@acme.co', organizationName: 'Acme' }));
  renderWithAuth(<RegisterPage />, { path: '/register' });
  expect(screen.getByTestId('register-sent')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: /use a different email/i }));
  expect(sessionStorage.getItem('nvip_pending_signup')).toBeNull();
});

it('points an existing address to sign in', async () => {
  supabase.signUp.mockResolvedValue({ accessToken: null, alreadyRegistered: true });
  renderWithAuth(<RegisterPage />, { path: '/register' });
  await screen.findByTestId('register-form');
  fill();
  fireEvent.click(screen.getByTestId('register-submit-btn'));
  expect(await screen.findByText(/already exists/)).toBeInTheDocument();
  expect(screen.queryByTestId('register-sent')).not.toBeInTheDocument();
});

it('shows Supabase password rules on the password field', async () => {
  supabase.signUp.mockRejectedValue(new supabase.SupabaseAuthError('weak_password', 'Password is known to be weak.', 422));
  renderWithAuth(<RegisterPage />, { path: '/register' });
  await screen.findByTestId('register-form');
  fill();
  fireEvent.click(screen.getByTestId('register-submit-btn'));
  expect(await screen.findByText('Password is known to be weak.')).toBeInTheDocument();
});

it('finishes at once when the project confirms emails automatically', async () => {
  supabase.signUp.mockResolvedValue({ accessToken: 'sb-token', alreadyRegistered: false });
  renderWithAuth(<RegisterPage />, { path: '/register', routes });
  await screen.findByTestId('register-form');
  fill();
  fireEvent.click(screen.getByTestId('register-submit-btn'));
  expect(await screen.findByText('callback-page')).toBeInTheDocument();
  expect(supabase.holdAccessToken).toHaveBeenCalledWith('sb-token');
});

describe('confirming with the emailed code', () => {
  const pending = () => sessionStorage.setItem('nvip_pending_signup', JSON.stringify({ email: 'jane@acme.co', organizationName: 'Acme' }));
  it('verifies the code and continues to create the workspace', async () => {
    pending();
    supabase.verifyEmailCode.mockResolvedValue('sb-token');
    renderWithAuth(<RegisterPage />, { path: '/register', routes });
    expect(screen.getByTestId('register-code-input')).toHaveFocus();
    fireEvent.change(screen.getByTestId('register-code-input'), { target: { value: '123 456' } });
    fireEvent.click(screen.getByTestId('register-code-submit'));
    expect(await screen.findByText('callback-page')).toBeInTheDocument();
    expect(supabase.verifyEmailCode).toHaveBeenCalledWith('jane@acme.co', '123456');
    expect(supabase.holdAccessToken).toHaveBeenCalledWith('sb-token');
  });

  it('says so when the code is wrong or expired', async () => {
    pending();
    supabase.verifyEmailCode.mockRejectedValue(new supabase.SupabaseAuthError('otp_expired', 'Token has expired or is invalid', 403));
    renderWithAuth(<RegisterPage />, { path: '/register', routes });
    fireEvent.change(screen.getByTestId('register-code-input'), { target: { value: '000000' } });
    fireEvent.click(screen.getByTestId('register-code-submit'));
    expect(await screen.findByText(/wrong or has expired/)).toBeInTheDocument();
    expect(screen.queryByText('callback-page')).not.toBeInTheDocument();
  });
});
