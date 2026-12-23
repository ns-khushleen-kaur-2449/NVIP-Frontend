import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import AgentsPage from '@/pages/Agents';
import * as api from '@/lib/api';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';
import { bookingFailure, demoForCard, formatDay } from './CardDemoBooking';

jest.mock('@/lib/api');

const SDR = { id: 'a-1', key: 'sdr', name: 'Outbound SDR', industry: 'Sales', description: 'Outbound sales calls' };
const HIRING = { id: 'a-2', key: 'hiring', name: 'Hiring', industry: 'HR', description: 'Screens candidates' };
const ESTATE = { id: 'a-9', key: 'real_estate', name: 'Real Estate', usable: false, has_screen: true };

const demo = (overrides = {}) => ({
  id: 'd-1', slug: 'demo-sdr', name: 'Outbound SDR', demo_minutes: 6, already_used: false, product_agent_key: 'sdr',
  agent_key: 'demo_sdr', job_roles: [], used_status: null, used_message: null, ...overrides,
});
const HIRING_DEMO = demo({ id: 'd-2', slug: 'demo-hiring', name: 'HireSmartz', product_agent_key: 'hiring',
  agent_key: 'demo_hiring', job_roles: ['Developer', 'Sales Executive'] });
const SLOTS = {
  slug: 'demo-sdr', name: 'Outbound SDR', demo_minutes: 6, timezone: 'Asia/Kolkata', timezone_source: 'browser',
  job_roles: [],
  days: [
    { date: '2026-12-24', slots: [
      { start: '2026-12-24T16:00:00+05:30', end: '2026-12-24T16:06:00+05:30', time_label: '4 PM' },
      { start: '2026-12-24T16:30:00+05:30', end: '2026-12-24T16:36:00+05:30', time_label: '4:30 PM' },
    ] },
    { date: '2026-12-26', slots: [
      { start: '2026-12-26T10:00:00+05:30', end: '2026-12-26T10:06:00+05:30', time_label: '10 AM' },
    ] },
  ],
};
const BOOKED = { id: 'b-1', demo_agent: { name: 'Outbound SDR' }, status: 'booked',
  scheduled_at: '2026-12-24T10:30:00Z', timezone: 'Asia/Kolkata' };
const refusal = (status, detail) => Object.assign(new Error('refused'), { response: { status, data: { detail } } });

beforeEach(() => {
  jest.resetAllMocks();
  api.listAvailableAgents.mockResolvedValue({ data: [SDR, HIRING] });
  api.getAgentCatalog.mockResolvedValue({ data: [{ ...SDR, usable: true }, { ...HIRING, usable: true }, ESTATE] });
  api.getDemoAgents.mockResolvedValue({ data: [demo(), HIRING_DEMO] });
  api.getDemoCardSlots.mockResolvedValue({ data: SLOTS });
  api.bookDemoFromCard.mockResolvedValue({ status: 201, data: BOOKED });
});

const renderPage = (user = USERS.tenant_admin) => renderWithAuth(<AgentsPage />, { user: { ...user, features: {} } });
const openForm = async (key = 'sdr') => {
  fireEvent.click(await screen.findByTestId(`agent-book-demo-${key}`));
  return screen.findByTestId('card-demo-form');
};
const pickTime = async (dialog, label = '4 PM') => fireEvent.click(await within(dialog).findByRole('radio', { name: label }));
const fillAndBook = (dialog, phone = '+91 98765 43210') => {
  fireEvent.change(within(dialog).getByLabelText('Phone number to call'), { target: { value: phone } });
  fireEvent.click(within(dialog).getByTestId('card-demo-consent'));
  fireEvent.click(within(dialog).getByRole('button', { name: /^Book$/ }));
};

