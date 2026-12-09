import userEvent from '@testing-library/user-event';
import { Route, useLocation } from 'react-router-dom';
import { screen, waitFor, within } from '@testing-library/react';
import AgentsPage from '@/pages/Agents';
import * as api from '@/lib/api';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';

jest.mock('@/lib/api', () => ({
  listAvailableAgents: jest.fn(),
  listAgentInstances: jest.fn(),
  listAvailableAgentTypes: jest.fn(),
  getAgentCatalog: jest.fn(),
  getAgentInstanceVersion: jest.fn(),
  getAgentLanguages: jest.fn(),
  listOwnPhoneNumbers: jest.fn(),
}));

const SDR = { id: 'a-1', key: 'sdr', name: 'NVIP', industry: 'Sales', description: 'Outbound sales calls' };
const HIRING = { id: 'a-2', key: 'hiring', name: 'Hiring', industry: 'HR', description: 'Screens candidates' };
const ON = { features: { agent_instances: true } };

beforeEach(() => {
  jest.clearAllMocks();
  api.listAvailableAgents.mockResolvedValue({ data: [SDR, HIRING] });
  api.listAgentInstances.mockResolvedValue({ data: [
    { id: 'i-1', agent_type: 'sdr_outbound', published_version: 3, draft_version: null, updated_at: '2026-11-17T10:00:00Z' },
  ] });
  api.getAgentInstanceVersion.mockResolvedValue({ data: { payload: { persona: { name: 'Riya' }, languages: { primary: 'hi', supported: ['en'] } } } });
  api.listAvailableAgentTypes.mockResolvedValue({ data: [
    { ...SDR, agent_type: 'sdr_outbound', usable: true, follows: null, has_screen: true },
    { id: 'a-3', key: 'sdr_inbound', name: 'Inbound SDR', agent_type: 'sdr_inbound', usable: true, follows: 'sdr', has_screen: false },
    { ...HIRING, agent_type: 'hiring', usable: true, follows: null, has_screen: true },
  ] });
  api.getAgentCatalog.mockResolvedValue({ data: [
    { ...SDR, agent_type: 'sdr_outbound', usable: true }, { ...HIRING, agent_type: 'hiring', usable: true },
    { id: 'a-9', key: 'real_estate', name: 'Real estate', agent_type: null, usable: false, has_screen: true },
  ] });
  api.getAgentLanguages.mockResolvedValue({ data: [{ code: 'hi', english_name: 'Hindi' }, { code: 'en', english_name: 'English' }] });
  api.listOwnPhoneNumbers.mockResolvedValue({ data: [{ id: 'number-1', phone_number: '+15550000000', inbound_mode: 'fixed' }] });
});

test('agent_instances off: the cards open the agents\' screens as before, nothing new is asked', async () => {
  renderWithAuth(<AgentsPage />, { user: { ...USERS.manager, features: {} } });
  expect(await screen.findByTestId('agent-card-sdr')).toBeInTheDocument();
  expect(screen.getAllByRole('link', { name: 'Open' }).map((a) => a.getAttribute('href'))).toEqual(['/voice_agent', '/hiring_agent']);
  expect(api.listAgentInstances).not.toHaveBeenCalled();
  expect(screen.queryByTestId('agent-card-sdr_inbound')).not.toBeInTheDocument();
});

