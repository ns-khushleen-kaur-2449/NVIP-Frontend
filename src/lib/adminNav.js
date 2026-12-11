import { Activity, BarChart3, Bot, Boxes, Building2, ClipboardList, LayoutDashboard, OctagonPause, ShieldCheck, Users, Wrench } from 'lucide-react';
import { PERMISSIONS, canUseAdmin, hasPermission } from '@/lib/rbac';

/**
 * Tenant administration, listed in Settings → General → Administration. Each item declares the permission it
 * needs. A Super Admin manages tenants and their users in the platform area (PLATFORM_NAV), not here.
 */
export const ADMIN_NAV = [
  { path: '/settings/users', label: 'Users', icon: Users, perm: PERMISSIONS.USERS_VIEW, tenantOnly: true },
];

/** The platform sidebar's groups, in order; every PLATFORM_NAV item names one. */
export const PLATFORM_NAV_GROUPS = ['Monitor', 'Customers', 'Product', 'Safety'];

/** The platform control area (/admin, Super Admin only): its own sidebar, not tenant settings. Listed in sidebar order. */
export const PLATFORM_NAV = [
  { path: '/admin/overview', label: 'Overview', icon: LayoutDashboard, perm: PERMISSIONS.PLATFORM_OVERVIEW_VIEW, group: 'Monitor' },
  { path: '/admin/operations', label: 'Operations', icon: Activity, perm: PERMISSIONS.ADMIN_ACCESS, group: 'Monitor' },
  { path: '/admin/usage', label: 'Usage', icon: BarChart3, perm: PERMISSIONS.ADMIN_ACCESS, group: 'Monitor' },
  // Tenants has two views, Tenants and Admins (/admin/tenants/admins), and each tenant's own page.
  { path: '/admin/tenants', label: 'Tenants', icon: Building2, perm: PERMISSIONS.TENANTS_MANAGE, group: 'Customers' },
  // The shared agent catalog (SDR, Hiring, ...): which agents exist and which tenants may use them (/api/v1/agents).
  { path: '/admin/agent-catalog', label: 'Agent catalog', icon: Boxes, perm: PERMISSIONS.AGENTS_MANAGE, group: 'Product' },
  { path: '/admin/tools', label: 'Tools', icon: Wrench, perm: PERMISSIONS.PLATFORM_TOOLS_MANAGE, group: 'Product' },
  // Controls shows a count of paused items in the sidebar (AdminLayout).
  { path: '/admin/controls', label: 'Controls', icon: OctagonPause, perm: PERMISSIONS.ADMIN_ACCESS, group: 'Safety', badge: 'controls' },
  // Super Admins: your own 2FA and sessions, and the team (was Platform users + Security).
  { path: '/admin/super-admins', label: 'Super Admins', icon: ShieldCheck, perm: PERMISSIONS.ADMIN_ACCESS, group: 'Safety' },
  { path: '/admin/audit-logs', label: 'Audit log', icon: ClipboardList, perm: PERMISSIONS.ADMIN_ACCESS, group: 'Safety' },
];

export const visibleNavItems = (user, items = ADMIN_NAV) => items.filter((item) =>
  (!item.perm || hasPermission(user, item.perm)) && !(item.tenantOnly && canUseAdmin(user)));
