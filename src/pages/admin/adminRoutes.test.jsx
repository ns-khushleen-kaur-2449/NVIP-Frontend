import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route } from 'react-router-dom';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';
import { SuperAdminBoundary, SuperAdminGoesTo } from '@/components/auth/SuperAdminRoute';
import { adminRoutes } from './adminRoutes';

jest.mock('@/lib/api');
jest.mock('@/components/admin/ToolsManager', () => () => <div>tools-manager</div>);
jest.mock('@/components/shared/ThemeToggle', () => () => null);
jest.mock('@/pages/admin/Tenants', () => () => <div>tenants-page</div>);
jest.mock('@/pages/admin/TenantAdmins', () => () => <div>tenant-admins-page</div>);
jest.mock('@/pages/admin/SuperAdmins', () => () => <div>super-admins-page</div>);

const api = require('@/lib/api');

function renderAdmin(path, user, auth = {}) {
  return renderWithAuth(<div>elsewhere</div>, {
    path, user, auth,
    routes: [
      adminRoutes(),
      <Route key="403" path="/403" element={<div>forbidden-page</div>} />,
      <Route key="login" path="/login" element={<div>login-page</div>} />,
    ],
  });
}

beforeEach(() => {
  jest.resetAllMocks();
  api.getAdminOverview.mockResolvedValue({ data: { tenants: { total: 7, active: 5, suspended: 2 } } });
});

describe('SuperAdminRoute', () => {
  test('/admin opens the overview for a Super Admin', async () => {
    renderAdmin('/admin', USERS.super_admin);
    await waitFor(() => expect(screen.getByTestId('overview-total')).toHaveTextContent('7'));
    expect(screen.getByTestId('admin-layout')).toBeInTheDocument();
  });

  test.each(['tenant_admin'])('a %s is sent to 403 and never calls the admin API', (role) => {
    renderAdmin('/admin/overview', USERS[role]);
    expect(screen.getByText('forbidden-page')).toBeInTheDocument();
    expect(screen.queryByTestId('admin-layout')).not.toBeInTheDocument();
    expect(api.getAdminOverview).not.toHaveBeenCalled();
  });

  test.each(['tenant_admin'])('a %s never reaches the tenant list', (role) => {
    renderAdmin('/admin/tenants', USERS[role]);
    expect(screen.getByText('forbidden-page')).toBeInTheDocument();
    expect(screen.queryByTestId('tenants-page')).not.toBeInTheDocument();
    expect(api.listAdminTenants).not.toHaveBeenCalled();
  });

  test('a signed-out visitor is sent to the login page', () => {
    renderAdmin('/admin/tools', null);
    expect(screen.getByText('login-page')).toBeInTheDocument();
  });

  test('waits while the session loads', () => {
    renderAdmin('/admin/overview', null, { loading: true, token: 'token' });
    expect(screen.getByText('Loading...')).toBeInTheDocument();
  });

  test('an unknown admin path goes to the overview', async () => {
    renderAdmin('/admin/nothing-here', USERS.super_admin);
    expect(await screen.findByTestId('overview-total')).toBeInTheDocument();
  });
});

describe('SuperAdminBoundary', () => {
  const inside = (path, user) => renderWithAuth(<SuperAdminBoundary><div>tenant-page</div></SuperAdminBoundary>, {
    path, user, routes: [<Route key="o" path="/admin/overview" element={<div>overview-page</div>} />],
  });

  test.each(['/dashboard', '/leads', '/voice_agent', '/voice-campaigns', '/reports', '/settings', '/catalog', '/meetings', '/inbox'])(
    'a Super Admin is sent from %s to the overview', (path) => {
      renderWithAuth(<SuperAdminBoundary><div>tenant-page</div></SuperAdminBoundary>, { path, user: USERS.super_admin,
        routes: [<Route key="o" path="/admin/overview" element={<div>overview-page</div>} />] });
      expect(screen.getByText('overview-page')).toBeInTheDocument();
      expect(screen.queryByText('tenant-page')).not.toBeInTheDocument();
    });

  test('a tenant user stays on their page', () => {
    inside('/dashboard', USERS.tenant_admin);
    expect(screen.getByText('tenant-page')).toBeInTheDocument();
  });
});

