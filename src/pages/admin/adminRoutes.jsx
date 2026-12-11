import { Navigate, Route, useLocation } from 'react-router-dom';
import SuperAdminRoute from '@/components/auth/SuperAdminRoute';
import AdminLayout from '@/components/layout/AdminLayout';
import AdminOverviewPage from '@/pages/admin/Overview';
import AgentCatalogPage from '@/pages/admin/AgentsAdmin';
import AdminToolsPage from '@/pages/admin/Tools';
import TenantsAdminPage from '@/pages/admin/Tenants';
import TenantSetupPage from '@/pages/admin/TenantSetup';
import TenantDetailPage from '@/pages/admin/TenantDetail';
import SuperAdminsPage from '@/pages/admin/SuperAdmins';
import TenantAdminsPage from '@/pages/admin/TenantAdmins';
import AdminAuditLogsPage from '@/pages/admin/AuditLogs';
import ControlsPage from '@/pages/admin/Controls';
import OperationsPage from '@/pages/admin/PlatformOperations';
import UsagePage from '@/pages/admin/Usage';

/**
 * The platform control area: /admin -> /admin/overview; Super Admin only (SuperAdminRoute). Every page calls /api/admin only;
 * the backend checks every request.
 */

/** The old Tenant admins address now opens the Admins view of Tenants; its filters (?tenant_id=) carry over. */
function ToTenantAdmins() {
  const { search } = useLocation();
  return <Navigate to={`/admin/tenants/admins${search}`} replace />;
}
export function adminRoutes() {
  return (
    <Route key="admin" path="/admin" element={<SuperAdminRoute><AdminLayout /></SuperAdminRoute>}>
      <Route index element={<Navigate to="/admin/overview" replace />} />
      <Route path="overview" element={<AdminOverviewPage />} />
      <Route path="tenants" element={<TenantsAdminPage />} />
      {/* The setup wizard: start a tenant, or continue its setup (resumes at the saved step). */}
      <Route path="tenants/new" element={<TenantSetupPage />} />
      <Route path="tenants/:tenantId/setup" element={<TenantSetupPage />} />
      {/* Tenants | Admins: one sidebar entry, two views. */}
      <Route path="tenants/admins" element={<TenantAdminsPage />} />
      <Route path="tenant-users" element={<ToTenantAdmins />} />
      {/* One tenant: tabs for setup, limits, calling, people, usage and activity, and the danger zone. */}
      <Route path="tenants/:tenantId" element={<TenantDetailPage />} />
      {/* Super Admins: your own 2FA and sessions, and the team. The old Platform users and Security pages open it. */}
      <Route path="super-admins" element={<SuperAdminsPage />} />
      <Route path="users" element={<Navigate to="/admin/super-admins" replace />} />
      <Route path="security" element={<Navigate to="/admin/super-admins" replace />} />
      {/* CRM status is a column on Tenants and a card on each tenant's page now. */}
      <Route path="integrations" element={<Navigate to="/admin/tenants" replace />} />
      <Route path="operations" element={<OperationsPage />} />
      <Route path="usage" element={<UsagePage />} />
      <Route path="controls" element={<ControlsPage />} />
      <Route path="audit-logs" element={<AdminAuditLogsPage />} />
      {/* The shared agent catalog (SDR, Hiring, ...): /api/v1/agents, which the backend opens to a Super Admin. */}
      <Route path="agent-catalog" element={<AgentCatalogPage />} />
      <Route path="tools" element={<AdminToolsPage />} />
      <Route path="*" element={<Navigate to="/admin/overview" replace />} />
    </Route>
  );
}
