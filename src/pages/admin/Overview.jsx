import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity, AlertTriangle, Building2, CheckCircle2, ChevronDown, ChevronRight, LayoutDashboard, PauseCircle, RefreshCw,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import StatusBadge from '@/components/ops/StatusBadge';
import { errorText } from '@/components/admin/userBits';
import { getAdminAuditLogs, getAdminOverview } from '@/lib/api';
import { DEFAULT_PERIOD, periodRange } from '@/components/admin/PeriodPicker';

const TILES = [
  { key: 'total', label: 'Tenants', icon: Building2 },
  { key: 'active', label: 'Active', icon: CheckCircle2 },
  { key: 'suspended', label: 'Suspended', icon: PauseCircle },
];

// This month at a glance; the Usage page has every period and the per-tenant table.
const USAGE = [
  { key: 'calls', label: 'Dial attempts' },
  { key: 'connected', label: 'Connected' },
  { key: 'minutes', label: 'Minutes' },
  { key: 'cost', label: 'Provider cost', format: (value) => (value === null || value === undefined ? 'Unknown' : `$${value.toFixed(2)}`) },
];

// Where each alert is fixed. Failures go to Operations; codes not listed have no page to fix them from.
const ALERT_LINKS = {
  platform_paused: '/admin/controls', tenants_paused: '/admin/controls', limit_warnings: '/admin/usage', limit_warnings_calls: '/admin/usage',
  workers_late: '/admin/operations?tab=workers',
  failed_webhooks: '/admin/operations', failed_emails: '/admin/operations', failed_syncs: '/admin/operations', failed_jobs: '/admin/operations',
  // CALL_CONTEXT_KEYS missing or weak: the agent catalog's health check names it (Super Admin only).
  call_context_key_weak: '/admin/agent-catalog', call_context_key_not_set: '/admin/agent-catalog',
};
const DEMO = 'demo_platform_failure';
const isDemo = (alert) => alert.code.startsWith(DEMO);

/**
 * The backend sends one alert per failed Book a Demo booking (up to 10, then a "more" alert). Shown as one line with a
 * total, critical first, so other problems aren't pushed out of view; its bookings open below it.
 */
export function groupAlerts(alerts) {
  const demos = alerts.filter(isDemo);
  const rest = alerts.filter((alert) => !isDemo(alert));
  const list = [...rest];
  if (demos.length) {
    const bookings = demos.filter((alert) => alert.code !== `${DEMO}s_more`);
    const more = demos.find((alert) => alert.code === `${DEMO}s_more`)?.count || 0;
    list.push({
      code: 'demo_platform_failures', severity: 'critical', count: bookings.length + more, details: bookings.map((alert) => alert.label),
      label: "Book a Demo bookings failed on NVIP's side; each demo was given back to the customer",
    });
  }
  const rank = (alert) => (alert.severity === 'critical' ? 0 : 1);
  return list.sort((x, y) => rank(x) - rank(y));
}

