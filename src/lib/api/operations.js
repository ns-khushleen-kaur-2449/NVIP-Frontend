/** Scheduling, calendars, notifications, hand-offs, callbacks, do-not-call, intent review, lead scoring, rules and appointments. Re-exported by lib/api (index.js): import from '@/lib/api'. */
import { api } from './client';

// ── Scheduling (Tenant Admin views and edits): meeting types and executives for the appointment tools ──
export const listMeetingTypes = (includeInactive = false) =>
  api.get('/api/v1/scheduling/meeting-types', { params: { include_inactive: includeInactive } });
export const createMeetingType = (data) => api.post('/api/v1/scheduling/meeting-types', data);
export const updateMeetingType = (id, data) => api.patch(`/api/v1/scheduling/meeting-types/${id}`, data);
export const deactivateMeetingType = (id) => api.delete(`/api/v1/scheduling/meeting-types/${id}`);
export const listExecutives = () => api.get('/api/v1/scheduling/executives');
export const listExecutiveCandidates = () => api.get('/api/v1/scheduling/candidates');
export const createExecutive = (data) => api.post('/api/v1/scheduling/executives', data);
export const updateExecutive = (id, data) => api.patch(`/api/v1/scheduling/executives/${id}`, data);
export const deactivateExecutive = (id) => api.delete(`/api/v1/scheduling/executives/${id}`);
export const seedScheduling = () => api.post('/api/v1/scheduling/seed');
// Brochures for the lead's overview email: one per meeting type, plus the company default (meetingTypeId null). PDF only.
const brochurePath = (meetingTypeId) => (meetingTypeId
  ? `/api/v1/scheduling/meeting-types/${meetingTypeId}/brochure` : '/api/v1/scheduling/brochures/default');
