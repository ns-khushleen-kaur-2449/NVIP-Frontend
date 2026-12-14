/** Frontend access hints for the backend's two-role model. */

export const ROLES = Object.freeze({ SUPER_ADMIN: 'super_admin', TENANT_ADMIN: 'tenant_admin' });
export const ROLE_LABELS = Object.freeze({ super_admin: 'Super Admin', tenant_admin: 'Tenant Admin' });

export const PERMISSIONS = Object.freeze({
  TENANTS_MANAGE: 'tenants.manage', USERS_VIEW: 'users.view', USERS_CREATE: 'users.create', USERS_MANAGE: 'users.manage',
  DASHBOARD_PLATFORM: 'dashboard.platform', DASHBOARD_TENANT: 'dashboard.tenant', AGENTS_VIEW: 'agents.view',
  AGENTS_MANAGE: 'agents.manage', HIRING_VIEW: 'hiring.view', HIRING_MANAGE: 'hiring.manage', HIRING_CALL: 'hiring.call',
  REAL_ESTATE_VIEW: 'real_estate.view', REAL_ESTATE_CALL: 'real_estate.call', ADMIN_ACCESS: 'admin.access',
  PLATFORM_OVERVIEW_VIEW: 'platform.overview.view', PLATFORM_TOOLS_MANAGE: 'platform.tools.manage',
});

export const CAN_CREATE = Object.freeze({ super_admin: Object.freeze(['tenant_admin']), tenant_admin: Object.freeze(['tenant_admin']) });
const P = PERMISSIONS;
export const ROLE_PERMISSIONS = Object.freeze({
  super_admin: Object.freeze([P.TENANTS_MANAGE, P.USERS_VIEW, P.USERS_CREATE, P.USERS_MANAGE, P.DASHBOARD_PLATFORM,
    P.AGENTS_VIEW, P.AGENTS_MANAGE, P.ADMIN_ACCESS, P.PLATFORM_OVERVIEW_VIEW, P.PLATFORM_TOOLS_MANAGE]),
  tenant_admin: Object.freeze([P.USERS_VIEW, P.USERS_CREATE, P.USERS_MANAGE, P.DASHBOARD_TENANT,
    P.AGENTS_VIEW, P.HIRING_VIEW, P.HIRING_MANAGE, P.HIRING_CALL, P.REAL_ESTATE_VIEW, P.REAL_ESTATE_CALL]),
});

const sameId = (a, b) => a != null && b != null && String(a) === String(b);
export function permissionsOf(actor) {
  if (!actor) return [];
  if (Array.isArray(actor.permissions)) return actor.permissions;
  return ROLE_PERMISSIONS[actor.role] || [];
}
export const hasPermission = (actor, permission) => permissionsOf(actor).includes(permission);

export const ASSISTANT_VIEWER_ROLES = Object.freeze(['tenant_admin']);
export const canViewAssistants = (actor) => Boolean(actor) && ASSISTANT_VIEWER_ROLES.includes(actor.role);
export const canProposeAssistantChanges = () => false;
export const canReviewAssistantChanges = (actor) => actor?.role === ROLES.TENANT_ADMIN;
export const canUseAssistantRequests = () => false;
export const CAMPAIGN_CREATOR_ROLES = Object.freeze(['tenant_admin']);
export const canCreateCampaigns = (actor) => actor?.role === ROLES.TENANT_ADMIN;
export const canManageCampaigns = canCreateCampaigns;
export const canDeleteCampaigns = (actor) => actor?.role === ROLES.TENANT_ADMIN;

export function creatableRoles(actor) {
  if (!actor) return [];
  if (Array.isArray(actor.creatable_roles)) return actor.creatable_roles;
  return [...(CAN_CREATE[actor.role] || [])];
}
export const canCreate = (actor, targetRole) => creatableRoles(actor).includes(targetRole);
export function canManageUser(actor, target) {
  if (!actor || !target || sameId(actor.id, target.id) || target.role !== ROLES.TENANT_ADMIN) return false;
  return actor.role === ROLES.SUPER_ADMIN || (actor.role === ROLES.TENANT_ADMIN && sameId(actor.tenant_id, target.tenant_id));
}
export const roleLabel = (role) => ROLE_LABELS[role] || role;
export const OPERATOR_ROLES = Object.freeze(['tenant_admin']);
export const canEditCatalog = (actor) => actor?.role === ROLES.TENANT_ADMIN;
export const canOperate = canEditCatalog;
export const canLiftDoNotCall = canEditCatalog;
export const canViewOperations = canEditCatalog;
export const canReviewConversions = canEditCatalog;
export const canManageBilling = canEditCatalog;
export const canViewConversions = canEditCatalog;
export const isSuperAdmin = (actor) => actor?.role === ROLES.SUPER_ADMIN;
export const canUseAdmin = (actor) => hasPermission(actor, PERMISSIONS.ADMIN_ACCESS);
export function homePath(actor) { return canUseAdmin(actor) ? '/admin/overview' : (!actor || hasPermission(actor, PERMISSIONS.AGENTS_VIEW) ? '/agents' : '/dashboard'); }
export const canEditTenantRules = canEditCatalog;
export const canEditLeadScoring = canEditCatalog;
export const featureEnabled = (actor, key) => actor?.features?.[key] !== false;
// all_tools is retired (tools belong to agents: no per-tenant grant), so it is no longer a feature here.
export const OFF_BY_DEFAULT_FEATURES = Object.freeze(['agent_instances', 'allow_platform_caller_id']);
export const isSharedMode = () => true;
export const featureOn = (actor, key) => OFF_BY_DEFAULT_FEATURES.includes(key) ? actor?.features?.[key] === true : featureEnabled(actor, key);
export const AGENT_CONFIG_ROLES = Object.freeze(['tenant_admin']);
export const canConfigureAgents = canEditCatalog;
export const canForcePublish = canEditCatalog;
export const canEditBusinessProfile = canEditCatalog;
export const agentInstancesAvailable = (actor) => featureOn(actor, 'agent_instances') && canConfigureAgents(actor);
export const featuresEnabled = (actor, keys = []) => keys.every((key) => featureEnabled(actor, key));
export const CAMPAIGN_FEATURES = Object.freeze(['voice_agent', 'campaigns']);
export const VOICE_TAB_FEATURES = Object.freeze({ builder: CAMPAIGN_FEATURES, csv: CAMPAIGN_FEATURES, campaigns: CAMPAIGN_FEATURES, create: ['voice_agent'], kb: ['voice_agent'], single: ['voice_agent'] });
export const voiceTabEnabled = (actor, tab) => featuresEnabled(actor, VOICE_TAB_FEATURES[tab]);
