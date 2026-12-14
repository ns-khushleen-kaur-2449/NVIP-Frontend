import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Building2, ChevronRight, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DialogFooter } from '@/components/ui/dialog';
import ReasonDialog from '@/components/ops/ReasonDialog';
import StatusBadge from '@/components/ops/StatusBadge';
import { ReadinessBadge } from '@/components/admin/ReadinessList';
import { CrmBadge, useCrmStatus } from '@/components/admin/CrmStatus';
import { errorText } from '@/components/admin/userBits';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import {
  addTenantPhoneNumber, getTenantSettings, getTenantsReadiness, listAdminTenants, listTenantPhoneNumbers,
  removeTenantPhoneNumber, setTenantPhoneNumberInboundMode,
} from '@/lib/api';
import { usePlatformControls } from '@/lib/platformControls';
import { useDebouncedValue } from '@/lib/useDebouncedValue';
import { cn } from '@/lib/utils';

const statusLabel = (status) => (status ? status.charAt(0).toUpperCase() + status.slice(1) : 'Unknown');

/** The plan from Stripe billing; a tenant with no paid plan is Free. */
export function PlanCell({ plan }) {
  if (!plan) return <span className="text-muted-foreground">Unknown</span>;
  const unpaid = plan.key && plan.status && !['active', 'trialing'].includes(plan.status);
  return (
    <div>
      <p className="font-medium">{plan.name}{plan.interval ? <span className="text-xs text-muted-foreground"> · {plan.interval}</span> : null}</p>
      {unpaid && <p className="text-xs text-amber-700">{plan.status.replace(/_/g, ' ')}</p>}
      {plan.cancel_at_period_end && plan.current_period_end && (
        <p className="text-xs text-muted-foreground">Ends {new Date(plan.current_period_end).toLocaleDateString()}</p>
      )}
    </div>
  );
}

export const INBOUND_MODES = [
  { value: 'fixed', label: 'Fixed assistant', help: "One of the tenant's own assistants answers." },
  { value: 'shared', label: 'Shared via NVIP', help: 'NVIP picks the shared Inbound SDR assistant per call.' },
];
export const SHARED_OFF_REASON = "Switch on Shared assistants for this tenant first (Settings → Features).";

/**
 * How Vapi answers calls to one number (its `inbound_mode` from the server). Every change takes a reason and is
 * confirmed; the server's refusal (prerequisites, cooldown) is shown as it is sent.
 */