export const listBrochures = () => api.get('/api/v1/scheduling/brochures');
// `name` (optional) is what the attachment is called in emails; left out: the file's own name.
const brochureForm = (file, name) => {
  const form = new FormData();
  form.append('file', file);
  if (name && name.trim()) form.append('name', name.trim());
  return form;
};
export const uploadBrochure = (meetingTypeId, file, name) => {
  const form = brochureForm(file, name);
  return api.put(brochurePath(meetingTypeId), form, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const deleteBrochure = (meetingTypeId) => api.delete(brochurePath(meetingTypeId));
export const downloadBrochure = (id) => api.get(`/api/v1/scheduling/brochures/${id}/file`, { responseType: 'blob' });
// A brochure's description, shown in the brochure email a lead asks for ("ABOUT IT").
export const describeBrochure = (id, description) => api.patch(`/api/v1/scheduling/brochures/${id}`, { description });
// Rename a brochure: the attachment's file name in emails (".pdf" is added when missing).
export const renameBrochure = (id, name) => api.patch(`/api/v1/scheduling/brochures/${id}`, { name });

// Products a lead can ask for a brochure about (Settings; Tenant Admin edits). Saving one re-publishes
// the agents that use send_brochure with the new product list.
export const listProducts = () => api.get('/api/v1/scheduling/products');
export const createProduct = (data) => api.post('/api/v1/scheduling/products', data);
export const updateProduct = (id, data) => api.patch(`/api/v1/scheduling/products/${id}`, data);
export const uploadProductBrochure = (productId, file, name) => {
  const form = brochureForm(file, name);
  return api.put(`/api/v1/scheduling/products/${productId}/brochure`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
};
// A catalog row's brochure: stored on the brochure product with the row's name (created when missing).
export const uploadCatalogItemBrochure = (itemId, file, name) => {
  const form = brochureForm(file, name);
  return api.put(`/api/v1/catalog/items/${itemId}/brochure`, form, { headers: { 'Content-Type': 'multipart/form-data' } });
};
export const deleteProductBrochure = (productId) => api.delete(`/api/v1/scheduling/products/${productId}/brochure`);

// Brochures leads asked for on calls, and the manual overrides (approve | reject | cancel | resend, with a reason).
export const listBrochureRequests = (params) => api.get('/api/v1/brochure-requests', { params });
export const decideBrochureRequest = (id, action, reason, extra = {}) => api.post(`/api/v1/brochure-requests/${id}/${action}`, { reason, ...extra });

// Events on one connected calendar (see src/lib/calendar.js for the "my primary calendar" helpers).
export const listCalendarEvents = (connectionId, params) =>
  api.get(`/api/v1/calendar/connections/${connectionId}/events`, { params });
export const createCalendarEvent = (connectionId, data) =>
  api.post(`/api/v1/calendar/connections/${connectionId}/events`, data);
export const deleteCalendarEvent = (connectionId, eventId) =>
  api.delete(`/api/v1/calendar/connections/${connectionId}/events/${encodeURIComponent(eventId)}`);

// ── Calendar connections (Nylas; provider = google | microsoft | icloud) ──
export const getCalendarProviders = () => api.get('/api/v1/calendar/providers');
export const getCalendarConnections = () => api.get('/api/v1/calendar/connections');
export const startCalendarConnect = (provider, redirectUri) =>
  api.post('/api/v1/calendar/connections/connect', { provider, ...(redirectUri ? { redirect_uri: redirectUri } : {}) });
export const completeCalendarOAuth = (data) => api.post('/api/v1/calendar/oauth/callback', data);
export const disconnectCalendarConnection = (id, force = false) =>
  api.delete(`/api/v1/calendar/connections/${id}`, { params: force ? { force: true } : {} });
export const setPrimaryCalendarConnection = (id) => api.post(`/api/v1/calendar/connections/${id}/primary`);
export const listConnectionCalendars = (id) => api.get(`/api/v1/calendar/connections/${id}/calendars`);
export const setBookingCalendar = (id, calendarId) =>
  api.put(`/api/v1/calendar/connections/${id}/booking-calendar`, { calendar_id: calendarId });

// ── Notifications (the signed-in user's) ──
export const getNotifications = (params) => api.get('/api/v1/notifications', { params });
export const getUnreadNotificationCount = () => api.get('/api/v1/notifications/unread-count');
export const markNotificationRead = (id) => api.post(`/api/v1/notifications/${id}/read`);
export const markAllNotificationsRead = () => api.post('/api/v1/notifications/read-all');

// Did the lead ask for a callback on this call, and was one scheduled?
// { requested, unscheduled, callback_task_id, scheduled_call_id, prospect_id }
export const getCallCallbackFollowUp = (callId) => api.get(`/api/call-logs/${encodeURIComponent(callId)}/callback-follow-up`);
// Human handoffs of one call: status (requested, transfer_started, refused, callback_created), target, reason, summary.
export const getCallHandoffs = (callId) => api.get(`/api/call-logs/${encodeURIComponent(callId)}/handoffs`);

// ── Hand-offs: callbacks a person must make (Tenant Admin) ──
// params: { status: open | done | cancelled }
export const getCallbackHandoffs = (params) => api.get('/api/v1/callback-handoffs', { params });
// { agent_type } (an agent workspace): only hand-offs made on that agent's calls.
export const getCallbackHandoffCount = (params) => api.get('/api/v1/callback-handoffs/count', params ? { params } : undefined);
export const getCallbackHandoffEvents = (id) => api.get(`/api/v1/callback-handoffs/${id}/events`);
// action: done | cancel | schedule-call {scheduled_time, assistant_id?}; every body carries a reason.
export const callbackHandoffAction = (id, action, body) => api.post(`/api/v1/callback-handoffs/${id}/${action}`, body);

// ── Scheduled calls and callbacks (Tenant Admin) ──
export const getScheduledCalls = (params) => api.get('/api/v1/scheduled-calls', { params });
export const getScheduledCallEvents = (id) => api.get(`/api/v1/scheduled-calls/${id}/events`);
// action: requeue | dial-now | next-attempt | attempts | reschedule {scheduled_time} | reassign {assistant_id}
//         | cancel | handled; every body carries a reason.
export const scheduledCallAction = (id, action, body) => api.post(`/api/v1/scheduled-calls/${id}/${action}`, body);

// ── Do-not-call (Tenant Admin; a Super Admin passes tenant_id) ──
export const getDoNotCallEntries = (params) => api.get('/api/v1/do-not-call', { params });
export const getDoNotCallHistory = (params) => api.get('/api/v1/do-not-call/history', { params });
export const addDoNotCall = (phoneNumber, reason) => api.post('/api/v1/do-not-call', { phone_number: phoneNumber, reason });
export const removeDoNotCall = (id, reason) => api.delete(`/api/v1/do-not-call/${id}`, { data: { reason } });
export const confirmDoNotCall = (id, reason) => api.post(`/api/v1/do-not-call/${id}/confirm`, reason ? { reason } : {});
// "Not an opt-out": { reverted, prospect_id, restored_stage, requeued_contact_ids, requeued_scheduled_call_ids }
export const revertDoNotCall = (id, reason) => api.post(`/api/v1/do-not-call/${id}/revert`, { reason });

// ── Intent review (Tenant Admin; a Super Admin passes tenant_id) ──
// params: { status: pending | approved | rejected, page, page_size, tenant_id }
export const getIntentReviewQueue = (params) => api.get('/api/intent-assessment/review-queue', { params });
export const getIntentAssessment = (id, params) => api.get(`/api/intent-assessment/${id}`, { params });
// One call log's assessment (database or Vapi id): { assessment | null, review | null }; anyone who may see it.
export const getCallIntentAssessment = (callId) => api.get(`/api/intent-assessment/calls/${callId}`);
// A prospect's assessment status (latest call, accepted intent, label, secondary badge), with or without a score.
export const getProspectAssessmentStatus = (prospectId) =>
  api.get(`/api/intent-assessment/prospects/${prospectId}/status`);
// decision: approved | rejected; 409 when someone already reviewed it.
// edits (optional, with approved): the reviewer's corrections - primary_intent, secondary_intents,
// buying_signals, rationale, confidence (0-100), opt_out_confirmed. Omitted fields keep the AI value.
export const reviewIntentAssessment = (id, decision, reason, params, edits) =>
  api.post(`/api/intent-assessment/${id}/review`, { decision, reason, ...edits }, { params });

// Conversion Workspace (tenant scoped; a Super Admin passes tenant_id).
export const getConversionWorkspace = (params) => api.get('/api/ai/conversion/workspace', { params });
export const getConversionTimeline = (prospectId, params) =>
  api.get(`/api/ai/conversion/prospects/${prospectId}/timeline`, { params });
export const getConversionHistory = (prospectId, params) =>
  api.get(`/api/ai/conversion/prospects/${prospectId}/history`, { params });
export const getConversionEvidenceCandidates = (prospectId, params) =>
  api.get(`/api/ai/conversion/prospects/${prospectId}/evidence-candidates`, { params });
export const verifyConversionEvidence = (prospectId, data) =>
  api.post(`/api/ai/conversion/prospects/${prospectId}/verifications`, data);
export const approveConversionDecision = (decisionId, data) =>
  api.post(`/api/ai/conversion/decisions/${decisionId}/approve`, data);
export const rejectConversionDecision = (decisionId, data) =>
  api.post(`/api/ai/conversion/decisions/${decisionId}/reject`, data);
// Evaluate a prospect again now (a new decision); data: { tenant_id?, idempotency_key }.
export const reassessConversion = (prospectId, data) =>
  api.post(`/api/ai/conversion/prospects/${prospectId}/reassess`, data);

// ── Lead scoring parameters (Tenant Admin / Super Admin edit with a reason; Super Admin passes tenant_id) ──
// update body: { disabled: [parameter], reason, expected_config_hash } — 409 when the hash is out of date.
export const getLeadScoringConfig = (params) => api.get('/api/lead-scoring/config', { params });
export const updateLeadScoringConfig = (data, params) => api.put('/api/lead-scoring/config', data, { params });
export const getLeadScoringConfigHistory = (params) => api.get('/api/lead-scoring/config/history', { params });
// Counts of the tenant's prospects by classification, freshness, assessment and Data Completeness (read only).
export const getLeadScoringOverview = (params) => api.get('/api/lead-scoring/overview', { params });
// One pass of the score refresh for the tenant (Tenant Admin / Super Admin): { scored, fresh, no_fit_data, missing, failed }.
export const rescoreLeadScores = (params) => api.post('/api/lead-scores/rescore', null, { params });

// ── Tenant rules (Tenant Admin edits with a reason; Super Admin passes tenant_id) ──
export const getContactRules = (params) => api.get('/api/v1/contact-rules', { params });
export const updateContactRules = (data, params) => api.put('/api/v1/contact-rules', data, { params });
export const getContactRulesHistory = (params) => api.get('/api/v1/contact-rules/history', { params });
export const getCallingBound = (params) => api.get('/api/v1/contact-rules/calling-bound', { params });
export const getAppointmentRules = (params) => api.get('/api/v1/appointment-rules', { params });
export const updateAppointmentRules = (data, params) => api.put('/api/v1/appointment-rules', data, { params });
export const getAppointmentRulesHistory = (params) => api.get('/api/v1/appointment-rules/history', { params });

// ── Appointments ──
// params: { tab, agent, campaign, executive, from, to, q, page, page_size, tenant_id }
// -> { items, total, page, page_size, tab, counts: {tab: n}, calendar: {disconnected, message} }
export const getAppointments = (params) => api.get('/api/v1/appointments', { params });
export const getAppointment = (id) => api.get(`/api/v1/appointments/${id}`);
// action: cancel | reschedule {start_at, end_at?} | restore | complete | no-show; body carries reason (+ expected_version)
export const appointmentAction = (id, action, body) => api.post(`/api/v1/appointments/${id}/${action}`, body);
// Send the lead's confirmation or overview email again ({ kind, reason }).
export const resendAppointmentEmail = (id, body) => api.post(`/api/v1/appointments/${id}/resend-email`, body);
export const relinkAppointment = (id, body) => api.patch(`/api/v1/appointments/${id}/link`, body);
export const getProspectTimeline = (id) => api.get(`/api/v1/prospects/${id}/timeline`);