function AlertRow({ alert }) {
  const [open, setOpen] = useState(false);
  const critical = alert.severity === 'critical';
  const link = ALERT_LINKS[alert.code];
  return (
    <li className="py-2.5" data-testid={`alert-${alert.code}`}>
      <div className="flex items-start gap-3 text-sm">
        <span aria-hidden="true" className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${critical ? 'bg-red-500' : 'bg-amber-500'}`} />
        <span className={`flex-1 min-w-0 ${critical ? 'font-medium' : ''}`}>
          <span className="sr-only">{critical ? 'Critical: ' : 'Warning: '}</span>
          {alert.label}{alert.count ? ` (${alert.count})` : ''}
        </span>
        {alert.details?.length > 0 && (
          <Button variant="ghost" size="sm" className="h-7 px-2" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
            {open ? <ChevronDown className="w-4 h-4 mr-1" /> : <ChevronRight className="w-4 h-4 mr-1" />}{open ? 'Hide' : 'Show'}
          </Button>
        )}
        {link && <Link className="text-xs font-semibold text-primary hover:underline shrink-0 mt-0.5" to={link}>Open</Link>}
      </div>
      {open && (
        <ul className="mt-2 ml-5 space-y-1 text-xs text-muted-foreground list-disc pl-4">
          {alert.details.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
    </li>
  );
}

function RecentActivity() {
  const [items, setItems] = useState(null);
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => getAdminAuditLogs({ page: 1, page_size: 5, sort: 'newest' }))
      .then((r) => { if (!cancelled) setItems(r?.data?.items || []); })
      .catch(() => { if (!cancelled) setItems([]); });
    return () => { cancelled = true; };
  }, []);
  return (
    <Card className="card-base p-5" data-testid="overview-activity">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold">Recent admin activity</h2>
        <Link to="/admin/audit-logs" className="text-xs font-semibold text-primary hover:underline">Audit log</Link>
      </div>
      {!items ? <Skeleton className="h-16 mt-3" /> : items.length === 0 ? <p className="text-sm text-muted-foreground mt-2">Nothing recorded yet.</p> : (
        <ul className="mt-2 divide-y divide-border">
          {items.map((item) => (
            <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="font-mono text-xs">{item.action}</span>
                {item.tenant_name && <span className="text-muted-foreground"> · {item.tenant_name}</span>}
              </span>
              <span className="text-xs text-muted-foreground">{item.created_at ? new Date(item.created_at).toLocaleString() : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/**
 * The Super Admin's landing page: what needs attention first (critical before warning, each with where to fix it),
 * then tenant counts, a one-line system status and this month's numbers. Worker detail lives on Operations and
 * usage by period on Usage, so neither is repeated here.
 */
export default function AdminOverviewPage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setData((await getAdminOverview(DEFAULT_PERIOD)).data);
    } catch (e) {
      setError(errorText(e, 'Could not load the overview'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const counts = data?.tenants;
  const alerts = groupAlerts(data?.alerts || []);
  const workers = data?.health?.workers || [];
  const late = workers.filter((worker) => worker.state === 'late').length;
  const healthy = workers.filter((worker) => worker.state === 'healthy').length;

  return (
    <div className="max-w-6xl space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-2xl font-semibold flex items-center gap-2">
            <LayoutDashboard className="w-6 h-6 text-primary" /> Overview
          </h1>
          <p className="text-sm text-muted-foreground mt-1">What needs you first, then the platform at a glance.</p>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading}>
          <RefreshCw className={`w-4 h-4 mr-1 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </Button>
      </div>

      {error && (
        <Card className="card-base p-4 flex items-start gap-3 border-destructive/40" role="alert" data-testid="overview-error">
          <AlertTriangle className="w-5 h-5 text-destructive shrink-0 mt-0.5" />
          <div className="flex-1 text-sm">
            <p className="font-medium">The overview could not be loaded</p>
            <p className="text-muted-foreground">{error}</p>
          </div>
          <Button variant="outline" size="sm" onClick={load}>Try again</Button>
        </Card>
      )}

      {data && (
        <Card className="card-base p-5" data-testid="overview-alerts">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="font-semibold flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> Needs attention</h2>
            {alerts.length > 0 && <StatusBadge label={String(alerts.length)} tone={alerts.some((a) => a.severity === 'critical') ? 'bad' : 'warn'} />}
          </div>
          {alerts.length === 0
            ? <p className="text-sm text-muted-foreground mt-2 flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" /> Nothing needs attention.</p>
            : <ul className="mt-1 divide-y divide-border">{alerts.map((alert) => <AlertRow key={alert.code} alert={alert} />)}</ul>}
        </Card>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {TILES.map(({ key, label, icon: Icon }) => (
          <Card key={key} className="card-base p-5" data-testid={`overview-${key}`}>
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Icon className="w-4 h-4" /> {label}
            </div>
            {loading && !counts
              ? <Skeleton className="h-9 w-16 mt-2" aria-label="Loading" />
              : <p className="font-display text-3xl font-semibold mt-1 tabular-nums">{counts ? counts[key] : '—'}</p>}
          </Card>
        ))}
        <Card className="card-base p-5" data-testid="overview-health">
          <div className="flex items-center gap-2 text-sm text-muted-foreground"><Activity className="w-4 h-4" /> System</div>
          {data && (
            <>
              <p className={`mt-2 text-sm font-medium ${late ? 'text-destructive' : ''}`}>
                {workers.length === 0 ? 'No worker has reported yet'
                  : late ? `${late} of ${workers.length} workers late` : `All ${healthy} workers Healthy`}
              </p>
              <Link to="/admin/operations?tab=workers" className="text-xs font-semibold text-primary hover:underline">Workers</Link>
            </>
          )}
        </Card>
      </div>

      {data && (
        <div>
          <div className="flex flex-wrap items-end justify-between gap-3 mb-3">
            <div>
              <h2 className="font-semibold">{data.period?.label || 'This month'}</h2>
              <p className="text-xs text-muted-foreground" data-testid="overview-period">{periodRange(data.period)}</p>
            </div>
            <Link to="/admin/usage" className="text-xs font-semibold text-primary hover:underline">Usage by tenant and period</Link>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {USAGE.map(({ key, label, format }) => (
              <Card key={key} className="card-base p-5" data-testid={`overview-usage-${key}`}>
                <p className="text-sm text-muted-foreground">{label}</p>
                <p className="font-display text-2xl font-semibold mt-1 tabular-nums">{format ? format(data.usage?.[key]) : data.usage?.[key] ?? '—'}</p>
              </Card>
            ))}
          </div>
        </div>
      )}

      {data && <RecentActivity />}
    </div>
  );
}
