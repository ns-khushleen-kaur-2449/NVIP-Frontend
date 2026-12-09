import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';
import OpsButton from '@/components/ops/OpsButton';
import { PRICING_NOTES, TIERS } from '@/config/agents';
import { formatDate, formatPrice } from './billingUi';

const ENTITLED = ['active', 'trialing', 'past_due'];

/**
 * What the button on one of an agent's plans does for that agent's subscription: its text, whether it can be pressed,
 * and why not. `plan` is the backend plan (null when the backend does not sell this tier).
 */
export function planAction(plan, subscription, plans, interval) {
  if (!plan) return { kind: 'none', label: 'Not available yet', disabled: true };
  const entitled = ENTITLED.includes(subscription?.status);
  const currentRank = entitled ? plans.find((p) => p.key === subscription.plan)?.rank ?? 0 : 0;
  if (entitled && subscription.plan === plan.key) return { kind: 'current', label: 'Current plan', disabled: true };
  if (!plan.intervals.includes(interval)) return { kind: 'none', label: 'Not available yet', disabled: true };
  if (!entitled) return { kind: 'subscribe', label: `Choose ${plan.name}`, disabled: false };
  if (subscription.cancel_at_period_end) {
    return { kind: 'blocked', label: `Choose ${plan.name}`, disabled: true, hint: 'Resume your subscription before changing plan.' };
  }
  if (subscription.pending_change?.plan === plan.key) {
    return { kind: 'scheduled', label: `Starts ${formatDate(subscription.pending_change.effective_at)}`, disabled: true };
  }
  return plan.rank > currentRank
    ? { kind: 'upgrade', label: `Upgrade to ${plan.name}`, disabled: false }
    : { kind: 'downgrade', label: `Downgrade to ${plan.name}`, disabled: false };
}

/**
 * One tier card. Its content (price, Included / Overage, features, Most popular) comes from TIERS in
 * config/agents.js, the same source as the public pricing page, so every pricing view shows the same plans.
 */
function TierCard({ agent, tier, plan, plans, subscription, interval, busy, onChoose, selected, onSelect }) {
  const enterprise = tier.price == null;
  const action = enterprise ? null : planAction(plan, subscription, plans, interval);
  const current = action?.kind === 'current';
  // Picking a card only highlights it (a click anywhere on it, or tabbing to its button); buying is still its button.
  return (
    <article aria-label={`${tier.name} plan`} aria-current={selected ? 'true' : undefined} data-selected={selected ? 'true' : undefined}
      onClick={onSelect} onFocus={onSelect}
      className={cn('ops-card relative flex cursor-pointer flex-col rounded-[1.25rem] p-6 transition-[box-shadow,transform] duration-200 motion-reduce:transition-none',
        current ? 'ring-2 ring-[var(--ops-good)]'
          : selected ? 'ring-2 ring-[var(--ops-accent)] shadow-[0_22px_44px_-26px_rgba(254,119,37,0.6)] -translate-y-1 motion-reduce:translate-y-0'
            : 'hover:-translate-y-0.5 hover:ring-1 hover:ring-border motion-reduce:hover:translate-y-0')}>
      {!current && (
        <span aria-hidden="true" data-testid={`plan-check-${tier.id}`}
          className={cn('absolute right-5 top-5 grid h-6 w-6 place-items-center rounded-full border-2 transition-colors',
            selected ? 'border-[var(--ops-accent)] bg-[var(--ops-accent)] text-white' : 'border-border bg-transparent text-transparent')}>
          <Check className="h-3.5 w-3.5" strokeWidth={3} />
        </span>
      )}
      {current ? (
        <span className="absolute left-1/2 top-0 inline-flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5 whitespace-nowrap rounded-full bg-[var(--ops-good)] px-3 py-1 shadow-sm text-xs font-bold uppercase tracking-wider text-white dark:text-[#0b1a10]">
          <Check className="h-3 w-3" aria-hidden="true" /> Your current plan
        </span>
      ) : tier.popular && (
        <span className="absolute left-1/2 top-0 -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded-full bg-[var(--ops-accent)] px-3 py-1 text-xs font-bold uppercase tracking-wider text-white shadow-sm">
          Most popular
        </span>
      )}

      <h3 className="font-semibold">{tier.name}</h3>
      <div className="mt-3 flex items-baseline gap-1">
        {enterprise
          ? <span className="text-3xl font-bold tracking-tight">Custom quote</span>
          : <>
            <span className="ops-num text-4xl font-bold tracking-tight">{formatPrice(tier.price)}</span>
            <span className="text-sm text-muted-foreground">/mo platform fee</span>
          </>}
      </div>

      <dl className="mt-5 divide-y divide-border text-sm">
        {[['Included', tier.included], ['Overage', tier.overage]].map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="ops-num text-right font-semibold">{value}</dd>
          </div>
        ))}
      </dl>

      <ul className="mt-5 space-y-2.5 text-sm">
        {tier.features.map((line) => (
          <li key={line} className="flex gap-2">
            <Check className={cn('mt-0.5 h-4 w-4 shrink-0', tier.popular ? 'text-[color:var(--ops-accent-ink)]' : 'text-foreground')} aria-hidden="true" />
            {line}
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-6">
        {enterprise ? (
          <Link to={`/request-quote?agent=${agent.slug}`}
            className="inline-flex h-10 w-full items-center justify-center rounded-lg border border-border bg-card text-sm font-semibold text-[color:var(--ops-accent-ink)] transition-colors hover:bg-[hsl(var(--surface-2))]">
            Contact sales
          </Link>
        ) : (
          <OpsButton variant={!action.disabled && selected ? 'primary' : 'outline'} className="h-10 w-full"
            disabled={action.disabled} busy={busy === plan?.key} title={action.hint} onClick={() => onChoose(plan, action.kind)}>
            {current && <Check className="h-4 w-4" aria-hidden="true" />} {action.label}
          </OpsButton>
        )}
      </div>
    </article>
  );
}

/** The selected agent's Starter / Growth / Enterprise cards and how its usage is metered. */
export default function PlanCards({ agent, plans, subscription, interval, busyPlan, onChoose }) {
  const agentPlans = plans.filter((plan) => plan.agent === agent.billingKey);
  const tiers = TIERS[agent.type] || [];
  // The highlighted card: Most popular to start with, again whenever another agent's plans are shown.
  const defaultTier = (tiers.find((tier) => tier.popular) || tiers[0])?.id ?? null;
  const [selectedTier, setSelectedTier] = useState(defaultTier);
  useEffect(() => { setSelectedTier(defaultTier); }, [agent.type, defaultTier]);
  return (
    <>
      <div className="grid gap-6 pt-3 md:grid-cols-3">
        {tiers.map((tier) => (
          <TierCard key={tier.id} agent={agent} tier={tier} plan={agentPlans.find((p) => p.tier === tier.id) || null}
            plans={agentPlans} subscription={subscription} interval={interval} busy={busyPlan} onChoose={onChoose}
            selected={selectedTier === tier.id} onSelect={() => setSelectedTier(tier.id)} />
        ))}
      </div>
      {PRICING_NOTES[agent.type] && (
        <p className="border-t border-border pt-4 text-sm text-muted-foreground">{PRICING_NOTES[agent.type]}</p>
      )}
    </>
  );
}
