import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route } from 'react-router-dom';
import BookDemo, { POLL_MS } from './BookDemo';
import * as api from '@/lib/api';
import { WorkspaceHeader } from '@/components/layout/WorkspaceHeader';
import { formatClock, toE164 } from '@/components/demos/demoUi';
import { transcriptTurns } from '@/components/demos/DemoTranscript';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';

jest.mock('@/lib/api');

const NOW = '2026-11-30T03:30:00Z';
const request = (overrides = {}) => ({
  id: 'a1b2c3d4-0000-4000-8000-000000000001', status: 'queued', status_reason: null, phone_e164: '+919876543210',
  timezone: 'Asia/Kolkata', timezone_source: 'browser', call_consent_at: NOW, demo_agent_id: null, demo_agent: null,
  receptionist_attempts: 0, next_attempt_at: NOW, receptionist_call: null, call_started_at: null, call_ended_at: null,
  call_duration_seconds: null, booking_id: null, booked_demo_agents: [], created_at: NOW, updated_at: NOW, ...overrides,
});
const booking = (overrides = {}) => ({
  id: 'b1b2c3d4-0000-4000-8000-000000000001', demo_request_id: 'a1b2c3d4-0000-4000-8000-000000000001',
  demo_agent: { id: 'd1', slug: 'outbound-sdr', name: 'Outbound SDR', demo_minutes: 15 }, status: 'booked',
  failure_reason: null, scheduled_at: '2026-11-30T04:30:00Z', ends_at: '2026-11-30T04:45:00Z', timezone: 'Asia/Kolkata',
  next_attempt_at: '2026-11-30T04:30:00Z', no_answer_attempts: 0, platform_failures: 0, call_started_at: null,
  call_ended_at: null, call_duration_seconds: null, demo_call: null, cancellable: true,
  notifications: [{ id: 'n1', kind: 'confirmation', channel: 'email', status: 'pending', send_at: NOW, attempts: 0,
    accepted_at: null, delivered_at: null, last_error: null }],
  created_at: NOW, updated_at: NOW, ...overrides,
});
const listed = (rows) => ({ data: rows, headers: { 'x-total-count': String(rows.length) } });

const respond = ({ requests = [], bookings = [] } = {}) => {
  api.getDemoRequests.mockResolvedValue(listed(requests));
  api.getDemoBookings.mockResolvedValue(listed(bookings));
};
const ALL_USED = 'All demos for your workspace have been booked or used. To try a product further, choose a plan.';
const allowance = (can_request = true) => api.getDemoAllowance.mockResolvedValue({ data: {
  can_request, all_demos_used: !can_request, offered: 4, remaining: can_request ? 2 : 0,
  message: can_request ? null : ALL_USED } });

beforeEach(() => {
  jest.resetAllMocks();
  respond();
  allowance();
});

const renderPage = () => renderWithAuth(<BookDemo />, { user: USERS.tenant_admin, path: '/book-demo' });
const form = () => screen.getByRole('form', { name: 'Request a demo call' });
const fill = (phone, consent = true) => {
  fireEvent.change(screen.getByLabelText('Phone number to call'), { target: { value: phone } });
  if (consent) fireEvent.click(within(form()).getByRole('checkbox'));
};
// The demos and calls sit under tabs, and a demo's details open in its row.
const openTab = async (name) => fireEvent.click(await screen.findByRole('tab', { name: new RegExp(name) }));
const callHistory = async () => {
  await openTab('Your requests');
  return screen.getByRole('tabpanel', { name: /Your requests/ });
};
const openDetails = (row) => fireEvent.click(within(row).getByRole('button', { name: /Details/ }));

describe('phone numbers', () => {
  it('accepts international numbers in common formats and refuses the rest', () => {
    expect(toE164('+91 98765 43210')).toBe('+919876543210');
    expect(toE164('0044 (20) 7946-0018')).toBe('+442079460018');
    expect(toE164('98765 43210')).toBeNull();
    expect(toE164('+0 123')).toBeNull();
  });
});

