import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarPlus, PhoneCall } from 'lucide-react';
import {
  cancelDemoBooking, cancelDemoRequest, createDemoRequest, getDemoBookingTranscript, getDemoBookings,
  getDemoRequestTranscript, getDemoRequests,
} from '@/lib/api';
import DemoResultCard from '@/components/demos/DemoResultCard';
import DemoTranscript from '@/components/demos/DemoTranscript';
import { useAuth } from '@/lib/AuthContext';
import { clearIntent } from '@/lib/afterSignIn';
import { timeZoneLabel } from '@/lib/signup';
import { errorMessage } from '@/hooks/useApiAction';
import ConfirmDialog from '@/components/ops/ConfirmDialog';
import OpsButton from '@/components/ops/OpsButton';
import StatusBadge from '@/components/ops/StatusBadge';
import BackLink from '@/components/shared/BackLink';
import { EmptyState, ErrorState, ScrollTable, SkeletonRows } from '@/components/ops/States';
import {
  ACTIVE_BOOKING_STATUSES, CONSENT_TEXT, CONSENT_TEXT_VERSION, NOTIFICATION_KIND, OPEN_REQUEST_STATUSES,
  bookingStatus, browserTimezone, callStatus, formatDuration, formatWhen, newIdempotencyKey, notificationStatus,
  bookingReason, requestReason, requestStatus, shortId, toE164, transcriptAvailable,
} from '@/components/demos/demoUi';

const PAGE = 20;
// While a request is being called or a demo is live, the page asks the backend again this often.
export const POLL_MS = 5000;

const total = (response, fallback) => {
  const value = Number(response?.headers?.['x-total-count']);
  return Number.isFinite(value) ? value : fallback;
};

function Status({ value, map }) {
  const [label, tone] = map(value);
  return <StatusBadge label={label} tone={tone} />;
}

function CallBadge({ call, empty = 'Not started' }) {
  const shown = callStatus(call);
  if (!shown) return <span className="text-muted-foreground">{empty}</span>;
  return (
    <span className="inline-flex flex-col gap-0.5">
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
  { name: 'sales_pitch', label: 'Your one-line pitch', max: 300, placeholder: 'e.g. Fewer no-shows with automatic reminders' },
];
const EMPTY_CONTEXT = Object.fromEntries(CONTEXT_FIELDS.map(({ name }) => [name, '']));

/** The filled context fields only, trimmed; null when none is filled (then nothing extra is sent). */
export function demoContextOf(values) {
  const filled = Object.fromEntries(CONTEXT_FIELDS
    .map(({ name }) => [name, (values?.[name] || '').trim()])
    .filter(([, value]) => value));
  return Object.keys(filled).length ? filled : null;
}

/** The request form: number and consent (name and email are the signed-in profile's), plus optional business context. */
function RequestForm({ user, onCreated, onInProgress }) {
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
      if (failure?.response?.status === 409 && detail?.code === 'request_in_progress') {
        onInProgress(detail.message);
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
    <form onSubmit={submit} aria-label="Request a demo call" className="ops-card space-y-4 p-5" noValidate>
      <div>
        <h2 className="text-lg font-semibold">Talk to our AI receptionist</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          It calls you, explains the AI agents you can try and books a demo at a time that suits you. You do not need to
          choose an agent first.
        </p>
      </div>
      <dl className="grid gap-2 text-sm sm:grid-cols-3">
        <div><dt className="text-muted-foreground">Name</dt><dd className="font-medium">{user?.name || '—'}</dd></div>
        <div><dt className="text-muted-foreground">Email</dt><dd className="font-medium break-all">{user?.email || '—'}</dd></div>
        <div>
          <dt className="text-muted-foreground">Your timezone</dt>
          <dd className="font-medium" data-testid="demo-timezone">{shownTimezone || 'Your workspace default'}</dd>
          <dd className="text-xs text-muted-foreground">
            Change it in <Link to="/settings" className="underline underline-offset-2">Settings</Link>
          </dd>
        </div>
      </dl>
      <div className="space-y-1">
        <label htmlFor="demo-phone" className="text-sm font-medium">Phone number to call</label>
        <input id="demo-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone}
          onChange={(event) => setPhone(event.target.value)} placeholder="+91 98765 43210"
          aria-describedby="demo-phone-help" aria-invalid={Boolean(error) || undefined}
          className="h-10 w-full max-w-sm rounded-lg border border-border bg-card px-3 text-sm" />
        <p id="demo-phone-help" className="text-xs text-muted-foreground">Include the country code.</p>
      </div>
      <details className="rounded-lg border border-border p-3">
        <summary className="cursor-pointer text-sm font-medium">Tell us about your business (optional)</summary>
        <p className="mt-2 text-xs text-muted-foreground">
          We use this to personalise the demo call to your business. It is optional: leave it empty and the demo
          follows its standard script.
        </p>
        <div className="mt-3 space-y-3">
          {CONTEXT_FIELDS.map(({ name, label, max, placeholder, hint }) => (
            <div key={name} className="space-y-1">
              <label htmlFor={`demo-${name}`} className="text-sm font-medium">{label}</label>
              <input id={`demo-${name}`} type="text" maxLength={max} value={context[name]} placeholder={placeholder}
                aria-describedby={hint ? `demo-${name}-hint` : undefined}
                onChange={(event) => setContext((current) => ({ ...current, [name]: event.target.value }))}
                className="h-10 w-full max-w-lg rounded-lg border border-border bg-card px-3 text-sm" />
              {hint && <p id={`demo-${name}-hint`} className="text-xs text-muted-foreground">{hint}</p>}
            </div>
          ))}
        </div>
      </details>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} className="mt-1" />
        <span>{CONSENT_TEXT}</span>
      </label>
      {error && <p role="alert" className="text-sm text-[color:var(--ops-bad)]">{error}</p>}
      <OpsButton type="submit" variant="primary" busy={busy} disabled={!consent}>
        <PhoneCall className="h-4 w-4" /> {busy ? 'Sending…' : 'Request a call'}
      </OpsButton>
    </form>
  );
}

