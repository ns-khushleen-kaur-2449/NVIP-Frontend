import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Building2, CalendarCheck, CalendarPlus, ChevronDown, Clock, Globe, Mail, MessageSquare, Phone, PhoneCall, Sparkles,
  Timer,
} from 'lucide-react';
import {
  cancelDemoBooking, cancelDemoRequest, createDemoRequest, getDemoAllowance, getDemoBookingRecording,
  getDemoBookingTranscript, getDemoBookings, getDemoRequestTranscript, getDemoRequests,
} from '@/lib/api';
import DemoResultCard, { BILLING_PATH, BuyPlanLink } from '@/components/demos/DemoResultCard';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import DemoTranscript, { TranscriptPanel } from '@/components/demos/DemoTranscript';
import { useAuth } from '@/lib/AuthContext';
import { clearIntent } from '@/lib/afterSignIn';
import { timeZoneLabel } from '@/lib/signup';
import { errorMessage } from '@/hooks/useApiAction';
import { cn } from '@/lib/utils';
import ConfirmDialog from '@/components/ops/ConfirmDialog';
import OpsButton from '@/components/ops/OpsButton';
import StatusBadge from '@/components/ops/StatusBadge';
import BackLink from '@/components/shared/BackLink';
import { EmptyState, ErrorState, SkeletonRows } from '@/components/ops/States';
import {
  ACTIVE_BOOKING_STATUSES, CONSENT_TEXT, CONSENT_TEXT_VERSION, NOTIFICATION_KIND, OPEN_REQUEST_STATUSES,
  bookingStatus, browserTimezone, callStatus, formatDuration, formatWhen, newIdempotencyKey, notificationStatus,
  bookingReason, fromNow, listOf, requestReason, requestStatus, shortId, toE164, transcriptAvailable,
} from '@/components/demos/demoUi';

const PAGE = 20;
// While a request is being called or a demo is live, the page asks the backend again this often.
export const POLL_MS = 5000;

const total = (response, fallback) => {
  const value = Number(response?.headers?.['x-total-count']);
  return Number.isFinite(value) ? value : fallback;
};

// One look for every text field on the page: the label always sits above its box, never beside it.
const INPUT = 'block h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground '
  + 'placeholder:text-muted-foreground transition-colors hover:border-[color:color-mix(in_srgb,var(--ops-accent)_40%,hsl(var(--border)))] '
  + 'focus:border-[color:var(--ops-accent)] aria-[invalid=true]:border-[color:var(--ops-bad)]';
const LABEL = 'block text-sm font-medium text-foreground';
const EYEBROW = 'text-xs font-semibold uppercase tracking-wide text-muted-foreground';

function Status({ value, map }) {
  const [label, tone] = map(value);
  return <StatusBadge label={label} tone={tone} />;
}

function CallBadge({ call, empty = 'Not started' }) {
  const shown = callStatus(call);
  if (!shown) return <span className="text-sm text-muted-foreground">{empty}</span>;
  return (
    <span className="inline-flex flex-wrap items-center gap-x-2 gap-y-0.5">
      <StatusBadge label={shown[0]} tone={shown[1]} />
      {call.attempts > 1 && <span className="text-xs text-muted-foreground">Attempt {call.attempt_number} of {call.attempts}</span>}
    </span>
  );
}

// Optional business context for personalising the demo call (all optional; blanks are never sent).
export const CONTEXT_FIELDS = [
  { name: 'product_name', label: 'What do you sell?', max: 120, placeholder: 'e.g. Appointment booking app for clinics',
    hint: 'For the Real Estate demo, enter your project name: the demo call then uses it.' },
  { name: 'target_audience', label: 'Who do you sell to?', max: 200, placeholder: 'e.g. Independent dental clinics' },
  { name: 'sales_pitch', label: 'Your one-line pitch', max: 300, placeholder: 'e.g. Fewer no-shows with automatic reminders',
    wide: true },
];
const EMPTY_CONTEXT = Object.fromEntries(CONTEXT_FIELDS.map(({ name }) => [name, '']));

/** The filled context fields only, trimmed; null when none is filled (then nothing extra is sent). */
export function demoContextOf(values) {
  const filled = Object.fromEntries(CONTEXT_FIELDS
    .map(({ name }) => [name, (values?.[name] || '').trim()])
    .filter(([, value]) => value));
  return Object.keys(filled).length ? filled : null;
}

// What the page says when every demo is booked or used, if the backend sent no message of its own.
export const ALL_DEMOS_USED_TEXT = 'All demos for your workspace have been booked or used. To try a product further, choose a plan.';

/**
 * The request form: number and consent (name and email are the signed-in profile's), plus optional business context.
 * `blocked` (every demo booked or used): the button stays off, so no Receptionist call is wasted.
 */
