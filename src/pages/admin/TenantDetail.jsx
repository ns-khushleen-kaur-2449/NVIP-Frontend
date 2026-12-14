import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { ArrowLeft, Building2, Loader2, Plus, Power, PowerOff, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import StatusBadge from '@/components/ops/StatusBadge';
import ReasonDialog from '@/components/ops/ReasonDialog';
import ReadinessList, { ReadinessBadge } from '@/components/admin/ReadinessList';
import { TenantSettingsPanel } from '@/components/admin/TenantSettingsDialog';
import CallingBoundDialog from '@/components/admin/CallingBoundDialog';
import TenantTimezoneDialog from '@/components/admin/TenantTimezoneDialog';
import PeriodPicker, { DEFAULT_PERIOD, periodRange } from '@/components/admin/PeriodPicker';
import { InvitationsList, InviteDialog } from '@/components/admin/Invitations';
import { errorText } from '@/components/admin/userBits';
import { CrmBadge, useCrmStatus } from '@/components/admin/CrmStatus';
import { PhoneNumbersPanel, PlanCell } from '@/pages/admin/Tenants';
import { AddTenantAdminDialog } from '@/pages/admin/TenantAdmins';
import { money, UsedOf } from '@/pages/admin/Usage';
import { announceControlsChanged } from '@/lib/platformControls';
import {
  activateTenant, cancelTenantOffboarding, deactivateTenantAdmin, getAdminAuditLogs, getAdminTenant, getAdminUsage,
  getTenantCallingBound, getTenantReadiness, getTenantSettings, initiateTenantOffboarding, listPlatformUsers, listTenantAdmins,
  pauseTenantDialing, reactivateTenantAdmin, resumeTenantDialing, suspendTenant,
} from '@/lib/api';

/** The tabs, in order; `?tab=<key>` opens one directly (e.g. Usage's "Limits" link). */
export const TENANT_TABS = [
  { key: 'overview', label: 'Overview' },
  { key: 'setup', label: 'Setup' },
  { key: 'limits', label: 'Limits & features' },
  { key: 'calling', label: 'Calling' },
  { key: 'people', label: 'People' },
  { key: 'usage', label: 'Usage' },
  { key: 'activity', label: 'Activity' },
];

const date = (value) => (value ? new Date(value).toLocaleDateString() : '—');
const dateTime = (value) => (value ? new Date(value).toLocaleString() : '—');
const capital = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : '');
// Readiness fixes that point at a Super Admin page are links; the rest name who fixes them.
const adminLink = (fix) => fix.by === 'super_admin' && fix.path?.startsWith('/admin');

