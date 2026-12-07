// The real error mapping (not mocked): what a person reads when Supabase refuses a code or an email.
import { CODE_NO_LONGER_VALID, supabaseErrorMessage } from './supabase';

// Supabase Auth's own answers (AuthApiError: code, status, message).
const supabaseError = (code, message, status = 403) => ({ name: 'AuthApiError', code, status, message });

describe('a code that can no longer be used', () => {
  it.each([
    ['expired', supabaseError('otp_expired', 'Token has expired or is invalid')],
    ['already used', supabaseError('otp_expired', 'Token has expired or is invalid')],
    ['superseded by a newer code', supabaseError('otp_expired', 'Token has expired or is invalid')],
    ['expired, older client without a code', { status: 403, message: 'Email link is invalid or has expired' }],
  ])('%s: says it is no longer valid and to use the latest code', (_case, error) => {
    expect(supabaseErrorMessage(error)).toBe(CODE_NO_LONGER_VALID);
    expect(CODE_NO_LONGER_VALID).toBe('This code is no longer valid. Request a new code and use the latest one.');
  });

  it('never claims a code simply expired', () => {
    expect(supabaseErrorMessage(supabaseError('otp_expired', 'Token has expired or is invalid'))).not.toMatch(/has expired/);
  });
});

describe('other refusals keep their own messages', () => {
  it('a wrong code that Supabase reports as invalid', () => {
    expect(supabaseErrorMessage({ status: 400, message: 'Invalid OTP token' })).toBe('That code is not correct. Check it and try again.');
  });

  it('no account for the email (sign-in only)', () => {
    expect(supabaseErrorMessage(supabaseError('otp_disabled', 'Signups not allowed for otp', 422)))
      .toBe('There is no NVIP account for this email yet. Create one instead.');
  });

  it('too many codes requested', () => {
    expect(supabaseErrorMessage(supabaseError('over_email_send_rate_limit', 'email rate limit exceeded', 429)))
      .toBe('Too many codes requested. Wait a minute, then try again.');
  });

  it('an invalid email address', () => {
    expect(supabaseErrorMessage({ status: 400, message: 'Email address "x" is invalid' })).toBe('Enter a valid email address.');
  });

  it('anything else is shown as Supabase sent it, or a generic line', () => {
    expect(supabaseErrorMessage({ message: 'Service unavailable' })).toBe('Service unavailable');
    expect(supabaseErrorMessage(undefined)).toBe('Something went wrong. Please try again.');
  });
});
