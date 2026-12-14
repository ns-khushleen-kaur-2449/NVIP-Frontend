/** Users, tenants, invitations and the Super Admin platform control area. Re-exported by lib/api (index.js): import from '@/lib/api'. */
import { api, withoutRole } from './client';

// ── Admin: users and tenants ──
export const listAdminUsers = (params) => api.get('/api/users', { params });
export const updateAdminUser = (id, data) => api.patch(`/api/users/${id}`, withoutRole(data));
export const deactivateUser = (id) => api.post(`/api/users/${id}/deactivate`);
export const reactivateUser = (id) => api.post(`/api/users/${id}/reactivate`);
export const listTenants = () => api.get('/api/admin/tenants/all');
export const listAdminTenants = (params) => api.get('/api/admin/tenants', { params });
/**
 * One tenant's row from the tenant list (the list's search matches the tenant id), for the tenant page.
 * Resolves to null when no tenant has this id.
 */
export const getAdminTenant = async (tenantId) => {
  const response = await api.get('/api/admin/tenants', { params: { q: tenantId, page: 1, page_size: 5 } });
  return (response.data?.tenants || []).find((tenant) => tenant.tenant_id === tenantId) || null;
};
export const createTenantWithAdmin = (data) => api.post('/api/admin/tenants/with-admin', data);
// The setup wizard: create the tenant (its progress recorded), read and save where the wizard is.
export const createTenant = (data) => api.post('/api/admin/tenants', data);
export const getTenantOnboarding = (id) => api.get(`/api/admin/tenants/${id}/onboarding`);
export const saveTenantOnboarding = (id, step, completed) => api.put(`/api/admin/tenants/${id}/onboarding`, { step, completed });
// Readiness: one tenant's items, or {blocking, recommended} counts for a page of tenants (at most 100).
export const getTenantReadiness = (id) => api.get(`/api/admin/tenants/${id}/readiness`);
export const getTenantsReadiness = (ids) => api.get('/api/admin/tenants/readiness',
  { params: new URLSearchParams(ids.map((id) => ['tenant_id', id])) });
// Invite links (no email: the link is shown once to copy and share by hand).
export const createInvitation = (data) => api.post('/api/v1/invitations', withoutRole(data));
export const listInvitations = () => api.get('/api/v1/invitations');
export const resendInvitation = (id) => api.post(`/api/v1/invitations/${id}/resend`);
export const revokeInvitation = (id) => api.post(`/api/v1/invitations/${id}/revoke`);
export const createTenantInvitation = (tenantId, data) => api.post(`/api/admin/tenants/${tenantId}/invitations`, withoutRole(data));
export const listTenantInvitations = (tenantId) => api.get(`/api/admin/tenants/${tenantId}/invitations`);
export const resendTenantInvitation = (tenantId, id) => api.post(`/api/admin/tenants/${tenantId}/invitations/${id}/resend`);
export const revokeTenantInvitation = (tenantId, id) => api.post(`/api/admin/tenants/${tenantId}/invitations/${id}/revoke`);
// Public (no sign-in): the invite page.
export const getInvitation = (token) => api.get(`/api/v1/invitations/${encodeURIComponent(token)}`);
export const acceptInvitation = (token, password) => api.post(`/api/v1/invitations/${encodeURIComponent(token)}/accept`, { password });
// A reason is required; it is kept in the admin audit trail.
export const suspendTenant = (id, reason) => api.post(`/api/admin/tenants/${id}/suspend`, { reason });
export const activateTenant = (id, reason) => api.post(`/api/admin/tenants/${id}/activate`, { reason });
export const initiateTenantOffboarding = (id, reason) => api.post(`/api/admin/tenants/${id}/offboarding`, { reason });
export const cancelTenantOffboarding = (id, reason) => api.post(`/api/admin/tenants/${id}/offboarding/cancel`, { reason });
// Super Admin: the tenant's default timezone (IANA id), with a reason (step-up, audited). 400 for an unknown name.
export const setTenantTimezone = (id, defaultTimezone, reason) => api.put(`/api/admin/tenants/${id}/timezone`, { default_timezone: defaultTimezone, reason });
// Super Admin only: the Vapi phone numbers a tenant may attach to its assistants (nothing is sent to Vapi).
export const listTenantPhoneNumbers = (tenantId) => api.get(`/api/admin/tenants/${tenantId}/phone-numbers`);
export const addTenantPhoneNumber = (tenantId, data) => api.post(`/api/admin/tenants/${tenantId}/phone-numbers`, data);
export const removeTenantPhoneNumber = (tenantId, numberId) => api.delete(`/api/admin/tenants/${tenantId}/phone-numbers/${numberId}`);
// How Vapi answers calls to the number: 'shared' (NVIP picks the assistant per call; the tenant's shared_assistants must
// be on) or 'fixed' (one of the tenant's own assistants). Reason required; audited.
export const setTenantPhoneNumberInboundMode = (tenantId, numberId, { mode, vapiAssistantId, reason }) =>
  api.post(`/api/admin/tenants/${tenantId}/phone-numbers/${numberId}/inbound-mode`, {
    mode, reason, ...(vapiAssistantId ? { vapi_assistant_id: vapiAssistantId } : {}),
  });
