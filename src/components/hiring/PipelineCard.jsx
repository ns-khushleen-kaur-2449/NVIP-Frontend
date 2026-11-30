import { useState } from 'react';
import { AlertTriangle, Check, History, OctagonAlert, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import OpsButton from '@/components/ops/OpsButton';
import RelativeTime from '@/components/ops/RelativeTime';
import StatusBadge from '@/components/ops/StatusBadge';
import { FormError } from '@/components/hiring/HiringBits';
import { PIPELINE_STEPS, STAGE, isFinalStage, statusOf, stepOf } from '@/lib/hiring';

const HISTORY_LABEL = { advance: 'Moved to', auto: 'Moved to', decision: 'Decided:' };

/** The steps left to right: done, current, and still to come. A final decision fills the last step (red if rejected). */
function Tracker({ stage }) {
  const current = PIPELINE_STEPS.findIndex((step) => step.id === stepOf(stage));
  const final = isFinalStage(stage);
  return (
    <ol className="grid grid-cols-4 gap-1" aria-label="Pipeline" data-testid="tracker">
      {PIPELINE_STEPS.map((step, index) => {
        const done = index < current || (index === current && final);
        const here = index === current && !final;
        const rejected = done && stage === 'rejected' && step.id === 'decision';
        const label = step.id === 'decision' && final ? STAGE[stage].label : step.label;
        // The line to the next step fills once this step is done.
        const lineDone = index < current;
        const color = rejected ? 'var(--ops-bad)' : done ? 'var(--ops-good)' : here ? 'var(--ops-accent)' : null;
        return (
          <li key={step.id} aria-current={here ? 'step' : undefined} data-state={done ? 'done' : here ? 'current' : 'todo'}
            className="relative flex min-w-0 flex-col items-center gap-2 text-center">
            {index < PIPELINE_STEPS.length - 1 && (
              <span aria-hidden="true"
                className="absolute left-[calc(50%+1.5rem)] right-[calc(-50%+1.5rem)] top-[1.0625rem] h-0.5 rounded-full"
                style={{ background: lineDone ? 'var(--ops-good)' : 'hsl(var(--border))' }} />
            )}
            <span
              className={`relative grid h-9 w-9 place-items-center rounded-full border-2 text-sm font-semibold ${
                done ? 'text-white' : here ? 'bg-card text-[color:var(--ops-accent-ink)]' : 'border-border bg-card text-muted-foreground'}`}
              style={color ? {
                borderColor: color,
                ...(done ? { background: color } : {}),
                ...(here ? { boxShadow: `0 0 0 4px color-mix(in srgb, ${color} 18%, transparent)` } : {}),
              } : undefined}>
              {rejected ? <X className="h-4 w-4" aria-hidden="true" />
                : done ? <Check className="h-4 w-4" aria-hidden="true" /> : index + 1}
            </span>
            <span className={`text-xs leading-snug sm:text-sm ${here ? 'font-semibold text-foreground' : done ? 'font-medium' : 'text-muted-foreground'}`}
              style={rejected ? { color: 'var(--ops-bad)' } : undefined}>
              {label}
            </span>
            {here && <span className="-mt-1 text-[0.68rem] font-semibold uppercase tracking-wide text-[color:var(--ops-accent-ink)]">Now</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** A tinted box for what blocks, or warns about, the next step. */
function Callout({ tone, icon: Icon, children, ...props }) {
  const color = `var(--ops-${tone})`;
  return (
    <div className="flex gap-2.5 rounded-lg border px-3 py-2.5 text-sm"
      style={{ borderColor: `color-mix(in srgb, ${color} 35%, transparent)`, background: `color-mix(in srgb, ${color} 8%, transparent)` }}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color }} aria-hidden="true" />
      <ul className="min-w-0 space-y-1" {...props}>{children}</ul>
    </div>
  );
}

/** Asks before something that cannot be taken back lightly, with an optional note recorded in the history. */
function Confirm({ open, title, description, warnings = [], confirmLabel, tone, busy, error, onConfirm, onCancel }) {
  const [note, setNote] = useState('');
  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next && !busy) { setNote(''); onCancel(); } }}>
      <DialogContent className="ops max-w-md rounded-[14px]">
        <form onSubmit={(e) => { e.preventDefault(); onConfirm(note.trim()); }} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          {warnings.length > 0 && (
            <ul className="list-disc space-y-1 pl-5 text-sm text-[color:var(--ops-warn)]" data-testid="confirm-warnings">
              {warnings.map((text) => <li key={text}>{text}</li>)}
            </ul>
          )}
          <label className="flex flex-col gap-1 text-sm font-medium">Note (optional)
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500}
              className="rounded-lg border border-border bg-background px-3 py-2 text-sm font-normal" />
          </label>
          <FormError>{error}</FormError>
          <DialogFooter className="gap-2 sm:gap-2">
            <OpsButton variant="quiet" onClick={() => { setNote(''); onCancel(); }} disabled={busy}>Cancel</OpsButton>
            <OpsButton type="submit" variant={tone === 'bad' ? 'danger' : 'primary'} busy={busy}>{confirmLabel}</OpsButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Where the candidate is: the steps, what blocks the next one, and, for Tenant Admins and Managers, moving them on
 * (to the next round) or deciding (selecting from the last round, or rejecting from any). Everything is checked by the
 * backend; a move is refused if someone else already moved the candidate (the screen was out of date).
 * Warnings (for example "the intake call has not been completed") are shown and may be accepted.
 */
export default function PipelineCard({ pipeline, canManage, busy, error, onAdvance, onDecide }) {
  const [asking, setAsking] = useState(null); // 'advance' | 'selected' | 'rejected'
  const stage = statusOf(STAGE, pipeline.stage);
  const warnings = pipeline.warnings || [];
  const blockers = pipeline.blockers || [];
  const final = isFinalStage(pipeline.stage);
  const stepNumber = Math.max(1, PIPELINE_STEPS.findIndex((step) => step.id === stepOf(pipeline.stage)) + 1);
  const showWarnings = warnings.length > 0 && !final;
  const canAct = canManage && !final;
  // The "Next step" column: what blocks or warns about moving on, and the buttons to do it.
  const hasNext = blockers.length > 0 || showWarnings || canAct;

  const confirm = async (note) => {
    const done = asking === 'advance' ? await onAdvance(note) : await onDecide(asking, note);
    if (done !== false) setAsking(null);
  };

  const text = {
    advance: { title: `Move to ${pipeline.next_label}?`, description: 'The candidate moves on to the next round. This is recorded in their history.', label: 'Move on' },
    selected: { title: 'Select this candidate?', description: 'This is the final decision. It is recorded in their history.', label: 'Select' },
    rejected: { title: 'Reject this candidate?', description: 'This is the final decision. It is recorded in their history.', label: 'Reject' },
  }[asking || 'advance'];

  return (
    <section aria-label="Pipeline" className="space-y-5 rounded-xl border border-border bg-card p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[0.95rem] font-semibold">Pipeline</h3>
          <p className="text-xs text-muted-foreground">
            {final ? 'Decision made' : `Step ${stepNumber} of ${PIPELINE_STEPS.length}`}
          </p>
        </div>
        <StatusBadge label={stage.label} tone={stage.tone} />
      </div>

      <Tracker stage={pipeline.stage} />

      <div className={`grid gap-5 border-t border-border pt-4 ${hasNext ? 'lg:grid-cols-2' : ''}`}>
        {hasNext && (
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Next step</h4>
            {blockers.length > 0 && (
              <Callout tone="bad" icon={OctagonAlert} role="alert" data-testid="blockers">
                {blockers.map((message) => <li key={message}>{message}</li>)}
              </Callout>
            )}
            {showWarnings && (
              <Callout tone="warn" icon={AlertTriangle} data-testid="warnings">
                {warnings.map((message) => <li key={message}>{message}</li>)}
              </Callout>
            )}
            {canAct && (
              <div className="flex flex-wrap gap-2">
                {pipeline.next_stage && (
                  <OpsButton variant="primary" disabled={!pipeline.can_advance} onClick={() => setAsking('advance')}>
                    Advance to {pipeline.next_label}
                  </OpsButton>
                )}
                {(pipeline.decisions || []).includes('selected') && (
                  <OpsButton onClick={() => setAsking('selected')}>Select candidate</OpsButton>
                )}
                {(pipeline.decisions || []).includes('rejected') && (
                  <OpsButton variant="quiet" onClick={() => setAsking('rejected')}>Reject</OpsButton>
                )}
              </div>
            )}
          </div>
        )}

        <div>
          <h4 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            <History className="h-3.5 w-3.5" aria-hidden="true" /> History
          </h4>
          {(pipeline.history || []).length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">No moves yet.</p>
          ) : (
            <ul className="mt-2 space-y-2.5 border-l-2 border-border pl-3.5 text-sm" data-testid="history">
              {pipeline.history.map((event) => (
                <li key={event.id} className="relative">
                  <span aria-hidden="true" className="absolute -left-[1.22rem] top-1.5 h-2 w-2 rounded-full bg-[color:var(--ops-accent)]" />
                  <span className="font-medium">{HISTORY_LABEL[event.kind] || 'Moved to'} {statusOf(STAGE, event.to_stage).label}</span>
                  <span className="text-muted-foreground">
                    {event.actor_name ? ` · ${event.actor_name}` : ''} · <RelativeTime iso={event.created_at} />
                  </span>
                  {event.note && <p className="text-xs text-muted-foreground">{event.note}</p>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      {error && !asking && <FormError>{error}</FormError>}

      <Confirm open={asking !== null} title={text.title} description={text.description}
        warnings={asking === 'advance' ? warnings : []} confirmLabel={text.label}
        tone={asking === 'rejected' ? 'bad' : 'good'} busy={busy} error={asking ? error : null}
        onConfirm={confirm} onCancel={() => setAsking(null)} />
    </section>
  );
}
