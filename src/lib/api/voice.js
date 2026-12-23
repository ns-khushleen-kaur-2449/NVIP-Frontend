/** The Voice agent and voice campaigns. Re-exported by lib/api (index.js): import from '@/lib/api'. */
import { api } from './client';

// ── Voice Agent ──
// ── Voice campaigns: one campaign API for selected leads and uploaded files ──
// data: { name, description, notes, timezone, calling_window,
//         calling_config, start: 'now'|'scheduled'|'draft', scheduled_at,
//         prospect_ids | contacts, source_filename }. Calls use the shared Outbound SDR.
export const createVoiceCampaign = (data) => api.post('/api/campaigns', data);
// "What the agent will tell leads": the form's unsaved offer values (voice_campaigns/offer.py; nothing is saved).
export const previewCampaignOffer = (data) => api.post('/api/campaigns/offer-preview', data);
// F-08: the call an unsaved campaign (the form's body, as for createVoiceCampaign, plus prospect_id / sample_lead)
// or a saved one would place; built by the server's own call code, nothing saved.
export const previewCampaign = (body) => api.post('/api/campaigns/preview', body);
export const getCampaignPreview = (campaignId, prospectId) =>
  api.get(`/api/campaigns/${encodeURIComponent(campaignId)}/preview`, { params: prospectId ? { prospect_id: prospectId } : {} });
// Parses a CSV/XLSX without storing anything; returns { filename, total, skipped_rows, contacts }.
export const previewCampaignCsv = (file) => {
  const formData = new FormData();
  formData.append('file', file);
  return api.post('/api/campaigns/csv-preview', formData, {
    headers: { 'Content-Type': 'multipart/form-data' },
  });
};
// Start a draft/scheduled/missed campaign now, or pass scheduledAt to (re)schedule it (reason recorded).
export const startVoiceCampaign = (id, scheduledAt, extra = {}) =>
  api.post(`/api/campaigns/${id}/start`, scheduledAt ? { scheduled_at: scheduledAt, ...extra } : extra);
// body: { reason?, expected_version?, credits_topped_up? } (CampaignActionRequest)
export const cancelVoiceCampaign = (id, body = {}) => api.post(`/api/campaigns/${id}/cancel`, body);
export const pauseVoiceCampaign = (id, body = {}) => api.post(`/api/campaigns/${id}/pause`, body);
export const resumeVoiceCampaign = (id, body = {}) => api.post(`/api/campaigns/${id}/resume`, body);
// A "Waiting" or paused campaign -> completed; reason required.
export const closeVoiceCampaign = (id, reason) => api.post(`/api/campaigns/${id}/close`, { reason });
export const getVoiceCampaignEvents = (id) => api.get(`/api/campaigns/${id}/events`);
// { warnings, calling_window, effective_window, starts_at, retry_defaults } before saving a campaign.
export const checkCampaignSchedule = (data) => api.post('/api/campaigns/schedule-check', data);
// Manual actions on one contact (Tenant Admin; every body carries a reason).
// action: requeue {phone_number?} | dial-now | next-attempt {next_attempt_at} | attempts {reset, max_attempts} | remove
export const campaignContactAction = (campaignId, contactId, action, body) =>
  api.post(`/api/campaigns/${campaignId}/contacts/${contactId}/${action}`, body);
export const getCampaignContactEvents = (campaignId, contactId) =>
  api.get(`/api/campaigns/${campaignId}/contacts/${contactId}/events`);
// History of uploads made before files became a campaign source.
export const getCsvCallResults = (processId) => api.get(`/api/csv/results/${processId}`);

// ── Voice Campaigns ──
// Distinct from getCampaigns() below, which hits /api/call-logs/campaigns and
// returns only id/name/created_at for the Call Logs filter dropdown.
export const getVoiceCampaigns = () => api.get('/api/campaigns');
export const getVoiceCampaign = (id) => api.get(`/api/campaigns/${id}`);
export const getVoiceCampaignContacts = (id) => api.get(`/api/campaigns/${id}/contacts`);
export const deleteVoiceCampaign = (id) => api.delete(`/api/campaigns/${id}`);
// Name/description/notes any time; calling settings until it finishes;
// timezone, scheduled_at and contacts only while draft or scheduled.
export const updateVoiceCampaign = (id, data) => api.patch(`/api/campaigns/${id}`, data);
// One immediate outbound call (Single Call tab).  A number the contact rules hold back is a 409
// { code, allowed_at, message }; allow_recent + reason calls it anyway (Tenant Admin only).
// code "opted_out" (do-not-call) can never be overridden.
export const initiateCall = ({ phone_number, user_name, assistant_id, prospect_id, leadless, allow_recent, reason, campaign_id, purpose }) => {
  const body = new URLSearchParams();
  body.append('phone_number', phone_number || '');
  body.append('user_name', user_name || '');
  // What the call is about: a campaign's pitch, or a one-off purpose (shared Outbound SDR); neither = the default reason.
  if (campaign_id) body.append('campaign_id', campaign_id);
  if (purpose) body.append('purpose', purpose);
  if (assistant_id) {
    body.append('assistant_id', assistant_id);
  }
  if (allow_recent) {
    body.append('allow_recent', 'true');
    body.append('reason', reason || '');
  }
  // Who the call is for, exactly one: a lead (prospect_id) or a deliberate call without one (leadless).
  if (prospect_id) {
    body.append('prospect_id', prospect_id);
  }
  if (leadless) {
    body.append('leadless', 'true');
  }
  return api.post('/api/initiate-calls', body, {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });
};
export const scheduleVoiceCall = (data) => api.post('/api/voice/schedule', data);

export const getCallLogs = (params) => api.get('/api/call-logs', { params });
export const getCallLogDetail = (id) => api.get(`/api/call-logs/${id}`);
// { agent_type, search }: one row per caller number from the call logs, newest first (features/call_logs/callers.py).
export const getCallers = (params) => api.get('/api/call-logs/callers', { params });
// { url, expires_at }: a freshly signed recording URL the <audio> element can play directly.
export const getCallRecordingUrl = (id) => api.get(`/api/call-logs/${encodeURIComponent(id)}/recording-url`);
export const deleteCallLog = (id) => api.delete(`/api/call-logs/${id}`);
export const getVoiceCallStats = () => api.get('/api/call-logs/stats');
export const getCallStatsByAssistant = () => api.get('/api/call-logs/stats/by-assistant');
// Every Voice Agent dashboard number for [from, to): { from, to, tz, agent_id? }.
export const getVoiceDashboardSummary = (params) => api.get('/api/v1/voice/dashboard/summary', { params });
export const getCampaigns = () => api.get('/api/call-logs/campaigns');
