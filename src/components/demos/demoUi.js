// Book a Demo (P2.8): how the page words and colours the backend's statuses. Every value comes from the API; these maps
// only choose the words and the tone, and an unknown value is shown as the backend sent it (never hidden or guessed).

export const CONSENT_TEXT_VERSION = '2026-11-demo-call-v1';
export const CONSENT_TEXT =
  "I agree that NVIP's AI receptionist may call this number now to help me choose and book a product demo, and " +
  'that the demo agent I book may call it at the booked time. Calls are made by AI voice assistants and may be recorded.';

export const REQUEST_STATUS = {
  queued: ['Queued', 'accent'],
  calling: ['Calling', 'info'],
  booked: ['Booked', 'good'],
  ended_no_booking: ['Ended without booking', 'neutral'],
  failed: ['Failed', 'bad'],
  cancelled: ['Cancelled', 'neutral'],
};

export const BOOKING_STATUS = {
  booked: ['Booked', 'info'],
  in_progress: ['In progress', 'accent'],
  completed: ['Completed', 'good'],
  no_show: ['No show', 'warn'],
  cancelled: ['Cancelled', 'neutral'],
  failed: ['Failed', 'bad'],
  // Given back by NVIP (a failure on our side, or a Super Admin): it does not count, so it can be booked again.
  voided: ['Not counted', 'neutral'],
};

const CALL_STATUS = {
  dialing: ['Dialling', 'info'],
  placed: ['Call placed', 'info'],
  uncertain: ['Confirming with the provider', 'warn'],
  live: ['Live', 'accent'],
  not_placed: ['Not placed', 'bad'],
};
const CALL_OUTCOME = {
  answered: ['Answered', 'good'],
  no_answer: ['No answer', 'warn'],
  platform_error: ['Call error', 'bad'],
};

export const NOTIFICATION_STATUS = {
  pending: ['Pending', 'neutral'],
  sending: ['Sending', 'info'],
  accepted: ['Accepted by provider', 'info'],
  delivered: ['Delivered', 'good'],
  logged: ['Logged only (not sent)', 'neutral'],
  skipped: ['Skipped', 'neutral'],
  failed: ['Failed', 'bad'],
};

export const NOTIFICATION_KIND = {
  confirmation: 'Confirmation',
  reminder_24h: 'Reminder (24 hours)',
  reminder_1h: 'Reminder (1 hour)',
  call_started: 'Call started',
  no_show: 'No-show notice',
  failed: 'Failure notice',
};

// status_reason / failure_reason codes the backend sends, in words. Unknown codes are shown as sent.
export const REASONS = {
  cancelled_by_tenant: 'Cancelled by you.',
  dialing: 'Placing the call now.',
  call_unconfirmed: 'We are confirming with our calling provider whether the call was placed. We never call twice.',
  retry_after_no_answer: "You didn't answer. We will try again shortly.",
  retry_after_platform_error: "The call couldn't be connected (phone line problem). We will try again shortly.",
  call_ended_without_booking: 'The call ended without a booking. You can request another call.',
  no_answer_retries_exhausted: "We couldn't reach you after several tries. Request a new call when you're free.",
  platform_retries_exhausted: "We couldn't connect the call after several tries (phone line problem). Please request a new call later.",
  no_call_found: 'The call was never placed.',
  vapi_not_configured: 'Our calling service is not set up yet.',
  call_signing_not_configured: 'Our calling service is not set up yet.',
  server_url_not_configured: 'Our calling service is not set up yet.',
  phone_number_not_configured: 'Our outbound phone number is not set up yet.',
  receptionist_not_published: 'Our AI receptionist is not set up yet.',
  receptionist_prompt_not_usable: 'Our AI receptionist is not set up yet.',
  receptionist_tools_not_registered: 'Our AI receptionist is not set up yet.',
  receptionist_not_available_to_tenant: 'The AI receptionist is not available to your workspace.',
  requester_unavailable: 'The person who asked is no longer in this workspace.',
  invalid_phone_number: 'The phone number is not valid.',
  no_call_consent: 'Call consent is missing.',
  dispatch_window_missed: 'The demo call could not be started on time.',
  no_published_demo_assistant: 'The demo agent is not available right now.',
  booked_from_agent_card: 'Booked from the agent card, without a receptionist call.',
};

export const reasonText = (code) => (code ? REASONS[code] || code : null);

// A booking's explanation depends on its status as well as its reason.  Only a VOIDED booking was given back (it does
// not count, so the demo can be booked again); a booking that ended "failed" before failures on NVIP's side were voided
// automatically still uses its demo up, and is never told otherwise.
const GIVEN_BACK = "This booking was voided: it doesn't count, so you can book this demo again.";
const VOIDED_FOR = {
  dispatch_window_missed: `The demo call couldn't be started on time because of a problem on our side. ${GIVEN_BACK}`,
  platform_retries_exhausted: `We couldn't connect the demo call after several tries because of a problem on our side. ${GIVEN_BACK}`,
};
const MANUALLY_VOIDED = "NVIP voided this booking: it doesn't count, so you can book this demo again.";
const FAILED_FOR = {
  dispatch_window_missed: 'The demo call could not be started on time.',
  platform_retries_exhausted: "We couldn't connect the demo call after several tries.",
};

