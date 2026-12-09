import { Activity, Building2, CalendarCheck, Megaphone, Phone, Star, Users } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import KpiCard from '@/components/shared/KpiCard';
import ProspectSearchBox from '@/components/dashboard/ProspectSearchBox';
import { PERMISSIONS, roleLabel } from '@/lib/rbac';

/**
 * Dashboard widgets.  Each declares the permission it needs and which group of
 * /api/v1/dashboard data it reads; RoleDashboard renders only the allowed ones.
 * The backend computes a group only for roles that have its permission.
 */

const Section = ({ title, note, children }) => (
  <Card className="card-base p-4 space-y-3">
    <div>
      <h2 className="text-sm font-semibold">{title}</h2>
      {note && <p className="text-xs text-muted-foreground">{note}</p>}
    </div>
    {children}
  </Card>
);

const score = (value) => (value == null ? '—' : `${value}`);
const Empty = ({ children }) => <p className="text-xs text-muted-foreground">{children}</p>;

export const WIDGETS = [
  {
    id: 'platform-stats', title: 'Platform', perm: PERMISSIONS.DASHBOARD_PLATFORM, group: 'platform',
    render: (d) => <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <KpiCard title="Tenants" value={d.tenants.total} icon={Building2} subtitle={`${d.tenants.active} active, ${d.tenants.suspended} suspended`} />
      <KpiCard title="Users" value={Object.values(d.users_by_role).reduce((a, b) => a + b, 0)} icon={Users} />
      <KpiCard title="Calls (30 days)" value={d.calls_last_30_days} icon={Phone} />
    </div>,
  },
  {
    id: 'tenant-kpis', title: 'Your organisation', perm: PERMISSIONS.DASHBOARD_TENANT, group: 'tenant',
    render: (d) => <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <KpiCard title="Users" value={d.kpis.users} icon={Users} />
      <KpiCard title="Calls (30 days)" value={d.kpis.calls_last_30_days} icon={Phone} />
      <KpiCard title="Active campaigns" value={d.kpis.active_campaigns} icon={Megaphone} />
      <KpiCard title="Upcoming meetings" value={d.kpis.upcoming_meetings} icon={CalendarCheck} />
    </div>,
  },
];

/** The widgets `can` allows, in order, that have data from the server. */
export const allowedWidgets = (can, widgets = WIDGETS, data = {}) =>
  widgets.filter((widget) => can(widget.perm) && data[widget.group]);