test('agent_instances on: a state per agent type; Hiring unchanged', async () => {
  renderWithAuth(<AgentsPage />, { user: { ...USERS.manager, ...ON } });
  expect(await screen.findByTestId('agent-state-sdr_outbound')).toHaveTextContent('Active');
  const outbound = screen.getByTestId('agent-card-sdr_outbound');
  expect(outbound).toHaveTextContent('Riya');
  expect(outbound).toHaveTextContent('Hindi, English');
  expect(outbound).toHaveTextContent('v3');
  // Open: the agent's workspace (Overview); Edit configuration: its Configuration tab. New campaign moved into the
  // Outbound SDR workspace.
  expect(within(outbound).getByTestId('agent-open-sdr_outbound')).toHaveAttribute('href', '/agents/outbound-sdr/overview');
  expect(within(outbound).getByRole('link', { name: 'Edit configuration' })).toHaveAttribute('href', '/agents/outbound-sdr/configuration');
  expect(screen.queryByRole('link', { name: 'New campaign' })).not.toBeInTheDocument();

  expect(screen.getByTestId('agent-state-sdr_inbound')).toHaveTextContent('Not set up');
  expect(screen.getByRole('link', { name: 'Set up agent' })).toHaveAttribute('href', '/agents/inbound-sdr/configuration');

  const hiring = screen.getByTestId('agent-card-hiring');
  expect(within(hiring).getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/hiring_agent');
  expect(api.getAgentInstanceVersion).toHaveBeenCalledWith('sdr_outbound', 3);
});

test('Hiring Screening runs on Hiring\'s screens: no card of its own (Inbound SDR keeps its card)', async () => {
  api.listAvailableAgentTypes.mockResolvedValue({ data: [
    { ...SDR, agent_type: 'sdr_outbound', usable: true, follows: null, has_screen: true },
    { id: 'a-3', key: 'sdr_inbound', name: 'Inbound SDR', agent_type: 'sdr_inbound', usable: true, follows: 'sdr', has_screen: false },
    { ...HIRING, agent_type: 'hiring', usable: true, follows: null, has_screen: true },
    { id: 'a-5', key: 'hiring_screening', name: 'Hiring Screening', agent_type: 'hiring_screening', usable: true, follows: 'hiring', has_screen: false },
  ] });
  renderWithAuth(<AgentsPage />, { user: { ...USERS.manager, ...ON } });
  expect(await screen.findByTestId('agent-card-hiring')).toBeInTheDocument();
  expect(screen.getByTestId('agent-card-sdr_inbound')).toBeInTheDocument();
  expect(screen.queryByTestId('agent-card-hiring_screening')).not.toBeInTheDocument();
  expect(screen.queryByText('Hiring Screening')).not.toBeInTheDocument();
});

test('every agent set up and nothing left to add: one "all ready" badge instead of the counters', async () => {
  api.listAgentInstances.mockResolvedValue({ data: [
    { id: 'i-1', agent_type: 'sdr_outbound', published_version: 3, draft_version: null },
    { id: 'i-2', agent_type: 'sdr_inbound', published_version: 1, draft_version: null },
  ] });
  api.getAgentCatalog.mockResolvedValue({ data: [
    { ...SDR, agent_type: 'sdr_outbound', usable: true }, { ...HIRING, agent_type: 'hiring', usable: true },
  ] });
  renderWithAuth(<AgentsPage />, { user: { ...USERS.tenant_admin, ...ON } });
  expect(await screen.findByTestId('agents-all-ready')).toHaveTextContent('All 3 agents ready');
  expect(screen.queryByTestId('agents-summary')).not.toBeInTheDocument();
  expect(screen.getByText(/Every agent in your plan is set up/)).toBeInTheDocument();
});

test('an agent still to set up keeps the Ready / Need setup / Can add counters', async () => {
  renderWithAuth(<AgentsPage />, { user: { ...USERS.tenant_admin, ...ON } });
  expect(await screen.findByTestId('agents-summary')).toHaveTextContent('Need setup');
  expect(screen.queryByTestId('agents-all-ready')).not.toBeInTheDocument();
});

test('a brand-new company (no agent types, everything only in the catalog): four Purchase cards, no Hiring Screening', async () => {
  api.listAvailableAgents.mockResolvedValue({ data: [] });
  api.listAgentInstances.mockResolvedValue({ data: [] });
  api.listAvailableAgentTypes.mockResolvedValue({ data: [] });
  api.getAgentCatalog.mockResolvedValue({ data: [
    { ...HIRING, agent_type: 'hiring', usable: false, follows: null, has_screen: true },
    { id: 'a-5', key: 'hiring_screening', name: 'Hiring Screening', agent_type: 'hiring_screening', usable: false, follows: 'hiring', has_screen: false },
    { id: 'a-3', key: 'sdr_inbound', name: 'Inbound SDR', agent_type: 'sdr_inbound', usable: false, follows: 'sdr', has_screen: false },
    { ...SDR, agent_type: 'sdr_outbound', usable: false, follows: null, has_screen: true },
    { id: 'a-9', key: 'real_estate', name: 'Real Estate', agent_type: 'real_estate', usable: false, follows: null, has_screen: true },
  ] });
  renderWithAuth(<AgentsPage />, { user: { ...USERS.tenant_admin, ...ON } });
  await screen.findByTestId('agent-card-sdr_outbound');
  expect(screen.getAllByTestId(/^agent-card-/).map((c) => c.dataset.testid)).toEqual(
    ['agent-card-sdr_outbound', 'agent-card-sdr_inbound', 'agent-card-hiring', 'agent-card-real_estate']);
  expect(screen.getAllByRole('link', { name: /purchase/i }).map((a) => a.getAttribute('href'))).toEqual(
    ['/billing?agent=outbound', '/billing?agent=inbound_sdr', '/billing?agent=hiring', '/billing?agent=real_estate']);
  expect(screen.queryByText('Hiring Screening')).not.toBeInTheDocument();
});

test('a draft only: Continue setup', async () => {
  api.listAgentInstances.mockResolvedValue({ data: [{ id: 'i-2', agent_type: 'sdr_inbound', published_version: null, draft_version: 1 }] });
  renderWithAuth(<AgentsPage />, { user: { ...USERS.tenant_admin, ...ON } });
  expect(await screen.findByTestId('agent-state-sdr_inbound')).toHaveTextContent('Draft');
  expect(screen.getByRole('link', { name: 'Continue setup' })).toHaveAttribute('href', '/agents/inbound-sdr/configuration');
  expect(screen.getByTestId('agent-state-sdr_outbound')).toHaveTextContent('Not set up');
});

test('an agent-instance API refusal does not mix legacy cards into the new mode', async () => {
  api.listAgentInstances.mockRejectedValue({ response: { status: 403 } });
  renderWithAuth(<AgentsPage />, { user: { ...USERS.manager, ...ON } });
  await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent("Agent setup couldn't be loaded"));
  expect(screen.queryByTestId('agent-state-sdr_outbound')).not.toBeInTheDocument();
  expect(screen.queryByTestId('agent-card-sdr')).not.toBeInTheDocument();
});

