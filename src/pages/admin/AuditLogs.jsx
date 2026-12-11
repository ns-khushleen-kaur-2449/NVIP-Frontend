import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowRight, ClipboardList, RefreshCw } from 'lucide-react';
import { getAdminAuditLogs, listPlatformUsers, listTenants } from '@/lib/api';
import { errorText } from '@/components/admin/userBits';
import StatusBadge from '@/components/ops/StatusBadge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const PAGE_SIZE = 25;
const pretty = (value) => (value ? new Date(value).toLocaleString() : '—');
const OUTCOME_TONES = { success: 'good', failure: 'bad', denied: 'warn' };

/** "tool.tenant_access.update" -> "Tool tenant access update"; the code itself is shown beneath it. */
export const actionLabel = (action) => {
  const words = String(action || '').replace(/[._]/g, ' ').trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : '—';
};

// Date presets: a start relative to now (the backend takes ISO times); "custom" shows the two pickers.
const PRESETS = [
  { value: '', label: 'Any time' },
  { value: 'today', label: 'Today' },
  { value: '7d', label: 'Last 7 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom…' },
];
function presetStart(preset, now = new Date()) {
  if (preset === 'today') { const start = new Date(now); start.setHours(0, 0, 0, 0); return start.toISOString(); }
  if (preset === '7d') return new Date(now.getTime() - 7 * 86400000).toISOString();
  if (preset === '30d') return new Date(now.getTime() - 30 * 86400000).toISOString();
  return '';
}

const show = (value) => (value === undefined ? '—' : value === null ? 'empty' : typeof value === 'object' ? JSON.stringify(value) : String(value));

/** The fields whose value differs between before and after, in the order they first appear. */
export function changedFields(before, after) {
  const from = before && typeof before === 'object' ? before : {};
  const to = after && typeof after === 'object' ? after : {};
  const keys = [...new Set([...Object.keys(from), ...Object.keys(to)])];
  return keys.filter((key) => JSON.stringify(from[key]) !== JSON.stringify(to[key]))
    .map((key) => ({ key, before: from[key], after: to[key] }));
}