/** The request in progress: what has really happened so far (never "booked" before the backend says so). */
function OpenRequest({ request, onCancel }) {
  const [label, tone] = requestStatus(request.status);
  const reason = requestReason(request);
  const callOpen = ['dialing', 'placed', 'uncertain', 'live'].includes(request.receptionist_call?.status);
  // While calling, the backend asks the calling provider first and cancels only a call that ended or never started
  // (a ringing or live call is refused with its reason); a call still being placed is never offered.
  const cancellable = (request.status === 'queued' && !callOpen)
    || (request.status === 'calling' && ['placed', 'live'].includes(request.receptionist_call?.status));
  return (
    <section aria-label="Your demo request" className="ops-card space-y-3 p-5">
      <div className="flex flex-wrap items-center gap-3">
        <h2 className="text-lg font-semibold">Request {shortId(request.id)}</h2>
        <StatusBadge label={label} tone={tone} />
      </div>
      <p className="text-sm">
        {request.status === 'queued' && !callOpen && `We received your request. Our AI receptionist will call ${request.phone_e164} shortly.`}
        {request.status === 'queued' && callOpen && `We are placing the call to ${request.phone_e164}.`}
        {request.status === 'calling' && `Our AI receptionist is calling ${request.phone_e164}.`}
      </p>
      {reason && <p className="text-sm text-muted-foreground">{reason}</p>}
      {cancellable && (
        <OpsButton size="sm" variant="quiet" onClick={() => onCancel(request)}>Cancel request</OpsButton>
      )}
    </section>
  );
}

function RequestsTable({ rows }) {
  return (
    <ScrollTable label="Demo requests table">
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th className="px-4 py-2 font-medium">Reference</th>
          <th className="px-4 py-2 font-medium">Phone</th>
          <th className="px-4 py-2 font-medium">Agent chosen</th>
          <th className="px-4 py-2 font-medium">Status</th>
          <th className="px-4 py-2 font-medium">Receptionist call</th>
          <th className="px-4 py-2 font-medium">Requested</th>
          <th className="px-4 py-2 font-medium">Last update</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} className="border-t border-border align-top" data-testid={`request-${row.id}`}>
            <td className="px-4 py-3 font-mono text-xs">{shortId(row.id)}</td>
            <td className="px-4 py-3">{row.phone_e164}</td>
            <td className="px-4 py-3">{row.demo_agent?.name || <span className="text-muted-foreground">Not chosen yet</span>}</td>
            <td className="px-4 py-3">
              <Status value={row.status} map={requestStatus} />
              {requestReason(row) && <p className="mt-1 max-w-[220px] text-xs text-muted-foreground">{requestReason(row)}</p>}
            </td>
            <td className="px-4 py-3">
              <CallBadge call={row.receptionist_call} empty="Not called yet" />
              {row.call_duration_seconds !== null && row.call_duration_seconds !== undefined && (
                <p className="mt-1 text-xs text-muted-foreground">{formatDuration(row.call_duration_seconds)}</p>
              )}
              {transcriptAvailable(row.receptionist_call) && (
                <DemoTranscript load={() => getDemoRequestTranscript(row.id)} />
              )}
            </td>
            <td className="px-4 py-3">{formatWhen(row.created_at)}</td>
            <td className="px-4 py-3">{formatWhen(row.updated_at)}</td>
          </tr>
        ))}
      </tbody>
    </ScrollTable>
  );
}

function Notifications({ items }) {
  if (!items?.length) return <span className="text-muted-foreground">None yet</span>;
  return (
    <ul className="space-y-1">
      {items.map((item) => {
        const [label, tone] = notificationStatus(item.status);
        return (
          <li key={item.id} className="flex flex-wrap items-center gap-1.5 text-xs">
            <span>{NOTIFICATION_KIND[item.kind] || item.kind}{item.channel === 'sms' ? ' (SMS)' : ''}:</span>
            <StatusBadge label={label} tone={tone} title={item.last_error || undefined} />
          </li>
        );
      })}
    </ul>
  );
}

