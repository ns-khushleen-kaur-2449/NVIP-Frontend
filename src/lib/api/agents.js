/** The agent catalog, agent instances, the Assistant Builder and platform tools. Re-exported by lib/api (index.js): import from '@/lib/api'. */
import { api } from './client';

// ── Agents (the platform catalog; backend app/api/v1/endpoints/agents.py) ──
// Everyone: the agents their organisation may use. Never includes Vapi details.
export const listAvailableAgents = () => api.get('/api/v1/agents/available');
// The same, with agent types that run on another's screen (Inbound SDR) and { agent_type, usable, follows, has_screen }.
export const listAvailableAgentTypes = () => api.get('/api/v1/agents/available', { params: { include: 'agent_types' } });
// Every published agent with `usable` for the caller's tenant ("Not in plan" cards). Tenant users only.
export const getAgentCatalog = () => api.get('/api/v1/agents/catalog');
// The tenant's business profile: Tenant Admins read, Tenant Admins replace it (PUT, every field).
export const getBusinessProfile = () => api.get('/api/v1/business-profile');
export const updateBusinessProfile = (profile) => api.put('/api/v1/business-profile', profile);
// Tenant Admin: their own tenant's default timezone (audited). New campaigns default to it; existing ones keep theirs.
export const updateOwnTenantTimezone = (defaultTimezone) => api.put('/api/v1/tenant-timezone', { default_timezone: defaultTimezone });
// Every IANA timezone the API accepts: [{ id, label, offset_minutes, common }], common zones first.
export const getTimezones = () => api.get('/api/v1/timezones');
// The tenant's own phone numbers, read-only: [{ id, vapi_phone_number_id, phone_number (E.164 or null), label,
// inbound_mode, assistant_name }].
export const listOwnPhoneNumbers = () => api.get('/api/v1/phone-numbers');
// Super Admin only: author agents, decide who may use them, and register their shared assistants.
export const listAgents = () => api.get('/api/v1/agents');
export const createAgent = (data) => api.post('/api/v1/agents', data);
export const updateAgent = (id, data) => api.patch(`/api/v1/agents/${id}`, data);
export const getAgentAccess = (id) => api.get(`/api/v1/agents/${id}/access`);
export const setAgentAccess = (id, accessScope, tenantIds = []) =>
  api.put(`/api/v1/agents/${id}/access`, { access_scope: accessScope, tenant_ids: tenantIds });
export const listAgentAssistants = (id) => api.get(`/api/v1/agents/${id}/assistants`);
export const registerAgentAssistant = (id, data) => api.post(`/api/v1/agents/${id}/assistants`, data);
// ``force`` deletes an assistant organisations are calling through; it needs a reason (409 assistant_in_use otherwise).
export const removeAgentAssistant = (id, rowId, { force = false, reason } = {}) => api.delete(
  `/api/v1/agents/${id}/assistants/${rowId}`, force ? { params: { force: true }, data: { reason } } : undefined);
// Switch the agent to another Vapi assistant: every organisation on the agent moves to it.
export const replaceAgentAssistant = (id, data) => api.put(`/api/v1/agents/${id}/assistant`, data);
// Super Admin only: a shared assistant's versions. Import reads Vapi; publish and restore change the assistant in Vapi.
const assistantVersions = (id, rowId) => `/api/v1/agents/${id}/assistants/${rowId}/versions`;
export const listAgentAssistantVersions = (id, rowId) => api.get(assistantVersions(id, rowId));
export const importAgentAssistantVersion = (id, rowId) => api.post(`${assistantVersions(id, rowId)}/import`);
export const createAgentAssistantDraft = (id, rowId, payload) => api.post(assistantVersions(id, rowId), { payload });
export const checkAgentAssistantVersion = (id, rowId, n) => api.post(`${assistantVersions(id, rowId)}/${n}/check`);
export const publishAgentAssistantVersion = (id, rowId, n) => api.post(`${assistantVersions(id, rowId)}/${n}/publish`);
export const rollbackAgentAssistantVersion = (id, rowId, n) => api.post(`${assistantVersions(id, rowId)}/${n}/rollback`);
// Whether this server has the agent's code and can run it: { key, has_code, contract_version, ok, problems }.
// A draft whose prompt and first message come from the agent type's pack template (SDR's two types); then check/publish.
export const createAgentAssistantDraftFromTemplate = (id, rowId) => api.post(`${assistantVersions(id, rowId)}/from-template`);
// The live platform tools this agent's shared assistant may attach by Vapi id (model.toolIds): its code pack's.
export const listAgentAttachableTools = (id) => api.get(`/api/v1/agents/${id}/attachable-tools`);
// The agent row's voices per language and gender (settings.voices); only that key changes, follows is kept.
export const setAgentVoices = (id, voices) => api.put(`/api/v1/agents/${id}/voices`, { voices });
// What the Assistant Builder would use per approved language and gender: a one-time prefill of the Voices dialog.
export const getAgentBuilderVoices = () => api.get('/api/v1/agents/voices/builder-defaults');
export const getAgentHealth = (id) => api.get(`/api/v1/agents/${id}/health`);

