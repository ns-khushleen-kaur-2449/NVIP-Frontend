/** The Real Estate agent (backend app/agents/real_estate/router.py). Re-exported by lib/api (index.js): import from '@/lib/api'. */
import { api, authApi } from './client';

// ── Real Estate agent (backend app/agents/real_estate/router.py) ──
// real_estate.view reads, real_estate.call places calls, and the organisation must be allowed to use Real Estate (403
// otherwise). Responses never carry Vapi details.
const REAL_ESTATE = '/api/v1/real_estate';
export const listRealEstateCalls = (params) => api.get(`${REAL_ESTATE}/calls`, { params });
export const getRealEstateCall = (id) => api.get(`${REAL_ESTATE}/calls/${id}`);
// { lead_name, phone_number, idempotency_key }: the call uses the organisation's saved knowledge base (a
// knowledge_base field would be this call's own instead). One key per submit, kept only to retry that submit.
// 201 placed; 200 that key's call again; 202 sent but not confirmed; 409/422 refused (detail.code); 502/503 not placed.
export const startRealEstateCall = (data) => api.post(`${REAL_ESTATE}/calls`, data);
// The organisation's saved knowledge base: { knowledge_base, version, saved_at, last_used }; version is null until one
// is saved, last_used is the latest call's to start from. Saving (real_estate.call) publishes a new version.
export const getRealEstateKnowledgeBase = () => api.get(`${REAL_ESTATE}/knowledge-base`);
export const saveRealEstateKnowledgeBase = (knowledgeBase) => api.put(`${REAL_ESTATE}/knowledge-base`,
  { knowledge_base: knowledgeBase });
// Every saved version, newest first: { version, knowledge_base, saved_at, saved_by, current, restored_from }.
export const listRealEstateKnowledgeBaseVersions = () => api.get(`${REAL_ESTATE}/knowledge-base/versions`);
// Calls use that saved version from now on, as it is (no new version). Answers like GET.
export const applyRealEstateKnowledgeBaseVersion = (version) => api.post(`${REAL_ESTATE}/knowledge-base/versions/${version}/use`);
export const getRealEstateCallTranscript = (callId) => api.get(`${REAL_ESTATE}/calls/${callId}/transcript`);
export const getRealEstateCallRecording = (callId) => api.get(`${REAL_ESTATE}/calls/${callId}/recording`);
// Bulk calls (backend app/agents/real_estate/bulk.py). The intents a row may give: [{ code, label, effect }], effect
// call | skip | general. The template is an Excel file (Name, Phone, Intent, Project) to save.
export const listRealEstateBulkIntents = () => api.get(`${REAL_ESTATE}/bulk/intents`);
export const downloadRealEstateBulkTemplate = () => api.get(`${REAL_ESTATE}/bulk/template`, { responseType: 'blob' });
// Check an .xlsx or .csv; nothing is saved or dialled. { rows: [{ row, lead_name, phone_number, intent, project,
// state: call | skipped | problem, code, message, warning }], to_call, skipped, problems, warnings, free_slots, limit,
// calling_hours: { open, message, opens_at }, blocked, knowledge_base_version, can_start }.
export const previewRealEstateBulkFile = (file) => {
  const form = new FormData();
  form.append('file', file);
  return api.post(`${REAL_ESTATE}/bulk/preview`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
};
// { file_name, idempotency_key, rows: the preview's rows to call }: every lead is called now. 201 started (the batch,
// as GET), 200 that key's batch again, 409 hours closed / paused / not_enough_call_slots, 422 rows_not_callable.
export const startRealEstateBatch = (data) => api.post(`${REAL_ESTATE}/bulk/batches`, data);
export const listRealEstateBatches = (params) => api.get(`${REAL_ESTATE}/bulk/batches`, { params });
// { id, file_name, created_at, lead_count, running, answered, not_answered, leads: [{ state, calls, call }] }.
export const getRealEstateBatch = (id) => api.get(`${REAL_ESTATE}/bulk/batches/${id}`);
// Call again by hand (nothing is retried on its own): one lead whose call was not answered, or every such lead of a
// batch. { idempotency_key }; answers with the batch.
export const callRealEstateLeadAgain = (callId, data) => api.post(`${REAL_ESTATE}/calls/${callId}/call-again`, data);
export const callRealEstateBatchAgain = (batchId, data) => api.post(`${REAL_ESTATE}/bulk/batches/${batchId}/call-again`, data);
// Users the caller may see (was /api/auth/users, which never existed).
export const listUsers = () => authApi.get('/api/users', { params: { page_size: 100 } });
