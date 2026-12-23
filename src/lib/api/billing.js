/** Billing (Stripe) and Book a Demo. Re-exported by lib/api (index.js): import from '@/lib/api'. */
import { api } from './client';

// ── Billing (Stripe; Tenant Admin only, always for their own tenant) ──
export const getBillingPlans = () => api.get('/api/v1/billing/plans');
// Book a Demo (P2.8/P2.9): the signed-in Tenant Admin's demo requests and bookings. The tenant is always the session's.
// Lists take { limit, offset } and answer the total in the X-Total-Count header.
export const createDemoRequest = (body) => api.post('/api/v1/demo-requests', body);
export const getDemoRequests = (params) => api.get('/api/v1/demo-requests', { params });
export const getDemoRequest = (id) => api.get(`/api/v1/demo-requests/${id}`);
export const cancelDemoRequest = (id) => api.post(`/api/v1/demo-requests/${id}/cancel`);
export const getDemoBookings = (params) => api.get('/api/v1/demo-bookings', { params });
export const getDemoBooking = (id) => api.get(`/api/v1/demo-bookings/${id}`);
export const cancelDemoBooking = (id) => api.post(`/api/v1/demo-bookings/${id}/cancel`);
// The tenant's own calls with their transcripts: the Receptionist's (request) and the demo's (booking).
export const getDemoRequestTranscript = (id) => api.get(`/api/v1/demo-requests/${id}/transcript`);
export const getDemoBookingTranscript = (id) => api.get(`/api/v1/demo-bookings/${id}/transcript`);
// One demo call's short-lived playback link { url, expires_at } (about 30 minutes): fetched on play, never cached.
// 404 detail.code recording_not_found: that call has no recording.
export const getDemoBookingRecording = (id, attemptNumber) =>
  api.get(`/api/v1/demo-bookings/${id}/calls/${attemptNumber}/recording`);
// Whether the tenant can still ask for a demo: { can_request, all_demos_used, offered, remaining, message }.
export const getDemoAllowance = () => api.get('/api/v1/demo-agents/allowance');
// Book a demo from an agent card (Tenant Admins only, 403 otherwise). The demos offered to the tenant, each with
// product_agent_key (the card it belongs to), job_roles, already_used, used_status and used_message.
export const getDemoAgents = () => api.get('/api/v1/demo-agents');
// The free times of one demo, by day: { timezone, job_roles, days: [{ date, slots: [{ start, end, time_label }] }] }.
// Asked every time the form opens: never cached, never shared between cards.
export const getDemoCardSlots = (slug, timezone) =>
  api.get(`/api/v1/demo-agents/${encodeURIComponent(slug)}/slots`, { params: timezone ? { timezone } : {} });
// Books at once, with no Receptionist call: 201 booked, 200 the same idempotency_key sent again (also a success).
export const bookDemoFromCard = (slug, body) => api.post(`/api/v1/demo-agents/${encodeURIComponent(slug)}/book`, body);
export const getBillingSubscription = () => api.get('/api/v1/billing/subscription');
export const syncBillingSubscription = () => api.post('/api/v1/billing/sync');
export const getBillingInvoices = () => api.get('/api/v1/billing/invoices');
export const createCheckoutSession = (plan, interval = 'month') => api.post('/api/v1/billing/checkout-session', { plan, interval });
export const createPortalSession = () => api.post('/api/v1/billing/portal-session');
export const changeBillingPlan = (plan, interval = 'month') => api.post('/api/v1/billing/change-plan', { plan, interval });
// Pricing is per agent: cancel / resume name the agent (billing key from config/agents.js) whose subscription to change.
export const cancelBillingSubscription = (agent) => api.post('/api/v1/billing/cancel', { agent });
export const resumeBillingSubscription = (agent) => api.post('/api/v1/billing/resume', { agent });
