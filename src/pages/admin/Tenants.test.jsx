import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route } from 'react-router-dom';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';
import TenantsPage from './Tenants';

jest.mock('@/lib/api');
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));

const api = require('@/lib/api');
const TENANT = { tenant_id: 't-1', name: 'Acme', status: 'active', default_timezone: 'Asia/Kolkata', created_at: '2026-11-01T00:00:00Z',
  user_count: 3, active_user_count: 3, admin_count: 1 };

beforeEach(() => {
  jest.resetAllMocks();
  api.listAdminTenants.mockResolvedValue({ data: { tenants: [{ ...TENANT, active_assistant_count: 0, call_count: 0 }], total: 1 } });
  api.suspendTenant.mockResolvedValue({ data: { ...TENANT, status: 'suspended' } });
});

test('a row opens the tenant page, and the list keeps to one line per tenant', async () => {
  renderWithAuth(<TenantsPage />, {
    user: USERS.super_admin, path: '/admin/tenants',
    routes: [<Route key="t" path="/admin/tenants" element={<TenantsPage />} />,
      <Route key="d" path="/admin/tenants/:tenantId" element={<div>tenant-detail-page</div>} />],
  });
  const row = await screen.findByTestId('tenant-row-t-1');
  expect(within(row).getByRole('link', { name: 'Acme' })).toHaveAttribute('href', '/admin/tenants/t-1');
  // Suspend, offboard and the settings dialogs live on the tenant page now.
  expect(within(row).queryByRole('button', { name: 'Suspend' })).toBeNull();
  expect(within(row).queryByRole('button', { name: /^Actions for / })).toBeNull();
  expect(screen.queryByRole('button', { name: /Quick create/ })).toBeNull();
  fireEvent.click(row);
  expect(await screen.findByText('tenant-detail-page')).toBeInTheDocument();
});

test('status shows suspended, offboarding and calling paused tenants', async () => {
  api.listAdminTenants.mockResolvedValue({ data: { total: 1, tenants: [{ ...TENANT, status: 'suspended', active_assistant_count: 0, call_count: 0,
    offboarding_started_at: '2026-11-02T00:00:00Z' }] } });
  api.getAdminControls.mockResolvedValue({ data: { global_pause: { paused: false }, paused_tenants: [{ tenant_id: 't-1', name: 'Acme' }], disabled_agents: [] } });
  renderWithAuth(<TenantsPage />, { user: USERS.super_admin, path: '/admin/tenants' });
  const row = await screen.findByTestId('tenant-row-t-1');
  expect(row).toHaveTextContent('Suspended');
  expect(row).toHaveTextContent('Offboarding');
  await waitFor(() => expect(row).toHaveTextContent('Calling paused'));
});

test('the status chips filter the list', async () => {
  renderWithAuth(<TenantsPage />, { user: USERS.super_admin, path: '/admin/tenants' });
  await screen.findByTestId('tenant-row-t-1');
  fireEvent.click(within(screen.getByRole('group', { name: 'Tenant status filter' })).getByRole('button', { name: 'Suspended' }));
  await waitFor(() => expect(api.listAdminTenants).toHaveBeenLastCalledWith(expect.objectContaining({ status: 'suspended', page: 1 })));
});

test('the Tenants | Admins switch links the two views', async () => {
  renderWithAuth(<TenantsPage />, { user: USERS.super_admin, path: '/admin/tenants' });
  const views = screen.getByRole('navigation', { name: 'Tenants view' });
  expect(within(views).getByRole('link', { name: 'Tenants' })).toHaveAttribute('aria-current', 'page');
  expect(within(views).getByRole('link', { name: 'Admins' })).toHaveAttribute('href', '/admin/tenants/admins');
  await screen.findByTestId('tenant-row-t-1');
});

