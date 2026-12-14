import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';
import AuditLogsPage from './AuditLogs';

jest.mock('@/lib/api');
const api = require('@/lib/api');

const ROW = { id: 'event-1', created_at: '2026-11-03T09:00:00Z', actor_user_id: 9, actor_role: 'super_admin',
  action: 'tenant.suspend', resource_type: 'tenant', resource_id: 'tenant-1', tenant_id: 'tenant-1', tenant_name: 'Acme',
  outcome: 'success', ip_address: '127.0.0.1', reason: 'Requested by billing', before: { status: 'active' }, after: { status: 'suspended' } };

beforeEach(() => {
  jest.resetAllMocks();
  api.getAdminAuditLogs.mockResolvedValue({ data: { items: [ROW], total: 1, page: 1, page_size: 25 } });
});

test('lists paginated audit rows and reveals sanitized event details', async () => {
  renderWithAuth(<AuditLogsPage />, { user: USERS.super_admin, path: '/admin/audit-logs' });
  expect(await screen.findByText('tenant.suspend')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: 'View' }));
  const panel = await screen.findByTestId('audit-event-panel');
  expect(within(panel).getByText('Requested by billing')).toBeInTheDocument();
  // The changed field, before and after, in plain words; the raw JSON stays one click away.
  const changes = within(panel).getByTestId('audit-changes');
  expect(changes).toHaveTextContent('status');
  expect(changes).toHaveTextContent('active');
  expect(changes).toHaveTextContent('suspended');
  expect(within(panel).getByText(/"status": "active"/)).toBeInTheDocument();
});

test('names the person and tenant, and filters by picking them', async () => {
  api.listPlatformUsers.mockResolvedValue({ data: { users: [{ id: 9, name: 'Sam Super' }] } });
  api.listTenants.mockResolvedValue({ data: { tenants: [{ tenant_id: 'tenant-1', name: 'Acme' }] } });
  renderWithAuth(<AuditLogsPage />, { user: USERS.super_admin, path: '/admin/audit-logs' });
  const row = await screen.findByTestId('audit-row-event-1');
  await waitFor(() => expect(row).toHaveTextContent('Sam Super'));
  expect(within(row).getByRole('link', { name: 'Acme' })).toHaveAttribute('href', '/admin/tenants/tenant-1');
  fireEvent.change(screen.getByLabelText('Person'), { target: { value: '9' } });
  fireEvent.change(screen.getByLabelText('Tenant'), { target: { value: 'tenant-1' } });
  fireEvent.change(screen.getByLabelText('When'), { target: { value: '7d' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
  await waitFor(() => expect(api.getAdminAuditLogs).toHaveBeenLastCalledWith(expect.objectContaining({
    actor_user_id: '9', tenant_id: 'tenant-1', date_from: expect.any(String) })));
});

test('opened from a tenant page, it is already filtered to that tenant', async () => {
  renderWithAuth(<AuditLogsPage />, { user: USERS.super_admin, path: '/admin/audit-logs?tenant_id=tenant-1' });
  await screen.findByText('tenant.suspend');
  expect(api.getAdminAuditLogs).toHaveBeenCalledWith(expect.objectContaining({ tenant_id: 'tenant-1' }));
});

test('applies filters through the paginated endpoint', async () => {
  renderWithAuth(<AuditLogsPage />, { user: USERS.super_admin, path: '/admin/audit-logs' });
  await screen.findByText('tenant.suspend');
  fireEvent.change(screen.getByLabelText('Action'), { target: { value: 'tenant.suspend' } });
  fireEvent.change(screen.getByLabelText('Outcome'), { target: { value: 'success' } });
  fireEvent.click(screen.getByRole('button', { name: 'Apply filters' }));
  await waitFor(() => expect(api.getAdminAuditLogs).toHaveBeenLastCalledWith(expect.objectContaining({ action: 'tenant.suspend', outcome: 'success' })));
});

test('shows an error state when the audit query fails', async () => {
  api.getAdminAuditLogs.mockRejectedValueOnce({ response: { data: { detail: 'Audit store unavailable' } } });
  renderWithAuth(<AuditLogsPage />, { user: USERS.super_admin, path: '/admin/audit-logs' });
  expect(await screen.findByRole('alert')).toHaveTextContent('Audit store unavailable');
});
