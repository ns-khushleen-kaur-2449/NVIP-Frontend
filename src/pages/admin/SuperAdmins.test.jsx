import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';
import SuperAdminsPage from './SuperAdmins';

jest.mock('@/lib/api');
jest.mock('sonner', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
const api = require('@/lib/api');

beforeEach(() => {
  jest.resetAllMocks();
  api.listPlatformUsers.mockResolvedValue({ data: { users: [{ id: 1, name: 'A. Admin', email: 'admin@example.test', role: 'super_admin', status: 'active', last_login_at: null, created_at: '2026-01-01T00:00:00Z' }], total: 1, page: 1, page_size: 25 } });
  api.createPlatformUser.mockResolvedValue({ data: { id: 2 } });
  api.getMfaStatus.mockResolvedValue({ data: { required: true, enrolled: true, enrolled_at: '2026-11-01T00:00:00Z', recovery_codes_left: 8 } });
  api.listOwnSessions.mockResolvedValue({ data: { sessions: [] } });
});

test('shows Super Admin security state and current accounts', async () => {
  renderWithAuth(<SuperAdminsPage />, { user: USERS.super_admin, path: '/admin/super-admins' });
  expect(await screen.findByText('admin@example.test')).toBeInTheDocument();
  expect(within(screen.getByTestId('super-admin-row-1')).getByText('Not set up')).toBeInTheDocument();
  // Your own account sits above the team on the same page.
  expect(screen.getByRole('heading', { name: 'Your account' })).toBeInTheDocument();
  expect(await screen.findByText(/8 recovery codes left/)).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Team' })).toBeInTheDocument();
});

test('creates a Super Admin with a required reason and temporary password', async () => {
  renderWithAuth(<SuperAdminsPage />, { user: USERS.super_admin, path: '/admin/super-admins' });
  fireEvent.click(await screen.findByRole('button', { name: /Add Super Admin/i }));
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'New Admin' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'new-admin@example.test' } });
  fireEvent.change(screen.getByLabelText('Temporary password'), { target: { value: 'StrongPass1!' } });
  fireEvent.change(screen.getByLabelText('Reason'), { target: { value: 'Additional platform coverage' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
  await waitFor(() => expect(api.createPlatformUser).toHaveBeenCalledWith(expect.objectContaining({
    name: 'New Admin', email: 'new-admin@example.test', temporary_password: 'StrongPass1!', reason: 'Additional platform coverage',
  })));
  expect(await screen.findByText('StrongPass1!')).toBeInTheDocument();
});

test('disabling another Super Admin needs a reason', async () => {
  api.updatePlatformUserStatus.mockResolvedValue({ data: {} });
  api.listPlatformUsers.mockResolvedValue({ data: { users: [{ id: 9, name: 'Pat Peer', email: 'pat@example.test', role: 'super_admin', status: 'active', mfa_status: 'enrolled', last_login_at: null, created_at: '2026-01-01T00:00:00Z' }], total: 1, page: 1, page_size: 25 } });
  renderWithAuth(<SuperAdminsPage />, { user: USERS.super_admin, path: '/admin/super-admins' });
  fireEvent.click(within(await screen.findByTestId('super-admin-row-9')).getByRole('button', { name: 'Disable' }));
  const dialog = screen.getByRole('dialog');
  const confirm = within(dialog).getByRole('button', { name: 'Disable account' });
  expect(confirm).toBeDisabled();
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: 'Left the company' } });
  fireEvent.click(confirm);
  await waitFor(() => expect(api.updatePlatformUserStatus).toHaveBeenCalledWith(9, 'inactive', 'Left the company'));
});
