import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Check, ChevronDown, Copy, FileText, Headphones, Play, User } from 'lucide-react';
import OpsButton from '@/components/ops/OpsButton';
import { formatDuration } from '@/components/demos/demoUi';
import { cn } from '@/lib/utils';

// Who spoke, from the speaker tag the call log writes before each line ("AI: …", "User: …"). Anything else is kept
// as plain text: the transcript is never rewritten, only laid out.
const SPEAKERS = { ai: 'agent', assistant: 'agent', bot: 'agent', agent: 'agent', user: 'caller', customer: 'caller' };

/** A transcript as turns: [{ speaker: 'agent' | 'caller' | null, text }]. An untagged line continues the turn above. */
export function transcriptTurns(text) {
  const turns = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    const match = line.match(/^([A-Za-z][A-Za-z ]{0,19}):\s*(.*)$/);
    const speaker = match ? SPEAKERS[match[1].trim().toLowerCase()] : undefined;
    if (speaker) turns.push({ speaker, text: match[2] });
    else if (turns.length) turns[turns.length - 1].text += `\n${line}`;
    else turns.push({ speaker: null, text: line });
  }
  return turns;
}

const BARS = [6, 10, 16, 9, 20, 13, 7, 18, 24, 12, 8, 15, 22, 11, 6, 14, 19, 9, 16, 10, 7, 13, 21, 12, 8, 17, 11, 6];

/**
 * The call recording.  The API does not send recordings yet: until a call carries `recording_url`, this is a
 * placeholder in the player's place.  When it does, the same spot becomes a real player.
 */
export function CallRecording({ url, duration }) {
  return (
    <section aria-label="Call recording" className="rounded-xl border border-border bg-card p-3">
      <h5 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Headphones className="h-3.5 w-3.5" aria-hidden="true" /> Recording
      </h5>
      {url ? (
        <audio controls preload="none" src={url} className="mt-2 w-full" data-testid="call-recording-audio" />
      ) : (
        <>
          <div className="mt-2 flex items-center gap-3" aria-hidden="true">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[hsl(var(--surface-2))] text-muted-foreground">
              <Play className="ml-0.5 h-4 w-4" />
            </span>
            <span className="flex h-8 flex-1 items-center gap-[3px] overflow-hidden">
              {BARS.map((height, index) => (
                <span key={index} className="w-[3px] shrink-0 rounded-full bg-border" style={{ height }} />
              ))}
            </span>
            <span className="ops-num shrink-0 text-xs text-muted-foreground">
              {duration != null ? formatDuration(duration) : '—'}
            </span>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">The call recording will be available here soon.</p>
        </>
      )}
    </section>
  );
}

function Turn({ speaker, text }) {
  if (!speaker) return <p className="whitespace-pre-wrap text-sm text-muted-foreground">{text}</p>;
  const agent = speaker === 'agent';
  const Icon = agent ? Bot : User;
  return (
    <li className={cn('flex items-end gap-2', agent ? 'justify-start' : 'flex-row-reverse')}>
      <span aria-hidden="true" className={cn('flex h-7 w-7 shrink-0 items-center justify-center rounded-full',
        agent ? 'bg-[color-mix(in_srgb,var(--ops-accent)_14%,transparent)] text-[color:var(--ops-accent-ink)]'
          : 'bg-[hsl(var(--surface-2))] text-muted-foreground')}>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <div className={cn('max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed',
        agent ? 'rounded-bl-md border border-border bg-card' : 'rounded-br-md bg-[hsl(var(--surface-2))]')}>
        <span className="mb-0.5 block text-[11px] font-semibold text-muted-foreground">{agent ? 'AI agent' : 'You'}</span>
        <p className="whitespace-pre-wrap break-words">{text}</p>
      </div>
    </li>
  );
}

