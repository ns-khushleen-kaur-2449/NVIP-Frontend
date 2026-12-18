/** Prospects and leads, CRM records, AI filtering, the strategist, SDR campaigns, inbox and bulk actions. Re-exported by lib/api (index.js): import from '@/lib/api'. */
import { api } from './client';

// ── Prospects (the only person record; "leads" are prospects with leads_only=true) ──
export const getProspects = (params) => api.get('/api/v1/prospects', { params });
export const getTitleInference = (job_title) => api.get('/api/v1/prospects/title-inference', { params: { job_title } });
/** One page of prospects for the campaign builder: { page, page_size, search?, sources?: [], last_contacted?,
 * leads_only } -> { prospects, total, ready_to_call }. `sources` repeats (sources=a&sources=b), as the API takes it. */
export const getProspectsPage = (params) => {
  const query = new URLSearchParams();
  Object.entries(params || {}).forEach(([key, value]) => {
    if (value == null || value === '') return;
    if (Array.isArray(value)) value.forEach((v) => query.append(key, v));
    else query.append(key, String(value));
  });
  return api.get('/api/v1/prospects', { params: query });
};
// The distinct sources (grouped trimmed and case-insensitively): { sources: [{ value, label, count }] }.
export const getProspectSources = (params) => api.get('/api/v1/prospects/sources', { params });
export const getProspect = (id) => api.get(`/api/v1/prospects/${id}`);
export const createProspect = (data, params) => api.post('/api/v1/prospects', data, { params });
export const updateProspect = (id, data) => api.patch(`/api/v1/prospects/${id}`, data);
export const deleteProspect = (id) => api.delete(`/api/v1/prospects/${id}`);
// Tenant Admins: hide a lead from the Leads list (not scored or called) and bring it back.
export const archiveProspect = (id) => api.post(`/api/v1/prospects/${id}/archive`);
export const restoreProspect = (id) => api.post(`/api/v1/prospects/${id}/restore`);
// Import leads from a CSV (features/prospects/csv_import.py): read first, then import with { column: use }.
export const previewLeadImport = (file) => {
  const form = new FormData();
  form.append('file', file);
  return api.post('/api/v1/prospects/import/preview', form, { headers: { 'Content-Type': 'multipart/form-data' } });
};
// `stageValues` (optional): { value in the file: STAGE } for the column mapped to "stage".
export const importLeads = (file, mapping, stageValues) => {
  const form = new FormData();
  form.append('file', file);
  form.append('mapping', JSON.stringify(mapping));
  if (stageValues) form.append('stage_values', JSON.stringify(stageValues));
  return api.post('/api/v1/prospects/import', form, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const getLeadScore = (id) => api.get(`/api/lead-scores/${id}`);
export const getLeadScoreHistory = (id, params) => api.get(`/api/lead-scores/${id}/history`, { params });
export const calculateLeadScore = (id) => api.post(`/api/lead-scores/${id}`);
export const changeProspectStage = (id, stage, reason) =>
  api.post(`/api/v1/prospects/${id}/stage`, { stage: String(stage).toUpperCase(), reason });
export const getProspectStageEvents = (id) => api.get(`/api/v1/prospects/${id}/stage-events`);
export const createLeadEvent = (data) => api.post('/api/lead-events', data);

// ── Properties ──
export const getProperties = (params) => api.get('/api/properties', { params });
export const getProperty = (id) => api.get(`/api/properties/${id}`);
export const createProperty = (data) => api.post('/api/properties', data);
export const updateProperty = (id, data) => api.put(`/api/properties/${id}`, data);
export const deleteProperty = (id) => api.delete(`/api/properties/${id}`);

// ── Site Visits ──
export const getSiteVisits = (params) => api.get('/api/site-visits', { params });
export const createSiteVisit = (data) => api.post('/api/site-visits', data);
export const updateSiteVisit = (id, status) => api.put(`/api/site-visits/${id}?status=${status}`);

// ── Calls ──
export const getCalls = (params) => api.get('/api/calls', { params });
export const getCall = (id) => api.get(`/api/calls/${id}`);
export const createCall = (data) => api.post('/api/calls', data);

// ── Engagements ──
export const getEngagements = (params) => api.get('/api/engagements', { params });
export const getEngagement = (id) => api.get(`/api/engagements/${id}`);

// ── Research ──
export const getResearchReports = () => api.get('/api/research');
export const getResearchReport = (id) => api.get(`/api/research/${id}`);

// ── Settings ──
export const getSettings = () => api.get('/api/settings');
export const updateSettings = (data) => api.put('/api/settings', data);

// ── AI Filtering: search prospects already in the database (/api/ai/filter) ──
// A filter is { version: 1, match: 'all' | 'any', conditions: [{ field, op, value }] }.
// Results are limited by the backend to the caller's tenant and role; deleted,
// simulated and do-not-contact prospects are never returned.
// Errors: 400 detail is { message, issues: [{ condition, field, error }] } for an
// invalid filter — format it with describeApiError() from
// '@/components/prospecting/filterUtils' rather than passing detail to a toast.

// → { fields: [{ key, label, type, operators[], allowed_values[] }] }
export const getFilterFields = () => api.get('/api/ai/filter/fields');
// text: 1–500 chars → { filter, dropped: [{ field, op, value, error }], not_understood: [string] }
// 502 / 503 when the AI service fails; the filter can still be built by hand.
export const parseFilterText = (text) => api.post('/api/ai/filter/parse', { text });
// → { items[], total, page, page_size, total_pages, sort, filter, rules_applied[] }
// pageSize max 100; sort is 'score_desc' | 'newest'; tenantId is honoured for a Super Admin only.
export const searchProspectsByFilter = (filter, { page = 1, pageSize = 25, sort = 'score_desc', tenantId } = {}) =>
  api.post('/api/ai/filter/search', { filter, page, page_size: pageSize, sort, tenant_id: tenantId });
// → { total, filter, rules_applied[] }
export const countProspectsByFilter = (filter, { tenantId } = {}) =>
  api.post('/api/ai/filter/count', { filter, tenant_id: tenantId });

// Saved filters. A saved filter is { filter_id, name, description, filter, is_shared,
// is_owner, can_edit, created_by_name, created_at, updated_at }; created_by_name is set for shared
// filters only. Sharing needs a Tenant Admin
// (403 otherwise); a Super Admin cannot use saved filters (403).
// → { items: [saved filter] } — the caller's own filters plus those shared with their tenant
export const listSavedFilters = () => api.get('/api/ai/filter/saved');
export const getSavedFilter = (filterId) => api.get(`/api/ai/filter/saved/${filterId}`);
// data: { name, description?, filter, is_shared? } → 201 with the saved filter
export const createSavedFilter = (data) => api.post('/api/ai/filter/saved', data);
// data: any of { name, description, filter, is_shared } — send only what changes
export const updateSavedFilter = (filterId, data) => api.patch(`/api/ai/filter/saved/${filterId}`, data);
// → 204, no body
export const deleteSavedFilter = (filterId) => api.delete(`/api/ai/filter/saved/${filterId}`);
// Runs a saved filter with the caller's own access; same response as searchProspectsByFilter.
export const runSavedFilter = (filterId, { page = 1, pageSize = 25, sort = 'score_desc' } = {}) =>
  api.post(`/api/ai/filter/saved/${filterId}/search`, { page, page_size: pageSize, sort });

// ── AI Strategist ──
export const getStrategistHistory = () => api.get('/api/strategist/history');
export const strategistChat = (message) => api.post('/api/strategist/chat', { message });
export const launchCampaignFromStrategy = (strategy, prospectIds) => api.post('/api/campaigns/launch', { strategy, prospect_ids: prospectIds });

// ── Campaigns (SDR) ──
export const getSdrCampaigns = () => api.get('/api/campaigns');
export const getSdrCampaign = (id) => api.get(`/api/campaigns/${id}`);
export const generateCampaignMessages = (id, count = 5) => api.post(`/api/campaigns/${id}/generate-messages`, { count });
export const approveCampaignMessage = (id, data = {}) => api.post(`/api/messages/${id}/approve`, data);
export const rejectCampaignMessage = (id) => api.post(`/api/messages/${id}/reject`);
export const regenerateCampaignMessage = (id, instructions) => api.post(`/api/messages/${id}/regenerate`, { instructions });
export const sendApprovedCampaignMessages = (id) => api.post(`/api/campaigns/${id}/send-approved`);
export const launchCampaignCalls = (id, assistantId) => api.post(`/api/campaigns/${id}/launch-calls`, { assistant_id: assistantId });

// ── Inbox ──
// Every email sent to a lead (brochures, meeting emails), with why it went and the call it came from.
export const listLeadEmails = (params) => api.get('/api/v1/lead-emails', { params });

// ── AI Agent Actions ──
export const qualifyLead = (id) => api.post(`/api/agents/lead-qualify/${id}`);
export const generateEngagement = (data) => api.post('/api/agents/engagement/generate', data);
export const runResearch = () => api.post('/api/agents/research/run');
export const runExecReport = () => api.post('/api/agents/exec-report/run');
export const summarizeCall = (id) => api.post(`/api/agents/call-summarize/${id}`);

// ── Agent Run Logs ──
export const getAgentRuns = (params) => api.get('/api/agent-runs', { params });
export const getAgentRunStats = () => api.get('/api/agent-runs/stats');
export const retryAgentRun = (id) => api.post(`/api/agent-runs/${id}/retry`);

// ── Bulk Actions (one request per prospect; there is no bulk endpoint) ──
const runBulk = async (ids, action, verb) => {
  const results = await Promise.allSettled(ids.map(action));
  const success = results.filter((r) => r.status === 'fulfilled').length;
  return { data: { success, total: ids.length, message: `${verb} ${success}/${ids.length} prospects` } };
};
export const bulkQualifyLeads = (ids) =>
  runBulk(ids, (id) => changeProspectStage(id, 'QUALIFIED', 'Bulk qualify'), 'Qualified');
export const bulkAssignLeads = (ids, assigned_to) =>
  runBulk(ids, (id) => updateProspect(id, { assigned_to }), 'Assigned');
export const bulkUpdateStage = (ids, stage) =>
  runBulk(ids, (id) => changeProspectStage(id, stage, 'Bulk stage update'), 'Updated');

// ── CSV Export ──
export const exportLeadsCSV = () => api.get('/api/export/leads', { responseType: 'blob' });
export const exportCallsCSV = () => api.get('/api/export/calls', { responseType: 'blob' });
export const exportAgentRunsCSV = () => api.get('/api/export/agent-runs', { responseType: 'blob' });

// ── Seed ──
export const seedDatabase = () => api.post('/api/seed');

// Helper to trigger download from blob
export function downloadBlob(blob, filename) {
  const url = window.URL.createObjectURL(new Blob([blob]));
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
}
