// Email-code sign-up and sign-in (Book a Demo, Phase 1). Supabase is mocked: nothing here reaches a real project.
import { act, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route } from 'react-router-dom';
import { renderWithAuth, USERS } from '@/test/renderWithAuth';
import * as supabase from '@/lib/supabase';
import EmailCodeAuth, { RESEND_COOLDOWN_SECONDS } from './EmailCodeAuth';

jest.mock('@/lib/supabase', () => ({
  isSupabaseConfigured: jest.fn(() => true),
  sendEmailCode: jest.fn(() => Promise.resolve()),
  verifyEmailCode: jest.fn(() => Promise.resolve('supabase-access-token')),
  currentSupabaseToken: jest.fn(() => Promise.resolve('supabase-access-token')),
  supabaseErrorMessage: jest.fn((error) => error?.message || 'error'),
  signOutSupabase: jest.fn(() => Promise.resolve()),
}));

const refusal = (code, message) => Object.assign(new Error(code), { response: { data: { detail: { code, message } } } });
// Where a signed-in Tenant Admin starts (rbac.homePath: the Agents page).
const DASHBOARD = <Route path="/agents" element={<p>Agents home</p>} />;

function open(mode, auth = {}) {
  return renderWithAuth(<EmailCodeAuth mode={mode} />, { path: mode === 'signup' ? '/signup' : '/login/code', routes: DASHBOARD, auth });
}

const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });

async function reachCode(mode) {
  if (mode === 'signup') {
    type('Full name', 'Asha Verma');
    type('Company name', 'Sample Traders');
  }
  type('Work email', 'asha@sample.example');
  fireEvent.click(screen.getByRole('button', { name: 'Email me a code' }));
  await screen.findByTestId('email-code-verify');
}

beforeEach(() => {
  // CRA's Jest config resets mocks before each test: set the implementations here.
  supabase.isSupabaseConfigured.mockReturnValue(true);
  supabase.sendEmailCode.mockResolvedValue(undefined);
  supabase.verifyEmailCode.mockResolvedValue('supabase-access-token');
  supabase.currentSupabaseToken.mockResolvedValue('supabase-access-token');
  supabase.supabaseErrorMessage.mockImplementation((error) => error?.message || 'error');
  supabase.signOutSupabase.mockResolvedValue(undefined);
});

test('sign-up: details, code, then the workspace is created before the app opens', async () => {
  const registerWithEmailCode = jest.fn().mockResolvedValue({ user: USERS.tenant_admin });
  open('signup', { registerWithEmailCode });
  await reachCode('signup');
  expect(supabase.sendEmailCode).toHaveBeenCalledWith('asha@sample.example', { createUser: true });
  type('Code', '123456');
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  await screen.findByText('Agents home');
  expect(supabase.verifyEmailCode).toHaveBeenCalledWith('asha@sample.example', '123456');
  expect(registerWithEmailCode).toHaveBeenCalledWith('supabase-access-token',
    expect.objectContaining({ fullName: 'Asha Verma', companyName: 'Sample Traders', timezone: expect.any(String) }));
});

test('nothing is created and the app stays closed while the backend refuses', async () => {
  const registerWithEmailCode = jest.fn().mockRejectedValue(new Error('network down'));
  open('signup', { registerWithEmailCode });
  await reachCode('signup');
  type('Code', '123456');
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('could not finish');
  expect(screen.queryByText('Agents home')).not.toBeInTheDocument();
});

test('a malformed, wrong or expired code is reported and never sent to the backend', async () => {
  const registerWithEmailCode = jest.fn();
  open('signup', { registerWithEmailCode });
  await reachCode('signup');
  type('Code', '12');
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Enter the code');
  expect(supabase.verifyEmailCode).not.toHaveBeenCalled();

  // Supabase's own refusal for an expired, used or superseded code, mapped by the real supabaseErrorMessage.
  const { supabaseErrorMessage } = jest.requireActual('@/lib/supabase');
  supabase.supabaseErrorMessage.mockImplementation(supabaseErrorMessage);
  supabase.verifyEmailCode.mockRejectedValueOnce(Object.assign(new Error('Token has expired or is invalid'),
    { code: 'otp_expired', status: 403 }));
  type('Code', '654321');
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  expect(await screen.findByRole('alert'))
    .toHaveTextContent('This code is no longer valid. Request a new code and use the latest one.');
  expect(registerWithEmailCode).not.toHaveBeenCalled();
});

