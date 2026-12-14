import {
  completionOutcome, completionPayload, detailsComplete, detailsErrors, detailsFromMetadata, passwordMeetsPolicy,
  signInErrorMessage, signupMetadata, timeZoneGroups, timeZoneLabel,
} from './signup';

const apiError = (status, detail) => ({ response: { status, data: { detail } } });

it('carries the company details on the identity and back', () => {
  const metadata = signupMetadata({ adminName: ' Jane Doe ', organizationName: ' Acme ', timezone: 'Europe/London' });
  expect(metadata).toMatchObject({ full_name: 'Jane Doe', organization_name: 'Acme', default_timezone: 'Europe/London' });
  expect(metadata.signup_request_id).toMatch(/^[0-9a-f-]{36}$/);

  const details = detailsFromMetadata(metadata);
  expect(details).toEqual({ adminName: 'Jane Doe', organizationName: 'Acme', timezone: 'Europe/London',
    requestId: metadata.signup_request_id });
  expect(detailsComplete(details)).toBe(true);
  expect(completionPayload('sb-token', details)).toEqual({
    supabase_access_token: 'sb-token', full_name: 'Jane Doe', company_name: 'Acme', timezone: 'Europe/London',
  });
});

it('asks for whatever the identity is missing', () => {
  const details = detailsFromMetadata({ full_name: 'Jane' });
  expect(detailsComplete(details)).toBe(false);
  expect(details.timezone).toBeTruthy();
  expect(detailsErrors({ adminName: ' ', organizationName: 'x'.repeat(256), timezone: '' })).toEqual({
    adminName: expect.any(String), organizationName: expect.any(String), timezone: expect.any(String),
  });
});

it.each([
  ['Ab1!abcd', true],
  ['short1!A', true],
  ['alllowercase1!', false],
  ['NoDigits!!', false],
  ['NoSymbol123', false],
  ['Ab1!', false],
])('password %s meets the policy: %s', (password, ok) => {
  expect(passwordMeetsPolicy(password)).toBe(ok);
});

it('offers the common time zones first, each once', () => {
  const [common, all] = timeZoneGroups(new Date('2026-01-15T00:00:00Z'));
  expect(common.options[0]).toMatchObject({ id: 'Asia/Kolkata', label: '(UTC+05:30) India Standard Time – Asia/Kolkata' });
  expect(common.options.map((o) => o.id)).toContain('UTC');
  const ids = [...common.options, ...(all?.options || [])].map((o) => o.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids).not.toContain('Asia/Calcutta');
  // The one already chosen is always selectable.
  expect(timeZoneGroups(new Date(), 'Asia/Calcutta').flatMap((g) => g.options).map((o) => o.id)).toContain('Asia/Kolkata');
});

it.each([
  ['Europe/London', 'UK Time (Europe/London)'],
  ['Asia/Calcutta', 'India Standard Time (Asia/Kolkata)'],
  ['Asia/Saigon', 'Asia/Ho_Chi_Minh'],
  ['Europe/Paris', 'Europe/Paris'],
  ['', ''],
  [null, ''],
])('labels the time zone %p as %p', (zone, label) => {
  expect(timeZoneLabel(zone)).toBe(label);
});

describe('completionOutcome', () => {
  it.each([
    ['company_name_taken', 409, { kind: 'details', field: 'organizationName' }],
    ['account_exists', 409, { kind: 'existing' }],
    ['supabase_token_invalid', 401, { kind: 'signin' }],
    ['registration_incomplete', 409, { kind: 'details', field: null }],
    ['supabase_not_configured', 503, { kind: 'closed' }],
    ['supabase_unavailable', 503, { kind: 'retry' }],
  ])('%s → %o', (code, status, expected) => {
    expect(completionOutcome(apiError(status, { code }))).toMatchObject(expected);
  });

  it('says when the account or its company is not active', () => {
    expect(completionOutcome(apiError(403, 'This account is deactivated. Contact your administrator.')))
      .toEqual({ kind: 'blocked', message: 'This account is deactivated. Contact your administrator.' });
  });

  it('marks a rejected time zone or field', () => {
    expect(completionOutcome(apiError(400, 'timezone must be a valid timezone name, for example Asia/Kolkata')))
      .toMatchObject({ kind: 'details', field: 'timezone' });
    expect(completionOutcome(apiError(422, [{ loc: ['body', 'company_name'], msg: 'too long' }])))
      .toMatchObject({ kind: 'details', field: 'organizationName' });
  });

  it('retries when throttled or offline', () => {
    expect(completionOutcome(apiError(429, 'slow down'))).toMatchObject({ kind: 'retry' });
    expect(completionOutcome(new Error('Network Error'))).toMatchObject({ kind: 'retry' });
  });
});

it('never shows a coded error object as the sign-in message', () => {
  expect(signInErrorMessage(apiError(401, 'Invalid email or password'))).toBe('Invalid email or password');
  expect(signInErrorMessage(apiError(503, { code: 'supabase_unavailable' }))).toMatch(/isn't available/);
  expect(signInErrorMessage(apiError(500, { code: 'SOMETHING' }))).toBe('Login failed. Please try again.');
});
