/**
 * Book a demo from an agent card (backend app/features/demos/card_booking.py): a Tenant Admin picks a day, a time, the
 * interview role (Hiring only) and the number, and the demo is booked at once, with no Receptionist call.
 *
 * - The button shows on a card when a demo's `product_agent_key` is the card's key; a used demo opens the backend's
 *   pop-up text (`used_message`) instead of the form.
 * - The free times are asked every time the form opens (`GET /demo-agents/{slug}/slots`) and never kept: a time booked
 *   for one agent is gone from every other card. Only the times the backend returns are shown.
 * - One idempotency key per opened form, so a retried click can never book twice.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarCheck, CalendarPlus, CheckCircle2, Globe, Phone } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import OpsButton from '@/components/ops/OpsButton';
import { Button } from '@/components/ui/button';
import { bookDemoFromCard, getDemoCardSlots } from '@/lib/api';
import { canonicalAgentType } from '@/lib/agents';
import { browserTimezone, formatWhen } from '@/components/demos/demoUi';
import { cn } from '@/lib/utils';

export const BOOK_DEMO_PATH = '/book-demo';
export const CARD_CONSENT_TEXT_VERSION = '2026-12-demo-card-v1';
export const cardConsentText = (name) =>
  `I agree that NVIP's ${name || 'demo'} AI agent may call this number at the time I book, for a live product demo. `
  + 'The call is made by an AI voice assistant.';
export const RECORDING_CONSENT_TEXT = 'Record the demo call, so I can play it back later with its transcript.';

// The 409s that mean "this demo is already taken": each carries already_used: true and the pop-up's text.
export const USED_CODES = ['already_booked', 'already_completed', 'already_used'];
const USED_LABELS = { already_booked: 'Demo booked', already_completed: 'Demo taken', already_used: 'Demo used' };
const USED_TITLES = {
  already_booked: 'Demo already booked',
  already_completed: 'Demo already taken',
  already_used: 'Demo already used',
};
const USED_FALLBACK = "You've already used this agent's demo. Each agent's demo can be taken once.";

/** The demo offered for a card: the one whose product_agent_key is the card's key (`sdr` and `sdr_outbound` alike). */
export function demoForCard(demos, cardKey) {
  const key = canonicalAgentType(cardKey);
  if (!key || !Array.isArray(demos)) return null;
  return demos.find((demo) => demo?.product_agent_key && canonicalAgentType(demo.product_agent_key) === key) || null;
}

/** A demo the tenant has already booked or taken: the button then opens the pop-up instead of the form. */
export const demoUsed = (demo) => Boolean(demo?.already_used || demo?.used_status);

/** "Wed 24 Dec" for a "YYYY-MM-DD" day (read as a calendar date, so no zone can move it to another day). */
export function formatDay(value) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || '');
  if (!match) return value || '';
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  try {
    return new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })
      .format(date);
  } catch {
    return value;
  }
}