export const getRoleDashboard = () => api.get('/api/v1/dashboard');

// ── Dashboard & Admin ──
export const getDashboardStats = () => api.get('/api/dashboard/stats');

// ── Platform control area (/api/admin, Super Admin only) ──
export const getAdminOverview = (params) => api.get('/api/admin/overview', { params });
export const listTenantAdmins = (params) => api.get('/api/admin/tenant-admins', { params });
export const createTenantAdmin = (data) => api.post('/api/admin/tenant-admins', data);
export const deactivateTenantAdmin = (id) => api.post(`/api/admin/tenant-admins/${id}/deactivate`);
export const reactivateTenantAdmin = (id) => api.post(`/api/admin/tenant-admins/${id}/reactivate`);
export const getAdminControls = () => api.get('/api/admin/controls');
export const pauseAllDialing = (reason) => api.post('/api/admin/controls/pause', { reason });
export const resumeAllDialing = (reason) => api.post('/api/admin/controls/resume', { reason });
export const pauseTenantDialing = (id, reason) => api.post(`/api/admin/tenants/${id}/pause`, { reason });
export const resumeTenantDialing = (id, reason) => api.post(`/api/admin/tenants/${id}/resume`, { reason });
export const getTenantSettings = (id) => api.get(`/api/admin/tenants/${id}/settings`);
export const setTenantLimits = (id, data) => api.put(`/api/admin/tenants/${id}/limits`, data);
export const setTenantFeature = (id, key, enabled, reason) => api.put(`/api/admin/tenants/${id}/features`, { key, enabled, reason });
export const getAdminOperations = () => api.get('/api/admin/operations');
export const retryOperation = (kind, id, reason) => api.post(`/api/admin/operations/${kind}/${id}/retry`, { reason });
export const getAdminUsage = (params) => api.get('/api/admin/usage', { params });
export const grantSeatOverride = (id, extraSeats, reason) => api.post(`/api/admin/tenants/${id}/seat-override`, { extra_seats: extraSeats, reason });
export const getOrphans = () => api.get('/api/admin/orphans');
export const reassignOrphan = (type, id, data) => api.post(`/api/admin/orphans/${type}/${id}/reassign`, data);
export const getUserSeats = () => api.get('/api/users/seats');
export const getIntegrationStatus = () => api.get('/api/admin/integrations');
export const getTenantCallingBound = (id) => api.get(`/api/admin/tenants/${id}/calling-bound`);
export const updateTenantCallingBound = (id, data) => api.put(`/api/admin/tenants/${id}/calling-bound`, data);
export const getAdminAuditLogs = (params) => api.get('/api/admin/audit-logs', { params });
export const listPlatformUsers = (params) => api.get('/api/admin/users', { params });
export const createPlatformUser = (data) => api.post('/api/admin/users', data);
export const updatePlatformUserStatus = (id, status, reason) => api.patch(`/api/admin/users/${id}/status`, { status, reason });
