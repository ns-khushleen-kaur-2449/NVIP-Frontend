import { RotateCcw, XCircle } from 'lucide-react';
import OpsButton from '@/components/ops/OpsButton';
import StatusBadge from '@/components/ops/StatusBadge';
import { STATUS, formatDate } from './billingUi';

function Fact({ label, children }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs font-medium text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-sm font-semibold">{children}</dd>
    </div>
  );
}

/**
 * One agent's plan today (pricing is per agent): which tier, its state, when it renews or ends, and cancel / resume.
 * `subscription` is that agent's entry from the backend's `agents`; shown only when the agent is bought.
 */
export default function CurrentPlan({ agentName, subscription, busy, onCancel, onResume }) {
  const status = STATUS[subscription.status] || { label: subscription.status, tone: 'neutral' };
  const ends = subscription.cancel_at_period_end;
  const interval = subscription.interval === 'year' ? 'Annual' : subscription.interval === 'month' ? 'Monthly' : null;

  return (
    <section aria-label="Current plan" className="ops-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Your {agentName} plan</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <h2 className="text-2xl font-semibold tracking-tight">{subscription.plan_name}</h2>
            <StatusBadge label={status.label} tone={status.tone} />
            {ends && <StatusBadge label="Cancels at period end" tone="warn" />}
          </div>
        </div>
        {ends
          ? <OpsButton variant="primary" onClick={onResume} busy={busy === 'resume'}><RotateCcw className="h-4 w-4" aria-hidden="true" /> Resume subscription</OpsButton>
          : subscription.status !== 'canceled' && <OpsButton variant="quiet" onClick={onCancel} className="text-[color:var(--ops-bad)]"><XCircle className="h-4 w-4" aria-hidden="true" /> Cancel subscription</OpsButton>}
      </div>

      <dl className="mt-5 grid gap-4 border-t border-border pt-4 sm:grid-cols-3">
        <Fact label="Billing">{interval || '—'}</Fact>
        <Fact label="Current period">{formatDate(subscription.current_period_start)} – {formatDate(subscription.current_period_end)}</Fact>
        <Fact label={ends ? 'Plan ends' : 'Next renewal'}>{formatDate(subscription.current_period_end)}</Fact>
      </dl>

      {subscription.pending_change && (
        <p className="ops-tone ops-tone-info mt-4 rounded-[10px] px-3 py-2 text-sm">
          Your plan changes to <strong>{subscription.pending_change.plan_name}</strong> on {formatDate(subscription.pending_change.effective_at)}.
          Until then you keep all {subscription.plan_name} features.
        </p>
      )}
      {ends && (
        <p className="ops-tone ops-tone-warn mt-4 rounded-[10px] px-3 py-2 text-sm">
          Your subscription will not renew. {subscription.plan_name} stays active until {formatDate(subscription.current_period_end)}, then {agentName} is no longer included.
        </p>
      )}
    </section>
  );
}