describe('AdminLayout', () => {
  test('the sidebar lists the pages in four groups, and Tools shows the tools manager', () => {
    renderAdmin('/admin/tools', USERS.super_admin);
    const nav = screen.getByRole('navigation', { name: 'Platform admin' });
    const groups = within(nav).getAllByRole('group');
    expect(groups.map((group) => group.getAttribute('aria-label'))).toEqual(['Monitor', 'Customers', 'Product', 'Safety']);
    expect(groups.map((group) => within(group).getAllByRole('link').map((link) => link.textContent))).toEqual([
      ['Overview', 'Operations', 'Usage'],
      ['Tenants'],
      ['Agent catalog', 'Tools'],
      ['Controls', 'Super Admins', 'Audit log'],
    ]);
    expect(screen.getByText('tools-manager')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /back to app/i })).not.toBeInTheDocument();
    expect(screen.queryByTestId('global-pause-banner')).not.toBeInTheDocument();
  });

  test('while all calling is paused every page shows the banner, and Controls counts the paused items', async () => {
    api.getAdminControls.mockResolvedValue({ data: {
      global_pause: { paused: true, paused_at: '2026-12-11T09:00:00Z', reason: 'Carrier outage' },
      paused_tenants: [{ tenant_id: 't1', name: 'Acme', paused_at: '2026-12-11T08:00:00Z', reason: 'Billing' }],
      disabled_agents: [],
    } });
    renderAdmin('/admin/tools', USERS.super_admin);
    const banner = await screen.findByTestId('global-pause-banner');
    expect(banner).toHaveTextContent('All outbound calling is paused.');
    expect(banner).toHaveTextContent('Reason: Carrier outage');
    expect(within(banner).getByRole('link', { name: 'Open Controls' })).toHaveAttribute('href', '/admin/controls');
    expect(screen.getByTestId('nav-badge-controls')).toHaveTextContent('2');
    expect(screen.getByRole('link', { name: 'Controls, 2 paused' })).toBeInTheDocument();
  });

  test('Ctrl K opens Jump to: it finds tenants and admins and opens a tenant page', async () => {
    api.listAdminTenants.mockResolvedValue({ data: { tenants: [{ tenant_id: 't-9', name: 'Acme Realty', status: 'active', user_count: 4 }], total: 1 } });
    api.listTenantAdmins.mockResolvedValue({ data: { users: [{ id: 3, name: 'Priya', email: 'p@acme.example', tenant_id: 't-9', tenant_name: 'Acme Realty' }], total: 1 } });
    renderAdmin('/admin/tools', USERS.super_admin);
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog = await screen.findByTestId('jump-to');
    // Pages are offered straight away, from the sidebar's own list.
    expect(within(dialog).getByRole('option', { name: /Super Admins/ })).toBeInTheDocument();
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'acm' } });
    const tenant = await within(dialog).findByRole('option', { name: /Acme Realty.*4 users/ });
    expect(within(dialog).getByRole('option', { name: /Priya/ })).toBeInTheDocument();
    expect(api.listAdminTenants).toHaveBeenCalledWith(expect.objectContaining({ q: 'acm' }));
    fireEvent.click(tenant);
    await waitFor(() => expect(screen.queryByTestId('jump-to')).not.toBeInTheDocument());
  });

  test('nothing is paused: no banner and no count', async () => {
    api.getAdminControls.mockResolvedValue({ data: { global_pause: { paused: false }, paused_tenants: [], disabled_agents: [] } });
    renderAdmin('/admin/tools', USERS.super_admin);
    await waitFor(() => expect(api.getAdminControls).toHaveBeenCalled());
    expect(screen.queryByTestId('global-pause-banner')).not.toBeInTheDocument();
    expect(screen.queryByTestId('nav-badge-controls')).not.toBeInTheDocument();
  });
});

describe('Overview page', () => {
  test('shows the active and suspended counts', async () => {
    renderAdmin('/admin/overview', USERS.super_admin);
    await waitFor(() => expect(screen.getByTestId('overview-active')).toHaveTextContent('5'));
    expect(screen.getByTestId('overview-suspended')).toHaveTextContent('2');
  });

  test('shows a loading state until the counts arrive', async () => {
    let resolve;
    api.getAdminOverview.mockReturnValue(new Promise((r) => { resolve = r; }));
    renderAdmin('/admin/overview', USERS.super_admin);
    expect(screen.getAllByLabelText('Loading')).toHaveLength(3);
    resolve({ data: { tenants: { total: 1, active: 1, suspended: 0 } } });
    await waitFor(() => expect(screen.getByTestId('overview-total')).toHaveTextContent('1'));
    expect(screen.queryAllByLabelText('Loading')).toHaveLength(0);
  });

  test('shows the error and loads again on retry', async () => {
    api.getAdminOverview.mockRejectedValueOnce({ response: { data: { detail: 'Service unavailable' } } });
    renderAdmin('/admin/overview', USERS.super_admin);
    const alert = await screen.findByTestId('overview-error');
    expect(alert).toHaveTextContent('Service unavailable');
    fireEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(screen.getByTestId('overview-total')).toHaveTextContent('7'));
    expect(screen.queryByTestId('overview-error')).not.toBeInTheDocument();
    expect(api.getAdminOverview).toHaveBeenCalledTimes(2);
  });
});

describe('Tenants and Users in the platform area', () => {
  test.each([['/admin/tenants', 'tenants-page'], ['/admin/super-admins', 'super-admins-page'], ['/admin/users', 'super-admins-page'],
    ['/admin/security', 'super-admins-page'], ['/admin/tenants/admins', 'tenant-admins-page'], ['/admin/tenant-users', 'tenant-admins-page']])('%s opens for a Super Admin', (path, page) => {
    renderAdmin(path, USERS.super_admin);
    expect(screen.getByText(page)).toBeInTheDocument();
  });

  test.each(['tenant_admin'])('a %s cannot open any platform admin page', (role) => {
    ['/admin/tenants', '/admin/users', '/admin/tenant-users', '/admin/audit-logs'].forEach((path) => {
      const { unmount } = renderAdmin(path, USERS[role]);
      expect(screen.getByText('forbidden-page')).toBeInTheDocument();
      expect(screen.queryByText(/tenants-page|tenant-admins-page|super-admins-page/)).not.toBeInTheDocument();
      unmount();
    });
  });

  test('the old Settings → Users link sends a Super Admin to /admin/tenant-users and keeps everyone else in Settings', () => {
    const ui = <SuperAdminGoesTo to="/admin/tenant-users"><div>settings-users</div></SuperAdminGoesTo>;
    const routes = [<Route key="u" path="/admin/tenant-users" element={<div>admin-users</div>} />];
    const { unmount } = renderWithAuth(ui, { user: USERS.super_admin, path: '/settings/users', routes });
    expect(screen.getByText('admin-users')).toBeInTheDocument();
    unmount();
    renderWithAuth(ui, { user: USERS.tenant_admin, path: '/settings/users', routes });
    expect(screen.getByText('settings-users')).toBeInTheDocument();
  });
});
