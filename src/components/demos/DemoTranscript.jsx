import { useState } from 'react';
import OpsButton from '@/components/ops/OpsButton';
import { formatDuration } from '@/components/demos/demoUi';

/**
 * The transcripts of a request's Receptionist calls or a booking's demo calls, loaded only when asked for.
 * `load()` returns the API answer `{ calls: [{ attempt_number, status, outcome, duration_seconds, transcript,
 * summary }] }`; only the transcript, summary and call number are shown.
 */
export default function DemoTranscript({ load, label = 'transcript' }) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [calls, setCalls] = useState(null);
  const [failed, setFailed] = useState(false);

  const fetchCalls = async () => {
    setLoading(true);
    setFailed(false);
    try {
      const { data } = await load();
      setCalls(Array.isArray(data?.calls) ? data.calls : []);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  };

  const toggle = () => {
    const next = !open;
    setOpen(next);
    if (next && !calls && !loading) fetchCalls();
  };

  const withText = (calls || []).filter((call) => call.transcript || call.summary);

  return (
    <div className="mt-2 space-y-2">
      <OpsButton size="sm" variant="quiet" onClick={toggle} aria-expanded={open}>
        {open ? `Hide ${label}` : `Show ${label}`}
      </OpsButton>
      {open && (
        <div className="max-w-[420px] space-y-3 rounded-lg border border-border bg-[hsl(var(--surface-2))] p-3 text-sm">
          {loading && <p className="text-muted-foreground">Loading the transcript…</p>}
          {failed && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p role="alert">The transcript could not be loaded.</p>
              <OpsButton size="sm" variant="quiet" onClick={fetchCalls}>Try again</OpsButton>
            </div>
          )}
          {calls && !loading && !failed && withText.length === 0 && (
            <p className="text-muted-foreground">No transcript for this call yet.</p>
          )}
          {!loading && !failed && withText.map((call) => (
            <section key={call.attempt_number} aria-label={`Call ${call.attempt_number} transcript`} className="space-y-2">
              {calls.length > 1 && (
                <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Call {call.attempt_number}{call.duration_seconds != null ? ` · ${formatDuration(call.duration_seconds)}` : ''}
                </h4>
              )}
              {call.summary && (
                <div>
                  <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Summary</h5>
                  <p className="mt-1">{call.summary}</p>
                </div>
              )}
              {call.transcript && (
                <div>
                  <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Transcript</h5>
                  <pre className="mt-1 max-h-80 overflow-auto whitespace-pre-wrap font-sans">{call.transcript}</pre>
                </div>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