function EventPanel({ item, who, onClose }) {
  const changes = item ? changedFields(item.before, item.after) : [];
  return (
    <Sheet open={Boolean(item)} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto" data-testid="audit-event-panel">
        {item && (
          <>
            <SheetHeader>
              <SheetTitle>{actionLabel(item.action)}</SheetTitle>
              <SheetDescription>{pretty(item.created_at)} · {who(item)}</SheetDescription>
            </SheetHeader>
            <div className="mt-5 space-y-5 text-sm">
              <dl className="grid grid-cols-[110px_1fr] gap-x-3 gap-y-1.5">
                <dt className="text-muted-foreground">Action</dt><dd className="font-mono text-xs break-all">{item.action}</dd>
                <dt className="text-muted-foreground">Resource</dt><dd className="break-all">{item.resource_type}{item.resource_id ? ` · ${item.resource_id}` : ''}</dd>
                <dt className="text-muted-foreground">Tenant</dt><dd>{item.tenant_name || item.tenant_id || 'Platform'}</dd>
                <dt className="text-muted-foreground">Outcome</dt><dd><StatusBadge label={item.outcome} tone={OUTCOME_TONES[item.outcome] || 'neutral'} /></dd>
                <dt className="text-muted-foreground">IP address</dt><dd>{item.ip_address || '—'}</dd>
              </dl>
              <section>
                <h3 className="font-semibold">Reason</h3>
                <p className="mt-1 whitespace-pre-wrap">{item.reason || '—'}</p>
              </section>
              <section>
                <h3 className="font-semibold">What changed</h3>
                {changes.length === 0 ? <p className="mt-1 text-muted-foreground">No field changed.</p> : (
                  <ul className="mt-2 divide-y divide-border rounded-lg border border-border" data-testid="audit-changes">
                    {changes.map((change) => (
                      <li key={change.key} className="px-3 py-2">
                        <p className="text-xs font-medium text-muted-foreground">{change.key.replace(/_/g, ' ')}</p>
                        <p className="mt-0.5 flex flex-wrap items-center gap-1.5 break-all">
                          <span className="rounded bg-red-500/10 px-1.5 text-red-700 dark:text-red-300 line-through decoration-1">{show(change.before)}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-muted-foreground" aria-label="changed to" />
                          <span className="rounded bg-emerald-500/10 px-1.5 text-emerald-700 dark:text-emerald-300">{show(change.after)}</span>
                        </p>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <details>
                <summary className="cursor-pointer text-xs font-medium text-muted-foreground">Raw before and after</summary>
                <div className="mt-2 grid gap-2">
                  <pre className="max-h-48 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(item.before || {}, null, 2)}</pre>
                  <pre className="max-h-48 overflow-auto rounded bg-muted p-2 text-xs">{JSON.stringify(item.after || {}, null, 2)}</pre>
                </div>
              </details>
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

const EMPTY = { action: '', actor_user_id: '', tenant_id: '', resource_type: '', outcome: '', preset: '', date_from: '', date_to: '', sort: 'newest' };

/**
 * Every administrative change, newest first. People and tenants are picked by name (Super Admins and tenants from
 * their own lists); a row opens a side panel with the reason and the fields that changed, before and after.
 * ?tenant_id= (from a tenant's Activity tab) opens it already filtered to that tenant.
 */
export default function AdminAuditLogsPage() {
  const [searchParams] = useSearchParams();
  const linkedTenant = searchParams.get('tenant_id') || '';
  const [filters, setFilters] = useState({ ...EMPTY, tenant_id: linkedTenant });
  const [applied, setApplied] = useState(linkedTenant ? { tenant_id: linkedTenant } : {});
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [opened, setOpened] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [people, setPeople] = useState([]);
  const [tenants, setTenants] = useState([]);

  useEffect(() => {
    Promise.resolve().then(() => listPlatformUsers({ page: 1, page_size: 100 })).then((r) => setPeople(r?.data?.users || [])).catch(() => setPeople([]));
    Promise.resolve().then(() => listTenants()).then((r) => setTenants(r?.data?.tenants || [])).catch(() => setTenants([]));
  }, []);
  const names = useMemo(() => Object.fromEntries(people.map((person) => [person.id, person.name])), [people]);
  const who = (item) => names[item.actor_user_id] || `${(item.actor_role || 'user').replace(/_/g, ' ')} #${item.actor_user_id ?? '—'}`;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = { page, page_size: PAGE_SIZE };
      Object.entries(applied).forEach(([key, value]) => { if (value) params[key] = value; });
      const response = await getAdminAuditLogs(params);
      setResult(response.data);
    } catch (err) {
      setError(errorText(err, 'Could not load audit logs'));
    } finally {
      setLoading(false);
    }
  }, [applied, page]);

  useEffect(() => { load(); }, [load]);
  const set = (key) => (event) => setFilters((old) => ({ ...old, [key]: event.target.value }));
  const apply = (event) => {
    event.preventDefault();
    const { preset, ...rest } = filters;
    const next = Object.fromEntries(Object.entries(rest).filter(([key, value]) => key === 'sort' || String(value).trim()));
    if (preset === 'custom') {
      if (filters.date_from) next.date_from = new Date(filters.date_from).toISOString();
      if (filters.date_to) next.date_to = new Date(filters.date_to).toISOString();
    } else {
      delete next.date_from;
      delete next.date_to;
      if (preset) next.date_from = presetStart(preset);
    }
    setPage(1);
    setApplied(next);
  };
  const clear = () => { setFilters(EMPTY); setPage(1); setApplied({}); };
  const pages = Math.max(1, Math.ceil((result?.total || 0) / PAGE_SIZE));
  const select = 'h-9 rounded-md border border-input bg-background px-3 text-sm';

  return (
    <div className="max-w-7xl mx-auto space-y-6" data-testid="admin-audit-logs">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-semibold flex items-center gap-2"><ClipboardList className="h-6 w-6 text-primary" /> Audit log</h1>
          <p className="text-sm text-muted-foreground mt-1">Every administrative change, who made it and why. Open a row for what changed.</p>
        </div>
        <Button variant="outline" onClick={load} disabled={loading}><RefreshCw className={`w-4 h-4 mr-2 ${loading ? 'animate-spin' : ''}`} />Refresh</Button>
      </div>

      <Card className="card-base p-4">
        <form className="flex flex-wrap items-end gap-3" onSubmit={apply}>
          <Input aria-label="Action" placeholder="Search action (e.g. tenant.suspend)" value={filters.action} onChange={set('action')} className="w-full sm:w-64" />
          <select aria-label="Person" className={select} value={filters.actor_user_id} onChange={set('actor_user_id')}>
            <option value="">Anyone</option>
            {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
          <select aria-label="Tenant" className={`${select} max-w-[220px]`} value={filters.tenant_id} onChange={set('tenant_id')}>
            <option value="">All tenants</option>
            {filters.tenant_id && !tenants.some((t) => t.tenant_id === filters.tenant_id) && <option value={filters.tenant_id}>This tenant</option>}
            {tenants.map((tenant) => <option key={tenant.tenant_id} value={tenant.tenant_id}>{tenant.name}</option>)}
          </select>
          <select aria-label="Outcome" className={select} value={filters.outcome} onChange={set('outcome')}>
            <option value="">All outcomes</option><option value="success">Success</option><option value="failure">Failed</option><option value="denied">Denied</option>
          </select>
          <select aria-label="When" className={select} value={filters.preset} onChange={set('preset')}>
            {PRESETS.map((preset) => <option key={preset.value || 'any'} value={preset.value}>{preset.label}</option>)}
          </select>
          {filters.preset === 'custom' && (
            <>
              <Input aria-label="From date" type="datetime-local" value={filters.date_from} onChange={set('date_from')} className="w-auto" />
              <Input aria-label="To date" type="datetime-local" value={filters.date_to} onChange={set('date_to')} className="w-auto" />
            </>
          )}
          <Input aria-label="Resource type" placeholder="Resource type" value={filters.resource_type} onChange={set('resource_type')} className="w-36" />
          <select aria-label="Sort order" className={select} value={filters.sort} onChange={set('sort')}><option value="newest">Newest first</option><option value="oldest">Oldest first</option></select>
          <Button type="submit">Apply filters</Button>
          <Button type="button" variant="ghost" onClick={clear}>Clear</Button>
        </form>
      </Card>

      {error && <Card role="alert" className="p-4 border-destructive text-sm">{error}</Card>}
      <Card className="card-base p-3">
        {loading && !result ? <p className="py-8 text-center text-sm text-muted-foreground">Loading audit logs…</p> : result?.items?.length ? (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>What</TableHead><TableHead>Tenant</TableHead><TableHead>Outcome</TableHead><TableHead><span className="sr-only">Details</span></TableHead></TableRow></TableHeader>
              <TableBody>
                {result.items.map((item) => (
                  <TableRow key={item.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setOpened(item)} data-testid={`audit-row-${item.id}`}>
                    <TableCell className="whitespace-nowrap text-sm">{pretty(item.created_at)}</TableCell>
                    <TableCell className="text-sm">{who(item)}</TableCell>
                    <TableCell>
                      <p className="text-sm font-medium">{actionLabel(item.action)}</p>
                      <p className="font-mono text-xs text-muted-foreground">{item.action}</p>
                    </TableCell>
                    <TableCell className="text-sm">{item.tenant_id
                      ? <Link to={`/admin/tenants/${item.tenant_id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">{item.tenant_name || 'Tenant'}</Link>
                      : 'Platform'}</TableCell>
                    <TableCell><StatusBadge label={item.outcome} tone={OUTCOME_TONES[item.outcome] || 'neutral'} /></TableCell>
                    <TableCell className="text-right">
                      <Button variant="link" size="sm" onClick={(e) => { e.stopPropagation(); setOpened(item); }}>View</Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        ) : !loading ? <p className="py-10 text-center text-sm text-muted-foreground">No audit events match these filters.</p> : null}
        <div className="mt-3 flex items-center justify-between text-sm text-muted-foreground">
          <span>{result ? `${result.total} event${result.total === 1 ? '' : 's'}` : ''}</span>
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1 || loading} onClick={() => setPage((value) => value - 1)}>Previous</Button>
            <span>Page {page} of {pages}</span>
            <Button variant="outline" size="sm" disabled={page >= pages || loading} onClick={() => setPage((value) => value + 1)}>Next</Button>
          </div>
        </div>
      </Card>

      <EventPanel item={opened} who={who} onClose={() => setOpened(null)} />
    </div>
  );
}