export function InboundModeControl({ tenant, row, sharedOn, mode, onChanged }) {
  const [target, setTarget] = useState(null);
  const [assistantId, setAssistantId] = useState('');
  const [error, setError] = useState(null);
  const name = row.label || row.vapi_phone_number_id;
  const open = (value) => { setTarget(value); setAssistantId(''); setError(null); };
  const confirm = async (reason) => {
    try {
      const response = await setTenantPhoneNumberInboundMode(tenant.tenant_id, row.id,
        { mode: target, vapiAssistantId: target === 'fixed' ? assistantId.trim() : null, reason });
      toast.success(`${name}: ${INBOUND_MODES.find((m) => m.value === response.data?.mode)?.label || response.data?.mode}`);
      onChanged(row.id, response.data?.mode || target);
      return true;
    } catch (e) {
      setError(errorText(e, 'Could not change the inbound mode'));
      return false;
    }
  };
  return (
    <fieldset className="min-w-[200px]" data-testid={`inbound-mode-${row.id}`}>
      <legend className="sr-only">Inbound mode of {name}</legend>
      <div className="flex flex-wrap gap-1" role="radiogroup" aria-label={`Inbound mode of ${name}`}>
        {INBOUND_MODES.map((m) => {
          const disabled = m.value === 'shared' && !sharedOn;
          return (
            <button key={m.value} type="button" role="radio" aria-checked={mode === m.value} disabled={disabled}
              title={disabled ? SHARED_OFF_REASON : m.help} onClick={() => open(m.value)}
              className={`rounded-md border px-2 py-1 text-xs font-medium disabled:opacity-50 focus-visible:outline focus-visible:outline-2 ${mode === m.value ? 'border-primary bg-primary/10 text-primary' : 'border-border'}`}>
              {m.label}
            </button>
          );
        })}
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">
        {mode ? `Now: ${INBOUND_MODES.find((m) => m.value === mode)?.label || mode}` : 'Now: Fixed assistant'}
        {mode === 'fixed' && row.assistant_name ? ` (${row.assistant_name})` : ''}
        {!sharedOn && <> · {SHARED_OFF_REASON}</>}
      </p>
      <ReasonDialog open={Boolean(target)} onOpenChange={(next) => !next && setTarget(null)}
        title={`Answer ${name} with: ${INBOUND_MODES.find((m) => m.value === target)?.label}?`}
        changes={target === 'shared'
          ? ['The number loses its fixed assistant in Vapi; each call asks NVIP which assistant answers.', `Calls are answered with ${tenant?.name}'s published Inbound SDR configuration.`]
          : [`One of ${tenant?.name}'s own assistants answers every call to this number.`]}
        confirmLabel="Change inbound mode" reasonPlaceholder="Why? It is kept in the platform audit trail." onConfirm={confirm}>
        {target === 'fixed' && (
          <label className="block text-sm font-medium">Vapi assistant id (optional)
            <Input className="mt-1" value={assistantId} onChange={(e) => setAssistantId(e.target.value)}
              placeholder="Blank: the assistant it had before" />
          </label>
        )}
        {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      </ReasonDialog>
    </fieldset>
  );
}

/**
 * Super Admin: the Vapi phone numbers a tenant's admins may attach to its assistants, and how inbound calls are
 * answered. Used by the Phone numbers dialog and the setup wizard's "Phone number" step; `onChanged` gets the rows.
 */
export function PhoneNumbersPanel({ tenant, onChanged }) {
  const [rows, setRows] = useState(null);
  const [form, setForm] = useState({ vapi_phone_number_id: '', label: '' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const [removing, setRemoving] = useState(null);
  const [sharedOn, setSharedOn] = useState(false);
  const [modes, setModes] = useState({});

  useEffect(() => {
    if (!tenant) return undefined;
    let cancelled = false;
    setModes({});
    Promise.resolve().then(() => getTenantSettings(tenant.tenant_id)).then((r) => {
      if (!cancelled) setSharedOn(Boolean((r.data?.features || []).find((f) => f.key === 'shared_assistants')?.enabled));
    }).catch(() => { if (!cancelled) setSharedOn(false); });
    return () => { cancelled = true; };
  }, [tenant]);

  const load = useCallback(async () => {
    try {
      const data = (await listTenantPhoneNumbers(tenant.tenant_id)).data;
      setRows(data);
      onChanged?.(data);
    } catch (e) {
      setError(errorText(e, 'Could not load phone numbers'));
      setRows([]);
    }
  }, [tenant]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!tenant) return;
    setRows(null);
    setError(null);
    setForm({ vapi_phone_number_id: '', label: '' });
    load();
  }, [tenant, load]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const add = async () => {
    if (!form.vapi_phone_number_id.trim()) { setError('A Vapi phone number id is required'); return; }
    setSaving(true);
    setError(null);
    try {
      await addTenantPhoneNumber(tenant.tenant_id, {
        vapi_phone_number_id: form.vapi_phone_number_id.trim(), label: form.label.trim() || null,
      });
      setForm({ vapi_phone_number_id: '', label: '' });
      await load();
    } catch (e) {
      setError(errorText(e, 'Could not add the phone number'));
    } finally {
      setSaving(false);
    }
  };
  const remove = async (row) => {
    try {
      await removeTenantPhoneNumber(tenant.tenant_id, row.id);
      toast.success('Phone number removed');
      await load();
    } catch (e) {
      toast.error(errorText(e, 'Could not remove the phone number'));
    } finally {
      setRemoving(null);
    }
  };

  return (
    <>
          <div className="rounded-lg border border-border overflow-x-auto">
            {!rows ? (
              <div className="flex justify-center py-6"><Loader2 className="w-4 h-4 animate-spin text-primary" /></div>
            ) : rows.length === 0 ? (
              <p className="text-sm text-muted-foreground p-4">
                Nothing given yet: this tenant's admins can't attach any number until you add one.
              </p>
            ) : (
              <Table>
                <TableHeader><TableRow><TableHead>Vapi number id</TableHead><TableHead>Label</TableHead><TableHead>Added</TableHead><TableHead>Inbound calls</TableHead><TableHead /></TableRow></TableHeader>
                <TableBody>
                  {rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell>
                        <code className="text-xs">{row.vapi_phone_number_id}</code>
                        <span className="block text-xs text-muted-foreground">{row.phone_number || 'number not synced yet'}</span>
                      </TableCell>
                      <TableCell className="text-sm">{row.label || '—'}</TableCell>
                      <TableCell className="text-sm">{new Date(row.created_at).toLocaleDateString()}</TableCell>
                      <TableCell>
                        <InboundModeControl tenant={tenant} row={row} sharedOn={sharedOn} mode={modes[row.id] || row.inbound_mode}
                          onChanged={(id, mode) => { setModes((m) => ({ ...m, [id]: mode })); load(); }} />
                      </TableCell>
                      <TableCell className="text-right">
                        <Button variant="ghost" size="icon" aria-label={`Remove ${row.label || row.vapi_phone_number_id}`}
                          onClick={() => setRemoving(row)}><Trash2 className="w-4 h-4" /></Button>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <label className="block text-xs font-medium text-muted-foreground">Vapi phone number id
              <Input value={form.vapi_phone_number_id} onChange={(e) => set({ vapi_phone_number_id: e.target.value })} className="mt-1" />
            </label>
            <label className="block text-xs font-medium text-muted-foreground">Label
              <Input value={form.label} onChange={(e) => set({ label: e.target.value })} className="mt-1" placeholder="Sales line" />
            </label>
          </div>
          {error && <p className="text-xs text-red-600" role="alert">{error}</p>}
          <DialogFooter>
            <Button onClick={add} disabled={saving} className="bg-primary text-primary-foreground">
              {saving && <Loader2 className="w-4 h-4 mr-1 animate-spin" />} Add number
            </Button>
          </DialogFooter>
      <AlertDialog open={Boolean(removing)} onOpenChange={(open) => !open && setRemoving(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove {removing?.label || removing?.vapi_phone_number_id}?</AlertDialogTitle>
            <AlertDialogDescription>
              {tenant?.name}'s admins can no longer attach it. An assistant it is already attached to keeps it in Vapi.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => remove(removing)}>Remove</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

/** Tenants | Admins: the two views of the Customers area, one sidebar entry. */
export function TenantsViewSwitch({ current }) {
  const views = [
    { key: 'tenants', label: 'Tenants', to: '/admin/tenants' },
    { key: 'admins', label: 'Admins', to: '/admin/tenants/admins' },
  ];
  return (
    <nav aria-label="Tenants view" className="inline-flex gap-0.5 rounded-xl border border-border bg-card p-1">
      {views.map((view) => (
        <Link key={view.key} to={view.to} aria-current={view.key === current ? 'page' : undefined}
          className={cn('rounded-lg px-3.5 py-1.5 text-sm transition-colors',
            view.key === current ? 'bg-primary text-primary-foreground font-semibold' : 'text-muted-foreground hover:text-foreground')}>
          {view.label}
        </Link>
      ))}
    </nav>
  );
}

const STATUS_FILTERS = [
  { value: '', label: 'All' },
  { value: 'active', label: 'Active' },
  { value: 'suspended', label: 'Suspended' },
];

/**
 * Super Admin: every tenant, one row each. A row opens the tenant's own page (TenantDetail.jsx), where its
 * settings, people, calling and the suspend / pause / offboard actions live.
 */
export default function TenantsPage() {
  const navigate = useNavigate();
  const [tenants, setTenants] = useState(null);
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  // Readiness counts for the tenants on this page only: {tenant_id: {blocking, recommended}}; null while loading.
  const [readiness, setReadiness] = useState(null);
  const controls = usePlatformControls();
  const crm = useCrmStatus();
  const pausedIds = new Set((controls?.paused_tenants || []).map((row) => row.tenant_id));
  // The server is asked once typing pauses; only the newest request's reply (and its readiness) is shown.
  const search = useDebouncedValue(query.trim());
  const latest = useRef(0);

  const load = useCallback(async () => {
    const asked = ++latest.current;
    try {
      const response = await listAdminTenants({ page, page_size: 25, q: search || undefined, status: statusFilter || undefined });
      if (asked !== latest.current) return;
      const rows = response.data.tenants || [];
      setTenants(rows);
      setTotal(response.data.total || 0);
      setReadiness(null);
      if (rows.length) {
        Promise.resolve().then(() => getTenantsReadiness(rows.map((t) => t.tenant_id)))
          .then((r) => { if (asked === latest.current) setReadiness(r?.data?.tenants || {}); })
          .catch(() => { if (asked === latest.current) setReadiness({}); });
      }
    } catch (e) {
      if (asked !== latest.current) return;
      toast.error(errorText(e, 'Failed to load tenants'));
      setTenants([]);
    }
  }, [page, search, statusFilter]);

  useEffect(() => { load(); }, [load]);

  const pages = Math.max(1, Math.ceil(total / 25));
  const open = (tenant) => navigate(`/admin/tenants/${tenant.tenant_id}`);

  return (
    <div className="max-w-6xl mx-auto space-y-6" data-testid="tenants-page">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl font-semibold flex items-center gap-2"><Building2 className="w-6 h-6 text-primary" /> Tenants</h1>
          <p className="text-sm text-muted-foreground mt-1">Every organisation on the platform and the people who run them. Open one to manage it.</p>
        </div>
        <Button asChild className="bg-primary text-primary-foreground"><Link to="/admin/tenants/new"><Plus className="w-4 h-4 mr-1" /> New tenant</Link></Button>
      </div>

      <TenantsViewSwitch current="tenants" />

      <Card className="card-base p-4">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Input aria-label="Search tenants" placeholder="Search tenant name or ID" value={query}
            onChange={(e) => { setQuery(e.target.value); setPage(1); }} className="max-w-sm" />
          <div role="group" aria-label="Tenant status filter" className="flex flex-wrap gap-1.5">
            {STATUS_FILTERS.map((option) => (
              <Button key={option.value || 'all'} type="button" size="sm" aria-pressed={statusFilter === option.value}
                variant={statusFilter === option.value ? 'default' : 'outline'} className="rounded-full"
                onClick={() => { setStatusFilter(option.value); setPage(1); }}>{option.label}</Button>
            ))}
          </div>
          <Button variant="outline" size="sm" className="ml-auto" onClick={load}><RefreshCw className="w-4 h-4 mr-1" /> Refresh</Button>
        </div>
        {!tenants ? (
          <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-primary" /></div>
        ) : tenants.length === 0 ? (
          <p className="text-sm text-muted-foreground py-8 text-center">{query || statusFilter ? 'No tenants match this search.' : 'No tenants yet.'}</p>
        ) : (
          <div className="rounded-lg border border-border overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Tenant</TableHead><TableHead>Status</TableHead><TableHead>Setup</TableHead><TableHead>Plan</TableHead>
                  <TableHead>CRM</TableHead><TableHead>Users</TableHead><TableHead>Admins</TableHead><TableHead>Dial attempts</TableHead>
                  <TableHead><span className="sr-only">Open</span></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tenants.map((tenant) => (
                  <TableRow key={tenant.tenant_id} data-testid={`tenant-row-${tenant.tenant_id}`}
                    className="cursor-pointer hover:bg-muted/50" onClick={() => open(tenant)}>
                    <TableCell>
                      <Link to={`/admin/tenants/${tenant.tenant_id}`} className="font-medium text-sm hover:underline"
                        onClick={(e) => e.stopPropagation()}>{tenant.name}</Link>
                      <p className="text-xs text-muted-foreground">{tenant.default_timezone}</p>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        <StatusBadge label={statusLabel(tenant.status)} tone={tenant.status === 'active' ? 'good' : 'bad'} />
                        {pausedIds.has(tenant.tenant_id) && <StatusBadge label="Calling paused" tone="warn" />}
                        {tenant.offboarding_started_at && <StatusBadge label="Offboarding" tone="warn" />}
                      </div>
                    </TableCell>
                    <TableCell data-testid={`tenant-readiness-${tenant.tenant_id}`}>
                      {!readiness ? <Loader2 className="w-3 h-3 animate-spin text-muted-foreground" aria-label="Loading readiness" />
                        : <ReadinessBadge summary={readiness[tenant.tenant_id]} />}
                      {tenant.onboarding && !tenant.onboarding.finished && (
                        <Link to={`/admin/tenants/${tenant.tenant_id}/setup`} onClick={(e) => e.stopPropagation()}
                          className="block mt-1 text-xs font-medium text-primary hover:underline">Continue setup</Link>
                      )}
                    </TableCell>
                    <TableCell className="text-sm" data-testid={`tenant-plan-${tenant.tenant_id}`}><PlanCell plan={tenant.plan} /></TableCell>
                    <TableCell data-testid={`tenant-crm-${tenant.tenant_id}`}>{crm ? <CrmBadge row={crm[tenant.tenant_id]} /> : <span className="text-muted-foreground">…</span>}</TableCell>
                    <TableCell className="whitespace-nowrap text-sm">{tenant.active_user_count} active / {tenant.user_count}</TableCell>
                    <TableCell className="text-sm">{tenant.admin_count}</TableCell>
                    <TableCell className="text-sm tabular-nums">{tenant.call_count}</TableCell>
                    <TableCell className="text-right"><ChevronRight className="w-4 h-4 text-muted-foreground inline" aria-hidden="true" /></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
          <span>{total} tenants</span>
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</Button>
            <span>Page {page} of {pages}</span>
            <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage((value) => value + 1)}>Next</Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