test('Not in plan: an unusable Inbound SDR and catalog agents the tenant cannot use', async () => {
  api.listAvailableAgentTypes.mockResolvedValue({ data: [
    { ...SDR, agent_type: 'sdr_outbound', usable: true, has_screen: true },
    { id: 'a-3', key: 'sdr_inbound', name: 'Inbound SDR', agent_type: 'sdr_inbound', usable: false, follows: null, has_screen: false },
  ] });
  renderWithAuth(<AgentsPage />, { user: { ...USERS.tenant_admin, ...ON } });
  // Each agent not bought, Inbound SDR included, gets its own card with a Purchase button.
  const inbound = await screen.findByTestId('agent-card-sdr_inbound');
  expect(inbound).toHaveTextContent('Not in your plan');
  expect(within(inbound).getByRole('link', { name: /purchase/i })).toHaveAttribute('href', '/billing?agent=inbound_sdr');
  const realEstate = screen.getByTestId('agent-card-real_estate');
  expect(realEstate).toHaveTextContent('Not in your plan');
  expect(within(realEstate).getByRole('link', { name: /purchase/i })).toHaveAttribute('href', '/billing?agent=real_estate');
  expect(screen.getByRole('link', { name: /compare plans/i })).toHaveAttribute('href', '/billing');
});

