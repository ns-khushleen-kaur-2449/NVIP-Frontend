import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SingleCallPage from './SingleCallPage';
import * as api from '@/lib/api';
import { toast } from 'sonner';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';

jest.mock('@/lib/api', () => ({
  getProspects: jest.fn(), getVoiceCampaigns: jest.fn(), initiateCall: jest.fn(),
  getAgentInstance: jest.fn(), listAvailableAgentTypes: jest.fn(),
}));
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn(), warning: jest.fn() } }));

const SHARED = { features: { agent_instances: true, shared_assistants: true } };
const OWN = { features: { agent_instances: true } };

beforeEach(() => {
  jest.clearAllMocks();
  api.getProspects.mockResolvedValue({ data: { prospects: [{ prospect_id: 'p1', full_name: 'Alex Prospect', phone: '+15551234567' }] } });
  api.getVoiceCampaigns.mockResolvedValue({ data: { campaigns: [{ id: 'c1', name: 'Spring launch' }] } });
  // What /api/v1/assistants really returns: no agent type.
  api.listAvailableAgentTypes.mockResolvedValue({ data: [{ key: 'sdr', agent_type: 'sdr_outbound', usable: true, has_screen: true }] });
  api.getAgentInstance.mockResolvedValue({ data: { published_version: 2 } });
  api.initiateCall.mockResolvedValue({ data: { id: 'call-1' } });
});

const pickProspect = async (user) => {
  await screen.findByRole('option', { name: 'Alex Prospect' });
  await user.selectOptions(screen.getByLabelText('Prospect'), 'p1');
};

test('Outbound SDR places a call without a tenant assistant ID', async () => {
  const user = userEvent.setup();
  renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED } });
  await pickProspect(user);
  const button = await screen.findByRole('button', { name: 'Call with Outbound SDR' });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await waitFor(() => expect(api.initiateCall).toHaveBeenCalledWith({
    phone_number: '+15551234567', user_name: 'Alex Prospect', prospect_id: 'p1',
  }));
});

test('Outbound SDR not published: the call waits for setup', async () => {
  api.getAgentInstance.mockResolvedValue({ data: { published_version: null } });
  renderWithAuth(<SingleCallPage />, { user: { ...USERS.tenant_admin, ...SHARED } });
  expect(await screen.findByRole('link', { name: 'Set up Outbound SDR' })).toHaveAttribute('href', '/agents/sdr_outbound');
  expect(screen.getByRole('button', { name: 'Call with Outbound SDR' })).toBeDisabled();
});

test('the retired flag does not enable a tenant assistant selection', async () => {
  const user = userEvent.setup();
  renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...OWN } });
  await pickProspect(user);
  const button = await screen.findByRole('button', { name: 'Call with Outbound SDR' });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await waitFor(() => expect(api.initiateCall).toHaveBeenCalledWith({
    phone_number: '+15551234567', user_name: 'Alex Prospect', prospect_id: 'p1',
  }));
});

test('a chosen campaign is sent, and calling waits until one is chosen', async () => {
  const user = userEvent.setup();
  renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED } });
  await pickProspect(user);
  const button = await screen.findByRole('button', { name: 'Call with Outbound SDR' });
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(screen.getByLabelText("Use an existing campaign's pitch"));
  expect(button).toBeDisabled();
  expect(screen.queryByText(/cannot be sent yet/i)).not.toBeInTheDocument();
  await user.selectOptions(screen.getByLabelText('Campaign'), 'c1');
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await waitFor(() => expect(api.initiateCall).toHaveBeenCalledWith(expect.objectContaining({
    campaign_id: 'c1', purpose: undefined })));
});

test('a short purpose is sent (shared Outbound SDR only)', async () => {
  const user = userEvent.setup();
  renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED } });
  await pickProspect(user);
  const button = await screen.findByRole('button', { name: 'Call with Outbound SDR' });
  await user.click(screen.getByLabelText('Use a short purpose'));
  expect(button).toBeDisabled();
  await user.type(screen.getByLabelText('Short purpose'), "  I'm calling about your linen order.  ");
  await waitFor(() => expect(button).toBeEnabled());
  await user.click(button);
  await waitFor(() => expect(api.initiateCall).toHaveBeenCalledWith(expect.objectContaining({
    campaign_id: undefined, purpose: "I'm calling about your linen order." })));
});

test('there is no assistant selector, regardless of the retired flag', async () => {
  renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...OWN } });
  expect(await screen.findByLabelText('Use a short purpose')).toBeInTheDocument();
  expect(screen.queryByLabelText(/^Assistant/)).not.toBeInTheDocument();
});

