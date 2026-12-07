export const ROLES = Object.freeze({ SUPER_ADMIN: 'super_admin', TENANT_ADMIN: 'tenant_admin' });
export const ROLE_LABELS = Object.freeze({ super_admin: 'Super Admin', tenant_admin: 'Tenant Admin' });
export const HOME_BY_ROLE = Object.freeze({ super_admin: '/app/admin/tenants', tenant_admin: '/app/dashboard' });
export const homeFor = (role) => HOME_BY_ROLE[role] || '/app/dashboard';