function RequestForm({ user, blocked, onCreated, onInProgress, onAllDemosUsed }) {
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [context, setContext] = useState(EMPTY_CONTEXT);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(newIdempotencyKey());
  // Sent with the request as before: the backend uses the workspace's zone and keeps this only as a backup.
  const timezone = browserTimezone();
  // Shown: the zone the demo calls really use (the workspace's, chosen at sign-up), else the browser's.
  const shownTimezone = timeZoneLabel(user?.tenant?.default_timezone || timezone);
  const filledContext = CONTEXT_FIELDS.filter(({ name }) => context[name].trim()).length;

  const submit = async (event) => {
    event.preventDefault();
    setError(null);
    const e164 = toE164(phone);
    if (!e164) {
      setError('Enter the number in international format, starting with + and the country code (for example +91 98765 43210).');
      return;
    }
    if (!consent) {
      setError('Please agree to receive the call.');
      return;
    }
    setBusy(true);
    const demoContext = demoContextOf(context);
    try {
      const { data } = await createDemoRequest({
        phone_number: e164, call_consent: true, consent_text_version: CONSENT_TEXT_VERSION,
        idempotency_key: key.current, ...(timezone ? { timezone } : {}),
        ...(demoContext ? { demo_context: demoContext } : {}),
      });
      key.current = newIdempotencyKey();
      setPhone('');
      setConsent(false);
      setContext(EMPTY_CONTEXT);
      onCreated(data);
    } catch (failure) {
      const detail = failure?.response?.data?.detail;
      // Branch on the code: each 409 keeps its own message.
      if (failure?.response?.status === 409 && detail?.code === 'request_in_progress') {
        onInProgress(detail.message);
      } else if (failure?.response?.status === 409 && detail?.code === 'all_demos_used') {
        onAllDemosUsed(detail.message);
      } else if (!failure?.response) {
        // Nothing came back: the same key is kept, so trying again can never make a second request.
        setError('We could not reach NVIP. Check your connection and try again.');
      } else {
        setError(errorMessage(failure, 'Your request could not be sent.'));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} aria-label="Request a demo call" className="ops-card overflow-hidden" noValidate>
      <div className="flex items-start gap-3 border-b border-border px-5 py-4 sm:px-6">
        <span aria-hidden="true" className="ops-tone ops-tone-accent flex h-10 w-10 shrink-0 items-center justify-center rounded-xl">
          <PhoneCall className="h-5 w-5" />
        </span>
        <div>
          <h2 className="text-lg font-semibold leading-tight">Talk to our AI receptionist</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            It calls you, explains the AI agents you can try and books a demo at a time that suits you. You do not need to
            choose an agent first.
          </p>
        </div>
      </div>

      <div className="space-y-5 px-5 py-5 sm:px-6">
        <dl className="grid gap-3 rounded-xl bg-[hsl(var(--surface-2))] p-4 text-sm sm:grid-cols-3">
          <div className="min-w-0">
            <dt className={EYEBROW}>Name</dt>
            <dd className="mt-0.5 truncate font-medium">{user?.name || '—'}</dd>
          </div>
          <div className="min-w-0">
            <dt className={EYEBROW}>Email</dt>
            <dd className="mt-0.5 break-all font-medium">{user?.email || '—'}</dd>
          </div>
          <div className="min-w-0">
            <dt className={EYEBROW}>Your timezone</dt>
            <dd className="mt-0.5 font-medium" data-testid="demo-timezone">{shownTimezone || 'Your workspace default'}</dd>
            <dd className="text-xs text-muted-foreground">
              Change it in <Link to="/settings" className="font-medium text-[color:var(--ops-accent-ink)] underline underline-offset-2">Settings</Link>
            </dd>
          </div>
        </dl>

        <div className="space-y-1.5">
          <label htmlFor="demo-phone" className={LABEL}>Phone number to call</label>
          <div className="relative max-w-sm">
            <Phone aria-hidden="true"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <input id="demo-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone}
              onChange={(event) => setPhone(event.target.value)} placeholder="+91 98765 43210"
              aria-describedby="demo-phone-help" aria-invalid={Boolean(error) || undefined}
              className={cn(INPUT, 'pl-9')} />
          </div>
          <p id="demo-phone-help" className="text-xs text-muted-foreground">Include the country code.</p>
        </div>

        <details className="group rounded-xl border border-border">
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl px-4 py-3 hover:bg-[hsl(var(--surface-2))] [&::-webkit-details-marker]:hidden">
            <Building2 className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="flex-1 text-sm font-medium">
              Tell us about your business <span className="font-normal text-muted-foreground">(optional)</span>
            </span>
            {filledContext > 0 && (
              <span className="text-xs text-muted-foreground">{filledContext} of {CONTEXT_FIELDS.length} filled</span>
            )}
            <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
              aria-hidden="true" />
          </summary>
          <div className="space-y-4 border-t border-border px-4 pb-4 pt-3">
            <p className="text-xs text-muted-foreground">
              We use this to personalise the demo call to your business. It is optional: leave it empty and the demo
              follows its standard script.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              {CONTEXT_FIELDS.map(({ name, label, max, placeholder, hint, wide }) => (
                <div key={name} className={cn('min-w-0 space-y-1.5', wide && 'sm:col-span-2')}>
                  <div className="flex items-baseline justify-between gap-2">
                    <label htmlFor={`demo-${name}`} className={LABEL}>{label}</label>
                    <span aria-hidden="true" className="ops-num text-[11px] text-muted-foreground">
                      {context[name].length}/{max}
                    </span>
                  </div>
                  <input id={`demo-${name}`} type="text" maxLength={max} value={context[name]} placeholder={placeholder}
                    aria-describedby={hint ? `demo-${name}-hint` : undefined}
                    onChange={(event) => setContext((current) => ({ ...current, [name]: event.target.value }))}
                    className={INPUT} />
                  {hint && <p id={`demo-${name}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
                </div>
              ))}
            </div>
          </div>
        </details>

        <label className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors',
          consent ? 'border-[color:color-mix(in_srgb,var(--ops-accent)_50%,transparent)] bg-[hsl(var(--surface-2))]' : 'border-border')}>
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)}
            className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--ops-accent)]" />
          <span className="leading-relaxed">{CONSENT_TEXT}</span>
        </label>

        {error && (
          <p role="alert" className="ops-tone ops-tone-bad rounded-lg px-3 py-2 text-sm">{error}</p>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <OpsButton type="submit" variant="primary" busy={busy} disabled={!consent || blocked} className="h-10 px-5">
            <PhoneCall className="h-4 w-4" /> {busy ? 'Sending…' : 'Request a call'}
          </OpsButton>
          <p className="text-xs text-muted-foreground">
            {blocked
              ? <>All demos for your workspace have been booked or used.{' '}
                  <Link to={BILLING_PATH} className="font-medium text-[color:var(--ops-accent-ink)] underline underline-offset-2">
                    Choose a plan
                  </Link></>
              : consent ? 'Nothing is booked until you choose a time on the call.' : 'Tick the box above to request the call.'}
          </p>
        </div>
      </div>
    </form>
  );
}

/** What happens after a request, beside the form. */
function HowItWorks({ active }) {
  const next = active[0];
  const live = next?.status === 'in_progress';
  const steps = [
    ['Our AI receptionist calls you', 'Usually a few moments after you ask, on the number you give.'],
    ['Pick a demo and a time', 'Tell it what you need: it recommends an AI agent and books the demo.'],
    ['The AI agent calls you', 'At the booked time, the agent you chose calls you for a live demo.'],
  ];
  return (
    <aside aria-label="How it works" className="ops-card space-y-4 p-5">
      <h2 className="text-base font-semibold">How it works</h2>
      <ol className="space-y-4">
        {steps.map(([title, body], index) => (
          <li key={title} className="relative flex gap-3">
            {index < steps.length - 1 && (
              <span aria-hidden="true" className="absolute left-[13px] top-8 h-[calc(100%-12px)] w-px bg-border" />
            )}
            <span aria-hidden="true"
              className="ops-tone ops-tone-accent relative flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
              {index + 1}
            </span>
            <div>
              <p className="text-sm font-medium">{title}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{body}</p>
            </div>
          </li>
        ))}
      </ol>
      {next && (
        <div className="ops-tone ops-tone-info flex items-start gap-2.5 rounded-lg p-3 text-sm" data-testid="next-demo">
          <CalendarCheck className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold">{live ? 'Your demo is live now' : 'Your next demo'}</p>
            <p className="mt-0.5">
              {next.demo_agent?.name || 'AI agent'} · {formatWhen(next.scheduled_at, next.timezone)}
              {!live && fromNow(next.scheduled_at) ? ` (${fromNow(next.scheduled_at)})` : ''}
            </p>
            <p className="mt-1 text-xs opacity-90">
              {active.length > 1 ? `${active.length} demos booked. ` : ''}The AI agent calls you at the booked time.
            </p>
          </div>
        </div>
      )}
    </aside>
  );
}

const PROGRESS = ['Request received', 'Receptionist call', 'Demo booked'];

/** The request in progress: what has really happened so far (never "booked" before the backend says so). */
function OpenRequest({ request, onCancel }) {
  const [label, tone] = requestStatus(request.status);
  const reason = requestReason(request);
  const callOpen = ['dialing', 'placed', 'uncertain', 'live'].includes(request.receptionist_call?.status);
  const ringing = request.status === 'calling' || callOpen;
  // While calling, the backend asks the calling provider first and cancels only a call that ended or never started
  // (a ringing or live call is refused with its reason); a call still being placed is never offered.
  const cancellable = (request.status === 'queued' && !callOpen)
    || (request.status === 'calling' && ['placed', 'live'].includes(request.receptionist_call?.status));
  return (
    <section aria-label="Your demo request" className="ops-card overflow-hidden">
      <div className="flex flex-wrap items-start gap-4 px-5 py-5 sm:px-6">
        <span aria-hidden="true" className="relative flex h-12 w-12 shrink-0 items-center justify-center">
          {ringing && <span className="absolute inset-0 animate-ping rounded-full bg-[var(--ops-accent)] opacity-20" />}
          <span className="ops-tone ops-tone-accent relative flex h-12 w-12 items-center justify-center rounded-full">
            <PhoneCall className="h-5 w-5" />
          </span>
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold">Request <span className="font-mono">{shortId(request.id)}</span></h2>
            <StatusBadge label={label} tone={tone} />
          </div>
          <p className="text-sm">
            {request.status === 'queued' && !callOpen && `We received your request. Our AI receptionist will call ${request.phone_e164} shortly.`}
            {request.status === 'queued' && callOpen && `We are placing the call to ${request.phone_e164}.`}
            {request.status === 'calling' && `Our AI receptionist is calling ${request.phone_e164}.`}
          </p>
          {reason && <p className="text-sm text-muted-foreground">{reason}</p>}
        </div>
        {cancellable && (
          <OpsButton size="sm" variant="outline" onClick={() => onCancel(request)}>Cancel request</OpsButton>
        )}
      </div>
      <ol aria-label="Progress" className="grid grid-cols-3 border-t border-border bg-[hsl(var(--surface-2))] text-xs">
        {PROGRESS.map((step, index) => {
          const state = index === 0 ? 'done' : index === 1 ? 'current' : 'next';
          return (
            <li key={step} aria-current={state === 'current' ? 'step' : undefined}
              className="flex items-center gap-2 px-3 py-3 sm:px-6">
              <span aria-hidden="true" className={cn('h-2 w-2 shrink-0 rounded-full',
                state === 'done' && 'bg-[var(--ops-good)]',
                state === 'current' && 'bg-[var(--ops-accent)]',
                state === 'next' && 'bg-border')} />
              <span className={cn(state === 'next' ? 'text-muted-foreground' : 'font-medium')}>{step}</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

/** A request booked straight from an agent card (`source: agent_card`): it had no Receptionist call. */
export const fromAgentCard = (row) => row?.source === 'agent_card';

/**
 * One request, as a compact row: a Receptionist call (its result and transcript open below it), or a demo booked
 * from an agent card (labelled so, with no call result or transcript: there was no call).
 */
function RequestItem({ row }) {
  const card = fromAgentCard(row);
  const reason = card ? null : requestReason(row);
  // One Receptionist call may book several demos: every agent it booked, the first booked first.
  const chosen = row.booked_demo_agents?.length ? row.booked_demo_agents : card && row.demo_agent ? [row.demo_agent] : [];
  return (
    <li className="ops-card p-3 sm:px-4" data-testid={`request-${row.id}`} data-source={row.source || undefined}>
      <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:gap-6">
        <div className="min-w-0 lg:w-60 lg:shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold">{shortId(row.id)}</span>
            <Status value={row.status} map={requestStatus} />
            {card && <StatusBadge label="Agent card" tone="accent" />}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">{card ? 'Booked' : 'Requested'} {formatWhen(row.created_at)}</p>
        </div>
        <dl className="grid flex-1 grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div className="min-w-0">
            <dt className={EYEBROW}>Phone</dt>
            <dd className="mt-1 truncate">{row.phone_e164}</dd>
          </div>
          <div className="min-w-0">
            <dt className={EYEBROW}>{chosen.length > 1 ? 'Agents chosen' : 'Agent chosen'}</dt>
            <dd className="mt-1">
              {chosen.length
                ? <span data-testid="agents-chosen">{listOf(chosen.map((agent) => agent.name))}</span>
                : <span className="text-muted-foreground">Not chosen yet</span>}
            </dd>
          </div>
          {card ? (
            <div className="min-w-0 sm:col-span-2">
              <dt className={EYEBROW}>Booked from</dt>
              <dd className="mt-1" data-testid="request-source">Agents page <span className="text-muted-foreground">· no receptionist call</span></dd>
            </div>
          ) : <>
            <div className="min-w-0">
              <dt className={EYEBROW}>Receptionist call</dt>
              <dd className="mt-1"><CallBadge call={row.receptionist_call} empty="Not called yet" /></dd>
            </div>
            <div className="min-w-0">
              <dt className={EYEBROW}>Duration</dt>
              <dd className="mt-1">
                {row.call_duration_seconds !== null && row.call_duration_seconds !== undefined
                  ? <span>{formatDuration(row.call_duration_seconds)}</span>
                  : <span className="text-muted-foreground">—</span>}
              </dd>
            </div>
          </>}
        </dl>
      </div>
      {reason && <p className="mt-2 text-xs text-muted-foreground">{reason}</p>}
      {!card && transcriptAvailable(row.receptionist_call) && (
        <div className="mt-3 border-t border-border pt-3">
          <DemoTranscript load={() => getDemoRequestTranscript(row.id)} />
        </div>
      )}
    </li>
  );
}

function Notifications({ items }) {
  if (!items?.length) return <span className="text-sm text-muted-foreground">None yet</span>;
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map((item) => {
        const [label, tone] = notificationStatus(item.status);
        const sms = item.channel === 'sms';
        const Icon = sms ? MessageSquare : Mail;
        return (
          <li key={item.id}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card py-1 pl-2 pr-1 text-xs">
            <Icon className="h-3.5 w-3.5 text-muted-foreground" aria-hidden="true" />
            <span>{NOTIFICATION_KIND[item.kind] || item.kind}{sms ? ' (SMS)' : ''}</span>
            <StatusBadge label={label} tone={tone} title={item.last_error || undefined} />
          </li>
        );
      })}
    </ul>
  );
}

/** A booking's date as a small calendar leaf, in the booking's own zone. */
function DateLeaf({ value, timeZone }) {
  const date = value ? new Date(value) : null;
  if (!date || Number.isNaN(date.getTime())) return null;
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(timeZone ? { timeZone } : {}) })
      .formatToParts(date);
  } catch {
    return null;
  }
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return (
    <span aria-hidden="true"
      className="flex h-12 w-12 shrink-0 flex-col items-center overflow-hidden rounded-xl border border-border bg-card">
      <span className="w-full bg-[var(--ops-accent)] py-px text-center text-[10px] font-semibold uppercase tracking-wide text-white">
        {get('month')}
      </span>
      <span className="flex flex-1 items-center text-lg font-semibold leading-none">{get('day')}</span>
    </span>
  );
}

/**
 * One demo as a row: date, agent, status and when, always shown.  "Details" opens the rest in place: the demo call,
 * its notifications, its recording and transcript (loaded on opening) and, once completed, what a plan gives.
 */
function BookingItem({ row, onCancel }) {
  const [open, setOpen] = useState(false);
  const reason = bookingReason(row);
  const soon = row.status === 'booked' ? fromNow(row.scheduled_at) : null;
  const showNextTry = row.status === 'booked' && row.next_attempt_at && row.demo_call?.status === 'ended';
  const panel = `booking-details-${row.id}`;
  return (
    <li className="ops-card overflow-hidden" data-testid={`booking-${row.id}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 p-3 sm:px-4">
        <DateLeaf value={row.scheduled_at} timeZone={row.timezone} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold sm:text-base">{row.demo_agent?.name || '—'}</h3>
            <Status value={row.status} map={bookingStatus} />
            {soon && <span className="text-xs font-medium text-[color:var(--ops-accent-ink)]">{soon}</span>}
          </div>
          <p className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5" aria-hidden="true" /> {formatWhen(row.scheduled_at, row.timezone)}
            </span>
            <span className="inline-flex items-center gap-1">
              <Globe className="h-3.5 w-3.5" aria-hidden="true" /> {row.timezone}
            </span>
            {row.status === 'completed' && (
              <span className="inline-flex items-center gap-1">
                <Timer className="h-3.5 w-3.5" aria-hidden="true" /> <span>{formatDuration(row.call_duration_seconds)}</span>
              </span>
            )}
          </p>
          {reason && <p className="mt-1 text-xs text-muted-foreground">{reason}</p>}
        </div>
        <div className="flex items-center gap-1">
          {row.cancellable && (
            <OpsButton size="sm" variant="quiet" className="text-[color:var(--ops-bad)]" onClick={() => onCancel(row)}>
              Cancel
            </OpsButton>
          )}
          <OpsButton size="sm" variant="outline" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)}>
            {open ? 'Hide details' : 'Details'}
            <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} aria-hidden="true" />
          </OpsButton>
        </div>
      </div>
      {open && (
        <div id={panel} className="space-y-4 border-t border-border bg-[hsl(var(--surface-2))] p-3 sm:p-4">
          <div className="grid gap-4 rounded-xl border border-border bg-card p-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
            <div>
              <h4 className={EYEBROW}>Demo call</h4>
              <div className="mt-1.5">
                <CallBadge call={row.demo_call} empty={row.status === 'booked' ? 'Scheduled' : '—'} />
                {showNextTry && (
                  <p className="mt-1 text-xs text-muted-foreground">Next try {formatWhen(row.next_attempt_at, row.timezone)}</p>
                )}
              </div>
            </div>
            <div>
              <h4 className={EYEBROW}>Notifications</h4>
              <div className="mt-1.5"><Notifications items={row.notifications} /></div>
            </div>
          </div>
          {transcriptAvailable(row.demo_call) && (
            <TranscriptPanel load={() => getDemoBookingTranscript(row.id)}
              loadRecording={(attempt) => getDemoBookingRecording(row.id, attempt)} />
          )}
          {row.status === 'completed' && <DemoResultCard booking={row} />}
        </div>
      )}
    </li>
  );
}

/** Accessible tabs: arrow keys move between them, only the chosen one is in the tab order. */
function Tabs({ label, tabs, current, onChange }) {
  const refs = useRef({});
  const move = (event, index) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = tabs[(index + step + tabs.length) % tabs.length];
    onChange(next.id);
    refs.current[next.id]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((tab, index) => {
        const selected = tab.id === current;
        return (
          <button key={tab.id} ref={(node) => { refs.current[tab.id] = node; }} type="button" role="tab"
            id={`demo-tab-${tab.id}`} aria-selected={selected} aria-controls={`demo-panel-${tab.id}`}
            tabIndex={selected ? 0 : -1} onClick={() => onChange(tab.id)} onKeyDown={(event) => move(event, index)}
            className={cn('-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 text-sm font-medium transition-colors',
              selected ? 'border-[color:var(--ops-accent)] text-foreground'
                : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {tab.label}
            <span className={cn('rounded-full px-1.5 text-xs',
              selected ? 'ops-tone ops-tone-accent' : 'bg-[hsl(var(--surface-2))]')}>{tab.count}</span>
          </button>
        );
      })}
    </div>
  );
}

function TabPanel({ id, current, children }) {
  if (id !== current) return null;
  return (
    <div role="tabpanel" id={`demo-panel-${id}`} aria-labelledby={`demo-tab-${id}`} className="space-y-3 pt-1">
      {children}
    </div>
  );
}

/** Once a demo is done: one invitation to get the real agents, instead of the same steps on every demo. */
function UpgradeBanner({ completed }) {
  const names = [...new Set(completed.map((row) => row.demo_agent?.name).filter(Boolean))];
  return (
    <section aria-label="Demo results"
      className="ops-card flex flex-wrap items-center gap-4 p-5"
      style={{ background: 'linear-gradient(120deg, hsl(var(--card)) 40%, color-mix(in srgb, var(--ops-accent) 10%, hsl(var(--card))))' }}>
      <span aria-hidden="true" className="ops-tone ops-tone-accent flex h-11 w-11 shrink-0 items-center justify-center rounded-xl">
        <Sparkles className="h-5 w-5" />
      </span>
      <div className="min-w-[14rem] flex-1">
        <h2 className="text-base font-semibold">
          {names.length ? `You've tried ${listOf(names)}. Ready for the real thing?` : 'Ready for the real thing?'}
        </h2>
        <p className="mt-0.5 text-sm text-muted-foreground">
          Demos use sample details. With a plan, your agents work on your real leads, calendar and data. Open a completed
          demo under Past demos to see what each one gives you.
        </p>
      </div>
      <BuyPlanLink />
    </section>
  );
}

/** Every demo is booked or used: the backend's message, a way to a plan and a way out. */
function AllDemosUsedDialog({ message, onClose }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="ops max-w-md rounded-[14px]">
        <DialogHeader>
          <DialogTitle>All demos used</DialogTitle>
          <DialogDescription>{message || ALL_DEMOS_USED_TEXT}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2">
          <OpsButton variant="quiet" onClick={onClose}>Close</OpsButton>
          <Link to={BILLING_PATH}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-transparent bg-[var(--ops-accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--ops-accent-hover)]">
            <Sparkles className="h-4 w-4" aria-hidden="true" /> Choose a plan
          </Link>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function BookDemo() {
  const { user } = useAuth();
  // Arrived (possibly via the public "Book a demo" button and sign-in): the next sign-in goes to the usual home page.
  useEffect(() => { clearIntent(); }, []);
  const [requests, setRequests] = useState(null);
  const [bookings, setBookings] = useState(null);
  const [totals, setTotals] = useState({ requests: 0, bookings: 0 });
  const [loadError, setLoadError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [more, setMore] = useState(null);
  const [tab, setTab] = useState(null);
  // Every demo booked or used ({ message }), from GET /demo-agents/allowance or a 409 all_demos_used; null otherwise.
  const [allUsed, setAllUsed] = useState(null);
  const [allUsedOpen, setAllUsedOpen] = useState(false);
  const loaded = useRef({ requests: PAGE, bookings: PAGE });

  // Asked once on arrival.  If it cannot be read, the form stays usable: the backend refuses the request anyway.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const allowance = (await getDemoAllowance())?.data;
        if (!active || !allowance || allowance.can_request !== false) return;
        setAllUsed({ message: allowance.message || ALL_DEMOS_USED_TEXT });
        setAllUsedOpen(true);
      } catch { /* unknown: the form stays usable */ }
    })();
    return () => { active = false; };
  }, []);

  const load = useCallback(async () => {
    try {
      const [requestResponse, bookingResponse] = await Promise.all([
        getDemoRequests({ limit: Math.min(100, loaded.current.requests), offset: 0 }),
        getDemoBookings({ limit: Math.min(100, loaded.current.bookings), offset: 0 }),
      ]);
      setRequests(requestResponse.data);
      setBookings(bookingResponse.data);
      setTotals({ requests: total(requestResponse, requestResponse.data.length),
        bookings: total(bookingResponse, bookingResponse.data.length) });
      setLoadError(null);
    } catch (error) {
      setLoadError(errorMessage(error, 'Your demo requests could not be loaded.'));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const openRequest = requests?.find((row) => OPEN_REQUEST_STATUSES.includes(row.status)) || null;
  const liveDemo = bookings?.some((row) => row.status === 'in_progress');
  const watching = Boolean(openRequest || liveDemo);

  // Follow the request (and a live demo) until it settles, by asking the backend again: never by assuming.
  useEffect(() => {
    if (!watching) return undefined;
    const timer = setTimeout(load, POLL_MS);
    return () => clearTimeout(timer);
  }, [watching, requests, bookings, load]);

  const showMore = async (kind) => {
    setMore(kind);
    try {
      const fetcher = kind === 'requests' ? getDemoRequests : getDemoBookings;
      const current = kind === 'requests' ? requests : bookings;
      const { data } = await fetcher({ limit: PAGE, offset: current.length });
      loaded.current[kind] = current.length + data.length;
      (kind === 'requests' ? setRequests : setBookings)([...current, ...data]);
    } catch (error) {
      setNotice({ tone: 'bad', text: errorMessage(error, 'More could not be loaded.') });
    } finally {
      setMore(null);
    }
  };

  const cancelRequest = async () => {
    try {
      const { data } = await cancelDemoRequest(confirm.row.id);
      // A call that had already ended closes the request itself; the backend then returns it as the call left it.
      setNotice({ tone: 'info', text: data?.status && data.status !== 'cancelled'
        ? 'The call had already ended, so this request is closed. You can request a new call.'
        : 'Your demo request was cancelled.' });
      await load();
      return true;
    } catch (error) {
      setNotice({ tone: 'bad', text: errorMessage(error, 'The request could not be cancelled.') });
      await load();
      return true;
    }
  };

  const cancelBooking = async () => {
    try {
      await cancelDemoBooking(confirm.row.id);
      setNotice({ tone: 'info', text: 'Your demo was cancelled.' });
      await load();
      return true;
    } catch (error) {
      setNotice({ tone: 'bad', text: errorMessage(error, 'The demo could not be cancelled.') });
      await load();
      return true;
    }
  };

  const confirmProps = confirm?.kind === 'request'
    ? { title: 'Cancel this demo request?', confirmLabel: 'Cancel request', danger: true, onConfirm: cancelRequest,
      description: confirm.row.status === 'calling'
        ? 'We will check the call first: a call that is ringing or in progress cannot be cancelled. If it has ended or never connected, the request is cancelled and you can ask for a new call.'
        : 'Our AI receptionist will not call you for this request. You can ask for a new call at any time.' }
    : confirm?.kind === 'booking'
      ? { title: `Cancel the ${confirm.row.demo_agent?.name || ''} demo?`, confirmLabel: 'Cancel demo', danger: true,
        onConfirm: cancelBooking,
        description: 'Each demo can be booked once per workspace: a cancelled demo cannot be booked again. Contact NVIP support if you need it back.' }
      : null;

  const byTime = (direction) => (a, b) => direction * (new Date(a.scheduled_at) - new Date(b.scheduled_at));
  const activeBookings = (bookings?.filter((row) => ACTIVE_BOOKING_STATUSES.includes(row.status)) || []).sort(byTime(1));
  const pastBookings = (bookings?.filter((row) => !ACTIVE_BOOKING_STATUSES.includes(row.status)) || []).sort(byTime(-1));
  // Every finished demo call: what it was, and how to get the real agent (decided 04 Dec 2026).
  const completedBookings = pastBookings.filter((row) => row.status === 'completed');
  const cancelBookingOf = (row) => setConfirm({ kind: 'booking', row });

  // The tab that has something to show, until the customer picks one.
  const fallbackTab = activeBookings.length ? 'upcoming' : pastBookings.length ? 'past' : requests?.length ? 'history' : 'upcoming';
  const currentTab = tab || fallbackTab;
  const tabs = [
    { id: 'upcoming', label: 'Upcoming demos', count: activeBookings.length },
    { id: 'past', label: 'Past demos', count: pastBookings.length },
    { id: 'history', label: 'Your requests', count: totals.requests },
  ];
  const moreDemos = bookings && bookings.length < totals.bookings && (
    <OpsButton size="sm" busy={more === 'bookings'} onClick={() => showMore('bookings')}>Show more demos</OpsButton>
  );

  return <>
    <main className="ops mx-auto max-w-[1280px] space-y-8 p-4 sm:p-6">
      <header>
        <BackLink className="mb-3" />
        <h1 className="flex items-center gap-2 text-3xl font-semibold tracking-tight">
          <CalendarPlus className="h-7 w-7 text-[var(--ops-accent)]" /> Book a Demo
        </h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
          See NVIP's AI agents at work. Our AI receptionist calls you to understand what you need, recommends a demo and
          books it; the AI agent you chose then calls you at the booked time.
        </p>
      </header>

      {notice && (
        <div role="status" className={`ops-tone ops-tone-${notice.tone} flex flex-wrap items-center gap-3 rounded-[14px] p-4 text-sm`}>
          <p className="flex-1">{notice.text}</p>
          <OpsButton variant="quiet" size="sm" onClick={() => setNotice(null)}>Dismiss</OpsButton>
        </div>
      )}

      {loadError && <ErrorState title="Your demo requests could not be loaded." message={loadError} onRetry={load} />}
      {!loadError && requests === null && <SkeletonRows rows={3} label="Loading your demo requests" />}

      {requests !== null && !loadError && <>
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
          {openRequest
            ? <OpenRequest request={openRequest} onCancel={(row) => setConfirm({ kind: 'request', row })} />
            : <RequestForm user={user} blocked={Boolean(allUsed)}
                onAllDemosUsed={(message) => { setAllUsed({ message: message || ALL_DEMOS_USED_TEXT }); setAllUsedOpen(true); }}
                onCreated={(row) => {
                  setNotice({ tone: 'good', text: `Request ${shortId(row.id)} received. Our AI receptionist will call ${row.phone_e164} shortly. Nothing is booked until you choose a time on the call.` });
                  load();
                }}
                onInProgress={(message) => { setNotice({ tone: 'warn', text: message }); load(); }} />}
          <HowItWorks active={activeBookings} />
        </div>

        {completedBookings.length > 0 && <UpgradeBanner completed={completedBookings} />}

        <section aria-label="Your demos and calls" className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Your demos and calls</h2>
          <Tabs label="Your demos and calls" tabs={tabs} current={currentTab} onChange={setTab} />

          <TabPanel id="upcoming" current={currentTab}>
            <p className="text-sm text-muted-foreground">Demos you have booked. The AI agent you chose calls you at the booked time.</p>
            {activeBookings.length === 0
              ? <EmptyState title="No demos booked yet."
                  body="When you book a demo with our AI receptionist, or from an agent card on the Agents page, it appears here." />
              : <ul className="space-y-3">
                  {activeBookings.map((row) => <BookingItem key={row.id} row={row} onCancel={cancelBookingOf} />)}
                </ul>}
            {moreDemos}
          </TabPanel>

          <TabPanel id="past" current={currentTab}>
            <p className="text-sm text-muted-foreground">
              Demos whose time has passed: completed, missed or cancelled. Open a completed demo for its recording,
              transcript and what a plan gives you.
            </p>
            {pastBookings.length === 0
              ? <EmptyState title="No past demos yet."
                  body="Finished, missed and cancelled demos appear here, with their recordings and transcripts." />
              : <ul className="space-y-3">
                  {pastBookings.map((row) => <BookingItem key={row.id} row={row} onCancel={cancelBookingOf} />)}
                </ul>}
            {moreDemos}
          </TabPanel>

          <TabPanel id="history" current={currentTab}>
            <p className="text-sm text-muted-foreground">
              Each time you click Request a call, our AI receptionist calls you to help you choose and book a demo. Every
              call is listed here with what came of it, with the demos you booked straight from an agent card.
            </p>
            {requests.length === 0
              ? <EmptyState title="No demo requests yet." body="Request a call above and it appears here." />
              : <ul className="space-y-3">{requests.map((row) => <RequestItem key={row.id} row={row} />)}</ul>}
            {requests.length < totals.requests && (
              <OpsButton size="sm" busy={more === 'requests'} onClick={() => showMore('requests')}>Show more requests</OpsButton>
            )}
          </TabPanel>
        </section>
      </>}
    </main>
    {allUsed && allUsedOpen && <AllDemosUsedDialog message={allUsed.message} onClose={() => setAllUsedOpen(false)} />}
    {confirmProps && <ConfirmDialog open onOpenChange={(open) => { if (!open) setConfirm(null); }} {...confirmProps} />}
  </>;
}