function CopyButton({ text }) {
  const [copied, setCopied] = useState(false);
  if (typeof navigator === 'undefined' || !navigator.clipboard) return null;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch { /* the browser refused: nothing to do */ }
  };
  return (
    <OpsButton size="sm" variant="quiet" onClick={copy} className="h-7 px-2">
      {copied ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Copy className="h-3.5 w-3.5" aria-hidden="true" />}
      {copied ? 'Copied' : 'Copy'}
    </OpsButton>
  );
}

function CallDetails({ call, numbered }) {
  const turns = call.transcript ? transcriptTurns(call.transcript) : [];
  return (
    <section aria-label={`Call ${call.attempt_number} transcript`} className="space-y-3">
      {numbered && (
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Call {call.attempt_number}{call.duration_seconds != null ? ` · ${formatDuration(call.duration_seconds)}` : ''}
        </h4>
      )}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div className="space-y-3">
          {call.summary && (
            <div className="rounded-xl border border-border bg-card p-3">
              <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Summary</h5>
              <p className="mt-1.5 text-sm leading-relaxed">{call.summary}</p>
            </div>
          )}
          <CallRecording url={call.recording_url} duration={call.duration_seconds} />
        </div>
        <div className="rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between gap-2 border-b border-border px-3 py-2">
            <h5 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              <FileText className="h-3.5 w-3.5" aria-hidden="true" /> Transcript
            </h5>
            {call.transcript && <CopyButton text={call.transcript} />}
          </div>
          {turns.length
            ? <ol className="max-h-[26rem] space-y-3 overflow-y-auto p-3" tabIndex={0} aria-label="Conversation">
                {turns.map((turn, index) => <Turn key={index} {...turn} />)}
              </ol>
            : <p className="p-3 text-sm text-muted-foreground">No transcript for this call yet.</p>}
        </div>
      </div>
    </section>
  );
}

/**
 * The recordings, summaries and transcripts of a request's Receptionist calls or a booking's demo calls, loaded when
 * the panel appears.  `load()` returns the API answer `{ calls: [{ attempt_number, status, outcome, duration_seconds,
 * transcript, summary, recording_url? }] }`.
 */
export function TranscriptPanel({ load }) {
  const [loading, setLoading] = useState(true);
  const [calls, setCalls] = useState(null);
  const [failed, setFailed] = useState(false);
  const loader = useRef(load);
  loader.current = load;

  const fetchCalls = useCallback(async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await loader.current();
      setCalls(Array.isArray(data?.calls) ? data.calls : []);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchCalls(); }, [fetchCalls]);

  const withText = (calls || []).filter((call) => call.transcript || call.summary || call.recording_url);

  return (
    <div className="space-y-5">
      {loading && <p className="text-sm text-muted-foreground">Loading the recording and transcript…</p>}
      {failed && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <p role="alert">The transcript could not be loaded.</p>
          <OpsButton size="sm" variant="outline" onClick={fetchCalls}>Try again</OpsButton>
        </div>
      )}
      {calls && !loading && !failed && withText.length === 0 && (
        <p className="text-sm text-muted-foreground">No transcript for this call yet.</p>
      )}
      {!loading && !failed && withText.map((call) => (
        <CallDetails key={call.attempt_number} call={call} numbered={calls.length > 1} />
      ))}
    </div>
  );
}

/** The same panel behind a "Show transcript" button, loaded only when asked for. */
export default function DemoTranscript({ load, label = 'transcript' }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-3">
      <OpsButton size="sm" variant="outline" onClick={() => setOpen(!open)} aria-expanded={open}>
        <FileText className="h-3.5 w-3.5" aria-hidden="true" />
        {open ? `Hide ${label}` : `Show ${label}`}
        <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', open && 'rotate-180')} aria-hidden="true" />
      </OpsButton>
      {open && (
        <div className="rounded-xl bg-[hsl(var(--surface-2))] p-3 sm:p-4">
          <TranscriptPanel load={load} />
        </div>
      )}
    </div>
  );
}
