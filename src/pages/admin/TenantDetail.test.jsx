import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route } from 'react-router-dom';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';
import TenantDetailPage from './TenantDetail';

jest.mock('@/lib/api');
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('@/components/admin/Invitations', () => ({ InvitationsList: () => <div>invites-list</div>, InviteDialog: () => null }));

const api = require('@/lib/api');
const TENANT = {
  tenant_id: 't-1', name: 'Acme', status: 'active', default_timezone: 'Asia/Kolkata', created_at: '2026-11-01T00:00:00Z',
  user_count: 3, active_user_count: 2, admin_count: 1, active_assistant_count: 4, call_count: 120,
  plan: { key: 'pro', name: 'Pro', status: 'active' }, onboarding: { step: 'review', completed: [], finished: true },
};
const SETTINGS = { tenant_id: 't-1', name: 'Acme', status: 'active', dialing_paused: false, limits: {}, seat_override: 0, features: [], tenant_admins: [] };

function renderTenant(path = '/admin/tenants/t-1') {
  return renderWithAuth(<div>elsewhere</div>, {
    user: USERS.super_admin, path,
    routes: [<Route key="d" path="/admin/tenants/:tenantId" element={<TenantDetailPage />} />],
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  api.getAdminTenant.mockResolvedValue(TENANT);
  api.getTenantSettings.mockResolvedValue({ data: SETTINGS });
  api.getTenantReadiness.mockResolvedValue({ data: { items: [] } });
});

test('shows the tenant with its status, its tabs and the danger zone', async () => {
  renderTenant();
  expect(await screen.findByRole('heading', { name: /Acme/ })).toBeInTheDocument();
  expect(api.getAdminTenant).toHaveBeenCalledWith('t-1');
  const status = screen.getByTestId('tenant-header-status');
  expect(status).toHaveTextContent('Active');
  expect(status).toHaveTextContent('Pro');
  expect(status).not.toHaveTextContent('Calling paused');
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent))
    .toEqual(['Overview', 'Setup', 'Limits & features', 'Calling', 'People', 'Usage', 'Activity']);
  expect(screen.getByTestId('tenant-users')).toHaveTextContent('3');
  const danger = screen.getByTestId('danger-zone');
  expect(within(danger).getByRole('button', { name: 'Pause calling' })).toBeInTheDocument();
  expect(within(danger).getByRole('button', { name: 'Suspend' })).toBeInTheDocument();
  expect(within(danger).getByRole('button', { name: 'Offboard…' })).toBeInTheDocument();
});

test('a paused tenant says so and offers Resume calling', async () => {
  api.getTenantSettings.mockResolvedValue({ data: { ...SETTINGS, dialing_paused: true } });
  renderTenant();
  expect(await screen.findByTestId('tenant-header-status')).toHaveTextContent('Calling paused');
  expect(within(screen.getByTestId('danger-zone')).getByRole('button', { name: 'Resume calling' })).toBeInTheDocument();
});

test('suspending asks for a reason, sends it and reloads', async () => {
  api.suspendTenant.mockResolvedValue({ data: { ...TENANT, status: 'suspended' } });
  renderTenant();
  fireEvent.click(within(await screen.findByTestId('danger-zone')).getByRole('button', { name: 'Suspend' }));
  const dialog = screen.getByRole('dialog');
  const confirm = within(dialog).getByRole('button', { name: 'Suspend' });
  expect(confirm).toBeDisabled();
  fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: '  Unpaid invoice ' } });
  fireEvent.click(confirm);
  await waitFor(() => expect(api.suspendTenant).toHaveBeenCalledWith('t-1', 'Unpaid invoice'));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  expect(api.getAdminTenant).toHaveBeenCalledTimes(2);
});