/** One key per opened form (the backend accepts letters, digits and . _ : -). */
export function newBookingKey() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `card-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

const FIELD_OF = { phone_number: 'phone', job_role: 'role', start: 'slot', timezone: 'timezone', call_consent: 'consent' };

/**
 * What the form does with a failed booking (or slots call): `{ kind, message, field?, jobRoles? }`.
 * kind: used (pop-up, close, refresh cards) · refetch (message, fetch the times again) · field (message on a field) ·
 * form (message above the button) · offline (nothing came back: the same key is kept for the retry).
 */
export function bookingFailure(error) {
  const response = error?.response;
  if (!response) {
    return { kind: 'offline', message: 'We could not reach NVIP. Check your connection and try again.' };
  }
  const detail = response.data?.detail;
  const code = detail?.code;
  const message = typeof detail?.message === 'string' ? detail.message : null;
  if (USED_CODES.includes(code) || (response.status === 409 && detail?.already_used === true)) {
    return { kind: 'used', code: code || 'already_used', message: message || USED_FALLBACK };
  }
  switch (code) {
    case 'slot_taken':
    case 'slot_not_offered':
      return { kind: 'refetch', field: 'slot', message: message || 'That time is no longer free. Choose another time.' };
    case 'needs_job_role':
      return { kind: 'field', field: 'role', message: message || 'Choose the role for the interview.',
        jobRoles: Array.isArray(detail?.job_roles) ? detail.job_roles : null };
    case 'invalid_phone':
      return { kind: 'field', field: 'phone', message: message || 'Enter a valid phone number, including the country code.' };
    case 'invalid_timezone':
      return { kind: 'field', field: 'timezone', message: message || 'Your time zone was not recognised.' };
    default:
      break;
  }
  if (response.status === 403) {
    return { kind: 'form', message: 'Only Tenant Admins can book demos. Ask your Tenant Admin to book one.' };
  }
  if (Array.isArray(detail)) {
    // Standard field validation: each message on its field, the rest above the button.
    const fields = {};
    const other = [];
    detail.forEach((item) => {
      const name = FIELD_OF[(item?.loc || []).filter((part) => part !== 'body')[0]];
      const text = item?.msg || 'This value is not valid.';
      if (name && !fields[name]) fields[name] = text;
      else other.push(text);
    });
    return { kind: 'validation', fields, message: other[0] || null };
  }
  // not_available, idempotency_key_reused, unknown_agent and anything new: the backend's own words.
  return { kind: 'form', code, message: message || (typeof detail === 'string' ? detail : 'The demo could not be booked. Try again.') };
}

/** The card's "Book a demo" button; once the demo is booked or used it says so and opens the pop-up. */
export function BookDemoButton({ demo, cardKey, agentName, onOpen }) {
  if (!demo) return null;
  const used = demoUsed(demo);
  const Icon = used ? CalendarCheck : CalendarPlus;
  return (
    <Button type="button" variant="outline" onClick={() => onOpen(demo)} data-testid={`agent-book-demo-${cardKey}`}
      data-used={used ? 'true' : undefined}
      className={cn('px-4', used && 'text-muted-foreground')}>
      <Icon aria-hidden="true" />
      {used ? USED_LABELS[demo.used_status] || 'Demo used' : 'Book a demo'}
      <span className="sr-only"> for {agentName || demo.name}</span>
    </Button>
  );
}

/** The pop-up for a demo already booked, taken or used: the backend's text, word for word. */
export function DemoUsedDialog({ code, message, onClose }) {
  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="ops max-w-md rounded-[14px]" data-testid="demo-used-dialog">
        <DialogHeader>
          <DialogTitle>{USED_TITLES[code] || 'Demo already used'}</DialogTitle>
          <DialogDescription>{message || USED_FALLBACK}</DialogDescription>
        </DialogHeader>
        <DialogFooter className="gap-2 sm:gap-2">
          <OpsButton variant="quiet" onClick={onClose}>Close</OpsButton>
          <Link to={BOOK_DEMO_PATH}
            className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-transparent bg-[var(--ops-accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--ops-accent-hover)]">
            <CalendarCheck className="h-4 w-4" aria-hidden="true" /> View my demos
          </Link>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

const INPUT = 'block h-10 w-full rounded-lg border border-border bg-card px-3 text-sm text-foreground '
  + 'placeholder:text-muted-foreground transition-colors focus:border-[color:var(--ops-accent)] '
  + 'aria-[invalid=true]:border-[color:var(--ops-bad)]';
const LABEL = 'block text-sm font-medium text-foreground';
const CHIP = 'rounded-lg border px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-none '
  + 'focus-visible:ring-2 focus-visible:ring-[color:var(--ops-accent)]';
const chipClass = (selected) => cn(CHIP, selected
  ? 'border-[color:var(--ops-accent)] bg-[var(--ops-accent)] text-white'
  : 'border-border bg-card hover:border-[color:color-mix(in_srgb,var(--ops-accent)_50%,hsl(var(--border)))]');

function FieldError({ id, text }) {
  if (!text) return null;
  return <p id={id} role="alert" className="text-xs font-medium text-[color:var(--ops-bad)]">{text}</p>;
}

/**
 * The booking form for one demo, in a dialog. Mounted once per opening: its slots, its key and its answers start
 * fresh each time. `onBooked(booking)` after a 201/200; `onUsed({ code, message })` when the demo turns out to be taken.
 */
export function CardDemoBookingDialog({ demo, onClose, onBooked, onUsed }) {
  const zone = useRef(browserTimezone());
  const key = useRef(newBookingKey());
  const [slots, setSlots] = useState(null); // { timezone, job_roles, days }
  const [loadError, setLoadError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [day, setDay] = useState(null);
  const [start, setStart] = useState(null);
  const [role, setRole] = useState('');
  const [jobRoles, setJobRoles] = useState(demo?.job_roles || []);
  const [phone, setPhone] = useState('');
  const [consent, setConsent] = useState(false);
  const [recording, setRecording] = useState(false);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [booked, setBooked] = useState(null);
  const alive = useRef(true);
  // Set on every mount: StrictMode mounts, unmounts and mounts again, and a ref left false would drop every answer.
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  const loadSlots = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const { data } = await getDemoCardSlots(demo.slug, zone.current);
      if (!alive.current) return;
      const days = Array.isArray(data?.days) ? data.days.filter((d) => d?.slots?.length) : [];
      setSlots({ ...data, days });
      if (Array.isArray(data?.job_roles)) setJobRoles(data.job_roles);
      // Keep the chosen day if it still has times; a chosen time that is gone is cleared.
      setDay((current) => (days.some((d) => d.date === current) ? current : days[0]?.date || null));
      setStart((current) => (days.some((d) => d.slots.some((s) => s.start === current)) ? current : null));
    } catch (error) {
      if (!alive.current) return;
      const failure = bookingFailure(error);
      if (failure.kind === 'used') { onUsed(failure); return; }
      setLoadError(failure.message);
    } finally {
      if (alive.current) setLoading(false);
    }
  }, [demo.slug, onUsed]);

  useEffect(() => { loadSlots(); }, [loadSlots]);

  const chosenDay = slots?.days?.find((d) => d.date === day) || null;
  const needsRole = jobRoles.length > 0;

  const submit = async (event) => {
    event.preventDefault();
    setFormError(null);
    const problems = {};
    if (!start) problems.slot = 'Choose a time.';
    if (needsRole && !role) problems.role = 'Choose the role for the interview.';
    if (!phone.trim()) problems.phone = 'Enter the number to call, with the country code.';
    if (!consent) problems.consent = 'Please agree to receive the demo call.';
    setErrors(problems);
    if (Object.keys(problems).length) return;

    setBusy(true);
    try {
      const { data } = await bookDemoFromCard(demo.slug, {
        start,
        ...(zone.current ? { timezone: zone.current } : {}),
        phone_number: phone.trim(),
        ...(needsRole ? { job_role: role } : {}),
        call_consent: true,
        recording_consent: recording,
        consent_text_version: CARD_CONSENT_TEXT_VERSION,
        idempotency_key: key.current,
      });
      if (!alive.current) return;
      setBooked(data || {});
      onBooked(data || {});
    } catch (error) {
      if (!alive.current) return;
      const failure = bookingFailure(error);
      if (failure.kind === 'used') { onUsed(failure); return; }
      if (failure.kind === 'refetch') {
        setStart(null);
        setErrors({ slot: failure.message });
        loadSlots();
      } else if (failure.kind === 'field') {
        if (failure.jobRoles?.length) setJobRoles(failure.jobRoles);
        if (failure.field === 'timezone') setFormError(failure.message);
        else setErrors({ [failure.field]: failure.message });
      } else if (failure.kind === 'validation') {
        setErrors(failure.fields);
        if (failure.message) setFormError(failure.message);
      } else {
        setFormError(failure.message);
      }
    } finally {
      if (alive.current) setBusy(false);
    }
  };

  const close = (open) => { if (!open && !busy) onClose(); };

  if (booked) {
    const when = booked.scheduled_at ? formatWhen(booked.scheduled_at, booked.timezone || slots?.timezone) : null;
    return (
      <Dialog open onOpenChange={close}>
        <DialogContent className="ops max-w-md rounded-[14px]" data-testid="card-demo-booked">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-[color:var(--ops-good)]" aria-hidden="true" /> Demo booked
            </DialogTitle>
            <DialogDescription>
              Your {booked.demo_agent?.name || demo.name} demo is booked{when ? ` for ${when}` : ''}
              {booked.timezone ? ` (${booked.timezone})` : ''}. The AI agent calls you then. We'll send you a confirmation.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-2">
            <OpsButton variant="quiet" onClick={onClose}>Done</OpsButton>
            <Link to={BOOK_DEMO_PATH}
              className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-transparent bg-[var(--ops-accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--ops-accent-hover)]">
              <CalendarCheck className="h-4 w-4" aria-hidden="true" /> View my demos
            </Link>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open onOpenChange={close}>
      <DialogContent className="ops flex max-h-[92vh] max-w-xl flex-col gap-0 overflow-hidden rounded-[14px] p-0"
        data-testid="card-demo-form">
        <DialogHeader className="border-b border-border px-6 pb-4 pt-6 pr-12">
          <DialogTitle>Book the {demo.name} demo</DialogTitle>
          <DialogDescription>
            Pick a time and the AI agent calls you then{demo.demo_minutes ? ` for about ${demo.demo_minutes} minutes` : ''}.
            It is booked straight away: no receptionist call needed.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} noValidate aria-label={`Book the ${demo.name} demo`}
          className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {loading && !slots ? (
              <div role="status" aria-label="Loading free times" className="space-y-3">
                <div className="h-4 w-32 animate-pulse rounded bg-muted" />
                <div className="flex gap-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-10 w-24 animate-pulse rounded-lg bg-muted" />)}</div>
                <div className="grid grid-cols-4 gap-2">{[0, 1, 2, 3, 4, 5, 6, 7].map((i) => <div key={i} className="h-9 animate-pulse rounded-lg bg-muted" />)}</div>
              </div>
            ) : loadError ? (
              <div role="alert" className="ops-tone ops-tone-bad flex flex-wrap items-center gap-3 rounded-lg px-3 py-2 text-sm">
                <p className="flex-1">{loadError}</p>
                <OpsButton size="sm" onClick={loadSlots}>Try again</OpsButton>
              </div>
            ) : (
              <>
                <fieldset className="space-y-2" aria-busy={loading || undefined}>
                  <legend className={LABEL}>Day</legend>
                  {slots.days.length === 0 ? (
                    <p className="rounded-lg bg-[hsl(var(--surface-2))] px-3 py-3 text-sm text-muted-foreground" data-testid="card-demo-no-times">
                      No free times right now. Please check again later.
                    </p>
                  ) : (
                    <div role="radiogroup" aria-label="Day" className="flex gap-2 overflow-x-auto pb-1">
                      {slots.days.map((d) => (
                        <button key={d.date} type="button" role="radio" aria-checked={d.date === day}
                          onClick={() => { setDay(d.date); setStart(null); }}
                          className={cn(chipClass(d.date === day), 'shrink-0 whitespace-nowrap')}>
                          {formatDay(d.date)}
                        </button>
                      ))}
                    </div>
                  )}
                </fieldset>

                {chosenDay && (
                  <fieldset className="space-y-2">
                    <legend className={LABEL}>Time</legend>
                    <div role="radiogroup" aria-label="Time" aria-describedby="card-demo-zone"
                      aria-invalid={Boolean(errors.slot) || undefined}
                      className="grid max-h-44 grid-cols-3 gap-2 overflow-y-auto pr-1 sm:grid-cols-4">
                      {chosenDay.slots.map((slot) => (
                        <button key={slot.start} type="button" role="radio" aria-checked={slot.start === start}
                          onClick={() => { setStart(slot.start); setErrors((e) => ({ ...e, slot: null })); }}
                          className={chipClass(slot.start === start)}>
                          {slot.time_label}
                        </button>
                      ))}
                    </div>
                  </fieldset>
                )}
                <p id="card-demo-zone" className="flex items-center gap-1.5 text-xs text-muted-foreground" data-testid="card-demo-timezone">
                  <Globe className="h-3.5 w-3.5" aria-hidden="true" /> Times in {slots.timezone}
                  {loading && <span className="ml-1">· Updating…</span>}
                </p>
                <FieldError id="card-demo-slot-error" text={errors.slot} />
              </>
            )}

            {needsRole && (
              <div className="space-y-1.5">
                <label htmlFor="card-demo-role" className={LABEL}>Interview role</label>
                <select id="card-demo-role" value={role} required
                  onChange={(event) => { setRole(event.target.value); setErrors((e) => ({ ...e, role: null })); }}
                  aria-invalid={Boolean(errors.role) || undefined} aria-describedby="card-demo-role-error"
                  className={cn(INPUT, 'max-w-sm')}>
                  <option value="">Choose a role…</option>
                  {jobRoles.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
                <FieldError id="card-demo-role-error" text={errors.role} />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="card-demo-phone" className={LABEL}>Phone number to call</label>
              <div className="relative max-w-sm">
                <Phone aria-hidden="true"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <input id="card-demo-phone" type="tel" inputMode="tel" autoComplete="tel" value={phone} maxLength={32}
                  onChange={(event) => { setPhone(event.target.value); setErrors((e) => ({ ...e, phone: null })); }}
                  placeholder="+91 98765 43210" aria-invalid={Boolean(errors.phone) || undefined}
                  aria-describedby="card-demo-phone-help card-demo-phone-error" className={cn(INPUT, 'pl-9')} />
              </div>
              <p id="card-demo-phone-help" className="text-xs text-muted-foreground">Include the country code.</p>
              <FieldError id="card-demo-phone-error" text={errors.phone} />
            </div>

            <div className="space-y-2">
              <label className={cn('flex cursor-pointer items-start gap-3 rounded-xl border p-3 text-sm transition-colors',
                errors.consent ? 'border-[color:var(--ops-bad)]'
                  : consent ? 'border-[color:color-mix(in_srgb,var(--ops-accent)_50%,transparent)] bg-[hsl(var(--surface-2))]' : 'border-border')}>
                <input type="checkbox" checked={consent} required data-testid="card-demo-consent"
                  onChange={(event) => { setConsent(event.target.checked); setErrors((e) => ({ ...e, consent: null })); }}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--ops-accent)]" />
                <span className="leading-relaxed">{cardConsentText(demo.name)}</span>
              </label>
              <FieldError id="card-demo-consent-error" text={errors.consent} />
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-border p-3 text-sm">
                <input type="checkbox" checked={recording} data-testid="card-demo-recording"
                  onChange={(event) => setRecording(event.target.checked)}
                  className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--ops-accent)]" />
                <span className="leading-relaxed">
                  {RECORDING_CONSENT_TEXT} <span className="text-muted-foreground">(optional)</span>
                </span>
              </label>
            </div>

            {formError && <p role="alert" className="ops-tone ops-tone-bad rounded-lg px-3 py-2 text-sm">{formError}</p>}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border px-6 py-4">
            <OpsButton variant="quiet" onClick={onClose} disabled={busy}>Cancel</OpsButton>
            <OpsButton type="submit" variant="primary" busy={busy}
              disabled={!slots || Boolean(loadError) || slots.days.length === 0}>
              <CalendarPlus className="h-4 w-4" aria-hidden="true" /> {busy ? 'Booking…' : 'Book'}
            </OpsButton>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The Agents page's half of card booking: which dialog is open. `refresh()` reloads GET /demo-agents (the card then
 * shows the demo as used).
 */
export function useCardDemoBooking(refresh) {
  const [open, setOpen] = useState(null); // { view: 'form' | 'used', demo, code?, message? }
  const openFor = useCallback((demo) => {
    if (demoUsed(demo)) setOpen({ view: 'used', demo, code: demo.used_status, message: demo.used_message });
    else setOpen({ view: 'form', demo });
  }, []);
  const onUsed = useCallback(({ code, message }) => {
    setOpen((current) => ({ view: 'used', demo: current?.demo, code, message }));
    refresh();
  }, [refresh]);
  const dialog = !open ? null : open.view === 'used'
    ? <DemoUsedDialog code={open.code} message={open.message} onClose={() => setOpen(null)} />
    : <CardDemoBookingDialog key={open.demo.slug} demo={open.demo} onClose={() => setOpen(null)}
        onBooked={refresh} onUsed={onUsed} />;
  return { openFor, dialog };
}