function BookingsTable({ rows, onCancel }) {
  return (
    <ScrollTable label="Demo bookings table">
      <thead>
        <tr className="text-left text-xs text-muted-foreground">
          <th className="px-4 py-2 font-medium">AI agent</th>
          <th className="px-4 py-2 font-medium">Date and time</th>
          <th className="px-4 py-2 font-medium">Timezone</th>
          <th className="px-4 py-2 font-medium">Status</th>
          <th className="px-4 py-2 font-medium">Demo call</th>
          <th className="px-4 py-2 font-medium">Duration</th>
          <th className="px-4 py-2 font-medium">Notifications</th>
          <th className="px-4 py-2 font-medium"><span className="sr-only">Actions</span></th>
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => (
          <tr key={row.id} className="border-t border-border align-top" data-testid={`booking-${row.id}`}>
            <td className="px-4 py-3 font-medium">{row.demo_agent?.name || '—'}</td>
            <td className="px-4 py-3">{formatWhen(row.scheduled_at, row.timezone)}</td>
            <td className="px-4 py-3">{row.timezone}</td>
            <td className="px-4 py-3">
              <Status value={row.status} map={bookingStatus} />
              {bookingReason(row) && <p className="mt-1 max-w-[220px] text-xs text-muted-foreground">{bookingReason(row)}</p>}
            </td>
            <td className="px-4 py-3">
              <CallBadge call={row.demo_call} empty={row.status === 'booked' ? 'Scheduled' : '—'} />
              {row.status === 'booked' && row.next_attempt_at && row.demo_call?.status === 'ended' && (
                <p className="mt-1 text-xs text-muted-foreground">Next try {formatWhen(row.next_attempt_at, row.timezone)}</p>
              )}
              {transcriptAvailable(row.demo_call) && (
                <DemoTranscript load={() => getDemoBookingTranscript(row.id)} />
              )}
            </td>
            <td className="px-4 py-3">{row.status === 'completed' ? formatDuration(row.call_duration_seconds) : '—'}</td>
            <td className="px-4 py-3"><Notifications items={row.notifications} /></td>
            <td className="px-4 py-3">
              {row.cancellable && <OpsButton size="sm" variant="quiet" onClick={() => onCancel(row)}>Cancel</OpsButton>}
            </td>
          </tr>
        ))}
      </tbody>
    </ScrollTable>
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
  const loaded = useRef({ requests: PAGE, bookings: PAGE });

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

  const activeBookings = bookings?.filter((row) => ACTIVE_BOOKING_STATUSES.includes(row.status)) || [];
  // Every finished demo call: what it was, and how to get the real agent (decided 04 Dec 2026).
  const completedBookings = bookings?.filter((row) => row.status === 'completed') || [];

  return <>
    <main className="ops mx-auto max-w-[1280px] space-y-6 p-4 sm:p-6">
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
        {openRequest
          ? <OpenRequest request={openRequest} onCancel={(row) => setConfirm({ kind: 'request', row })} />
          : <RequestForm user={user}
              onCreated={(row) => {
                setNotice({ tone: 'good', text: `Request ${shortId(row.id)} received. Our AI receptionist will call ${row.phone_e164} shortly. Nothing is booked until you choose a time on the call.` });
                load();
              }}
              onInProgress={(message) => { setNotice({ tone: 'warn', text: message }); load(); }} />}

        {activeBookings.length > 0 && (
          <p className="text-sm text-muted-foreground">
            You have {activeBookings.length === 1 ? 'a demo' : `${activeBookings.length} demos`} booked. The AI agent calls you at the booked time.
          </p>
        )}

        {completedBookings.length > 0 && (
          <section aria-label="Demo results" className="space-y-3">
            <h2 className="text-xl font-semibold tracking-tight">Your demo results</h2>
            {completedBookings.map((row) => <DemoResultCard key={row.id} booking={row} />)}
          </section>
        )}

        <section aria-label="Demo bookings" className="space-y-3">
          <h2 className="text-xl font-semibold tracking-tight">Your demos</h2>
          {bookings.length === 0
            ? <EmptyState title="No demos booked yet." body="When you book a demo on the call, it appears here with its status." />
            : <BookingsTable rows={bookings} onCancel={(row) => setConfirm({ kind: 'booking', row })} />}
          {bookings.length < totals.bookings && (
            <OpsButton size="sm" busy={more === 'bookings'} onClick={() => showMore('bookings')}>Show more demos</OpsButton>
          )}
        </section>

        <section aria-label="Demo requests" className="space-y-3">
          <h2 className="text-xl font-semibold tracking-tight">Your requests</h2>
          {requests.length === 0
            ? <EmptyState title="No demo requests yet." body="Request a call above and it appears here." />
            : <RequestsTable rows={requests} />}
          {requests.length < totals.requests && (
            <OpsButton size="sm" busy={more === 'requests'} onClick={() => showMore('requests')}>Show more requests</OpsButton>
          )}
        </section>
      </>}
    </main>
    {confirmProps && <ConfirmDialog open onOpenChange={(open) => { if (!open) setConfirm(null); }} {...confirmProps} />}
  </>;
}