describe('who the call is for: a lead, or a ticked call without one', () => {
  const callButton = () => screen.findByRole('button', { name: 'Call with Outbound SDR' });

  test('a selected lead locks the phone; editing the name keeps the lead and is only this call\'s greeting', async () => {
    const user = userEvent.setup();
    renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED } });
    await pickProspect(user);
    expect(screen.getByLabelText('Phone number')).toBeDisabled();
    expect(screen.queryByText(/No lead linked/)).not.toBeInTheDocument();
    const nameField = screen.getByLabelText('Name');
    await user.clear(nameField);
    await user.type(nameField, 'Alex');
    const button = await callButton();
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await waitFor(() => expect(api.initiateCall).toHaveBeenCalledWith(expect.objectContaining({
      user_name: 'Alex', prospect_id: 'p1', leadless: undefined })));
  });

  test('Unlink lead unlocks the phone and asks for the tick', async () => {
    const user = userEvent.setup();
    renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED } });
    await pickProspect(user);
    await user.click(screen.getByRole('button', { name: 'Unlink lead' }));
    expect(screen.getByLabelText('Phone number')).toBeEnabled();
    expect(screen.getByText("No lead linked: this call won't use or update any lead's history.")).toBeInTheDocument();
    expect(screen.getByLabelText('Call without a lead')).not.toBeChecked();
    expect(await callButton()).toBeDisabled();
  });

  test('a typed number without the tick cannot be submitted; with it the call is leadless', async () => {
    const user = userEvent.setup();
    renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED } });
    await user.type(screen.getByLabelText('Name'), 'Walk-in');
    await user.type(screen.getByLabelText('Phone number'), '+15550001111');
    const button = await callButton();
    expect(button).toBeDisabled();
    await user.click(button);
    expect(api.initiateCall).not.toHaveBeenCalled();
    await user.click(screen.getByLabelText('Call without a lead'));
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await waitFor(() => expect(api.initiateCall).toHaveBeenCalledWith(expect.objectContaining({
      phone_number: '+15550001111', prospect_id: undefined, leadless: true })));
  });

  test('the backend\'s 422 message is shown', async () => {
    const user = userEvent.setup();
    api.initiateCall.mockRejectedValue({ response: { status: 422, data: { detail: 'Choose a lead, or tick "Call without a lead".' } } });
    renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED } });
    await pickProspect(user);
    const button = await callButton();
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    expect(await screen.findByRole('alert')).toHaveTextContent('Choose a lead, or tick "Call without a lead".');
  });

  test('Call again keeps the original choice: its lead, or the leadless tick', async () => {
    const user = userEvent.setup();
    const { unmount } = renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED },
      path: '/single-call?phone=%2B15551234567&name=Alex&prospect_id=p1' });
    expect(await screen.findByLabelText('Phone number')).toBeDisabled();
    let button = await callButton();
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await waitFor(() => expect(api.initiateCall).toHaveBeenLastCalledWith(expect.objectContaining({ prospect_id: 'p1' })));
    unmount();
    renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED },
      path: '/single-call?phone=%2B15550001111&name=Walk-in&leadless=1' });
    expect(await screen.findByLabelText('Call without a lead')).toBeChecked();
    button = await callButton();
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await waitFor(() => expect(api.initiateCall).toHaveBeenLastCalledWith(expect.objectContaining({
      prospect_id: undefined, leadless: true })));
  });
});

test('Call again on an old call (only phone and name in the link) shows "No lead linked" and needs the tick', async () => {
  const user = userEvent.setup();
  renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED },
    path: '/single-call?phone=%2B15550002222&name=Old+Caller' });
  expect(await screen.findByText("No lead linked: this call won't use or update any lead's history.")).toBeInTheDocument();
  expect(screen.getByLabelText('Phone number')).toBeEnabled();
  expect(screen.getByLabelText('Call without a lead')).not.toBeChecked();
  const button = await screen.findByRole('button', { name: 'Call with Outbound SDR' });
  expect(button).toBeDisabled();
  await user.click(button);
  expect(api.initiateCall).not.toHaveBeenCalled();
});


describe('a callback the lead asked for is still scheduled', () => {
  test('the call is placed and a warning names the callback time', async () => {
    api.initiateCall.mockResolvedValue({ data: { call_id: 'call-1', warnings: ['x'],
      pending_callback: { scheduled_call_id: 7, scheduled_at: '2026-12-23T12:35:00+00:00' } } });
    const user = userEvent.setup();
    renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED } });
    await pickProspect(user);
    const button = await screen.findByRole('button', { name: 'Call with Outbound SDR' });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('callback the lead asked for'));
    expect(toast.error).not.toHaveBeenCalled();
  });

  test('no warning when there is no pending callback', async () => {
    const user = userEvent.setup();
    renderWithAuth(<SingleCallPage />, { user: { ...USERS.manager, ...SHARED } });
    await pickProspect(user);
    const button = await screen.findByRole('button', { name: 'Call with Outbound SDR' });
    await waitFor(() => expect(button).toBeEnabled());
    await user.click(button);
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(toast.warning).not.toHaveBeenCalled();
  });
});