describe('Book a Demo page', () => {
  it('shows empty lists and the profile the request will use', async () => {
    renderPage();
    expect(await screen.findByText('No demos booked yet.')).toBeInTheDocument();
    expect(within(await callHistory()).getByText('No demo requests yet.')).toBeInTheDocument();
    expect(within(form()).getByText(USERS.tenant_admin.name)).toBeInTheDocument();
    expect(within(form()).getByText(USERS.tenant_admin.email)).toBeInTheDocument();
    expect(within(form()).queryByLabelText(/email/i)).not.toBeInTheDocument(); // never asked again
    expect(within(form()).getByRole('button', { name: /Request a call/ })).toBeDisabled(); // consent first
  });

  describe('Your timezone', () => {
    const renderAs = (tenant) => renderWithAuth(<BookDemo />,
      { user: { ...USERS.tenant_admin, tenant }, path: '/book-demo' });
    const shown = async () => {
      await screen.findByText('No demos booked yet.');
      return within(form()).getByTestId('demo-timezone');
    };
    // The browser reports India under its old name, whatever machine runs the tests.
    const browserIn = (zone) => {
      const original = Intl.DateTimeFormat.prototype.resolvedOptions;
      return jest.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
        .mockImplementation(function resolved() { return { ...original.call(this), timeZone: zone }; });
    };
    afterEach(() => jest.restoreAllMocks());

    it("shows the workspace's zone chosen at sign-up, not the browser's, and still sends the browser's", async () => {
      browserIn('Asia/Calcutta');
      renderAs({ default_timezone: 'Europe/London' });
      expect(await shown()).toHaveTextContent('UK Time (Europe/London)');
      expect(within(form()).queryByText(/Calcutta|Kolkata/)).not.toBeInTheDocument();
      expect(within(form()).getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
      api.createDemoRequest.mockResolvedValue({ data: request() });
      fill('+44 20 7946 0018');
      fireEvent.click(within(form()).getByRole('button', { name: /Request a call/ }));
      await waitFor(() => expect(api.createDemoRequest).toHaveBeenCalledTimes(1));
      expect(api.createDemoRequest.mock.calls[0][0].timezone).toBe('Asia/Calcutta'); // the backend's backup only
    });

    it('shows a zone outside the common list by its ID, and an old name by its current one', async () => {
      renderAs({ default_timezone: 'Asia/Calcutta' });
      expect(await shown()).toHaveTextContent('India Standard Time (Asia/Kolkata)');
      cleanup();
      renderAs({ default_timezone: 'Europe/Paris' });
      expect(await shown()).toHaveTextContent(/^Europe\/Paris$/);
    });

    it("falls back to the browser's zone, by its current name, when the workspace has none", async () => {
      browserIn('Asia/Calcutta');
      renderAs({ default_timezone: '' });
      expect(await shown()).toHaveTextContent('India Standard Time (Asia/Kolkata)');
    });
  });

  it('refuses a number without a country code without calling the backend', async () => {
    renderPage();
    await screen.findByText('No demos booked yet.');
    fill('98765 43210');
    fireEvent.click(within(form()).getByRole('button', { name: /Request a call/ }));
    expect(await within(form()).findByRole('alert')).toHaveTextContent(/country code/);
    expect(api.createDemoRequest).not.toHaveBeenCalled();
  });

  it('sends E.164, consent, the browser timezone and a key, then shows the request as queued (not booked)', async () => {
    renderPage();
    await screen.findByText('No demos booked yet.');
    api.createDemoRequest.mockResolvedValue({ data: request() });
    respond({ requests: [request()] });
    fill('+91 98765 43210');
    fireEvent.click(within(form()).getByRole('button', { name: /Request a call/ }));
    await waitFor(() => expect(api.createDemoRequest).toHaveBeenCalledTimes(1));
    const body = api.createDemoRequest.mock.calls[0][0];
    expect(body).toEqual(expect.objectContaining({ phone_number: '+919876543210', call_consent: true,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      consent_text_version: expect.any(String), idempotency_key: expect.stringMatching(/^demo-[A-Za-z0-9._:-]{6,}$/) }));
    expect(Object.keys(body)).not.toEqual(expect.arrayContaining(['name', 'email', 'tenant_id']));
    const card = await screen.findByRole('region', { name: 'Your demo request' });
    expect(within(card).getByText('Queued')).toBeInTheDocument();
    expect(within(card).getByText(/will call \+919876543210 shortly/)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Nothing is booked until you choose a time on the call.');
    expect(screen.queryByRole('form', { name: 'Request a demo call' })).not.toBeInTheDocument();
  });

  it('sends no business context when none is filled (the optional fields stay optional)', async () => {
    renderPage();
    await screen.findByText('No demos booked yet.');
    expect(within(form()).getByText(/personalise the demo call to your business/)).toBeInTheDocument();
    api.createDemoRequest.mockResolvedValue({ data: request() });
    fill('+91 98765 43210');
    fireEvent.change(screen.getByLabelText('Who do you sell to?'), { target: { value: '   ' } });
    fireEvent.click(within(form()).getByRole('button', { name: /Request a call/ }));
    await waitFor(() => expect(api.createDemoRequest).toHaveBeenCalledTimes(1));
    expect(Object.keys(api.createDemoRequest.mock.calls[0][0])).not.toContain('demo_context');
  });

  it('sends only the business context fields that are filled, trimmed', async () => {
    renderPage();
    await screen.findByText('No demos booked yet.');
    api.createDemoRequest.mockResolvedValue({ data: request() });
    fill('+91 98765 43210');
    fireEvent.change(screen.getByLabelText('What do you sell?'), { target: { value: '  Clinic booking app ' } });
    fireEvent.change(screen.getByLabelText('Your one-line pitch'), { target: { value: 'Fewer no-shows' } });
    expect(screen.getByLabelText('What do you sell?')).toHaveAttribute('maxLength', '120');
    fireEvent.click(within(form()).getByRole('button', { name: /Request a call/ }));
    await waitFor(() => expect(api.createDemoRequest).toHaveBeenCalledTimes(1));
    expect(api.createDemoRequest.mock.calls[0][0].demo_context).toEqual(
      { product_name: 'Clinic booking app', sales_pitch: 'Fewer no-shows' });
  });

  it('shows the backend refusal and never a success', async () => {
    renderPage();
    await screen.findByText('No demos booked yet.');
    api.createDemoRequest.mockRejectedValue({ response: { status: 422, data: { detail: {
      code: 'invalid_phone', message: 'Enter a valid phone number, including the country code.' } } } });
    fill('+91 12345 67890');
    fireEvent.click(within(form()).getByRole('button', { name: /Request a call/ }));
    expect(await within(form()).findByRole('alert')).toHaveTextContent('Enter a valid phone number');
    expect(screen.queryByRole('region', { name: 'Your demo request' })).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('explains a request already in progress and shows it', async () => {
    renderPage();
    await screen.findByText('No demos booked yet.');
    api.createDemoRequest.mockRejectedValue({ response: { status: 409, data: { detail: {
      code: 'request_in_progress', message: "You already have a demo request in progress. We'll call you shortly." } } } });
    respond({ requests: [request({ status: 'calling' })] });
    fill('+919876543210');
    fireEvent.click(within(form()).getByRole('button', { name: /Request a call/ }));
    expect(await screen.findByRole('status')).toHaveTextContent('already have a demo request in progress');
    const card = await screen.findByRole('region', { name: 'Your demo request' });
    expect(within(card).getByText('Calling')).toBeInTheDocument();
  });

  it('retries a request that got no answer with the same idempotency key', async () => {
    renderPage();
    await screen.findByText('No demos booked yet.');
    api.createDemoRequest.mockRejectedValueOnce(new Error('Network Error')).mockResolvedValueOnce({ data: request() });
    fill('+919876543210');
    fireEvent.click(within(form()).getByRole('button', { name: /Request a call/ }));
    expect(await within(form()).findByRole('alert')).toHaveTextContent('could not reach NVIP');
    fireEvent.click(within(form()).getByRole('button', { name: /Request a call/ }));
    await waitFor(() => expect(api.createDemoRequest).toHaveBeenCalledTimes(2));
    const [first, second] = api.createDemoRequest.mock.calls.map(([body]) => body.idempotency_key);
    expect(second).toBe(first);
  });

  it('shows every request and booking status as the backend reports it', async () => {
    respond({
      requests: [
        request({ id: 'r-ended-0000', status: 'ended_no_booking', status_reason: 'call_ended_without_booking',
          receptionist_call: { status: 'ended', outcome: 'answered', attempt_number: 1, attempts: 1 }, call_duration_seconds: 125 }),
        request({ id: 'r-failed-000', status: 'failed', status_reason: 'receptionist_not_published' }),
      ],
      bookings: [
        booking({ id: 'b-done-00000', status: 'completed', cancellable: false, call_duration_seconds: 900,
          demo_call: { status: 'ended', outcome: 'answered', attempt_number: 1, attempts: 1 },
          notifications: [
            { id: 'n1', kind: 'confirmation', channel: 'email', status: 'logged', send_at: NOW, attempts: 1 },
            { id: 'n2', kind: 'call_started', channel: 'email', status: 'delivered', send_at: NOW, attempts: 1 },
            { id: 'n3', kind: 'reminder_1h', channel: 'email', status: 'failed', send_at: NOW, attempts: 5, last_error: 'transport_error' },
          ] }),
        booking({ id: 'b-noshow-000', status: 'no_show', cancellable: false,
          demo_call: { status: 'ended', outcome: 'no_answer', attempt_number: 3, attempts: 3 } }),
        booking({ id: 'b-live-00000', status: 'in_progress', cancellable: false,
          demo_call: { status: 'live', outcome: null, attempt_number: 1, attempts: 1 } }),
      ],
    });
    renderPage();
    // A demo going on now is what the page opens on.
    expect(within(await screen.findByTestId('booking-b-live-00000')).getByText('In progress')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Upcoming/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('next-demo')).toHaveTextContent('Your demo is live now');
    await openTab('Past');
    const done = screen.getByTestId('booking-b-done-00000');
    expect(within(done).getByText('Completed')).toBeInTheDocument();
    expect(within(done).getByText('15 min 0 s')).toBeInTheDocument();
    expect(within(done).queryByText('Delivered')).not.toBeInTheDocument(); // details stay closed until asked for
    openDetails(done);
    expect(within(done).getByText('Logged only (not sent)')).toBeInTheDocument();
    expect(within(done).getByText('Delivered')).toBeInTheDocument();
    expect(within(done).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    const noShow = screen.getByTestId('booking-b-noshow-000');
    expect(within(noShow).getByText('No show')).toBeInTheDocument();
    openDetails(noShow);
    expect(within(noShow).getByText('Attempt 3 of 3')).toBeInTheDocument();
    const requests = await callHistory();
    expect(within(requests).getByText('Ended without booking')).toBeInTheDocument();
    expect(within(requests).getByText('Answered')).toBeInTheDocument();
    expect(within(requests).getByText('2 min 5 s')).toBeInTheDocument();
    expect(within(requests).getByText('Failed')).toBeInTheDocument();
    expect(within(requests).getByText('Our AI receptionist is not set up yet.')).toBeInTheDocument();
  });

  it('opens on the tab that has something to show and moves between tabs with the arrow keys', async () => {
    respond({ requests: [request({ id: 'r-only', status: 'failed' })] });
    renderPage();
    const history = await screen.findByRole('tab', { name: /Your requests/ });
    expect(history).toHaveAttribute('aria-selected', 'true');
    fireEvent.keyDown(history, { key: 'ArrowRight' });
    expect(screen.getByRole('tab', { name: /Upcoming/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('No demos booked yet.')).toBeInTheDocument();
    fireEvent.keyDown(screen.getByRole('tab', { name: /Upcoming/ }), { key: 'ArrowLeft' });
    expect(await screen.findByTestId('request-r-only')).toBeInTheDocument();
  });

  it('follows an open request until the backend says it is booked', async () => {
    jest.useFakeTimers();
    try {
      respond({ requests: [request({ status: 'calling', receptionist_call: { status: 'live', attempt_number: 1, attempts: 1 } })] });
      renderPage();
      const card = await screen.findByRole('region', { name: 'Your demo request' });
      expect(within(card).getByText('Calling')).toBeInTheDocument();
      respond({ requests: [request({ status: 'booked', booking_id: 'b1' })], bookings: [booking()] });
      await act(async () => { jest.advanceTimersByTime(POLL_MS); });
      await waitFor(() => expect(screen.queryByRole('region', { name: 'Your demo request' })).not.toBeInTheDocument());
      expect(screen.getByTestId(`booking-${booking().id}`)).toBeInTheDocument();
      expect(screen.getByTestId('next-demo')).toHaveTextContent('Your next demo');
      fireEvent.click(screen.getByRole('tab', { name: /Your requests/ }));
      expect(within(screen.getByRole('tabpanel', { name: /Your requests/ })).getByText('Booked')).toBeInTheDocument();
      const calls = api.getDemoRequests.mock.calls.length;
      await act(async () => { jest.advanceTimersByTime(POLL_MS * 3); });
      expect(api.getDemoRequests.mock.calls.length).toBe(calls); // settled: no more polling
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows a load error with a retry', async () => {
    api.getDemoRequests.mockRejectedValueOnce({ response: { status: 500, data: { detail: 'Server error' } } });
    renderPage();
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('could not be loaded');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No demos booked yet.')).toBeInTheDocument();
  });

  it('cancels a booked demo only after the warning that it stays used', async () => {
    respond({ bookings: [booking()] });
    api.cancelDemoBooking.mockResolvedValue({ data: booking({ status: 'cancelled', cancellable: false }) });
    renderPage();
    fireEvent.click(await within(await screen.findByTestId(`booking-${booking().id}`)).findByRole('button', { name: 'Cancel' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('cannot be booked again');
    respond({ bookings: [booking({ status: 'cancelled', cancellable: false })] });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel demo' }));
    await waitFor(() => expect(api.cancelDemoBooking).toHaveBeenCalledWith(booking().id));
    expect(await screen.findByText('Your demo was cancelled.')).toBeInTheDocument();
  });

  it('says why a call did not connect and when it will be tried again', async () => {
    const retryAt = '2026-12-02T09:18:00Z';
    respond({ requests: [request({ status: 'queued', status_reason: 'retry_after_platform_error', next_attempt_at: retryAt,
      receptionist_attempts: 1, receptionist_call: { status: 'ended', outcome: 'platform_error', attempt_number: 1, attempts: 1 } })] });
    renderPage();
    const card = await screen.findByRole('region', { name: 'Your demo request' });
    const said = `The call couldn't be connected (phone line problem). We'll try again at ${formatClock(retryAt)}.`;
    expect(within(card).getByText(said)).toBeInTheDocument();
    expect(within(screen.getByRole('tabpanel', { name: /Your requests/ })).getByText(said)).toBeInTheDocument();
    expect(within(card).getByRole('button', { name: 'Cancel request' })).toBeInTheDocument(); // queued again: cancellable
  });

  it('offers cancel while calling, checks the call first and shows a refusal as the backend gives it', async () => {
    const calling = request({ status: 'calling', receptionist_attempts: 1,
      receptionist_call: { status: 'placed', outcome: null, attempt_number: 1, attempts: 1 } });
    respond({ requests: [calling] });
    api.cancelDemoRequest.mockRejectedValue({ response: { status: 409, data: { detail: { code: 'call_in_progress',
      message: "Our receptionist's call is ringing or in progress. You can cancel once it has ended." } } } });
    renderPage();
    const card = await screen.findByRole('region', { name: 'Your demo request' });
    fireEvent.click(within(card).getByRole('button', { name: 'Cancel request' }));
    const dialog = await screen.findByRole('dialog');
    expect(dialog).toHaveTextContent('We will check the call first');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel request' }));
    await waitFor(() => expect(api.cancelDemoRequest).toHaveBeenCalledWith(calling.id));
    expect(await screen.findByText("Our receptionist's call is ringing or in progress. You can cancel once it has ended."))
      .toBeInTheDocument();
  });

  it('reports a calling request whose call had already ended as closed, not cancelled', async () => {
    const calling = request({ status: 'calling', receptionist_call: { status: 'placed', attempt_number: 1, attempts: 1 } });
    respond({ requests: [calling] });
    api.cancelDemoRequest.mockResolvedValue({ data: request({ status: 'ended_no_booking',
      status_reason: 'call_ended_without_booking' }) });
    renderPage();
    fireEvent.click(within(await screen.findByRole('region', { name: 'Your demo request' }))
      .getByRole('button', { name: 'Cancel request' }));
    respond({ requests: [request({ status: 'ended_no_booking', status_reason: 'call_ended_without_booking' })] });
    fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel request' }));
    expect(await screen.findByText(/The call had already ended, so this request is closed/)).toBeInTheDocument();
  });

  it('explains a voided booking by its reason and never tells a historical failed booking it can be booked again', async () => {
    const bookingOf = (id, status, reason) => booking({ id, status, failure_reason: reason, cancellable: false });
    respond({ bookings: [
      bookingOf('b-missed', 'voided', 'dispatch_window_missed'),
      bookingOf('b-retries', 'voided', 'platform_retries_exhausted'),
      bookingOf('b-manual', 'voided', null),
      bookingOf('b-old-fail', 'failed', 'dispatch_window_missed'),
    ] });
    renderPage();
    const row = async (id) => screen.findByTestId(`booking-${id}`);
    const missed = await row('b-missed');
    expect(within(missed).getByText('Not counted')).toBeInTheDocument();
    expect(within(missed).getByText(/couldn't be started on time because of a problem on our side\. This booking was voided: it doesn't count, so you can book this demo again\./)).toBeInTheDocument();
    expect(within(missed).queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
    const retries = await row('b-retries');
    expect(within(retries).getByText('Not counted')).toBeInTheDocument();
    expect(within(retries).getByText(/couldn't connect the demo call after several tries because of a problem on our side\. This booking was voided/)).toBeInTheDocument();
    // Voided by a Super Admin for another reason: the generic wording.
    const manual = await row('b-manual');
    expect(within(manual).getByText('Not counted')).toBeInTheDocument();
    expect(within(manual).getByText("NVIP voided this booking: it doesn't count, so you can book this demo again.")).toBeInTheDocument();
    // Failed before the rule: it still uses the demo up, so it is never told otherwise.
    const old = await row('b-old-fail');
    expect(within(old).getByText('Failed')).toBeInTheDocument();
    expect(within(old).getByText('The demo call could not be started on time.')).toBeInTheDocument();
    expect(within(old).queryByText(/doesn't count|book this demo again/)).not.toBeInTheDocument();
  });

  it('never offers cancel while a call is being placed', async () => {
    respond({ requests: [request({ status: 'queued', status_reason: 'call_unconfirmed',
      receptionist_call: { status: 'uncertain', attempt_number: 1, attempts: 1 } })] });
    renderPage();
    const card = await screen.findByRole('region', { name: 'Your demo request' });
    expect(within(card).getByText(/We are placing the call/)).toBeInTheDocument();
    expect(within(card).queryByRole('button', { name: 'Cancel request' })).not.toBeInTheDocument();
  });

  it('pages through more requests', async () => {
    api.getDemoRequests.mockResolvedValueOnce({ data: [request({ id: 'r-1', status: 'failed' })], headers: { 'x-total-count': '2' } });
    renderPage();
    const button = await screen.findByRole('button', { name: 'Show more requests' });
    api.getDemoRequests.mockResolvedValueOnce({ data: [request({ id: 'r-2', status: 'cancelled' })], headers: { 'x-total-count': '2' } });
    fireEvent.click(button);
    expect(await screen.findByTestId('request-r-2')).toBeInTheDocument();
    expect(api.getDemoRequests).toHaveBeenLastCalledWith({ limit: 20, offset: 1 });
    expect(screen.queryByRole('button', { name: 'Show more requests' })).not.toBeInTheDocument();
  });
});

describe('call transcripts', () => {
  // A call that connected (the platform's answered outcome) and whose transcript exists.
  const ended = { status: 'ended', outcome: 'answered', attempt_number: 1, attempts: 1, duration_seconds: 120,
    started_at: NOW, ended_at: NOW, has_transcript: true };
  const call = (overrides = {}) => ({ ...ended, started_at: NOW, ended_at: NOW, transcript: null, summary: null, ...overrides });

  it('shows the Receptionist call transcript of a request only when asked', async () => {
    respond({ requests: [request({ status: 'booked', receptionist_call: ended, call_duration_seconds: 120 })] });
    api.getDemoRequestTranscript.mockResolvedValue({ data: { calls: [call({
      transcript: 'AI: Hello, this is the NVIP AI receptionist.\nUser: Book the Outbound SDR demo.', summary: 'Booked a demo.' })] } });
    renderPage();
    const row = await screen.findByTestId(`request-${request().id}`);
    expect(api.getDemoRequestTranscript).not.toHaveBeenCalled();
    fireEvent.click(within(row).getByRole('button', { name: 'Show transcript' }));
    expect(await within(row).findByText(/Book the Outbound SDR demo/)).toBeInTheDocument();
    expect(within(row).getByText('Booked a demo.')).toBeInTheDocument();
    expect(api.getDemoRequestTranscript).toHaveBeenCalledWith(request().id);
    fireEvent.click(within(row).getByRole('button', { name: 'Hide transcript' }));
    expect(within(row).queryByText(/Book the Outbound SDR demo/)).not.toBeInTheDocument();
  });

  it('offers no transcript while the call is not over', async () => {
    respond({ requests: [request({ status: 'calling', receptionist_call: { status: 'live', attempt_number: 1, attempts: 1 } })] });
    renderPage();
    const row = await screen.findByTestId(`request-${request().id}`);
    expect(within(row).queryByRole('button', { name: 'Show transcript' })).not.toBeInTheDocument();
  });

  it('shows the demo call transcript of a booking', async () => {
    respond({ bookings: [booking({ status: 'completed', demo_call: ended, call_duration_seconds: 720, cancellable: false })] });
    api.getDemoBookingTranscript.mockResolvedValue({ data: { calls: [call({ transcript: "AI: Hi, I'm the Outbound SDR agent." })] } });
    renderPage();
    const row = await screen.findByTestId(`booking-${booking().id}`);
    expect(api.getDemoBookingTranscript).not.toHaveBeenCalled();
    openDetails(row);
    expect(await within(row).findByText("Hi, I'm the Outbound SDR agent.")).toBeInTheDocument();
    expect(api.getDemoBookingTranscript).toHaveBeenCalledWith(booking().id);
  });

  it('lays the transcript out as turns, keeping lines without a speaker in the turn above', () => {
    expect(transcriptTurns('AI: Hello.\nUser: Hi there.\nstill me\n\nAssistant: Great.')).toEqual([
      { speaker: 'agent', text: 'Hello.' }, { speaker: 'caller', text: 'Hi there.\nstill me' }, { speaker: 'agent', text: 'Great.' },
    ]);
    expect(transcriptTurns('No speaker here')).toEqual([{ speaker: null, text: 'No speaker here' }]);
  });

  describe('demo call recordings', () => {
    const completedWith = (calls) => {
      respond({ bookings: [booking({ status: 'completed', demo_call: ended, call_duration_seconds: 720, cancellable: false })] });
      api.getDemoBookingTranscript.mockResolvedValue({ data: { calls } });
    };
    const recordingOf = async () => {
      renderPage();
      const row = await screen.findByTestId(`booking-${booking().id}`);
      openDetails(row);
      return within(row).findByRole('region', { name: 'Call recording' });
    };
    const notFound = { response: { status: 404, data: { detail: { code: 'recording_not_found',
      message: 'No recording for this demo call.' } } } };

    it('offers Play recording only when the call has one, and fetches the link only on play', async () => {
      completedWith([call({ transcript: 'AI: Hello.', has_recording: true })]);
      api.getDemoBookingRecording.mockResolvedValue({ data: { url: 'https://example.test/rec.mp3', expires_at: NOW } });
      const region = await recordingOf();
      expect(api.getDemoBookingRecording).not.toHaveBeenCalled();
      fireEvent.click(within(region).getByRole('button', { name: /Play recording/ }));
      expect(await within(region).findByTestId('call-recording-audio')).toHaveAttribute('src', 'https://example.test/rec.mp3');
      expect(api.getDemoBookingRecording).toHaveBeenCalledWith(booking().id, 1);
    });

    it('says a call without a recording was not recorded, and never asks for it', async () => {
      completedWith([call({ transcript: 'AI: Hello.', has_recording: false })]);
      const region = await recordingOf();
      expect(region).toHaveTextContent('This call was not recorded.');
      expect(within(region).queryByRole('button', { name: /Play recording/ })).not.toBeInTheDocument();
      expect(api.getDemoBookingRecording).not.toHaveBeenCalled();
    });

    it('treats a 404 recording_not_found as no recording', async () => {
      completedWith([call({ transcript: 'AI: Hello.', has_recording: true })]);
      api.getDemoBookingRecording.mockRejectedValue(notFound);
      const region = await recordingOf();
      fireEvent.click(within(region).getByRole('button', { name: /Play recording/ }));
      expect(await within(region).findByText(/This call was not recorded/)).toBeInTheDocument();
      expect(within(region).queryByTestId('call-recording-audio')).not.toBeInTheDocument();
    });

    it('fetches a fresh link when the old one fails, once, and then offers to try again', async () => {
      completedWith([call({ transcript: 'AI: Hello.', has_recording: true })]);
      api.getDemoBookingRecording
        .mockResolvedValueOnce({ data: { url: 'https://example.test/old.mp3', expires_at: NOW } })
        .mockResolvedValueOnce({ data: { url: 'https://example.test/new.mp3', expires_at: NOW } });
      const region = await recordingOf();
      fireEvent.click(within(region).getByRole('button', { name: /Play recording/ }));
      fireEvent.error(await within(region).findByTestId('call-recording-audio'));   // the link expired
      await waitFor(() => expect(within(region).getByTestId('call-recording-audio'))
        .toHaveAttribute('src', 'https://example.test/new.mp3'));
      expect(api.getDemoBookingRecording).toHaveBeenCalledTimes(2);
      fireEvent.error(within(region).getByTestId('call-recording-audio'));           // fails again: stop asking
      expect(await within(region).findByRole('alert')).toHaveTextContent('The recording could not be played.');
      expect(within(region).getByRole('button', { name: /Try again/ })).toBeInTheDocument();
      expect(api.getDemoBookingRecording).toHaveBeenCalledTimes(2);
    });

    it('shows no recording section for a Receptionist call', async () => {
      respond({ requests: [request({ status: 'booked', receptionist_call: ended })] });
      api.getDemoRequestTranscript.mockResolvedValue({ data: { calls: [call({ transcript: 'AI: Hello.' })] } });
      renderPage();
      const row = await screen.findByTestId(`request-${request().id}`);
      fireEvent.click(within(row).getByRole('button', { name: 'Show transcript' }));
      expect(await within(row).findByText('Hello.')).toBeInTheDocument();
      expect(within(row).queryByRole('region', { name: 'Call recording' })).not.toBeInTheDocument();
    });
  });

  it('says so when no transcript has arrived yet', async () => {
    respond({ requests: [request({ status: 'ended_no_booking', receptionist_call: ended })] });
    api.getDemoRequestTranscript.mockResolvedValue({ data: { calls: [call()] } });
    renderPage();
    const row = await screen.findByTestId(`request-${request().id}`);
    fireEvent.click(within(row).getByRole('button', { name: 'Show transcript' }));
    expect(await within(row).findByText('No transcript for this call yet.')).toBeInTheDocument();
  });

  describe.each([
    ['request', (callView) => ({ requests: [request({ status: 'ended_no_booking', receptionist_call: callView })] }),
      () => `request-${request().id}`],
    ['booking', (callView) => ({ bookings: [booking({ status: 'completed', cancellable: false, demo_call: callView })] }),
      () => `booking-${booking().id}`],
  ])('the transcript option on a %s', (kind, rows, testId) => {
    const shown = async (callView) => {
      cleanup();                                   // each check sees only its own render
      respond(rows(callView));
      api.getDemoBookingTranscript.mockClear();
      renderPage();
      const row = await screen.findByTestId(testId());
      if (kind === 'request') return Boolean(within(row).queryByRole('button', { name: 'Show transcript' }));
      openDetails(row);                            // a demo's recording and transcript load with its details
      return api.getDemoBookingTranscript.mock.calls.length > 0;
    };

    it('1. is offered for a connected, completed call with a transcript', async () => {
      expect(await shown(ended)).toBe(true);
    });

    it('2. is never offered for a call that ended without connecting, even if marked ended', async () => {
      expect(await shown({ ...ended, outcome: null, started_at: null, duration_seconds: null })).toBe(false);
    });

    it('3. is never offered after a platform error', async () => {
      expect(await shown({ ...ended, outcome: 'platform_error', started_at: null, duration_seconds: null, has_transcript: false })).toBe(false);
      expect(await shown({ ...ended, outcome: 'platform_error' })).toBe(false);   // even if a log had text
    });

    it('4. is never offered when the call was not answered', async () => {
      expect(await shown({ ...ended, outcome: 'no_answer', started_at: null, duration_seconds: null, has_transcript: false })).toBe(false);
      expect(await shown({ ...ended, outcome: 'no_answer' })).toBe(false);        // e.g. a voicemail
    });

    it('5. is not offered for a connected call whose transcript is not available', async () => {
      expect(await shown({ ...ended, has_transcript: false })).toBe(false);
    });
  });

  it('labels each call when there were several, and retries a failed load', async () => {
    respond({ requests: [request({ status: 'booked', receptionist_call: { ...ended, attempt_number: 2, attempts: 2 } })] });
    api.getDemoRequestTranscript.mockRejectedValueOnce(new Error('down'));
    renderPage();
    const row = await screen.findByTestId(`request-${request().id}`);
    fireEvent.click(within(row).getByRole('button', { name: 'Show transcript' }));
    expect(await within(row).findByRole('alert')).toHaveTextContent('The transcript could not be loaded.');
    api.getDemoRequestTranscript.mockResolvedValueOnce({ data: { calls: [
      call({ attempt_number: 1, attempts: 2, outcome: 'no_answer', transcript: null }),
      call({ attempt_number: 2, attempts: 2, transcript: 'AI: Second try.' }),
    ] } });
    fireEvent.click(within(row).getByRole('button', { name: 'Try again' }));
    expect(await within(row).findByText('Second try.')).toBeInTheDocument();
    expect(within(row).getByText(/Call 2/)).toBeInTheDocument();
  });
});

describe('all demos used', () => {
  const dialog = () => screen.findByRole('dialog', { name: 'All demos used' });
  // The footer's Close (the dialog's corner X is also named Close).
  const closeDialog = (popup) => fireEvent.click(within(popup).getAllByRole('button', { name: 'Close' })
    .find((button) => button.textContent === 'Close'));

  it('on arrival, turns Request a call off and explains why, with Choose a plan and Close', async () => {
    allowance(false);
    renderPage();
    const popup = await dialog();
    expect(popup).toHaveTextContent(ALL_USED);
    expect(within(popup).getByRole('link', { name: /Choose a plan/ })).toHaveAttribute('href', '/billing');
    closeDialog(popup);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    fill('+919876543210');
    expect(within(form()).getByRole('button', { name: /Request a call/ })).toBeDisabled();
    expect(within(form()).getByRole('link', { name: 'Choose a plan' })).toHaveAttribute('href', '/billing');
  });

  it('keeps the form usable while demos remain, or when the allowance cannot be read', async () => {
    renderPage();
    await screen.findByText('No demos booked yet.');
    fill('+919876543210');
    expect(within(form()).getByRole('button', { name: /Request a call/ })).toBeEnabled();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    cleanup();
    api.getDemoAllowance.mockRejectedValue(new Error('down'));
    renderPage();
    await screen.findByText('No demos booked yet.');
    fill('+919876543210');
    expect(within(form()).getByRole('button', { name: /Request a call/ })).toBeEnabled();
  });

  it('shows the same pop-up when the backend refuses the request with all_demos_used', async () => {
    renderPage();
    await screen.findByText('No demos booked yet.');
    api.createDemoRequest.mockRejectedValue({ response: { status: 409, data: { detail: {
      code: 'all_demos_used', message: ALL_USED } } } });
    fill('+919876543210');
    fireEvent.click(within(form()).getByRole('button', { name: /Request a call/ }));
    const popup = await dialog();
    expect(popup).toHaveTextContent(ALL_USED);
    closeDialog(popup);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(within(form()).getByRole('button', { name: /Request a call/ })).toBeDisabled();
    expect(within(form()).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('opens Billing from Choose a plan', async () => {
    allowance(false);
    renderWithAuth(<BookDemo />, { user: USERS.tenant_admin, path: '/book-demo',
      routes: <Route path="/billing" element={<p>Billing page</p>} /> });
    fireEvent.click(within(await dialog()).getByRole('link', { name: /Choose a plan/ }));
    expect(await screen.findByText('Billing page')).toBeInTheDocument();
  });
});

describe('agents chosen on a Receptionist call', () => {
  const agent = (slug, name) => ({ id: `d-${slug}`, slug, name, demo_minutes: 6, agent_key: `demo_${slug}` });

  it('lists every agent the request booked', async () => {
    respond({ requests: [request({ status: 'booked',
      booked_demo_agents: [agent('sdr_outbound', 'Outbound SDR'), agent('hiring', 'HireSmartz')] })] });
    renderPage();
    const row = within(await callHistory()).getByTestId(`request-${request().id}`);
    expect(within(row).getByText('Agents chosen')).toBeInTheDocument();
    expect(within(row).getByTestId('agents-chosen')).toHaveTextContent('Outbound SDR and HireSmartz');
  });

  it('labels a demo booked from an agent card, with no call result or transcript', async () => {
    respond({ requests: [request({ status: 'booked', source: 'agent_card', status_reason: 'booked_from_agent_card',
      next_attempt_at: null, receptionist_call: null, booked_demo_agents: [agent('hiring', 'HireSmartz')] })] });
    renderPage();
    const row = within(await callHistory()).getByTestId(`request-${request().id}`);
    expect(within(row).getByText('Agent card')).toBeInTheDocument();
    expect(within(row).getByTestId('request-source')).toHaveTextContent('no receptionist call');
    expect(within(row).getByTestId('agents-chosen')).toHaveTextContent('HireSmartz');
    expect(within(row).queryByText('Receptionist call')).not.toBeInTheDocument();
    expect(within(row).queryByText('Duration')).not.toBeInTheDocument();
    expect(within(row).queryByText('booked_from_agent_card')).not.toBeInTheDocument();
    expect(api.getDemoRequestTranscript).not.toHaveBeenCalled();
  });

  it('says none is chosen while the list is empty', async () => {
    respond({ requests: [request({ status: 'ended_no_booking', booked_demo_agents: [] })] });
    renderPage();
    const row = within(await callHistory()).getByTestId(`request-${request().id}`);
    expect(within(row).getByText('Agent chosen')).toBeInTheDocument();
    expect(within(row).getByText('Not chosen yet')).toBeInTheDocument();
  });
});

describe('Book a Demo in the account menu', () => {
  it('is offered to the Tenant Admin only', () => {
    api.getBillingSubscription.mockResolvedValue({ data: { plan: 'free', plan_name: 'Free' } });
    const { unmount } = renderWithAuth(<WorkspaceHeader />, { user: USERS.tenant_admin, path: '/dashboard' });
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(screen.getByRole('link', { name: /Book a Demo/ })).toHaveAttribute('href', '/book-demo');
    unmount();
    renderWithAuth(<WorkspaceHeader />, { user: USERS.super_admin, path: '/dashboard' });
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(screen.queryByRole('link', { name: /Book a Demo/ })).not.toBeInTheDocument();
  });
});

describe('demo results (after a completed demo call)', () => {
  const demo = (agent_key, name) => ({ id: `d-${agent_key}`, slug: name.toLowerCase(), name, demo_minutes: 6, agent_key });
  const completed = (agent_key, name, id = `b-${agent_key}`) => booking({
    id, status: 'completed', demo_agent: demo(agent_key, name), cancellable: false,
    demo_call: { status: 'ended', outcome: 'answered', attempt_number: 1, attempts: 1, has_transcript: false },
  });
  const results = () => screen.findByRole('region', { name: 'Demo results' });
  const resultOf = async (id, name) => {
    const row = await screen.findByTestId(`booking-${id}`);
    openDetails(row);
    return within(row).getByRole('article', { name: `${name} demo result` });
  };

  it('says it was a demo, what a plan gives and how to get it, with Buy a plan going to Billing', async () => {
    respond({ bookings: [completed('demo_sdr_outbound', 'Outbound SDR')] });
    renderPage();
    const banner = await results();
    expect(banner).toHaveTextContent("You've tried Outbound SDR. Ready for the real thing?");
    expect(within(banner).getByRole('link', { name: /Buy a plan/ })).toHaveAttribute('href', '/billing');
    const card = await resultOf('b-demo_sdr_outbound', 'Outbound SDR');
    expect(within(card).getByText('Your Outbound SDR demo is complete')).toBeInTheDocument();
    expect(within(card).getByText(/This was a demo call\. It used sample details, not your real data/)).toBeInTheDocument();
    expect(within(card).getByText(/calls your real leads, qualifies them and books meetings/)).toBeInTheDocument();
    expect(within(card).getByText('Choose a plan on the Billing page.')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: /Buy a plan/ })).toHaveAttribute('href', '/billing');
    expect(within(card).queryByRole('region', { name: 'Example candidate score' })).not.toBeInTheDocument();
  });

  it('shows HireSmartz an example score card, clearly not a score of the call', async () => {
    respond({ bookings: [completed('demo_hiring', 'HireSmartz')] });
    renderPage();
    const card = await resultOf('b-demo_hiring', 'HireSmartz');
    const scores = within(card).getByRole('region', { name: 'Example candidate score' });
    expect(within(scores).getByText('Example')).toBeInTheDocument();
    expect(within(scores).getByText(/This is an example, not a score of your call/)).toBeInTheDocument();
    expect(within(card).getByText(/scores every answer with AI/)).toBeInTheDocument();
    expect(within(card).getByText('Add your job descriptions and candidates.')).toBeInTheDocument();
  });

  it('tells each demo apart by its key, not its name, with a safe text for an unknown one', async () => {
    respond({ bookings: [completed('demo_real_estate', 'Property tour'), completed('something_new', 'New agent')] });
    renderPage();
    expect(await results()).toHaveTextContent("You've tried Property tour and New agent.");
    const estate = await resultOf('b-demo_real_estate', 'Property tour');
    expect(within(estate).getByText(/books site visits on your calendar/)).toBeInTheDocument();
    expect(within(estate).queryByRole('region', { name: 'Example candidate score' })).not.toBeInTheDocument();
    const unknown = await resultOf('b-something_new', 'New agent');
    expect(within(unknown).getByText(/Your own AI agent working on your real business/)).toBeInTheDocument();
  });

  it('shows no result for a demo that has not been completed', async () => {
    const rows = ['booked', 'in_progress', 'no_show', 'failed', 'voided', 'cancelled'].map((status, index) => booking({
      id: `b-${index}`, status, demo_agent: demo('demo_hiring', 'HireSmartz'), cancellable: false }));
    respond({ bookings: rows });
    renderPage();
    expect(await screen.findByRole('region', { name: 'Your demos and calls' })).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Demo results' })).not.toBeInTheDocument();
    for (const tab of ['Upcoming', 'Past']) {
      await openTab(tab);
      screen.getAllByRole('button', { name: /Details/ }).forEach((button) => fireEvent.click(button));
      expect(screen.queryByText(/demo is complete/)).not.toBeInTheDocument();
    }
  });

  it('opens the Billing page from Buy a plan', async () => {
    respond({ bookings: [completed('demo_real_estate', 'Real Estate')] });
    renderWithAuth(<BookDemo />, { user: USERS.tenant_admin, path: '/book-demo',
      routes: <Route path="/billing" element={<p>Billing page</p>} /> });
    fireEvent.click(within(await results()).getByRole('link', { name: /Buy a plan/ }));
    expect(await screen.findByText('Billing page')).toBeInTheDocument();
  });
});

describe('Real Estate project name hint', () => {
  it('tells the customer the project name goes in "What do you sell?"', async () => {
    renderPage();
    await screen.findByText('No demos booked yet.');
    expect(screen.getByLabelText('What do you sell?'))
      .toHaveAccessibleDescription('For the Real Estate demo, enter your project name: the demo call then uses it.');
  });
});
