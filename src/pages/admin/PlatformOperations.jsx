import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Loader2, RefreshCw, Wrench } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import ReasonDialog from '@/components/ops/ReasonDialog';
import StatusBadge from '@/components/ops/StatusBadge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { errorText } from '@/components/admin/userBits';
import { getAdminOperations, getOrphans, listTenants, reassignOrphan, retryOperation } from '@/lib/api';

const WORKER_STATES = {
  healthy: { label: 'Healthy', tone: 'good' },
  late: { label: 'Late', tone: 'bad' },
  off: { label: 'Off', tone: 'neutral' },
};
/** The tabs; `?tab=workers` or `?tab=orphans` opens one directly. */
const TABS = ['failures', 'workers', 'orphans'];

const orphanTotal = (orphans) => (orphans.totals
  ? Object.values(orphans.totals).reduce((sum, count) => sum + count, 0) : orphans.items.length);

const stamp = (value) => (value ? new Date(value).toLocaleString() : '—');

const GROUPS = [
  { key: 'jobs', label: 'Failed jobs', short: 'Job' },
  { key: 'webhooks', label: 'Failed webhooks', short: 'Webhook' },
  { key: 'emails', label: 'Failed emails', short: 'Email' },
  { key: 'syncs', label: 'Failed syncs', short: 'Sync' },
];

const TabCount = ({ value, tone }) => <StatusBadge label={String(value)} tone={tone} className="ml-1.5" />;

const tenantName = (tenants, id) => tenants.find((t) => t.tenant_id === id)?.name;

/**
 * Every failure in one table, newest first, with a chip per kind (its real total, even when only the newest are
 * listed). Tenants are named where known; content is never shown, only codes and ids.
 */