test('the plan comes from billing, and a search with no match says so', async () => {
  api.listAdminTenants.mockResolvedValue({ data: { total: 1, tenants: [{ ...TENANT, active_assistant_count: 0, call_count: 0,
    plan: { key: 'pro', name: 'Pro', status: 'past_due', interval: 'month', cancel_at_period_end: false } }] } });
  renderWithAuth(<TenantsPage />, { user: USERS.super_admin, path: '/admin/tenants' });
  const plan = await screen.findByTestId('tenant-plan-t-1');
  expect(plan).toHaveTextContent('Pro');
  expect(plan).toHaveTextContent('past due');
  expect(screen.queryByText('Not configured')).not.toBeInTheDocument();

  api.listAdminTenants.mockResolvedValue({ data: { tenants: [], total: 0 } });
  fireEvent.change(screen.getByLabelText('Search tenants'), { target: { value: 'nobody' } });
  expect(await screen.findByText('No tenants match this search.')).toBeInTheDocument();
});

describe('readiness and setup', () => {
  test('the Readiness column counts this page only, and an unfinished wizard tenant has Continue setup', async () => {
    const other = { ...TENANT, tenant_id: 't-2', name: 'Beta', onboarding: { step: 'phone', completed: ['details', 'admin'], finished: false } };
    const done = { ...TENANT, tenant_id: 't-3', name: 'Gamma', onboarding: { step: 'review', completed: [], finished: true } };
    api.listAdminTenants.mockResolvedValue({ data: { tenants: [TENANT, other, done], total: 3 } });
    api.getTenantsReadiness.mockResolvedValue({ data: { tenants: {
      't-1': { blocking: 3, recommended: 1 }, 't-2': { blocking: 0, recommended: 2 }, 't-3': { blocking: 0, recommended: 0 } } } });
    renderWithAuth(<TenantsPage />, { user: USERS.super_admin, path: '/admin/tenants' });
    expect(await screen.findByText('3 blocking')).toBeInTheDocument();
    expect(api.getTenantsReadiness).toHaveBeenCalledWith(['t-1', 't-2', 't-3']);
    expect(screen.getByTestId('tenant-readiness-t-2')).toHaveTextContent('2 to do');
    expect(screen.getByTestId('tenant-readiness-t-3')).toHaveTextContent('Ready');
    expect(within(screen.getByTestId('tenant-readiness-t-2')).getByRole('link', { name: 'Continue setup' }))
      .toHaveAttribute('href', '/admin/tenants/t-2/setup');
    expect(within(screen.getByTestId('tenant-readiness-t-1')).queryByText('Continue setup')).toBeNull();
    expect(within(screen.getByTestId('tenant-readiness-t-3')).queryByText('Continue setup')).toBeNull();
    expect(screen.getByRole('link', { name: /New tenant/ })).toHaveAttribute('href', '/admin/tenants/new');
  });

  test('readiness that fails to load shows a dash, not an error page', async () => {
    api.getTenantsReadiness.mockRejectedValue(new Error('down'));
    renderWithAuth(<TenantsPage />, { user: USERS.super_admin, path: '/admin/tenants' });
    await waitFor(() => expect(screen.getByTestId('tenant-readiness-t-1')).toHaveTextContent('—'));
  });
});


test('search asks the server once typing pauses, not on every key', async () => {
  renderWithAuth(<TenantsPage />, { user: USERS.super_admin, path: '/admin/tenants' });
  await screen.findByTestId('tenant-row-t-1');
  api.listAdminTenants.mockClear();
  const box = screen.getByRole('textbox', { name: 'Search tenants' });
  ['a', 'ac', 'acm'].forEach((value) => fireEvent.change(box, { target: { value } }));
  await waitFor(() => expect(api.listAdminTenants).toHaveBeenCalledWith(expect.objectContaining({ q: 'acm', page: 1 })));
  expect(api.listAdminTenants.mock.calls.filter(([params]) => params.q === 'a' || params.q === 'ac')).toHaveLength(0);
});
