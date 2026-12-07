import { act, fireEvent, screen, within } from '@testing-library/react';
import { BILLING_CHANGED } from '@/components/billing/billingUi';
import { WorkspaceHeader } from './WorkspaceHeader';
import * as api from '@/lib/api';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';

jest.mock('@/lib/api');

const subscription = (plan, plan_name) => ({ data: { plan, plan_name } });
const openAccountMenu = () => fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));

beforeEach(() => {
  jest.resetAllMocks();
  api.getBillingSubscription.mockResolvedValue(subscription('free', 'Free'));
});

it('has no header tabs or sidebar: the brand mark leads to the Agents page', () => {
  renderWithAuth(<WorkspaceHeader />, { user: { ...USERS.tenant_admin, features: { agent_instances: true } }, path: '/agents' });
  expect(screen.queryByRole('navigation', { name: 'Workspace' })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Dashboard' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: /your agents/i })).toHaveAttribute('href', '/agents');
  expect(screen.queryByRole('button', { name: /sidebar/i })).not.toBeInTheDocument();
});

it('offers My agents in the account menu', () => {
  renderWithAuth(<WorkspaceHeader />, { user: USERS.tenant_admin, path: '/settings' });
  openAccountMenu();
  expect(screen.getByRole('link', { name: 'My agents' })).toHaveAttribute('href', '/agents');
});

it('keeps Settings and the plan in the account menu, closed until opened, and Book a Demo outside it', async () => {
  renderWithAuth(<WorkspaceHeader />, { user: USERS.tenant_admin, path: '/dashboard' });
  expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
  // Book a Demo is its own button under the account chip, visible without opening the menu.
  expect(within(screen.getByTestId('book-demo-row')).getByRole('link', { name: /Book a Demo/ })).toHaveAttribute('href', '/book-demo');
  openAccountMenu();
  expect(screen.getByRole('button', { name: 'Account menu' })).toHaveAttribute('aria-expanded', 'true');
  expect(screen.getByRole('link', { name: /Upgrade Plan/ })).toHaveAttribute('href', '/billing');
  expect(screen.getAllByRole('link', { name: /Book a Demo/ })).toHaveLength(1);
  expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
  expect(screen.getByRole('button', { name: /Logout/ })).toBeInTheDocument();
  await screen.findByTestId('current-plan');
});

it('closes the account menu on Escape', () => {
  renderWithAuth(<WorkspaceHeader />, { user: USERS.manager, path: '/dashboard' });
  openAccountMenu();
  fireEvent.keyDown(document, { key: 'Escape' });
  expect(screen.queryByRole('link', { name: 'Settings' })).not.toBeInTheDocument();
});

it('says which plan the organisation is on, above the upgrade link', async () => {
  renderWithAuth(<WorkspaceHeader />, { user: USERS.tenant_admin, path: '/dashboard' });
  openAccountMenu();
  const label = await screen.findByTestId('current-plan');
  expect(label).toHaveTextContent('You are on the Free plan');
  expect(label.nextElementSibling).toBe(screen.getByRole('link', { name: /Upgrade Plan/ }));
});

it('offers Manage Plan instead of Upgrade Plan once an agent is bought', async () => {
  api.getBillingSubscription.mockResolvedValue(subscription('paid', 'HireSmartz Growth'));
  renderWithAuth(<WorkspaceHeader />, { user: USERS.tenant_admin, path: '/dashboard' });
  openAccountMenu();
  expect(await screen.findByTestId('current-plan')).toHaveTextContent('Your plans: HireSmartz Growth');
  expect(screen.getByRole('link', { name: /Manage Plan/ })).toHaveAttribute('href', '/billing');
  expect(screen.queryByRole('link', { name: /Upgrade Plan/ })).not.toBeInTheDocument();
});

it('still shows Upgrade Plan when the plan cannot be loaded', async () => {
  api.getBillingSubscription.mockRejectedValue(new Error('offline'));
  renderWithAuth(<WorkspaceHeader />, { user: USERS.tenant_admin, path: '/dashboard' });
  openAccountMenu();
  expect(screen.getByRole('link', { name: /Upgrade Plan/ })).toBeInTheDocument();
  expect(screen.queryByTestId('current-plan')).not.toBeInTheDocument();
});

it('updates the plan as soon as the Billing page reports a new one', async () => {
  renderWithAuth(<WorkspaceHeader />, { user: USERS.tenant_admin, path: '/billing' });
  openAccountMenu();
  expect(await screen.findByTestId('current-plan')).toHaveTextContent('Free');
  act(() => { window.dispatchEvent(new CustomEvent(BILLING_CHANGED, { detail: { key: 'paid', name: 'Outbound Lead Generation Starter' } })); });
  expect(screen.getByTestId('current-plan')).toHaveTextContent('Your plans: Outbound Lead Generation Starter');
});

it('shared-only mode shows no Dashboard; Agents is in the account menu; what an agent uses lives in its workspace', () => {
  renderWithAuth(<WorkspaceHeader />, { user: { ...USERS.manager, features: { agent_instances: true } }, path: '/dashboard' });
  openAccountMenu();
  const names = screen.getAllByRole('link').map((link) => link.textContent.trim()).filter(Boolean);
  expect(names).toEqual(expect.arrayContaining(['My agents', 'Settings']));
  expect(names).not.toContain('Dashboard');
  ['Campaigns', 'Prospects', 'Product catalog', 'Call logs', 'Single call', 'Inbox', 'Meetings', 'Operations']
    .forEach((moved) => expect(names).not.toContain(moved));
  expect(names).not.toContain('Assistant builder');
  expect(names).not.toContain('Knowledge Base');
  expect(screen.queryByRole('button', { name: 'Voice Agent' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Pipeline' })).not.toBeInTheDocument();
});

it('the retired shared_assistants flag does not restore the Assistant builder', () => {
  renderWithAuth(<WorkspaceHeader />, { user: { ...USERS.tenant_admin, features: { agent_instances: true, shared_assistants: false } }, path: '/dashboard' });
  const names = screen.getAllByRole('link').map((link) => link.textContent.trim()).filter(Boolean);
  expect(names).not.toContain('Knowledge Base');
  expect(names).not.toContain('Assistant builder');
});

it('marks Upgrade Plan active on the billing page', async () => {
  renderWithAuth(<WorkspaceHeader />, { user: USERS.tenant_admin, path: '/billing' });
  openAccountMenu();
  expect(screen.getByRole('link', { name: /Upgrade Plan/ })).toHaveAttribute('aria-current', 'page');
  await screen.findByTestId('current-plan');
});

it('hides the Book a Demo button on the Book a Demo page itself', () => {
  renderWithAuth(<WorkspaceHeader />, { user: USERS.tenant_admin, path: '/book-demo' });
  expect(screen.queryByTestId('book-demo-row')).not.toBeInTheDocument();
});

it.each(['super_admin', 'manager', 'rep'])('does not show Upgrade Plan, the plan or Book a Demo to a %s', (role) => {
  renderWithAuth(<WorkspaceHeader />, { user: USERS[role], path: '/dashboard' });
  openAccountMenu();
  expect(screen.queryByRole('link', { name: /Upgrade Plan/ })).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /Book a Demo/ })).not.toBeInTheDocument();
  expect(screen.queryByTestId('current-plan')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Logout/ })).toBeInTheDocument();
  expect(api.getBillingSubscription).not.toHaveBeenCalled();
});

it('switches light/dark from an icon beside the notifications, not from the account menu', () => {
  renderWithAuth(<WorkspaceHeader />, { user: USERS.tenant_admin, path: '/agents' });
  const toggle = screen.getByTestId('theme-toggle');
  expect(toggle).toHaveAccessibleName(/Switch to (light|dark) mode/);
  openAccountMenu();
  expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  expect(screen.queryByText('Dark mode')).not.toBeInTheDocument();
});