function Failures({ data, tenants, onRetry }) {
  const [kind, setKind] = useState('');
  const groups = GROUPS.map((group) => ({
    ...group, items: data.failures[group.key] || [], total: data.failure_counts?.[group.key] ?? (data.failures[group.key] || []).length,
  }));
  const shown = groups.filter((group) => !kind || group.key === kind);
  const items = shown.flatMap((group) => group.items.map((item) => ({ ...item, group: group.short })))
    .sort((x, y) => String(y.occurred_at || '').localeCompare(String(x.occurred_at || '')));
  const cut = shown.filter((group) => group.total > group.items.length);
  return (
    <Card className="card-base p-5 space-y-3" data-testid="failures">
      <div role="group" aria-label="Failure type" className="flex flex-wrap gap-1.5">
        <Button type="button" size="sm" className="rounded-full" aria-pressed={!kind} variant={!kind ? 'default' : 'outline'} onClick={() => setKind('')}>
          All {groups.reduce((sum, group) => sum + group.total, 0)}
        </Button>
        {groups.map((group) => (
          <Button key={group.key} type="button" size="sm" className="rounded-full" aria-pressed={kind === group.key}
            variant={kind === group.key ? 'default' : 'outline'} data-testid={`group-${group.key}`} onClick={() => setKind(group.key)}>
            {group.label} ({group.total})
          </Button>
        ))}
      </div>
      {cut.map((group) => (
        <p key={group.key} className="text-xs text-muted-foreground">{group.label}: showing the newest {group.items.length} of {group.total}.</p>
      ))}
      {items.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : (
        <div className="overflow-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b bg-muted/40"><th className="p-2">Type</th><th className="p-2">Error</th><th className="p-2">Tenant</th><th className="p-2">Call ID</th><th className="p-2">When</th><th className="p-2"><span className="sr-only">Actions</span></th></tr></thead>
            <tbody>
              {items.map((item) => (
                <tr key={`${item.kind}-${item.id}`} className="border-b last:border-0" data-testid={`failure-${item.id}`}>
                  <td className="p-2 text-xs">{item.group}</td>
                  <td className="p-2 font-medium">{item.error_code}</td>
                  <td className="p-2 text-xs">{item.tenant_id
                    ? <Link className="hover:underline" to={`/admin/tenants/${item.tenant_id}`}>{tenantName(tenants, item.tenant_id) || item.tenant_id}</Link>
                    : '—'}</td>
                  <td className="p-2 text-xs">{item.call_id || '—'}</td>
                  <td className="p-2 text-xs whitespace-nowrap">{stamp(item.occurred_at)}</td>
                  <td className="p-2 text-right">{item.retryable && <Button variant="outline" size="sm" onClick={() => onRetry(item)}>Retry</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

function Workers({ workers }) {
  return (
    <Card className="card-base p-5 space-y-3" data-testid="workers">
      {workers.length === 0 ? <p className="text-sm text-muted-foreground">No worker has reported yet.</p> : (
        <div className="overflow-auto rounded-lg border border-border">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b bg-muted/40"><th className="p-2">Worker</th><th className="p-2">Status</th><th className="p-2">Last successful run</th><th className="p-2">Last failure</th><th className="p-2">Error</th></tr></thead>
            <tbody>
              {workers.map((worker) => (
                <tr key={worker.name} className="border-b last:border-0" data-testid={`worker-${worker.name}`}>
                  <td className="p-2 font-medium font-mono text-xs">{worker.name}</td>
                  <td className="p-2"><StatusBadge label={WORKER_STATES[worker.state]?.label || worker.state} tone={WORKER_STATES[worker.state]?.tone || 'neutral'} /></td>
                  <td className="p-2 text-xs">{stamp(worker.last_seen_at)}</td>
                  <td className="p-2 text-xs">{stamp(worker.last_error_at)}</td>
                  <td className="p-2 text-xs">{worker.last_error || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}

/** Records whose owner could not be resolved. Only a person assigns one, after typing its id; nothing does it by itself. */
function Orphans({ orphans, tenants, onDone }) {
  const [record, setRecord] = useState(null);
  const [tenantId, setTenantId] = useState('');
  const [typed, setTyped] = useState('');

  const open = (item) => { setRecord(item); setTenantId(''); setTyped(''); };
  const confirm = async (reason) => {
    try {
      await reassignOrphan(record.type, record.id, { tenant_id: tenantId, confirm_record_id: typed.trim(), reason });
      toast.success('Record reassigned');
      setRecord(null);
      await onDone();
      return true;
    } catch (e) {
      toast.error(errorText(e, 'Could not reassign this record'));
      return false;
    }
  };

  return (
    <Card className="card-base p-5 space-y-3" data-testid="orphans">
      <h2 className="font-semibold">Records with no tenant ({orphanTotal(orphans)})</h2>
      {orphanTotal(orphans) > orphans.items.length && <p className="text-xs text-muted-foreground">Showing the newest {orphans.items.length}.</p>}
      <p className="text-xs text-muted-foreground">Tenants can't see these. They stay as they are until someone checks and reassigns them.</p>
      {orphans.items.length === 0 ? <p className="text-sm text-muted-foreground">None.</p> : (
        <div className="overflow-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left border-b"><th className="p-2">Type</th><th className="p-2">ID</th><th className="p-2">Created</th><th className="p-2">Why it has no owner</th><th className="p-2" /></tr></thead>
            <tbody>
              {orphans.items.map((item) => (
                <tr key={`${item.type}-${item.id}`} className="border-b last:border-0" data-testid={`orphan-${item.id}`}>
                  <td className="p-2 font-medium">{item.label}{item.has_transcript ? ' · transcript' : ''}{item.has_recording ? ' · recording' : ''}</td>
                  <td className="p-2 text-xs break-all">{item.id}</td>
                  <td className="p-2 text-xs">{item.created_at ? `${String(item.created_at).slice(0, 19).replace('T', ' ')}${item.type === 'csv_batch' ? '' : ' UTC'}` : '—'}</td>
                  <td className="p-2 text-xs">{item.reason}</td>
                  <td className="p-2 text-right"><Button variant="outline" size="sm" onClick={() => open(item)}>Reassign</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <ReasonDialog open={Boolean(record)} onOpenChange={(isOpen) => !isOpen && setRecord(null)} title={record ? `Reassign ${record.label} ${record.id}?` : ''}
        description="Only do this once you have verified who owns it. The tenant will be able to see this record." confirmLabel="Reassign"
        canConfirm={Boolean(tenantId) && typed.trim() === record?.id} reasonPlaceholder="How did you verify the owner? It is kept in the platform audit trail." onConfirm={confirm}>
        <Select value={tenantId} onValueChange={setTenantId}>
          <SelectTrigger aria-label="New owner"><SelectValue placeholder="Choose the tenant" /></SelectTrigger>
          <SelectContent>{tenants.filter((t) => t.status === 'active').map((t) => <SelectItem key={t.tenant_id} value={t.tenant_id}>{t.name}</SelectItem>)}</SelectContent>
        </Select>
        <label className="block text-xs font-medium text-muted-foreground">Type the record's ID to confirm
          <Input className="mt-1" value={typed} onChange={(e) => setTyped(e.target.value)} />
        </label>
      </ReasonDialog>
    </Card>
  );
}

/**
 * Failures, workers and records with no tenant, one tab each. Codes and ids only, never content. The sidebar's
 * Overview links here for job health; this is the one place worker status is listed.
 */
export default function OperationsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'failures';
  const openTab = (key) => setSearchParams(key === 'failures' ? {} : { tab: key }, { replace: true });
  const [data, setData] = useState(null);
  const [orphans, setOrphans] = useState({ items: [] });
  const [tenants, setTenants] = useState([]);
  const [retrying, setRetrying] = useState(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const [operations, found] = await Promise.all([getAdminOperations(), getOrphans()]);
      setData(operations.data);
      setOrphans(found?.data || { items: [] });
    } catch (e) { setError(errorText(e, 'Could not load operations')); }
  }, []);
  useEffect(() => {
    load();
    Promise.resolve(listTenants()).then((r) => setTenants(r?.data?.tenants || [])).catch(() => setTenants([]));
  }, [load]);

  const retry = async (reason) => {
    try {
      await retryOperation(retrying.kind, retrying.id, reason);
      toast.success('Queued to run again');
      setRetrying(null);
      await load();
      return true;
    } catch (e) {
      toast.error(errorText(e, 'Could not retry this'));
      return false;
    }
  };

  return (
    <div className="max-w-6xl space-y-6" data-testid="operations-page">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-semibold flex items-center gap-2"><Wrench className="w-6 h-6 text-primary" /> Operations</h1>
          <p className="text-sm text-muted-foreground mt-1">What failed, where and when. No message or call content is shown.</p>
        </div>
        <Button variant="outline" size="sm" onClick={load}><RefreshCw className="w-4 h-4 mr-1" /> Refresh</Button>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!data && !error && <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin" /></div>}
      {data && (() => {
        const failureTotal = GROUPS.reduce((sum, { key }) => sum + (data.failure_counts?.[key] ?? data.failures[key].length), 0);
        const healthy = data.workers.filter((worker) => worker.state === 'healthy').length;
        const orphanCount = orphanTotal(orphans);
        return (
          <Tabs value={tab} onValueChange={openTab}>
            <TabsList className="h-auto flex-wrap justify-start">
              <TabsTrigger value="failures">Failures <TabCount value={failureTotal} tone={failureTotal ? 'warn' : 'good'} /></TabsTrigger>
              <TabsTrigger value="workers">Workers <TabCount value={`${healthy}/${data.workers.length}`} tone={healthy === data.workers.length ? 'good' : 'bad'} /></TabsTrigger>
              <TabsTrigger value="orphans">Records with no tenant <TabCount value={orphanCount} tone={orphanCount ? 'warn' : 'neutral'} /></TabsTrigger>
            </TabsList>
            <TabsContent value="failures" className="mt-4"><Failures data={data} tenants={tenants} onRetry={setRetrying} /></TabsContent>
            <TabsContent value="workers" className="mt-4">
              <Workers workers={data.workers} />
              <p className="mt-2 text-xs text-muted-foreground">A worker turns Late when it hasn't reported on time. Errors show their type only, never provider text.</p>
            </TabsContent>
            <TabsContent value="orphans" className="mt-4"><Orphans orphans={orphans} tenants={tenants} onDone={load} /></TabsContent>
            <p className="mt-4 text-xs text-muted-foreground">Who retried or reassigned what is in the <Link className="underline" to="/admin/audit-logs">audit log</Link>.</p>
          </Tabs>
        );
      })()}
      <ReasonDialog open={Boolean(retrying)} onOpenChange={(open) => !open && setRetrying(null)} title="Run this again?"
        description="It goes back in the queue and the normal worker picks it up." confirmLabel="Retry"
        reasonPlaceholder="Why? It is kept in the platform audit trail." onConfirm={retry} />
    </div>
  );
}