function Stat({ label, value, hint, testId }) {
  return (
    <Card className="card-base p-4">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="font-display text-2xl font-semibold tabular-nums mt-1" data-testid={testId}>{value}</p>
      {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
    </Card>
  );
}

function Section({ title, description, action, children, testId }) {
  return (
    <Card className="card-base p-5 space-y-3" data-testid={testId}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">{title}</h2>
          {description && <p className="text-sm text-muted-foreground mt-0.5">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </Card>
  );
}

const Spinner = () => <div className="flex justify-center py-8"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>;

function OverviewTab({ tenant, readiness, crm, openTab }) {
  const summary = readiness && {
    blocking: readiness.filter((item) => item.status === 'missing' && item.severity === 'blocking').length,
    recommended: readiness.filter((item) => item.status === 'missing' && item.severity !== 'blocking').length,
  };
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Stat label="Users" value={tenant.user_count ?? 0} hint={`${tenant.active_user_count ?? 0} active`} testId="tenant-users" />
        <Stat label="Tenant Admins" value={tenant.admin_count ?? 0} testId="tenant-admin-count" />
        <Stat label="Live agents" value={tenant.active_assistant_count ?? 0} />
        <Stat label="Dial attempts" value={tenant.call_count ?? 0} hint="All time" />
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Setup" description="What still stops this tenant from calling, if anything."
          action={<Button variant="outline" size="sm" onClick={() => openTab('setup')}>Open setup</Button>}>
          {!summary ? <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" aria-label="Loading readiness" />
            : <ReadinessBadge summary={summary} />}
        </Section>
        <Section title="Plan" description="Bought by the tenant through billing; nothing here changes it.">
          <PlanCell plan={tenant.plan} />
        </Section>
        <Section title="CRM" description="Status only. The tenant's own Tenant Admin connects and manages it in their Settings.">
          <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="tenant-crm">
            {crm === null ? <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" /> : <CrmBadge row={crm[tenant.tenant_id]} />}
            {crm?.[tenant.tenant_id]?.last_successful_sync_at && (
              <span className="text-muted-foreground">Last sync {dateTime(crm[tenant.tenant_id].last_successful_sync_at)}</span>
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}

function SetupTab({ tenant, readiness }) {
  const unfinished = tenant.onboarding && !tenant.onboarding.finished;
  return (
    <Section title="Readiness" description="Blocking items first. Fixes a Tenant Admin makes are named, not linked."
      action={(
        <Button asChild size="sm" variant={unfinished ? 'default' : 'outline'}>
          <Link to={`/admin/tenants/${tenant.tenant_id}/setup`}>{unfinished ? 'Continue setup' : 'Open the setup wizard'}</Link>
        </Button>
      )}>
      {!readiness ? <Spinner /> : <ReadinessList items={readiness} linkable={adminLink} />}
    </Section>
  );
}

function CallingTab({ tenant, paused, onChanged }) {
  const [bound, setBound] = useState(null);
  const [editingBound, setEditingBound] = useState(false);
  const [editingZone, setEditingZone] = useState(false);
  const tenantId = tenant.tenant_id;

  const loadBound = useCallback(() => {
    getTenantCallingBound(tenantId).then((r) => setBound(r.data)).catch(() => setBound({ error: true }));
  }, [tenantId]);
  useEffect(() => { loadBound(); }, [loadBound]);

  return (
    <div className="space-y-4">
      <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Outbound calling"
          description="Pausing stops new outbound calls for this tenant only. Live calls finish; inbound calls keep working.">
          <p className="text-sm" data-testid="tenant-calling-state">
            {paused === null ? <StatusBadge label="Unknown" tone="neutral" />
              : paused ? <StatusBadge label="Paused" tone="warn" /> : <StatusBadge label="Running" tone="good" />}
          </p>
          <p className="text-xs text-muted-foreground">{paused === null
            ? "Its pause state could not be loaded; refresh the page to try again."
            : 'Pause or resume it in the danger zone below.'}</p>
        </Section>
        <Section title="Calling hours" description="No call of any kind goes out outside these hours (the lead's local time)."
          action={<Button variant="outline" size="sm" onClick={() => setEditingBound(true)}>Change</Button>}>
          {!bound ? <Loader2 className="w-4 h-4 animate-spin text-muted-foreground" />
            : bound.error ? <p className="text-sm text-destructive">Could not load the calling hours.</p>
              : <p className="text-sm font-medium" data-testid="tenant-calling-hours">{bound.start_time}–{bound.end_time}</p>}
        </Section>
        <Section title="Time zone" description="Used for this tenant's schedules and reports."
          action={<Button variant="outline" size="sm" onClick={() => setEditingZone(true)}>Change</Button>}>
          <p className="text-sm font-medium">{tenant.default_timezone || '—'}</p>
        </Section>
      </div>
      <Section testId="tenant-phone-numbers" title="Phone numbers" description="The Vapi numbers this tenant's admins may attach to its assistants. A number belongs to one tenant at most.">
        <PhoneNumbersPanel tenant={tenant} />
      </Section>
      <CallingBoundDialog tenant={editingBound ? tenant : null}
        onOpenChange={(open) => { if (!open) { setEditingBound(false); loadBound(); } }} />
      <TenantTimezoneDialog tenant={editingZone ? tenant : null} onOpenChange={(open) => !open && setEditingZone(false)} onSaved={onChanged} />
    </div>
  );
}

function PeopleTab({ tenant, onChanged }) {
  const [admins, setAdmins] = useState(null);
  const [adding, setAdding] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteKey, setInviteKey] = useState(0);
  const [confirming, setConfirming] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const tenantId = tenant.tenant_id;
  const isActive = (row) => row.status === 'active';

  const load = useCallback(async () => {
    try {
      setAdmins((await listTenantAdmins({ tenant_id: tenantId, page: 1, page_size: 100 })).data?.users || []);
    } catch (e) {
      toast.error(errorText(e, 'Could not load the Tenant Admins'));
      setAdmins([]);
    }
  }, [tenantId]);
  useEffect(() => { load(); }, [load]);

  const toggle = async (row) => {
    setBusyId(row.id);
    try {
      if (isActive(row)) await deactivateTenantAdmin(row.id);
      else await reactivateTenantAdmin(row.id);
      toast.success(isActive(row) ? `${row.name} deactivated` : `${row.name} reactivated`);
      await load();
      onChanged();
    } catch (e) {
      toast.error(errorText(e, 'Could not change the account'));
    } finally {
      setBusyId(null);
      setConfirming(null);
    }
  };

  return (
    <div className="space-y-4">
      <Section title="Tenant Admins" description="The people who run this tenant. Their own teams stay with them."
        action={<Button size="sm" onClick={() => setAdding(true)}><Plus className="w-4 h-4 mr-1" /> Add admin</Button>}>
        {!admins ? <Spinner /> : admins.length === 0 ? (
          <p className="text-sm text-muted-foreground border border-dashed border-border rounded-lg py-6 text-center">No Tenant Admin yet.</p>
        ) : (
          <div className="rounded-lg border border-border overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>Name</TableHead><TableHead>Email</TableHead><TableHead>Status</TableHead><TableHead>Last login</TableHead><TableHead className="text-right"><span className="sr-only">Actions</span></TableHead></TableRow></TableHeader>
              <TableBody>
                {admins.map((row) => (
                  <TableRow key={row.id} data-testid={`people-row-${row.id}`}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell className="text-sm">{row.email}</TableCell>
                    <TableCell><StatusBadge label={capital(row.status)} tone={isActive(row) ? 'good' : 'neutral'} /></TableCell>
                    <TableCell className="text-sm">{row.last_login_at ? dateTime(row.last_login_at) : 'Never'}</TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="sm" disabled={busyId === row.id} onClick={() => setConfirming(row)}
                        className={isActive(row) ? 'text-red-600' : ''} aria-label={`${isActive(row) ? 'Deactivate' : 'Reactivate'} ${row.name}`}>
                        {isActive(row) ? <PowerOff className="w-4 h-4 mr-1" /> : <Power className="w-4 h-4 mr-1" />}
                        {isActive(row) ? 'Deactivate' : 'Reactivate'}
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </Section>
      <Section title="Invites" description="Invite links to share by hand; no email is sent."
        action={<Button variant="outline" size="sm" onClick={() => setInviting(true)}>Invite Tenant Admin</Button>}>
        <InvitationsList tenantId={tenantId} refreshKey={inviteKey} />
      </Section>
      <AddTenantAdminDialog open={adding} onOpenChange={setAdding} tenants={[tenant]} defaultTenant={tenantId}
        onCreated={() => { load(); onChanged(); }} />
      <InviteDialog open={inviting} onOpenChange={setInviting} roles={['tenant_admin']} tenantId={tenantId}
        title={`Invite a Tenant Admin of ${tenant.name}`} onInvited={() => setInviteKey((k) => k + 1)} />
      <AlertDialog open={Boolean(confirming)} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{confirming && `${isActive(confirming) ? 'Deactivate' : 'Reactivate'} ${confirming.name}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {confirming && (isActive(confirming)
                ? 'They will be signed out at once and cannot log in. Nothing they own is deleted.'
                : 'They will be able to log in again.')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => toggle(confirming)}>Confirm</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function UsageTab({ tenant, openTab }) {
  const [query, setQuery] = useState(DEFAULT_PERIOD);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const latest = useRef(0);

  useEffect(() => {
    const asked = ++latest.current; // an older, slower reply must not replace the period just chosen
    setError('');
    getAdminUsage(query).then((r) => { if (asked === latest.current) setData(r.data); })
      .catch((e) => { if (asked === latest.current) setError(errorText(e, 'Could not load usage')); });
  }, [query]);

  const row = data?.tenants?.find((item) => item.tenant_id === tenant.tenant_id);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <PeriodPicker value={query} months={data?.months} onChange={setQuery} />
        {data?.period && <p className="text-sm text-muted-foreground">{data.period.label}: {periodRange(data.period)}</p>}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!data && !error && <Spinner />}
      {data && (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <Stat label="Dial attempts" value={row?.calls ?? 0} testId="tenant-usage-calls" />
            <Stat label="Connected" value={row?.connected ?? 0} />
            <Stat label="Minutes" value={row?.minutes ?? 0} />
            <Stat label="Provider cost" value={row ? money(row.cost) : money(0)} />
          </div>
          <Section title="Limits this month" description="Monthly minutes only warn. Monthly calls stop new outbound calls, and seat limits stop new admins, once full."
            action={<Button variant="outline" size="sm" onClick={() => openTab('limits')}>Change limits</Button>}>
            {!row ? <p className="text-sm text-muted-foreground">No usage recorded.</p> : (
              <dl className="grid sm:grid-cols-3 gap-3 text-sm">
                <div><dt className="text-xs text-muted-foreground">Minutes</dt><dd className="font-medium tabular-nums">{row.monthly_minutes_limit ? `${row.month_minutes ?? 0} / ${row.monthly_minutes_limit}` : 'No limit'}</dd></div>
                <div><dt className="text-xs text-muted-foreground">Outbound calls</dt><dd className="font-medium tabular-nums"><UsedOf seat={row.monthly_calls} /></dd></div>
                <div><dt className="text-xs text-muted-foreground">Tenant Admin seats</dt><dd className="font-medium tabular-nums"><UsedOf seat={row.admin_seats} /></dd></div>
              </dl>
            )}
          </Section>
        </>
      )}
    </div>
  );
}

/** The audit log names no one, only an id and role: Super Admins are named from their list, as on the Audit log page. */
function useSuperAdminNames() {
  const [names, setNames] = useState({});
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => listPlatformUsers({ page: 1, page_size: 100 }))
      .then((r) => { if (!cancelled) setNames(Object.fromEntries((r?.data?.users || []).map((u) => [u.id, u.name]))); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);
  return names;
}

function ActivityTab({ tenant }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState('');
  const names = useSuperAdminNames();
  const who = (item) => names[item.actor_user_id] || `${capital((item.actor_role || 'user').replace(/_/g, ' '))} #${item.actor_user_id ?? '—'}`;
  useEffect(() => {
    let cancelled = false;
    getAdminAuditLogs({ tenant_id: tenant.tenant_id, page: 1, page_size: 20, sort: 'newest' })
      .then((r) => { if (!cancelled) setItems(r.data?.items || []); })
      .catch((e) => { if (!cancelled) { setError(errorText(e, 'Could not load the activity')); setItems([]); } });
    return () => { cancelled = true; };
  }, [tenant.tenant_id]);
  return (
    <Section title="Recent activity" description="The latest administrative changes recorded against this tenant."
      action={<Button asChild variant="outline" size="sm"><Link to={`/admin/audit-logs?tenant_id=${tenant.tenant_id}`}>Open in the audit log</Link></Button>}>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!items ? <Spinner /> : items.length === 0 ? (!error && <p className="text-sm text-muted-foreground">Nothing recorded yet.</p>) : (
        <div className="rounded-lg border border-border overflow-x-auto">
          <Table>
            <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>What</TableHead><TableHead>Reason</TableHead><TableHead>Outcome</TableHead></TableRow></TableHeader>
            <TableBody>
              {items.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="whitespace-nowrap text-sm">{dateTime(item.created_at)}</TableCell>
                  <TableCell className="text-sm">{who(item)}</TableCell>
                  <TableCell className="font-mono text-xs">{item.action}</TableCell>
                  <TableCell className="text-sm max-w-[280px] truncate" title={item.reason || ''}>{item.reason || '—'}</TableCell>
                  <TableCell><StatusBadge label={item.outcome} tone={item.outcome === 'success' ? 'good' : 'bad'} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </Section>
  );
}

/** Pause, suspend and offboard: one line each on what it does, each behind a reason (and, where required, a 2FA code). */
function DangerZone({ tenant, paused, onAction }) {
  const suspended = tenant.status !== 'active';
  const offboarding = Boolean(tenant.offboarding_started_at);
  const unknown = paused === null;
  const rows = [
    {
      key: 'pause', title: paused ? 'Resume calling' : 'Pause calling',
      effect: unknown ? "Its pause state could not be loaded; refresh the page to try again."
        : paused ? 'New outbound calls start again.' : 'Stops new outbound calls for this tenant. Users stay signed in; inbound calls keep working.',
      button: paused ? 'Resume calling' : 'Pause calling', danger: !paused, disabled: unknown,
      action: {
        title: `${paused ? 'Resume' : 'Pause'} outbound calling for ${tenant.name}?`, label: paused ? 'Resume calling' : 'Pause calling', danger: !paused,
        done: paused ? `Calling resumed for ${tenant.name}` : `Calling paused for ${tenant.name}`,
        run: async (reason) => {
          const response = await (paused ? resumeTenantDialing : pauseTenantDialing)(tenant.tenant_id, reason);
          if (response?.data) announceControlsChanged(response.data);
        },
      },
    },
    {
      key: 'suspend', title: suspended ? 'Activate tenant' : 'Suspend tenant',
      effect: suspended ? 'Its users can log in again.' : 'Signs every user out at once; nobody can log in until it is activated. No data is deleted.',
      button: suspended ? 'Activate' : 'Suspend', danger: !suspended,
      action: {
        title: `${suspended ? 'Activate' : 'Suspend'} ${tenant.name}?`, label: suspended ? 'Activate' : 'Suspend', danger: !suspended,
        done: suspended ? `${tenant.name} activated` : `${tenant.name} suspended`,
        run: (reason) => (suspended ? activateTenant : suspendTenant)(tenant.tenant_id, reason),
      },
    },
    {
      key: 'offboard', title: offboarding ? 'Cancel offboarding' : 'Offboard',
      effect: offboarding
        ? `Offboarding since ${date(tenant.offboarding_started_at)}. Cancelling lets agents be assigned again.`
        : 'Records that the tenant is leaving; agents can no longer be assigned. It does not suspend the tenant or delete data.',
      button: offboarding ? 'Cancel offboarding' : 'Offboard…', danger: !offboarding,
      action: {
        title: offboarding ? `Cancel offboarding for ${tenant.name}?` : `Initiate offboarding for ${tenant.name}?`,
        label: offboarding ? 'Cancel offboarding' : 'Initiate offboarding', danger: !offboarding,
        done: offboarding ? `Offboarding cancelled for ${tenant.name}` : `Offboarding initiated for ${tenant.name}`,
        run: (reason) => (offboarding ? cancelTenantOffboarding : initiateTenantOffboarding)(tenant.tenant_id, reason),
      },
    },
  ];
  return (
    <Card className="card-base p-5 border-red-200 dark:border-red-500/30" data-testid="danger-zone">
      <h2 className="font-semibold text-red-700 dark:text-red-400">Danger zone</h2>
      <ul className="mt-2 divide-y divide-border">
        {rows.map((row) => (
          <li key={row.key} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">{row.title}</p>
              <p className="text-xs text-muted-foreground">{row.effect}</p>
            </div>
            <Button size="sm" variant={row.danger ? 'destructive' : 'outline'} disabled={row.disabled} onClick={() => onAction(row.action)}>{row.button}</Button>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/**
 * Super Admin: everything about one tenant on one page (/admin/tenants/:tenantId). Replaces the Tenants list's
 * Settings, Calling hours, Time zone, Phone numbers and Invites dialogs and its per-tenant links to other pages.
 */
export default function TenantDetailPage() {
  const { tenantId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TENANT_TABS.some((item) => item.key === searchParams.get('tab')) ? searchParams.get('tab') : 'overview';
  const [tenant, setTenant] = useState(undefined);
  const [paused, setPaused] = useState(false); // null when it could not be read
  const [readiness, setReadiness] = useState(null);
  const [error, setError] = useState('');
  const [action, setAction] = useState(null);
  const crm = useCrmStatus();

  const load = useCallback(async () => {
    setError('');
    try {
      const [row, settings] = await Promise.all([
        getAdminTenant(tenantId),
        getTenantSettings(tenantId).then((r) => r.data).catch(() => null),
      ]);
      setTenant(row);
      // null: the settings could not be read, so whether calling is paused is unknown (not "Running").
      setPaused(settings ? Boolean(settings.dialing_paused) : null);
      if (row) {
        getTenantReadiness(tenantId).then((r) => setReadiness(r?.data?.items || [])).catch(() => setReadiness([]));
      }
    } catch (e) {
      setError(errorText(e, 'Could not load this tenant'));
    }
  }, [tenantId]);

  useEffect(() => { setTenant(undefined); setReadiness(null); load(); }, [load]);

  const openTab = (key) => setSearchParams(key === 'overview' ? {} : { tab: key }, { replace: true });

  const confirm = async (reason) => {
    try {
      await action.run(reason);
      toast.success(action.done);
      setAction(null);
      await load();
      return true;
    } catch (e) {
      toast.error(errorText(e, 'That did not work'));
      return false;
    }
  };

  if (error) {
    return (
      <div className="max-w-6xl mx-auto space-y-4" data-testid="tenant-detail-page">
        <BackToTenants />
        <Card role="alert" className="p-4 text-sm border-destructive" data-testid="tenant-detail-error">
          {error} <Button variant="link" size="sm" onClick={load}>Try again</Button>
        </Card>
      </div>
    );
  }
  if (tenant === undefined) return <Spinner />;
  if (tenant === null) {
    return (
      <div className="max-w-6xl mx-auto space-y-4" data-testid="tenant-detail-page">
        <BackToTenants />
        <p className="text-sm text-muted-foreground" data-testid="tenant-not-found">No tenant has this ID. It may have been removed.</p>
      </div>
    );
  }

  const unfinished = tenant.onboarding && !tenant.onboarding.finished;
  return (
    <div className="max-w-6xl mx-auto space-y-6" data-testid="tenant-detail-page">
      <div className="space-y-3">
        <BackToTenants />
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl font-semibold flex items-center gap-2">
              <Building2 className="w-6 h-6 text-primary" aria-hidden="true" /> {tenant.name}
            </h1>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted-foreground" data-testid="tenant-header-status">
              <StatusBadge label={capital(tenant.status)} tone={tenant.status === 'active' ? 'good' : 'bad'} />
              {paused && <StatusBadge label="Calling paused" tone="warn" />}
              {paused === null && <StatusBadge label="Calling state unknown" tone="neutral" />}
              {tenant.offboarding_started_at && <StatusBadge label="Offboarding" tone="warn" />}
              {unfinished && <StatusBadge label="Setup unfinished" tone="accent" />}
              <span>· {tenant.plan?.name || 'Plan unknown'}</span>
              <span>· {tenant.default_timezone || 'No time zone'}</span>
              <span>· Created {date(tenant.created_at)}</span>
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={load}><RefreshCw className="w-4 h-4 mr-1" /> Refresh</Button>
        </div>
      </div>

      <Tabs value={tab} onValueChange={openTab}>
        <TabsList className="h-auto flex-wrap justify-start">
          {TENANT_TABS.map((item) => <TabsTrigger key={item.key} value={item.key}>{item.label}</TabsTrigger>)}
        </TabsList>
        <TabsContent value="overview" className="mt-4"><OverviewTab tenant={tenant} readiness={readiness} crm={crm} openTab={openTab} /></TabsContent>
        <TabsContent value="setup" className="mt-4"><SetupTab tenant={tenant} readiness={readiness} /></TabsContent>
        <TabsContent value="limits" className="mt-4">
          <Card className="card-base p-5"><TenantSettingsPanel tenant={tenant} hideAdmins onLoaded={(s) => setPaused(Boolean(s.dialing_paused))} /></Card>
        </TabsContent>
        <TabsContent value="calling" className="mt-4"><CallingTab tenant={tenant} paused={paused} onChanged={load} /></TabsContent>
        <TabsContent value="people" className="mt-4"><PeopleTab tenant={tenant} onChanged={load} /></TabsContent>
        <TabsContent value="usage" className="mt-4"><UsageTab tenant={tenant} openTab={openTab} /></TabsContent>
        <TabsContent value="activity" className="mt-4"><ActivityTab tenant={tenant} /></TabsContent>
      </Tabs>

      <DangerZone tenant={tenant} paused={paused} onAction={setAction} />

      <ReasonDialog open={Boolean(action)} onOpenChange={(open) => !open && setAction(null)} title={action?.title || ''}
        confirmLabel={action?.label || 'Confirm'} danger={action?.danger}
        reasonPlaceholder="Why? It is kept in the platform audit trail." onConfirm={confirm} />
    </div>
  );
}

function BackToTenants() {
  return (
    <Link to="/admin/tenants" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
      <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Tenants
    </Link>
  );
}