describe('helpers', () => {
  it('matches a demo to its card by product_agent_key, sdr and sdr_outbound alike', () => {
    const demos = [demo(), HIRING_DEMO];
    expect(demoForCard(demos, 'sdr_outbound')).toBe(demos[0]);
    expect(demoForCard(demos, 'sdr')).toBe(demos[0]);
    expect(demoForCard(demos, 'hiring')).toBe(demos[1]);
    expect(demoForCard(demos, 'sdr_inbound')).toBeNull(); // no Inbound SDR demo: no button
    expect(demoForCard(null, 'sdr')).toBeNull();
  });

  it('shows a day as a calendar date, whatever the browser zone', () => {
    expect(formatDay('2026-12-24')).toBe('Thu 24 Dec');
  });

  it('maps every refusal code to what the form does', () => {
    const used = bookingFailure(refusal(409, { code: 'already_completed', message: 'Taken.', already_used: true }));
    expect(used).toMatchObject({ kind: 'used', code: 'already_completed', message: 'Taken.' });
    expect(bookingFailure(refusal(409, { code: 'slot_taken', message: 'Gone.' }))).toMatchObject({ kind: 'refetch', message: 'Gone.' });
    expect(bookingFailure(refusal(422, { code: 'slot_not_offered', message: 'No.' }))).toMatchObject({ kind: 'refetch' });
    expect(bookingFailure(refusal(422, { code: 'needs_job_role', message: 'Role.', job_roles: ['QA'] })))
      .toMatchObject({ kind: 'field', field: 'role', jobRoles: ['QA'] });
    expect(bookingFailure(refusal(422, { code: 'invalid_phone', message: 'Bad.' }))).toMatchObject({ kind: 'field', field: 'phone' });
    expect(bookingFailure(refusal(422, { code: 'invalid_timezone', message: 'Zone.' }))).toMatchObject({ kind: 'field', field: 'timezone' });
    expect(bookingFailure(refusal(409, { code: 'not_available', message: 'Not now.', already_used: false })))
      .toMatchObject({ kind: 'form', message: 'Not now.' });
    expect(bookingFailure(refusal(409, { code: 'idempotency_key_reused', message: 'Reopen.' }))).toMatchObject({ kind: 'form', message: 'Reopen.' });
    expect(bookingFailure(refusal(422, [{ loc: ['body', 'phone_number'], msg: 'too short' }])))
      .toMatchObject({ kind: 'validation', fields: { phone: 'too short' } });
    expect(bookingFailure(refusal(403, 'Forbidden'))).toMatchObject({ kind: 'form' });
    expect(bookingFailure(new Error('Network Error'))).toMatchObject({ kind: 'offline' });
  });
});

describe('the Book a demo button', () => {
  it('shows on the cards whose demo is offered, for Tenant Admins, from one list call', async () => {
    renderPage();
    expect(await screen.findByTestId('agent-book-demo-sdr')).toHaveTextContent('Book a demo');
    expect(screen.getByTestId('agent-book-demo-hiring')).toBeInTheDocument();
    expect(screen.queryByTestId('agent-book-demo-real_estate')).not.toBeInTheDocument(); // no Real Estate demo here
    expect(api.getDemoAgents).toHaveBeenCalledTimes(1);
  });

  it('is never shown, nor asked for, to anyone but a Tenant Admin', async () => {
    renderPage(USERS.super_admin);
    await waitFor(() => expect(api.listAvailableAgents).toHaveBeenCalled());
    expect(screen.queryByTestId(/^agent-book-demo-/)).not.toBeInTheDocument();
    expect(api.getDemoAgents).not.toHaveBeenCalled();
  });

  it('shows no button when the list cannot be read (403)', async () => {
    api.getDemoAgents.mockRejectedValue(refusal(403, 'Forbidden'));
    renderPage();
    expect(await screen.findByTestId('agent-card-sdr')).toBeInTheDocument();
    expect(screen.queryByTestId(/^agent-book-demo-/)).not.toBeInTheDocument();
  });

  it('opens the used pop-up, with the backend text, for a demo already taken', async () => {
    const text = "You've already taken the Outbound SDR demo. Each agent's demo can be taken once.";
    api.getDemoAgents.mockResolvedValue({ data: [demo({ already_used: true, used_status: 'already_completed', used_message: text })] });
    renderPage();
    const button = await screen.findByTestId('agent-book-demo-sdr');
    expect(button).toHaveTextContent('Demo taken');
    fireEvent.click(button);
    const dialog = await screen.findByTestId('demo-used-dialog');
    expect(dialog).toHaveTextContent(text);
    expect(api.getDemoCardSlots).not.toHaveBeenCalled();
    expect(screen.getByTestId('agent-card-sdr')).toBeInTheDocument(); // the card did not navigate away
  });
});