test('nothing bought: every agent card offers Purchase, and nothing claims to be ready', async () => {
  api.listAvailableAgents.mockResolvedValue({ data: [] });
  api.listAgentInstances.mockResolvedValue({ data: [] });
  api.listAvailableAgentTypes.mockResolvedValue({ data: [
    { ...SDR, agent_type: 'sdr_outbound', usable: false, follows: null, has_screen: true },
    { id: 'a-3', key: 'sdr_inbound', name: 'Inbound SDR', agent_type: 'sdr_inbound', usable: false, follows: 'sdr', has_screen: false },
    { ...HIRING, agent_type: 'hiring', usable: false, follows: null, has_screen: true },
  ] });
  api.getAgentCatalog.mockResolvedValue({ data: [
    { ...SDR, agent_type: 'sdr_outbound', usable: false }, { ...HIRING, agent_type: 'hiring', usable: false },
    { id: 'a-9', key: 'real_estate', name: 'Real estate', agent_type: null, usable: false, has_screen: true },
  ] });
  renderWithAuth(<AgentsPage />, { user: { ...USERS.tenant_admin, ...ON } });
  const expected = { sdr_outbound: 'outbound', sdr_inbound: 'inbound_sdr', hiring: 'hiring', real_estate: 'real_estate' };
  for (const [key, billing] of Object.entries(expected)) {
    // eslint-disable-next-line no-await-in-loop
    const card = await screen.findByTestId(`agent-card-${key}`);
    expect(card).toHaveTextContent('Not in your plan');
    expect(within(card).getByRole('link', { name: /purchase/i })).toHaveAttribute('href', `/billing?agent=${billing}`);
  }
  expect(screen.queryByRole('link', { name: 'Open' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /set up agent/i })).not.toBeInTheDocument();
  expect(screen.queryByTestId('agents-all-ready')).not.toBeInTheDocument();
  expect(screen.getByTestId('agents-summary')).toHaveTextContent('Can add4');
  expect(screen.getByText(/No agents in your plan yet/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: /Choose your agents/ })).toBeInTheDocument();
  // Listed in the lineup's order: Outbound SDR first.
  expect(screen.getAllByTestId(/^agent-card-/).map((c) => c.dataset.testid)).toEqual(
    ['agent-card-sdr_outbound', 'agent-card-sdr_inbound', 'agent-card-hiring', 'agent-card-real_estate']);
});

test('legacy view: agents in the plan open, the rest of the catalog offers Purchase', async () => {
  api.listAvailableAgents.mockResolvedValue({ data: [{ ...SDR }] });
  api.getAgentCatalog.mockResolvedValue({ data: [
    { ...SDR, agent_type: 'sdr_outbound', usable: true, has_screen: true },
    { id: 'a-3', key: 'sdr_inbound', name: 'Inbound SDR', agent_type: 'sdr_inbound', usable: false, has_screen: false },
    { id: 'a-4', key: 'hiring', name: 'Hiring', agent_type: 'hiring', usable: false, has_screen: true },
  ] });
  renderWithAuth(<AgentsPage />, { user: { ...USERS.tenant_admin, features: {} } });
  const hiring = await screen.findByTestId('agent-card-hiring');
  expect(within(hiring).getByRole('link', { name: /purchase/i })).toHaveAttribute('href', '/billing?agent=hiring');
  expect(within(screen.getByTestId('agent-card-sdr')).queryByRole('link', { name: /purchase/i })).not.toBeInTheDocument();
  expect(screen.queryByTestId('agent-card-sdr_inbound')).not.toBeInTheDocument();
});

describe('a click anywhere on a card opens the agent', () => {
  function Where() {
    const location = useLocation();
    return <p data-testid="location">{location.pathname}</p>;
  }
  const render = (user) => renderWithAuth(<AgentsPage />, { user, path: '/agents',
    routes: [<Route key="any" path="/agents/*" element={<><AgentsPage /><Where /></>} />,
      <Route key="other" path="*" element={<Where />} />] });

  test('the card body opens the workspace; its own buttons keep their own targets', async () => {
    render({ ...USERS.manager, ...ON });
    const outbound = await screen.findByTestId('agent-card-sdr_outbound');
    await userEvent.click(within(outbound).getByText('Riya', { exact: false }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/agents/outbound-sdr/overview'));
  });

  test('Edit configuration still opens Configuration, not the Overview', async () => {
    render({ ...USERS.manager, ...ON });
    const outbound = await screen.findByTestId('agent-card-sdr_outbound');
    await userEvent.click(within(outbound).getByRole('link', { name: 'Edit configuration' }));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/agents/outbound-sdr/configuration'));
  });

  test('another agent\'s card (Hiring) opens its screen too', async () => {
    render({ ...USERS.manager, ...ON });
    const hiring = await screen.findByTestId('agent-card-hiring');
    await userEvent.click(within(hiring).getByRole('heading'));
    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('/hiring_agent'));
  });
});