// ── Agent instances: the tenant's configured agent per agent type, with versions ──
// Backend app/api/v1/endpoints/agent_instances.py. Tenant Admins; behind the `agent_instances` feature
// (403 while it is off). The tenant is always the signed-in user's; `agentType` accepts `sdr` for `sdr_outbound`.
const INSTANCES = '/api/v1/agent-instances';
const instancePath = (agentType) => `${INSTANCES}/${encodeURIComponent(agentType)}`;
export const listAgentInstances = () => api.get(INSTANCES);
// -> the instance with `versions` (newest first); 404 while the tenant has none of that type.
export const getAgentInstance = (agentType) => api.get(instancePath(agentType));
export const getAgentInstanceVersion = (agentType, version) => api.get(`${instancePath(agentType)}/versions/${version}`);
// body: { payload? , from_version? } (neither: a copy of the published version). 409 while a draft is open.
export const createAgentInstanceDraft = (agentType, body = {}) => api.post(`${instancePath(agentType)}/drafts`, body);
export const updateAgentInstanceDraft = (agentType, version, payload) =>
  api.put(`${instancePath(agentType)}/drafts/${version}`, { payload });
export const discardAgentInstanceDraft = (agentType, version) => api.delete(`${instancePath(agentType)}/drafts/${version}`);
// 409 { code: "stale_draft", base_version, published_version, message } when another version was published since.
export const publishAgentInstanceVersion = (agentType, version, { force = false } = {}) =>
  api.post(`${instancePath(agentType)}/versions/${version}/publish`, null, { params: force ? { force: true } : {} });
// -> { draft, replaced_version, previous_payload }: a fresh draft from the latest published version.
export const rebaseAgentInstanceDraft = (agentType, version) => api.post(`${instancePath(agentType)}/drafts/${version}/rebase`);
// F-08: the call this agent would make with version `version_n` (default: open draft, else published), built by the
// server's own call code. body: { version_n?, prospect_id?, sample_lead?: { first_name, company, timezone, notes } }.
export const previewAgentInstance = (agentType, body = {}) => api.post(`${instancePath(agentType)}/preview`, body);
// The outbound opening line in another language (sdr_outbound only; saves nothing; a translation can take ~5 s).
// body: { language, current_opening_line? } -> { language, opening_line, source: "template" | "translated",
// fallback_reason, current_is_default, variables, unknown_variables, tips: { target, en }, example }.
export const suggestOpeningLine = (agentType, body) => api.post(`${instancePath(agentType)}/opening-line/suggest`, body);
// -> { language, tips: { target, en }, example, template, allowed_variables, recommended_variables, max_length }.
export const getOpeningLineGuide = (agentType, language) =>
  api.get(`${instancePath(agentType)}/opening-line/guide`, { params: { language } });
// A new draft copying an older version.
export const restoreAgentInstanceVersion = (agentType, version) =>
  api.post(`${instancePath(agentType)}/versions/${version}/restore`);
// Calls per agent for [from, to): { from, to, tenant_id? } (a Super Admin must name the tenant). Counts only.
export const getAgentMetrics = (params) => api.get('/api/v1/agents/metrics', { params });