describe('the booking form', () => {
  it('asks the free times on every opening, with the browser zone, and shows only those', async () => {
    renderPage();
    const dialog = await openForm();
    expect(api.getDemoCardSlots).toHaveBeenCalledWith('demo-sdr', Intl.DateTimeFormat().resolvedOptions().timeZone);
    expect(await within(dialog).findByRole('radio', { name: 'Thu 24 Dec' })).toHaveAttribute('aria-checked', 'true');
    expect(within(dialog).getByRole('radio', { name: 'Sat 26 Dec' })).toBeInTheDocument();
    expect(within(dialog).getAllByRole('radio').map((r) => r.textContent)).toEqual(['Thu 24 Dec', 'Sat 26 Dec', '4 PM', '4:30 PM']);
    expect(within(dialog).getByTestId('card-demo-timezone')).toHaveTextContent('Times in Asia/Kolkata');
    expect(within(dialog).queryByLabelText('Interview role')).not.toBeInTheDocument();
    expect(within(dialog).getByTestId('card-demo-recording')).not.toBeChecked();

    fireEvent.click(within(dialog).getByRole('radio', { name: 'Sat 26 Dec' }));
    expect(within(dialog).getByRole('radio', { name: '10 AM' })).toBeInTheDocument();
    expect(within(dialog).queryByRole('radio', { name: '4 PM' })).not.toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await openForm();
    expect(api.getDemoCardSlots).toHaveBeenCalledTimes(2); // never cached
  });

  it('books with exactly the agreed fields and a fresh key per opening, then refreshes the cards', async () => {
    renderPage();
    const dialog = await openForm();
    await pickTime(dialog, '4:30 PM');
    fireEvent.click(within(dialog).getByTestId('card-demo-recording'));
    fillAndBook(dialog);
    expect(await screen.findByTestId('card-demo-booked')).toHaveTextContent('Your Outbound SDR demo is booked');
    const [slug, body] = api.bookDemoFromCard.mock.calls[0];
    expect(slug).toBe('demo-sdr');
    expect(Object.keys(body).sort()).toEqual(['call_consent', 'consent_text_version', 'idempotency_key', 'phone_number',
      'recording_consent', 'start', 'timezone']);
    expect(body).toMatchObject({ start: '2026-12-24T16:30:00+05:30', phone_number: '+91 98765 43210', call_consent: true,
      recording_consent: true, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone });
    expect(body.idempotency_key).toMatch(/^[A-Za-z0-9._:-]{8,128}$/);
    expect(api.getDemoAgents).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('link', { name: /View my demos/ })).toHaveAttribute('href', '/book-demo');

    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    const again = await openForm();
    await pickTime(again);
    fillAndBook(again);
    await waitFor(() => expect(api.bookDemoFromCard).toHaveBeenCalledTimes(2));
    expect(api.bookDemoFromCard.mock.calls[1][1].idempotency_key).not.toBe(body.idempotency_key);
  });

  it('treats a 200 replay as booked too', async () => {
    api.bookDemoFromCard.mockResolvedValue({ status: 200, data: BOOKED });
    renderPage();
    const dialog = await openForm();
    await pickTime(dialog);
    fillAndBook(dialog);
    expect(await screen.findByTestId('card-demo-booked')).toBeInTheDocument();
  });

  it('Hiring: the role is required and sent', async () => {
    api.getDemoCardSlots.mockResolvedValue({ data: { ...SLOTS, slug: 'demo-hiring', job_roles: ['Developer', 'Sales Executive'] } });
    renderPage();
    const dialog = await openForm('hiring');
    await pickTime(dialog);
    fillAndBook(dialog);
    expect(await within(dialog).findByText('Choose the role for the interview.')).toBeInTheDocument();
    expect(api.bookDemoFromCard).not.toHaveBeenCalled();
    fireEvent.change(within(dialog).getByLabelText('Interview role'), { target: { value: 'Developer' } });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Book$/ }));
    await waitFor(() => expect(api.bookDemoFromCard).toHaveBeenCalled());
    expect(api.bookDemoFromCard.mock.calls[0][1].job_role).toBe('Developer');
  });

  it('asks for a time, a number and consent before sending anything', async () => {
    renderPage();
    const dialog = await openForm();
    await within(dialog).findByRole('radio', { name: '4 PM' });
    fireEvent.click(within(dialog).getByRole('button', { name: /^Book$/ }));
    expect(within(dialog).getByText('Choose a time.')).toBeInTheDocument();
    expect(within(dialog).getByText(/Enter the number to call/)).toBeInTheDocument();
    expect(within(dialog).getByText('Please agree to receive the demo call.')).toBeInTheDocument();
    expect(api.bookDemoFromCard).not.toHaveBeenCalled();
  });

  it('a used demo (409 already_*): closes the form, shows the pop-up and refreshes the cards', async () => {
    const text = "You've already booked the Outbound SDR demo. Each agent's demo can be taken once.";
    api.bookDemoFromCard.mockRejectedValue(refusal(409, { code: 'already_booked', message: text, already_used: true }));
    renderPage();
    const dialog = await openForm();
    await pickTime(dialog);
    fillAndBook(dialog);
    expect(await screen.findByTestId('demo-used-dialog')).toHaveTextContent(text);
    expect(screen.queryByTestId('card-demo-form')).not.toBeInTheDocument();
    await waitFor(() => expect(api.getDemoAgents).toHaveBeenCalledTimes(2));
  });

  it('a taken time (409 slot_taken): says so and asks the times again', async () => {
    api.bookDemoFromCard.mockRejectedValue(refusal(409, { code: 'slot_taken', message: 'Sorry, that time is no longer free.' }));
    renderPage();
    const dialog = await openForm();
    await pickTime(dialog);
    api.getDemoCardSlots.mockResolvedValue({ data: { ...SLOTS, days: [SLOTS.days[1]] } });
    fillAndBook(dialog);
    expect(await within(dialog).findByText('Sorry, that time is no longer free.')).toBeInTheDocument();
    await waitFor(() => expect(api.getDemoCardSlots).toHaveBeenCalledTimes(2));
    expect(await within(dialog).findByRole('radio', { name: '10 AM' })).toHaveAttribute('aria-checked', 'false');
    expect(within(dialog).queryByRole('radio', { name: '4 PM' })).not.toBeInTheDocument();
  });

  it('needs_job_role: shows the roles the backend sent', async () => {
    api.bookDemoFromCard.mockRejectedValue(refusal(422, { code: 'needs_job_role', message: 'Choose the role for the interview: QA.', job_roles: ['QA'] }));
    renderPage();
    const dialog = await openForm();
    await pickTime(dialog);
    fillAndBook(dialog);
    expect(await within(dialog).findByText('Choose the role for the interview: QA.')).toBeInTheDocument();
    expect(within(within(dialog).getByLabelText('Interview role')).getByRole('option', { name: 'QA' })).toBeInTheDocument();
  });

  it.each([
    ['invalid_phone', 422, 'Enter a valid phone number, including the country code.'],
    ['invalid_timezone', 422, 'That time zone is not valid.'],
    ['not_available', 409, "The demo isn't offered right now."],
    ['idempotency_key_reused', 409, 'This booking was already sent as a different request. Reopen the form and try again.'],
  ])('%s: shows the backend message and keeps the form open', async (code, status, message) => {
    api.bookDemoFromCard.mockRejectedValue(refusal(status, { code, message }));
    renderPage();
    const dialog = await openForm();
    await pickTime(dialog);
    fillAndBook(dialog);
    expect(await within(dialog).findByText(message)).toBeInTheDocument();
    expect(screen.queryByTestId('demo-used-dialog')).not.toBeInTheDocument();
  });

  it('no free times: says so and offers nothing to book', async () => {
    api.getDemoCardSlots.mockResolvedValue({ data: { ...SLOTS, days: [] } });
    renderPage();
    const dialog = await openForm();
    expect(await within(dialog).findByTestId('card-demo-no-times')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: /^Book$/ })).toBeDisabled();
  });
});
