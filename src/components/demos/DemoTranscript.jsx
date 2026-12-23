import { useCallback, useEffect, useRef, useState } from 'react';
import { Bot, Check, ChevronDown, Copy, FileText, Headphones, Pause, Play, User } from 'lucide-react';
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

const notFound = (failure) => failure?.response?.status === 404
  && failure.response.data?.detail?.code === 'recording_not_found';

const SPEEDS = [1, 1.25, 1.5, 2, 0.75];

// Vapi writes a call's summary a little after the call ends. Until then the panel asks again this often, for this long.
export const SUMMARY_POLL_MS = 5000;
export const SUMMARY_WAIT_MS = 10 * 60 * 1000;

/** A call that was answered (it has a transcript or a recording), so it should have a summary. */
export const expectsSummary = (call) => Boolean(call?.transcript || call?.has_recording);

/** Its summary is not there yet but should arrive soon: the call ended within SUMMARY_WAIT_MS. */
export function summaryPending(call, now = Date.now()) {
  if (!expectsSummary(call) || call.summary) return false;
  const ended = Date.parse(call.ended_at || '');
  return Number.isFinite(ended) && now - ended < SUMMARY_WAIT_MS;
}

const clock = (seconds) => {
  const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
};

/**
 * The player for a recording link.  The browser's own audio controls are not used: in a narrow column they crowd,
 * and browser add-ons (playback-speed tools and the like) draw over them, so the time sat on the play button.  The
 * <audio> element stays hidden and these controls drive it: play/pause, the elapsed and total time, a seek bar and the playback speed.
 */
function RecordingPlayer({ url, duration, onError, onLoadedData }) {
  const audio = useRef(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [length, setLength] = useState(Number.isFinite(duration) ? duration : 0);
  const [speed, setSpeed] = useState(1);

  const learnLength = (event) => {
    if (Number.isFinite(event.currentTarget.duration)) setLength(event.currentTarget.duration);
  };
  const toggle = () => {
    const element = audio.current;
    if (!element) return;
    if (element.paused) {
      const started = element.play();
      if (started?.catch) started.catch(() => setPlaying(false));
    } else {
      element.pause();
    }
  };
  const nextSpeed = () => {
    const to = SPEEDS[(SPEEDS.indexOf(speed) + 1) % SPEEDS.length];
    if (audio.current) audio.current.playbackRate = to;
    setSpeed(to);
  };
  const seek = (event) => {
    const to = Number(event.target.value);
    if (audio.current) audio.current.currentTime = to;
    setCurrent(to);
  };

  return (
    <div className="mt-2 flex items-center gap-3 rounded-lg bg-[hsl(var(--surface-2))] px-2 py-1.5">
      <audio ref={audio} autoPlay preload="auto" src={url} className="hidden" data-testid="call-recording-audio"
        onError={onError} onLoadedData={onLoadedData} onLoadedMetadata={learnLength} onDurationChange={learnLength}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)}
        onEnded={() => setPlaying(false)} onTimeUpdate={(event) => setCurrent(event.currentTarget.currentTime)} />
      <OpsButton size="sm" variant="outline" onClick={toggle} className="h-8 w-8 shrink-0 p-0"
        aria-label={playing ? 'Pause recording' : 'Play recording'}>
        {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
      </OpsButton>
      <span className="ops-num shrink-0 whitespace-nowrap text-xs text-muted-foreground">
        {clock(current)} / {clock(length)}
      </span>
      <input type="range" min={0} max={length || 0} step="any" value={Math.min(current, length || 0)}
        onChange={seek} disabled={!length} aria-label="Seek recording"
        className="h-1.5 min-w-0 flex-1 cursor-pointer accent-[color:var(--ops-accent)] disabled:cursor-default" />
      <OpsButton size="sm" variant="outline" onClick={nextSpeed} className="ops-num h-8 w-12 shrink-0 px-0"
        aria-label={`Playback speed ${speed}×, change speed`} title="Playback speed">
        {speed}×
      </OpsButton>
    </div>
  );
}

/**
 * A demo call's recording.  It exists only when the person agreed to be recorded on the call (`has_recording`).
 * Pressing play asks the backend for a playback link (`load()` → `{ url, expires_at }`).  The link lasts about
 * 30 minutes and is never cached: it lives only in this player, and a link that fails (usually expired) is fetched
 * again once.  A 404 `recording_not_found` means the call has no recording.
 */
