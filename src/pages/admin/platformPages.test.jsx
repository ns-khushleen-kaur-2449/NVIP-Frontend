import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';
import ControlsPage from './Controls';
import OperationsPage from './PlatformOperations';
import UsagePage from './Usage';
import PeriodPicker, { periodRange } from '@/components/admin/PeriodPicker';
import AdminOverviewPage from './Overview';
import TenantSettingsDialog from '@/components/admin/TenantSettingsDialog';

jest.mock('@/lib/api');
const api = require('@/lib/api');

const CONTROLS = { global_pause: { paused: false, paused_at: null, reason: null }, paused_tenants: [], disabled_agents: [] };
const render = (ui) => renderWithAuth(ui, { user: USERS.super_admin, path: '/admin/x' });

beforeEach(() => {
  jest.resetAllMocks();
  api.listTenants.mockResolvedValue({ data: { tenants: [{ tenant_id: 't-1', name: 'Apex', status: 'active' }] } });
  api.getAdminControls.mockResolvedValue({ data: CONTROLS });
});

// Radix tabs switch on mouse down.
function openTab(nameOrTab) {
  const tab = typeof nameOrTab === 'string' ? screen.getByRole('tab', { name: new RegExp(`^${nameOrTab}`) }) : nameOrTab;
  fireEvent.mouseDown(tab, { button: 0, ctrlKey: false });
}

async function confirmWithReason(reason, button) {
  const dialog = await screen.findByRole('dialog');
  fireEvent.change(within(dialog).getByRole('textbox'), { target: { value: reason } });
  fireEvent.click(within(dialog).getByRole('button', { name: button }));
}