/** A booking's status explained: { status, failure_reason } as the backend sends them. */
export function bookingReason(booking) {
  if (!booking) return null;
  const code = booking.failure_reason;
  if (booking.status === 'voided') return VOIDED_FOR[code] || MANUALLY_VOIDED;
  if (booking.status === 'failed') return FAILED_FOR[code] || reasonText(code);
  return reasonText(code);
}

// A retry the Receptionist has scheduled: said with its time ("We'll try again at 14:48").
const RETRY_REASONS = {
  retry_after_no_answer: "You didn't answer.",
  retry_after_platform_error: "The call couldn't be connected (phone line problem).",
};

/** A clock time (HH:MM) in a given zone, else the browser's; null when there is no valid moment. */
export function formatClock(value, timeZone) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  try {
    return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', ...(timeZone ? { timeZone } : {}) })
      .format(date);
  } catch {
    return null;
  }
}

/** A request's status reason in words; a queued retry says when it will be tried ("We'll try again at 14:48"). */
export function requestReason(request) {
  if (!request) return null;
  const retry = RETRY_REASONS[request.status_reason];
  const at = request.status === 'queued' ? formatClock(request.next_attempt_at) : null;
  if (retry && at) return `${retry} We'll try again at ${at}.`;
  return reasonText(request.status_reason);
}

export const OPEN_REQUEST_STATUSES = ['queued', 'calling'];
export const ACTIVE_BOOKING_STATUSES = ['booked', 'in_progress'];

const pick = (map, value) => map[value] || [value, 'neutral'];
export const requestStatus = (value) => pick(REQUEST_STATUS, value);
export const bookingStatus = (value) => pick(BOOKING_STATUS, value);
export const notificationStatus = (value) => pick(NOTIFICATION_STATUS, value);

/**
 * A call that really connected: ended with the platform's own `answered` outcome (Vapi's end reason classified by the
 * backend). `status: 'ended'` alone is never proof: a platform error, a missed call or no answer also end.
 */
export const callConnected = (call) => call?.status === 'ended' && call.outcome === 'answered';

/** The transcript is offered only for a call that connected and whose transcript exists (`has_transcript`). */
export const transcriptAvailable = (call) => callConnected(call) && call.has_transcript === true;

/** A call attempt as words: its outcome once it ended, else its state. */
export function callStatus(call) {
  if (!call) return null;
  if (call.status === 'ended') return pick(CALL_OUTCOME, call.outcome || 'ended');
  return pick(CALL_STATUS, call.status);
}

/** E.164 from what was typed: spaces, dashes, dots and brackets dropped; a leading + and 7-15 digits required. */
export function toE164(value) {
  const compact = (value || '').trim().replace(/[\s\-().]/g, '');
  const normalised = compact.startsWith('00') ? `+${compact.slice(2)}` : compact;
  return /^\+[1-9]\d{6,14}$/.test(normalised) ? normalised : null;
}

export function browserTimezone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** A key per submission, kept across retries of the same click (the backend returns the same request for it). */
export function newIdempotencyKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return `demo-${crypto.randomUUID()}`;
  return `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

/** A moment in a given zone (the booking's own), else the browser's. */
export function formatWhen(value, timeZone) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  try {
    return new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', ...(timeZone ? { timeZone } : {}) })
      .format(date);
  } catch {
    return date.toLocaleString();
  }
}

export function formatDuration(seconds) {
  if (seconds === null || seconds === undefined) return '—';
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  return minutes ? `${minutes} min ${rest} s` : `${rest} s`;
}

export const shortId = (id) => (id ? String(id).slice(0, 8).toUpperCase() : '—');

/** How far away a moment is, in words ("in 2 days", "in 3 hours", "5 minutes ago"); null when there is none. */
export function fromNow(value, now = Date.now()) {
  if (!value) return null;
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return null;
  const diff = time - now;
  const abs = Math.abs(diff);
  try {
    const words = new Intl.RelativeTimeFormat('en-GB', { numeric: 'auto' });
    if (abs < 3600000) return words.format(Math.round(diff / 60000), 'minute');
    if (abs < 86400000) return words.format(Math.round(diff / 3600000), 'hour');
    return words.format(Math.round(diff / 86400000), 'day');
  } catch {
    return null;
  }
}

/** Names as one phrase: "A", "A and B", "A, B and C". */
export function listOf(names) {
  if (names.length < 2) return names[0] || '';
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