test('a refused change keeps the dialog open', async () => {
  api.suspendTenant.mockRejectedValue({ response: { data: { detail: 'A reason is required' } } });
  renderTenant();
  fireEvent.click(within(await screen.findByTestId('danger-zone')).getByRole('button', { name: 'Suspend' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'x y z' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Suspend' }));
  await waitFor(() => expect(api.suspendTenant).toHaveBeenCalled());
  expect(screen.getByRole('dialog')).toBeInTheDocument();
});

test('pausing calling sends the reason', async () => {
  api.pauseTenantDialing.mockResolvedValue({ data: { global_pause: { paused: false }, paused_tenants: [{ tenant_id: 't-1' }], disabled_agents: [] } });
  renderTenant();
  fireEvent.click(within(await screen.findByTestId('danger-zone')).getByRole('button', { name: 'Pause calling' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Complaint' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Pause calling' }));
  await waitFor(() => expect(api.pauseTenantDialing).toHaveBeenCalledWith('t-1', 'Complaint'));
});

test('an offboarding tenant can have it cancelled with a reason', async () => {
  api.getAdminTenant.mockResolvedValue({ ...TENANT, offboarding_started_at: '2026-11-02T00:00:00Z' });
  api.cancelTenantOffboarding.mockResolvedValue({ data: TENANT });
  renderTenant();
  const danger = await screen.findByTestId('danger-zone');
  expect(within(danger).queryByRole('button', { name: 'Offboard…' })).toBeNull();
  fireEvent.click(within(danger).getByRole('button', { name: 'Cancel offboarding' }));
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText(/Reason/), { target: { value: 'Customer renewed' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Cancel offboarding' }));
  await waitFor(() => expect(api.cancelTenantOffboarding).toHaveBeenCalledWith('t-1', 'Customer renewed'));
});

test('?tab=people opens People with this tenant\'s admins', async () => {
  api.listTenantAdmins.mockResolvedValue({ data: { users: [
    { id: 7, name: 'Owner', email: 'owner@acme.example', status: 'active', last_login_at: null, tenant_id: 't-1' }], total: 1 } });
  renderTenant('/admin/tenants/t-1?tab=people');
  const row = await screen.findByTestId('people-row-7');
  expect(row).toHaveTextContent('owner@acme.example');
  expect(row).toHaveTextContent('Never');
  expect(api.listTenantAdmins).toHaveBeenCalledWith(expect.objectContaining({ tenant_id: 't-1' }));
  expect(screen.getByText('invites-list')).toBeInTheDocument();
});

test('Activity lists this tenant\'s audit entries and links to the full log', async () => {
  api.getAdminAuditLogs.mockResolvedValue({ data: { items: [
    { id: 1, created_at: '2026-12-01T10:00:00Z', actor_role: 'super_admin', actor_user_id: 2, action: 'tenant.suspend', reason: 'Unpaid', outcome: 'success' }] } });
  renderTenant('/admin/tenants/t-1?tab=activity');
  expect(await screen.findByText('tenant.suspend')).toBeInTheDocument();
  expect(api.getAdminAuditLogs).toHaveBeenCalledWith(expect.objectContaining({ tenant_id: 't-1' }));
  expect(screen.getByRole('link', { name: 'Open in the audit log' })).toHaveAttribute('href', '/admin/audit-logs?tenant_id=t-1');
});

test('an unknown tenant says so', async () => {
  api.getAdminTenant.mockResolvedValue(null);
  renderTenant('/admin/tenants/nope');
  expect(await screen.findByTestId('tenant-not-found')).toBeInTheDocument();
});

test('a load error can be retried', async () => {
  api.getAdminTenant.mockRejectedValueOnce({ response: { data: { detail: 'Service unavailable' } } });
  renderTenant();
  const alert = await screen.findByTestId('tenant-detail-error');
  expect(alert).toHaveTextContent('Service unavailable');
  fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('heading', { name: /Acme/ })).toBeInTheDocument();
});

test('Activity names a Super Admin from their list', async () => {
  api.listPlatformUsers.mockResolvedValue({ data: { users: [{ id: 2, name: 'Sam Super' }] } });
  api.getAdminAuditLogs.mockResolvedValue({ data: { items: [
    { id: 1, created_at: '2026-12-01T10:00:00Z', actor_role: 'super_admin', actor_user_id: 2, action: 'tenant.suspend', outcome: 'success' },
    { id: 2, created_at: '2026-12-01T09:00:00Z', actor_role: 'tenant_admin', actor_user_id: 5, action: 'user.invite', outcome: 'success' }] } });
  renderTenant('/admin/tenants/t-1?tab=activity');
  expect(await screen.findByText('Sam Super')).toBeInTheDocument();
  expect(screen.getByText('Tenant admin #5')).toBeInTheDocument();
});

test('when the settings cannot be read, calling is unknown, not Running, and cannot be paused', async () => {
  api.getTenantSettings.mockRejectedValue({ response: { data: { detail: 'Service unavailable' } } });
  api.getTenantCallingBound.mockResolvedValue({ data: { start_time: '09:00', end_time: '18:00' } });
  api.listTenantPhoneNumbers.mockResolvedValue({ data: [] });
  renderTenant('/admin/tenants/t-1?tab=calling');
  expect(await screen.findByTestId('tenant-header-status')).toHaveTextContent('Calling state unknown');
  expect(screen.getByTestId('tenant-calling-state')).toHaveTextContent('Unknown');
  expect(screen.getByTestId('tenant-calling-state')).not.toHaveTextContent('Running');
  expect(within(screen.getByTestId('danger-zone')).getByRole('button', { name: 'Pause calling' })).toBeDisabled();
});