test('pausing all calling asks for a reason and shows the result', async () => {
  api.pauseAllDialing.mockResolvedValue({ data: { ...CONTROLS, global_pause: { paused: true, paused_at: '2026-11-06T10:00:00Z', reason: 'Carrier outage' } } });
  render(<ControlsPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Pause all calling' }));
  await confirmWithReason('Carrier outage', 'Pause all calling');
  await waitFor(() => expect(api.pauseAllDialing).toHaveBeenCalledWith('Carrier outage'));
  expect(await screen.findByTestId('global-pause')).toHaveTextContent('Carrier outage');
});

test('a paused tenant can be resumed with a reason', async () => {
  api.getAdminControls.mockResolvedValue({ data: { ...CONTROLS, paused_tenants: [{ tenant_id: 't-1', name: 'Apex', paused_at: '2026-11-06T10:00:00Z', reason: 'Abuse' }] } });
  api.resumeTenantDialing.mockResolvedValue({ data: CONTROLS });
  render(<ControlsPage />);
  fireEvent.click(within(await screen.findByTestId('paused-tenant-t-1')).getByRole('button', { name: 'Resume' }));
  await confirmWithReason('Sorted', 'Resume');
  await waitFor(() => expect(api.resumeTenantDialing).toHaveBeenCalledWith('t-1', 'Sorted'));
});

test('operations show codes and retry only what can be retried', async () => {
  api.getAdminOperations.mockResolvedValue({ data: {
    workers: [{ name: 'campaign_runner', state: 'late', last_seen_at: null, last_error_at: '2026-11-06T11:39:05Z', last_error: 'A database query failed (ProgrammingError)' }],
    failures: { webhooks: [{ kind: 'webhook', id: 'w-1', tenant_id: 't-1', call_id: 'c-1', error_code: 'ValueError', occurred_at: null, retryable: false }],
      emails: [{ kind: 'email', id: 'e-1', tenant_id: 't-1', call_id: null, error_code: 'NylasError', occurred_at: null, retryable: true }], syncs: [], jobs: [] },
  } });
  api.retryOperation.mockResolvedValue({ data: {} });
  render(<OperationsPage />);
  // Failures is the first tab: one table for every kind.
  expect(await screen.findByTestId('failure-w-1')).toHaveTextContent('Webhook');
  openTab('Workers');
  expect(await screen.findByTestId('workers')).toHaveTextContent('Late');
  expect(screen.getByTestId('worker-campaign_runner')).toHaveTextContent('A database query failed (ProgrammingError)');
  openTab('Failures');
  expect(within(await screen.findByTestId('failure-w-1')).queryByRole('button')).not.toBeInTheDocument();
  fireEvent.click(within(screen.getByTestId('failure-e-1')).getByRole('button', { name: 'Retry' }));
  await confirmWithReason('Mailbox fixed', 'Retry');
  await waitFor(() => expect(api.retryOperation).toHaveBeenCalledWith('email', 'e-1', 'Mailbox fixed'));
});

test('usage shows seats and links to the limits of that tenant', async () => {
  api.getAdminUsage.mockResolvedValue({ data: { totals: { calls: 0, minutes: 0, cost: null, calls_with_unknown_cost: 0 }, tenants: [
    { tenant_id: 't-1', name: 'Apex', calls: 0, minutes: 0, cost: null, calls_with_unknown_cost: 0, monthly_minutes_limit: null, limit_warning: null,
      monthly_calls: { used: 80, limit: 100, full: false }, admin_seats: { used: 2, limit: 2, full: true } }] } });
  render(<UsagePage />);
  const row = await screen.findByTestId('usage-row-t-1');
  expect(row).toHaveTextContent('2 / 2');
  expect(row).toHaveTextContent('80 / 100');
  // Limits are changed on the tenant's own page (Limits & features tab).
  expect(within(row).getByRole('link', { name: 'Limits' })).toHaveAttribute('href', '/admin/tenants/t-1?tab=limits');
});

test('usage shows unknown cost and limit warnings', async () => {
  api.getAdminUsage.mockResolvedValue({ data: { totals: { calls: 3, minutes: 9, cost: null, calls_with_unknown_cost: 3 }, tenants: [
    { tenant_id: 't-1', name: 'Apex', calls: 3, minutes: 9, cost: null, calls_with_unknown_cost: 3, monthly_minutes_limit: 10, limit_warning: 'near' }] } });
  render(<UsagePage />);
  expect(await screen.findByTestId('usage-cost')).toHaveTextContent('Unknown');
  expect(screen.getByTestId('usage-row-t-1')).toHaveTextContent('Near limit');
});

test('the overview shows alerts, usage and health', async () => {
  api.getAdminOverview.mockResolvedValue({ data: { tenants: { total: 2, active: 2, suspended: 0 }, window_days: 30,
    usage: { calls: 4, minutes: 12, bookings: 1, cost: 1.5 }, health: { workers: [{ name: 'campaign_runner', state: 'healthy' }] },
    alerts: [{ code: 'platform_paused', severity: 'critical', label: 'Outbound calling is paused for the platform', count: null }] } });
  render(<AdminOverviewPage />);
  expect(await screen.findByTestId('overview-alerts')).toHaveTextContent('Outbound calling is paused');
  expect(screen.getByTestId('overview-usage-cost')).toHaveTextContent('$1.50');
  expect(screen.getByTestId('overview-health')).toHaveTextContent('Healthy');
});

test('needs attention lists critical first and groups the Book a Demo failures into one line', async () => {
  api.getAdminOverview.mockResolvedValue({ data: { tenants: { total: 1, active: 1, suspended: 0 }, usage: {}, health: { workers: [
    { name: 'a', state: 'healthy' }, { name: 'b', state: 'late' }] },
  alerts: [
    { code: 'failed_jobs', severity: 'warning', label: 'Failed jobs', count: 3 },
    { code: 'demo_platform_failure_ab12', severity: 'critical', label: 'Book a Demo: Sales demo booking AB12 failed', count: null },
    { code: 'demo_platform_failure_cd34', severity: 'critical', label: 'Book a Demo: Sales demo booking CD34 failed', count: null },
    { code: 'demo_platform_failures_more', severity: 'critical', label: 'more', count: 5 },
    { code: 'workers_late', severity: 'critical', label: 'Background workers not reporting', count: 1 }] } });
  render(<AdminOverviewPage />);
  const alerts = await screen.findByTestId('overview-alerts');
  const rows = within(alerts).getAllByRole('listitem');
  expect(rows.map((row) => row.getAttribute('data-testid'))).toEqual(['alert-workers_late', 'alert-demo_platform_failures', 'alert-failed_jobs']);
  expect(rows[1]).toHaveTextContent('(7)');
  expect(within(rows[1]).queryByText(/AB12/)).toBeNull();
  fireEvent.click(within(rows[1]).getByRole('button', { name: 'Show' }));
  expect(within(rows[1]).getByText(/AB12/)).toBeInTheDocument();
  expect(within(rows[0]).getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/admin/operations?tab=workers');
  expect(screen.getByTestId('overview-health')).toHaveTextContent('1 of 2 workers late');
});

test('a weak call signing key is raised to the Super Admin with its cause and a link to the agent catalog', async () => {
  api.getAdminOverview.mockResolvedValue({ data: { tenants: { total: 1, active: 1, suspended: 0 }, window_days: 30,
    usage: { calls: 0, minutes: 0, bookings: 0, cost: null }, health: { workers: [] },
    alerts: [{ code: 'call_context_key_weak', severity: 'critical',
      label: 'CALL_CONTEXT_KEYS is too weak (a key under 32 characters or equal to VAPI_WEBHOOK_SECRET): shared-assistant calls are refused',
      count: null }] } });
  render(<AdminOverviewPage />);
  const alerts = await screen.findByTestId('overview-alerts');
  expect(alerts).toHaveTextContent('CALL_CONTEXT_KEYS is too weak');
  expect(within(alerts).getByRole('link', { name: 'Open' })).toHaveAttribute('href', '/admin/agent-catalog');
});

test('tenant settings save limits and switches with a reason', async () => {
  const settings = { status: 'active', dialing_paused: false, limits: { monthly_minutes: null, concurrent_calls: null },
    features: [{ key: 'campaigns', label: 'Campaigns', enabled: true }], tenant_admins: [{ id: 1, name: 'Owner', email: 'o@x.example', status: 'active' }] };
  api.getTenantSettings.mockResolvedValue({ data: settings });
  api.setTenantFeature.mockResolvedValue({ data: settings });
  render(<TenantSettingsDialog tenant={{ tenant_id: 't-1', name: 'Apex' }} onOpenChange={() => {}} />);
  fireEvent.click(await screen.findByRole('switch', { name: 'Campaigns' }));
  const dialogs = await screen.findAllByRole('dialog');
  const reason = dialogs[dialogs.length - 1];
  fireEvent.change(within(reason).getByRole('textbox'), { target: { value: 'Contract ended' } });
  fireEvent.click(within(reason).getByRole('button', { name: 'Switch off' }));
  await waitFor(() => expect(api.setTenantFeature).toHaveBeenCalledWith('t-1', 'campaigns', false, 'Contract ended'));
});

test('an orphaned record needs a tenant, its typed id and a reason before it can be reassigned', async () => {
  api.getAdminOperations.mockResolvedValue({ data: { workers: [], failures: { webhooks: [], emails: [], syncs: [], jobs: [] } } });
  api.getOrphans.mockResolvedValue({ data: { totals: { call_log: 1 }, items: [
    { type: 'call_log', label: 'Call log', id: '42', created_at: '2026-11-06T10:00:00', reason: 'It names no assistant', has_transcript: true, has_recording: false }] } });
  render(<OperationsPage />);
  openTab(await screen.findByRole('tab', { name: /Records with no tenant/ }));
  const row = await screen.findByTestId('orphan-42');
  expect(row).toHaveTextContent('It names no assistant');
  expect(row).toHaveTextContent('transcript');
  fireEvent.click(within(row).getByRole('button', { name: 'Reassign' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).getByRole('button', { name: 'Reassign' })).toBeDisabled();
  expect(api.reassignOrphan).not.toHaveBeenCalled();
});

const PERIOD = { key: 'last_month', label: 'Last month', start: '2026-10-01T00:00:00Z', end: '2026-11-01T00:00:00Z' };

it('shows the dates of the period and splits attempts from connected calls', async () => {
  api.getAdminUsage.mockResolvedValue({ data: { period: PERIOD, months: [{ key: '2026-10', label: 'October 2026' }],
    totals: { calls: 101, connected: 68, minutes: 9, cost: null, calls_with_unknown_cost: 0 }, tenants: [] } });
  render(<UsagePage />);
  expect(await screen.findByTestId('usage-period')).toHaveTextContent('Last month: 2026-10-01 to 2026-10-31 (UTC)');
  expect(screen.getByTestId('usage-connected')).toHaveTextContent('68');
  expect(screen.getByTestId('usage-calls')).toHaveTextContent('101');
  expect(api.getAdminUsage).toHaveBeenCalledWith({ period: 'this_month' });
});

it('says all time has no start date', () => {
  expect(periodRange({ start: null, end: '2026-11-06T10:00:00Z' })).toBe('Everything up to 2026-11-06 (UTC)');
});

it('only applies custom dates once both are chosen', () => {
  const onChange = jest.fn();
  render(<PeriodPicker value={{ period: 'custom' }} onChange={onChange} />);
  const apply = screen.getByRole('button', { name: 'Apply' });
  expect(apply).toBeDisabled();
  fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2026-10-01' } });
  expect(apply).toBeDisabled();
  fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2026-10-15' } });
  fireEvent.click(apply);
  expect(onChange).toHaveBeenCalledWith({ period: 'custom', start: '2026-10-01', end: '2026-10-15' });
});

it('shows the real failure total when only the newest are listed', async () => {
  api.getAdminOperations.mockResolvedValue({ data: { workers: [], shown_limit: 1,
    failure_counts: { webhooks: 250, emails: 0, syncs: 0, jobs: 0 },
    failures: { webhooks: [{ kind: 'webhook', id: 'w-1', error_code: 'bad_signature' }], emails: [], syncs: [], jobs: [] } } });
  api.getOrphans.mockResolvedValue({ data: { totals: { call_log: 120, campaign: 3 }, items: [] } });
  api.listTenants.mockResolvedValue({ data: { tenants: [] } });
  render(<OperationsPage />);
  const webhooks = await screen.findByTestId('group-webhooks');
  expect(webhooks).toHaveTextContent('Failed webhooks (250)');
  expect(screen.getByTestId('failures')).toHaveTextContent('Failed webhooks: showing the newest 1 of 250.');
  expect(screen.getByRole('tab', { name: /Records with no tenant/ })).toHaveTextContent('123');
  openTab('Records with no tenant');
  expect(await screen.findByTestId('orphans')).toHaveTextContent('Records with no tenant (123)');
});

it('shows the seat override already in place', async () => {
  api.getTenantSettings.mockResolvedValue({ data: { status: 'active', dialing_paused: false, limits: { admin_seats: 2 },
    seat_override: 1, features: [], tenant_admins: [] } });
  render(<TenantSettingsDialog tenant={{ tenant_id: 't-1', name: 'Acme' }} onOpenChange={() => {}} />);
  expect(await screen.findByTestId('seat-overrides')).toHaveTextContent('Tenant Admin +1');
});