// ── Assistant Builder (guided, versioned configs published to Vapi) ──
export const getCatalogItems = () => api.get('/api/v1/catalog/items');
// The Catalog page: columns (fixed, matching, the tenant's own fields) and every product; Tenant Admins
// edit. A CSV's extra columns become fields; products added here survive a re-import.
export const getCatalogTable = (params) => api.get('/api/v1/catalog/table', { params });
// The tenant's catalog settings as they apply (currency, words, preset, ...); Tenant Admins.
// A Super Admin passes { tenant_id }. Changes need a reason; every mutating catalog response carries
// `agents` ({ drafts, missing_words? }).
export const getCatalogSettings = (params) => api.get('/api/v1/catalog/settings', { params });
export const updateCatalogSettings = (data, params) => api.patch('/api/v1/catalog/settings', data, { params });
export const getCatalogSettingsHistory = (params) => api.get('/api/v1/catalog/settings/history', { params });
// How the agent would say an amount ({ amount, currency?, price_format?, tenant_id? }).
export const getCatalogPricePreview = (params) => api.get('/api/v1/catalog/settings/price-preview', { params });
export const getCatalogPresets = () => api.get('/api/v1/catalog/presets');
export const applyCatalogPreset = (name) => api.post(`/api/v1/catalog/presets/${name}/apply`);
// A CSV import template for a preset: its columns plus example products (anyone who views the Catalog).
export const downloadCatalogPresetTemplate = (name) =>
  api.get(`/api/v1/catalog/presets/${name}/template`, { responseType: 'blob' });
// `mapping` (optional): { column: use } from the column-matching step (catalog/import_mapping.py).
export const importCatalog = (file, mapping) => {
  const form = new FormData();
  form.append('file', file);
  if (mapping) form.append('mapping', JSON.stringify(mapping));
  return api.post('/api/v1/catalog/import', form, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const previewCatalogImport = (file) => {
  const form = new FormData();
  form.append('file', file);
  return api.post('/api/v1/catalog/import/preview', form, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const addCatalogItem = (data) => api.post('/api/v1/catalog/items', data);
export const updateCatalogItem = (id, data) => api.patch(`/api/v1/catalog/items/${id}`, data);
export const addCatalogField = (data) => api.post('/api/v1/catalog/fields', data);
export const renameCatalogField = (key, label) => api.patch(`/api/v1/catalog/fields/${key}`, { label });
// Any field property (label, labels, type, matchable, match_mode, allowed_values, synonyms, aliases, weight, ask_lead).
export const updateCatalogField = (key, data) => api.patch(`/api/v1/catalog/fields/${key}`, data);
// { ask_order: [keys], relax_order: [keys], never_relax: [keys] }, saved together.
export const orderCatalogFields = (data) => api.put('/api/v1/catalog/fields/order', data);
export const deleteCatalogField = (key) => api.delete(`/api/v1/catalog/fields/${key}`);
// key: a custom field's key, 'price' or 'stock'.
export const setCatalogVisibility = (key, agentVisible) => api.patch('/api/v1/catalog/visibility', { key, agent_visible: agentVisible });
// ── Tools (Super Admin: platform Vapi tools) ──
export const listToolTypes = () => api.get('/api/admin/tools/types');
export const listTools = () => api.get('/api/admin/tools');
export const createTool = (data) => api.post('/api/admin/tools', data);
export const updateTool = (id, data) => api.patch(`/api/admin/tools/${id}`, data);
export const syncTool = (id) => api.post(`/api/admin/tools/${id}/sync`);
export const deleteTool = (id) => api.delete(`/api/admin/tools/${id}`);
export const previewTool = (data) => api.post('/api/admin/tools/preview', data);
// A tool that already exists in Vapi: fetch shows what would be saved (writes nothing); import saves it.
export const fetchVapiTool = (vapiToolId, typeKey) => api.post('/api/admin/tools/vapi/fetch', { vapi_tool_id: vapiToolId, type_key: typeKey || null });
export const importVapiTool = (vapiToolId, typeKey) => api.post('/api/admin/tools/vapi/import', { vapi_tool_id: vapiToolId, type_key: typeKey || null });
// Create (or re-sync) the six appointment tools in Vapi; safe to re-run.
export const registerAppointmentTools = () => api.post('/api/admin/tools/register');
export const getToolTenants = (id) => api.get(`/api/admin/tools/${id}/tenants`);
export const setToolTenants = (id, tenantIds, reason) => api.put(`/api/admin/tools/${id}/tenants`, { tenant_ids: tenantIds, reason });
// Several tools at once: grant adds the tenants to each tool (its other tenants kept); grant=false removes them.
export const setManyToolsTenants = (toolIds, tenantIds, grant, reason) => api.post('/api/admin/tools/tenant-access',
  { tool_ids: toolIds, tenant_ids: tenantIds, grant, reason });
// Tools on one assistant (tools granted to its tenant; Tenant Admin attaches/detaches).
// The languages an agent may speak (approved packs; drafts for test tenants), each with its voice readiness.
export const getAgentLanguages = () => api.get('/api/v1/agent-instances/languages');
