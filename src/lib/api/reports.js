/** Executive reports, the Report agent (audio, call analysis, weights) and the knowledge-base chatbot. Re-exported by lib/api (index.js): import from '@/lib/api'. */
import { api, reportApi } from './client';

// ── Executive Reports ──
export const getExecReports = () => api.get('/api/exec-reports');
export const getExecReport = (id) => api.get(`/api/exec-reports/${id}`);

// ── Report Agent: Audio ──
// Zoho CRM integration (Tenant Admin; Super Admin supplies tenant_id).
const ZOHO_BASE = '/api/v1/integrations/zoho';
export const connectZoho = (data = {}) => api.post(`${ZOHO_BASE}/connect`, data);
export const getZohoConnections = (params) => api.get(`${ZOHO_BASE}/connections`, { params });
export const getZohoConnection = (id, params) => api.get(`${ZOHO_BASE}/connections/${id}`, { params });
export const disconnectZoho = (id, params) => api.delete(`${ZOHO_BASE}/connections/${id}`, { params });
export const getZohoHealth = (id, params) => api.get(`${ZOHO_BASE}/connections/${id}/health`, { params });
export const getZohoWebhookSetup = (id, params) => api.get(`${ZOHO_BASE}/connections/${id}/webhook-setup`, { params });
// `secret` is deliberately returned only by these two calls. Never persist it.
export const provisionZohoWebhookSecret = (id, params) => api.post(`${ZOHO_BASE}/connections/${id}/webhook-secret`, {}, { params });
export const rotateZohoWebhookSecret = (id, data = {}, params) => api.post(`${ZOHO_BASE}/connections/${id}/webhook-secret/rotate`, data, { params });
export const getZohoFields = (params) => api.get(`${ZOHO_BASE}/fields`, { params });
export const getZohoMappings = (params) => api.get(`${ZOHO_BASE}/mappings`, { params });
export const saveZohoMappings = (connectionId, data, params) => api.put(`${ZOHO_BASE}/mappings`, data, { params: { connection_id: connectionId, ...params } });
export const importZohoLeads = (connectionId, params) => api.post(`${ZOHO_BASE}/sync/import`, { module: 'Leads' }, { params: { connection_id: connectionId, ...params } });
export const getZohoJobs = (params) => api.get(`${ZOHO_BASE}/sync/jobs`, { params });
export const getZohoInboundEvents = (params) => api.get(`${ZOHO_BASE}/sync/inbound-events`, { params });
export const getZohoDeliveries = (params) => api.get(`${ZOHO_BASE}/sync/deliveries`, { params });
export const retryZohoDelivery = (id, data = {}, params) => api.post(`${ZOHO_BASE}/sync/retry/${id}`, data, { params });

export const uploadAudioFile = (file, executiveName) => {
  const fd = new FormData();
  fd.append('file', file);
  if (executiveName) fd.append('executive_name', executiveName);
  return reportApi.post('/audio/upload-file', fd, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const diarizeAudio = (audioId) => reportApi.get(`/audio/diarize/${audioId}`);
export const getAudioSummary = (audioId) => reportApi.get(`/audio/summary/${audioId}`);
export const pushToSheet = (audioId) => reportApi.post(`/audio/push-to-sheet/${audioId}`);
export const getSheetsUrl = () => reportApi.get('/config/sheets-url');

// ── Report Agent: Call Analysis ──
export const analyzeCall = (audioId) =>
  reportApi.post('/call-analysis/', {}, { headers: { 'audio-id': audioId } });
export const getAnalysisReports = () => reportApi.get('/call-analysis/reports');
export const getManagerDashboard = (date) =>
  reportApi.get('/call-analysis/manager-dashboard', date ? { params: { date } } : {});
export const clearAllCallAnalysis = () => reportApi.delete('/call-analysis/clear-all');
export const deleteCallAnalysis = (audioId) => reportApi.delete(`/call-analysis/${audioId}`);
export const syncSheetColumns = () => reportApi.post('/call-analysis/sync-sheet-columns');

export const getCallAudio = (audioId) =>
  reportApi.get(`/audio/file/${audioId}`, { responseType: 'blob' });

export const downloadExecutiveReport = (audioId) =>
  reportApi.get(`/call-analysis/reports/${audioId}/download`, { responseType: 'blob' });

export const sendExecutiveReportEmail = (audioId, data) =>
  reportApi.post(`/call-analysis/reports/${audioId}/email`, data);

export const saveManualScoreOverride = (audioId, data) =>
  reportApi.put(`/call-analysis/reports/${audioId}/manual-override`, data);

export const emailExecutiveComparison = (data) =>
  reportApi.post('/call-analysis/executive-comparison-email', data);

// ── Report Agent: Weight Config ──
export const getWeightConfig = () => reportApi.get('/weights/');
export const updateWeightConfig = (data) => reportApi.put('/weights/', data);
export const resetWeightConfig = () => reportApi.post('/weights/reset');

// ── Chatbot: Knowledge Base management ──
export const getKbs = () => reportApi.get('/kb');
export const createKb = (name) => reportApi.post('/kb', { name });
export const deleteKb = (name) => reportApi.delete(`/kb/${encodeURIComponent(name)}`);
export const getActiveKb = () => reportApi.get('/kb/active');
export const setActiveKb = (name) => reportApi.post('/kb/active', { name });
export const getKbFiles = (name) => reportApi.get(`/kb/${encodeURIComponent(name)}/files`);
export const uploadKbFile = (name, file) => {
  const fd = new FormData();
  fd.append('file', file);
  return reportApi.post(`/kb/${encodeURIComponent(name)}/upload`, fd, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};
export const deleteKbFile = (name, sourceFile) =>
  reportApi.delete(`/kb/${encodeURIComponent(name)}/files/${encodeURIComponent(sourceFile)}`);
export const scrapeKbUrl = (url, kbName) => reportApi.post('/scrape', { url, kb_name: kbName });

// ── Chatbot: Chat ──
export const askChatbot = (query, kbName, history = [], provider = 'groq') =>
  reportApi.post(provider === 'ollama' ? '/askus' : '/askgroq', { query, kb_name: kbName, history });
