import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route } from 'react-router-dom';
import AddUserDialog from '@/components/admin/AddUserDialog';
import UsersTable from '@/components/admin/UsersTable';
import RequirePermission from '@/components/auth/RequirePermission';
import Can from '@/components/auth/Can';
import AuthGate from '@/components/auth/AuthGate';
import { WorkspaceHeader } from '@/components/layout/WorkspaceHeader';
import { WIDGETS, allowedWidgets } from '@/components/dashboard/widgetRegistry';
import { PERMISSIONS, hasPermission } from '@/lib/rbac';
import * as api from '@/lib/api';
import { USERS, authValue, renderWithAuth } from '@/test/renderWithAuth';

jest.mock('@/lib/api', () => ({
  getUserSeats: jest.fn(() => Promise.resolve({ data: null })),
  getBillingSubscription: jest.fn(() => Promise.resolve({ data: {} })),
  authRegister: jest.fn(),
  listTenants: jest.fn(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  api.listTenants.mockResolvedValue({ data: { tenants: [
    { tenant_id: 't-1', name: 'Apex Motors', status: 'active' },
    { tenant_id: 't-9', name: 'Old Co', status: 'suspended' },
  ] } });
  api.authRegister.mockResolvedValue({ data: { user: { id: 50, email: 'new@x.co' } } });
});

async function fillBasics(user) {
  await user.type(screen.getByLabelText('Name'), 'New Person');
  await user.type(screen.getByLabelText('Email'), 'new@x.co');
}

describe('Add User dialog (always a Tenant Admin; no role picker)', () => {
  test('a taken email is shown beside the email field, with the generic message only', async () => {
    api.authRegister.mockRejectedValueOnce({ response: { status: 409, data: { detail: 'This email is already in use' } } });
    const user = userEvent.setup();
    renderWithAuth(<AddUserDialog open onOpenChange={() => {}} />, { user: USERS.tenant_admin });
    await fillBasics(user);
    await user.click(screen.getByRole('button', { name: /create user/i }));
    const message = await screen.findByText(/This email is already in use/);
    expect(message).toHaveAttribute('id', 'add-user-email-error');
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getAllByRole('alert')).toHaveLength(1);
  });

  test('another 409, such as a full seat limit, is shown as it is', async () => {
    api.authRegister.mockRejectedValueOnce({ response: { status: 409, data: { detail: 'No Tenant Admin seats left' } } });
    const user = userEvent.setup();
    renderWithAuth(<AddUserDialog open onOpenChange={() => {}} />, { user: USERS.tenant_admin });
    await fillBasics(user);
    await user.click(screen.getByRole('button', { name: /create user/i }));
    expect(await screen.findByRole('alert')).toHaveTextContent('No Tenant Admin seats left');
    expect(screen.getByLabelText('Email')).toHaveAttribute('aria-invalid', 'false');
  });

  test('super admin: a tenant picker is required, and there is no role picker', async () => {
    const user = userEvent.setup();
    renderWithAuth(<AddUserDialog open onOpenChange={() => {}} />, { user: USERS.super_admin });
    expect(screen.queryByTestId('role-select')).not.toBeInTheDocument();
    expect(screen.getByTestId('tenant-select')).toBeInTheDocument();
    await fillBasics(user);
    await user.click(screen.getByRole('button', { name: /create user/i }));
    expect(screen.getByRole('alert')).toHaveTextContent('Choose a tenant');
    expect(api.authRegister).not.toHaveBeenCalled();
  });

  test('super admin: suspended tenants are not offered', async () => {
    const user = userEvent.setup();
    renderWithAuth(<AddUserDialog open onOpenChange={() => {}} />, { user: USERS.super_admin });
    await waitFor(() => expect(api.listTenants).toHaveBeenCalled());
    await user.click(screen.getByTestId('tenant-select'));
    const options = (await screen.findAllByRole('option')).map((o) => o.textContent);
    expect(options).toEqual(['Apex Motors']);
  });

  test('tenant admin: no role, tenant or team picker; the body carries none of them', async () => {
    const user = userEvent.setup();
    renderWithAuth(<AddUserDialog open onOpenChange={() => {}} />, { user: USERS.tenant_admin });
    for (const id of ['role-select', 'tenant-select', 'team-select']) expect(screen.queryByTestId(id)).not.toBeInTheDocument();
    await fillBasics(user);
    await user.click(screen.getByRole('button', { name: /create user/i }));
    await waitFor(() => expect(api.authRegister).toHaveBeenCalledTimes(1));
    const body = api.authRegister.mock.calls[0][0];
    for (const key of ['role', 'tenant_id', 'manager_user_id']) expect(body).not.toHaveProperty(key);
  });
});

describe('Users table: Edit / Deactivate only where canManageUser', () => {
  const rows = [
    { id: 2, name: 'Tara Admin', email: 'a@x.co', role: 'tenant_admin', tenant_id: 't-1', status: 'active' },
    { id: 3, name: 'Manu Admin', email: 'b@x.co', role: 'tenant_admin', tenant_id: 't-1', status: 'active' },
    { id: 4, name: 'Rita Admin', email: 'c@x.co', role: 'tenant_admin', tenant_id: 't-1', status: 'active', last_login_at: '2030-01-01' },
    { id: 5, name: 'Other Admin', email: 'd@x.co', role: 'tenant_admin', tenant_id: 't-1', status: 'inactive' },
    { id: 6, name: 'Foreign Admin 2', email: 'e@x.co', role: 'tenant_admin', tenant_id: 't-2', status: 'active' },
    { id: 7, name: 'Foreign Admin', email: 'f@x.co', role: 'tenant_admin', tenant_id: 't-2', status: 'active' },
  ];
  const manageable = (actor) => {
    renderWithAuth(<UsersTable users={rows} actor={actor} />, { user: actor });
    return rows.filter((r) => within(screen.getByTestId(`user-row-${r.id}`)).queryByRole('button', { name: /^Edit/ })).map((r) => r.id);
  };

  test.each([
    ['super_admin', [2, 3, 4, 5, 6, 7]],  // every Tenant Admin, any tenant
    ['tenant_admin', [3, 4, 5]],           // the other Tenant Admins of their own tenant, never themselves
  ])('%s can manage rows %j', (role, expected) => {
    expect(manageable(USERS[role])).toEqual(expected);
  });

  test('inactive users offer Reactivate; never-logged-in users are marked', () => {
    renderWithAuth(<UsersTable users={rows} actor={USERS.tenant_admin} />, { user: USERS.tenant_admin });
    const other = within(screen.getByTestId('user-row-5'));
    expect(other.getByRole('button', { name: 'Reactivate Other Admin' })).toBeInTheDocument();
    expect(other.getByText('Not logged in')).toBeInTheDocument();
    expect(within(screen.getByTestId('user-row-4')).queryByText('Not logged in')).not.toBeInTheDocument();
  });
});

describe('Route guard and <Can>', () => {
  const guarded = (
    <RequirePermission perm={PERMISSIONS.USERS_VIEW}><p>Users page</p></RequirePermission>
  );
  const routes = [<Route key="403" path="/403" element={<p>Forbidden</p>} />, <Route key="login" path="/login" element={<p>Login</p>} />];

  test.each([
    ['super_admin', 'Users page'], ['tenant_admin', 'Users page'],
  ])('%s opening the users page sees "%s"', (role, text) => {
    renderWithAuth(guarded, { user: USERS[role], path: '/settings/users', routes });
    expect(screen.getByText(text)).toBeInTheDocument();
  });

  test('a logged-out visitor goes to login', () => {
    renderWithAuth(guarded, { user: null, path: '/settings/users', routes });
    expect(screen.getByText('Login')).toBeInTheDocument();
  });

  test.each([
    ['super_admin', PERMISSIONS.TENANTS_MANAGE, 'Forbidden', 'tenant_admin'],
  ])('only %s passes %s', (allowedRole, perm, blocked, otherRole) => {
    const ui = <RequirePermission perm={perm}><p>Allowed</p></RequirePermission>;
    renderWithAuth(ui, { user: USERS[otherRole], path: '/x', routes });
    expect(screen.getByText(blocked)).toBeInTheDocument();
  });

  test('<Can> hides by permission and by role', () => {
    renderWithAuth(<div><Can perm={PERMISSIONS.USERS_CREATE}><span>create</span></Can><Can role="rep"><span>rep only</span></Can></div>,
      { user: USERS.manager });
    expect(screen.getByText('create')).toBeInTheDocument();
    expect(screen.queryByText('rep only')).not.toBeInTheDocument();
  });
});

describe('Admin items live in Settings, not the header', () => {
  test.each(['super_admin', 'tenant_admin', 'manager', 'rep'])('%s has no Users/Teams/Tenants entry', (role) => {
    renderWithAuth(<WorkspaceHeader />, { user: USERS[role], path: '/dashboard' });
    fireEvent.click(screen.getByRole('button', { name: 'Account menu' }));
    expect(['tenants', 'users', 'teams'].filter((item) => screen.queryByTestId(`nav-${item}`))).toEqual([]);
    expect(screen.getByRole('link', { name: 'Settings' })).toHaveAttribute('href', '/settings');
  });
});

describe('The header has no Dashboard entry', () => {
  test.each(['super_admin', 'tenant_admin', 'manager', 'rep'])('%s sees no Dashboard link, under Voice Agent or elsewhere', (role) => {
    const { container } = renderWithAuth(<WorkspaceHeader />, { user: USERS[role], path: '/voice_agent' });
    expect(container.querySelector('a[href="/voice_agent?tab=dashboard"]')).toBeNull();
    expect(container.querySelectorAll('a[href="/dashboard"]')).toHaveLength(0);
  });
});

describe('Voice Agent nav hides what a Sales Rep is refused', () => {
  const VOICE_TABS = ['builder', 'logs', 'create', 'kb', 'csv', 'single', 'requests'];
  const visibleTabs = (role) => {
    const { container } = renderWithAuth(<WorkspaceHeader />, { user: USERS[role], path: '/voice_agent' });
    fireEvent.click(screen.getByRole('button', { name: 'Voice Agent' }));
    return VOICE_TABS.filter((tab) => container.querySelector(`a[href="/voice_agent?tab=${tab}"]`));
  };

  test('a Sales Rep sees neither Create Agent nor Knowledge Base', () => {
    const shown = visibleTabs('rep');
    expect(shown).not.toContain('create');
    expect(shown).not.toContain('kb');
  });

  test('a Sales Rep keeps everything else, CSV Call Campaign included (the backend lets Reps create campaigns)', () => {
    expect(visibleTabs('rep')).toEqual(['builder', 'logs', 'csv', 'single']);
  });

  test.each(['super_admin', 'tenant_admin', 'manager', 'rep'])('%s does not see Assistant Requests (hidden from the nav for now)', (role) => {
    expect(visibleTabs(role)).not.toContain('requests');
  });

  test.each(['tenant_admin', 'manager'])('%s keeps CSV and the other tabs, without Create Agent or Knowledge Base (removed from the nav)', (role) => {
    expect(visibleTabs(role)).toEqual(['builder', 'logs', 'csv', 'single']);
  });

  test('Voice Campaigns, a route of its own, is still there for a Sales Rep', () => {
    const { container } = renderWithAuth(<WorkspaceHeader />, { user: USERS.rep, path: '/voice_agent' });
    fireEvent.click(screen.getByRole('button', { name: 'Voice Agent' }));
    expect(container.querySelector('a[href="/voice-campaigns"]')).not.toBeNull();
  });
});

describe('Forced password change', () => {
  test('a user with a temporary password sees only the change-password screen', () => {
    renderWithAuth(<AuthGate><p>App</p></AuthGate>, {
      user: { ...USERS.rep, must_change_password: true }, path: '/dashboard',
      auth: { requiredAction: 'password_change_required', mustChangePassword: true },
    });
    expect(screen.getByTestId('change-password-page')).toBeInTheDocument();
    expect(screen.queryByText('App')).not.toBeInTheDocument();
  });

  test('a suspended organisation sees only the notice; everyone else sees the app', () => {
    const { unmount } = renderWithAuth(<AuthGate><p>App</p></AuthGate>, {
      user: USERS.rep, path: '/dashboard', auth: { requiredAction: 'tenant_suspended' },
    });
    expect(screen.getByTestId('tenant-suspended')).toBeInTheDocument();
    unmount();
    renderWithAuth(<AuthGate><p>App</p></AuthGate>, { user: USERS.rep, path: '/dashboard' });
    expect(screen.getByText('App')).toBeInTheDocument();
  });
});

describe('Dashboard widget registry', () => {
  const data = { platform: {}, tenant: {} };
  test.each([
    ['super_admin', ['platform-stats']],
    ['tenant_admin', ['tenant-kpis']],
  ])('%s gets %j', (role, expected) => {
    const can = (perm) => hasPermission(USERS[role], perm);
    expect(allowedWidgets(can, WIDGETS, data).map((w) => w.id)).toEqual(expected);
  });

  test('a widget without data from the server is not shown', () => {
    const can = authValue(USERS.tenant_admin).can;
    expect(allowedWidgets(can, WIDGETS, {})).toEqual([]);
  });
});

describe('seats before adding a user', () => {
  test('shows the Tenant Admin seat count and limit', async () => {
    api.getUserSeats.mockResolvedValue({ data: { tenant_admin: { used: 3, limit: 3, full: true } } });
    renderWithAuth(<AddUserDialog open onOpenChange={() => {}} />, { user: USERS.tenant_admin });
    const seat = await screen.findByTestId('seat-count');
    expect(seat).toHaveTextContent('3 used of 3');
    expect(seat).toHaveTextContent('No free seats');
    expect(screen.getByRole('button', { name: /Create user/ })).toBeDisabled();
  });
});