export function CallRecording({ load, hasRecording, duration }) {
  const [state, setState] = useState('idle'); // idle | loading | ready | missing | failed
  const [url, setUrl] = useState(null);
  const retried = useRef(false);
  const loader = useRef(load);
  loader.current = load;

  const fetchLink = useCallback(async () => {
    setState('loading');
    try {
      const { data } = await loader.current();
      if (!data?.url) throw new Error('no link');
      setUrl(data.url);
      setState('ready');
    } catch (failure) {
      setUrl(null);
      setState(notFound(failure) ? 'missing' : 'failed');
    }
  }, []);

  const play = () => {
    retried.current = false;
    fetchLink();
  };

  // The audio could not load its link (it expired, or storage refused it): fetch a fresh link once, then give up.
  const onAudioError = () => {
    if (retried.current) {
      setUrl(null);
      setState('failed');
      return;
    }
    retried.current = true;
    fetchLink();
  };

  const missing = !hasRecording || state === 'missing';
  return (
    <section aria-label="Call recording" className="rounded-xl border border-border bg-card p-3">
      <h5 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <Headphones className="h-3.5 w-3.5" aria-hidden="true" /> Recording
      </h5>
      {missing && (
        <p className="mt-2 text-sm text-muted-foreground">
          This call was not recorded. Demo calls are recorded only when you agree to it on the call.
        </p>
      )}
      {!missing && url && (
        // A fresh link right after a press of play: it starts on its own; the controls stay for pausing and seeking.
        <RecordingPlayer key={url} url={url} duration={duration} onError={onAudioError}
          onLoadedData={() => { retried.current = false; }} />
      )}
      {!missing && !url && (
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <OpsButton size="sm" variant="outline" onClick={play} busy={state === 'loading'}>
            <Play className="h-3.5 w-3.5" aria-hidden="true" />
            {state === 'loading' ? 'Loading…' : state === 'failed' ? 'Try again' : 'Play recording'}
          </OpsButton>
          {duration != null && (
            <span className="ops-num text-xs text-muted-foreground">{formatDuration(duration)}</span>
          )}
          {state === 'failed' && (
            <p role="alert" className="w-full text-xs text-[color:var(--ops-bad)]">The recording could not be played.</p>
          )}
        </div>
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

function CallDetails({ call, numbered, loadRecording, showSummary }) {
  const turns = call.transcript ? transcriptTurns(call.transcript) : [];
  // Recordings exist for demo calls only: a Receptionist call's panel has no recording section.
  const summaryBox = showSummary && Boolean(call.summary || expectsSummary(call));
  const side = Boolean(summaryBox || loadRecording);
  const pending = summaryPending(call);
  return (
    <section aria-label={`Call ${call.attempt_number} transcript`} className="space-y-3">
      {numbered && (
        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Call {call.attempt_number}{call.duration_seconds != null ? ` · ${formatDuration(call.duration_seconds)}` : ''}
        </h4>
      )}
      <div className={cn('grid gap-4', side && 'lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]')}>
        {side && <div className="space-y-3">
          {summaryBox && (
            <div className="rounded-xl border border-border bg-card p-3" data-testid="call-summary">
              <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Summary</h5>
              {call.summary
                ? <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed">{call.summary}</p>
                : <p className="mt-1.5 text-sm text-muted-foreground" aria-live="polite">
                    {pending ? 'Preparing the summary… It appears here a few minutes after the call ends.'
                      : 'No summary is available for this call.'}
                  </p>}
            </div>
          )}
          {loadRecording && (
            <CallRecording load={() => loadRecording(call.attempt_number)} hasRecording={Boolean(call.has_recording)}
              duration={call.duration_seconds} />
          )}
        </div>}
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
 * The transcripts of a request's Receptionist calls, or the recordings, summaries and transcripts of a booking's demo
 * calls, loaded when the panel appears.  `load()` returns the API answer `{ calls: [{ attempt_number, status, outcome, duration_seconds,
 * transcript, summary, has_recording }] }`.  `loadRecording(attempt_number)` (demo calls only) fetches one call's
 * playback link; without it no recording section is shown.
 */
export function TranscriptPanel({ load, loadRecording }) {
  // Summaries are for demo calls only (the ones with a recording); a Receptionist call shows its transcript alone.
  const showSummary = Boolean(loadRecording);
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

  // A summary still on its way: ask again quietly (no loading state, a failed try keeps what is shown) until it
  // arrives or the wait is over.
  const waiting = showSummary && (calls || []).some((call) => summaryPending(call));
  useEffect(() => {
    if (!waiting) return undefined;
    let alive = true;
    const timer = setTimeout(async () => {
      try {
        const { data } = await loader.current();
        if (alive && Array.isArray(data?.calls)) setCalls(data.calls);
      } catch { /* keep the calls shown; the next render tries again */ }
    }, SUMMARY_POLL_MS);
    return () => { alive = false; clearTimeout(timer); };
  }, [waiting, calls]);

  const withText = (calls || []).filter((call) => call.transcript || (showSummary && call.summary) || call.has_recording);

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
        <CallDetails key={call.attempt_number} call={call} numbered={calls.length > 1} loadRecording={loadRecording}
          showSummary={showSummary} />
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