test('resend waits for the cooldown', async () => {
  jest.useFakeTimers();
  try {
    open('signup');
    await reachCode('signup');
    const resend = screen.getByRole('button', { name: `Resend code in ${RESEND_COOLDOWN_SECONDS}s` });
    expect(resend).toBeDisabled();
    // The countdown ticks once a second, one render per tick.
    for (let second = 0; second < RESEND_COOLDOWN_SECONDS; second += 1) {
      act(() => { jest.advanceTimersByTime(1000); });
    }
    fireEvent.click(await screen.findByRole('button', { name: 'Resend code' }));
    await waitFor(() => expect(supabase.sendEmailCode).toHaveBeenCalledTimes(2));
  } finally {
    jest.useRealTimers();
  }
});

test('a taken company name shows the agreed message and can be changed without a new code', async () => {
  const registerWithEmailCode = jest.fn()
    .mockRejectedValueOnce(refusal('company_name_taken',
      'A workspace with this company name already exists. Please contact its administrator or use a different company name.'))
    .mockResolvedValueOnce({ user: USERS.tenant_admin });
  open('signup', { registerWithEmailCode });
  await reachCode('signup');
  type('Code', '123456');
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  await screen.findByTestId('email-code-company');
  expect(screen.getByRole('alert')).toHaveTextContent('A workspace with this company name already exists.');
  type('Company name', 'Sample Traders India');
  fireEvent.click(screen.getByRole('button', { name: 'Create my workspace' }));
  await screen.findByText('Agents home');
  expect(registerWithEmailCode).toHaveBeenLastCalledWith('supabase-access-token',
    expect.objectContaining({ companyName: 'Sample Traders India' }));
  expect(supabase.sendEmailCode).toHaveBeenCalledTimes(1);
});

test('an email that already has an account is sent to the password sign-in, never linked', async () => {
  const registerWithEmailCode = jest.fn().mockRejectedValue(refusal('account_exists',
    'An NVIP account already uses this email address. Please sign in with your existing credentials.'));
  open('signup', { registerWithEmailCode });
  await reachCode('signup');
  type('Code', '123456');
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('sign in with your existing credentials');
  expect(within(alert).getByRole('link', { name: 'Sign in' })).toHaveAttribute('href', '/login');
  expect(screen.queryByText('Agents home')).not.toBeInTheDocument();
});

test('sign-in: an existing account gets its session', async () => {
  const signInWithEmailCode = jest.fn().mockResolvedValue({ user: USERS.tenant_admin });
  open('signin', { signInWithEmailCode });
  await reachCode('signin');
  expect(supabase.sendEmailCode).toHaveBeenCalledWith('asha@sample.example', { createUser: false });
  type('Code', '123456');
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  await screen.findByText('Agents home');
  expect(signInWithEmailCode).toHaveBeenCalledWith('supabase-access-token');
});

test('sign-in before sign-up was finished asks for the company, then creates the workspace', async () => {
  const signInWithEmailCode = jest.fn().mockRejectedValue(refusal('registration_incomplete', 'Your email is verified.'));
  const registerWithEmailCode = jest.fn().mockResolvedValue({ user: USERS.tenant_admin });
  open('signin', { signInWithEmailCode, registerWithEmailCode });
  await reachCode('signin');
  type('Code', '123456');
  fireEvent.click(screen.getByRole('button', { name: 'Verify and continue' }));
  await screen.findByTestId('email-code-company');
  type('Full name', 'Asha Verma');
  type('Company name', 'Sample Traders');
  fireEvent.click(screen.getByRole('button', { name: 'Create my workspace' }));
  await screen.findByText('Agents home');
  expect(registerWithEmailCode).toHaveBeenCalledWith('supabase-access-token',
    expect.objectContaining({ fullName: 'Asha Verma', companyName: 'Sample Traders' }));
});

test('without Supabase settings the page explains and points to the password sign-in', () => {
  supabase.isSupabaseConfigured.mockReturnValue(false);
  open('signin');
  expect(screen.getByRole('alert')).toHaveTextContent('not available');
  expect(screen.queryByTestId('email-code-details')).not.toBeInTheDocument();
});
