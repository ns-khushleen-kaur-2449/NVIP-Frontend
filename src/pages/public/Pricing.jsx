import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { Check } from 'lucide-react';
import { AGENTS, PRICING_NOTES, TIERS, formatUsd } from '../../config/agents';
import { AgentTile, ButtonLink, Panel } from '../../components/primitives';
import { cn } from '../../lib/utils';

/**
 * Pricing page (doc §13, FR-PRICE-01). Every amount, allowance, overage rate,
 * setup fee and feature list comes from config/agents.js.
 */
export default function Pricing() {
  // Links like /pricing#inbound-voice-sdr (landing page) land on that agent's tiers.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView({ block: 'start' });
  }, [hash]);

  return (
    <div className="mx-auto max-w-7xl px-4 sm:px-6 py-14">
      <div className="text-center max-w-2xl mx-auto">
        <h1 className="text-4xl font-bold tracking-tight">Simple, per-agent pricing</h1>
        <p className="mt-4 text-lg text-[var(--nv-muted)]">
          Every agent has Starter, Growth and Enterprise tiers: a monthly platform fee with an included usage pool, then metered overage.
        </p>
      </div>

      <div className="mt-14 space-y-16">
        {AGENTS.map((agent) => (
          <section key={agent.type} id={agent.slug} aria-labelledby={`${agent.slug}-title`} className="scroll-mt-24">
            <div className="flex items-center gap-4 mb-2">
              <AgentTile agent={agent} size="sm" />
              <h2 id={`${agent.slug}-title`} className="text-2xl font-bold">{agent.name}</h2>
            </div>
            <p className="mb-8 max-w-3xl text-[var(--nv-muted)]">{agent.summary}</p>

            <div className="grid gap-6 md:grid-cols-3">
              {(TIERS[agent.type] || []).map((tier) => <TierCard key={tier.id} agent={agent} tier={tier} />)}
            </div>

            {PRICING_NOTES[agent.type] && (
              <p className="mt-6 border-t border-[var(--nv-line)] pt-4 text-sm text-[var(--nv-muted)]">{PRICING_NOTES[agent.type]}</p>
            )}
          </section>
        ))}
      </div>
    </div>
  );
}

function TierCard({ agent, tier }) {
  const enterprise = tier.price == null;
  return (
    <Panel
      aria-label={`${agent.name} ${tier.name}`}
      className={cn('relative flex flex-col p-6', tier.popular && 'border-2 border-[var(--nv-orange)]')}
    >
      {tier.popular && (
        <span className="absolute -top-3 left-6 rounded-full bg-[var(--nv-orange-soft)] px-3 py-0.5 text-xs font-bold uppercase tracking-wider text-[var(--nv-orange-ink)]">
          Most popular
        </span>
      )}
      <div className="font-semibold">{tier.name}</div>
      <div className="mt-3 flex items-baseline gap-1">
        {enterprise
          ? <span className="text-3xl font-bold tracking-tight">Custom quote</span>
          : (
            <>
              <span className="text-4xl font-bold tracking-tight tabular-nums">{formatUsd(tier.price)}</span>
              <span className="text-sm text-[var(--nv-muted)]">/mo platform fee</span>
            </>
          )}
      </div>

      <dl className="mt-5 divide-y divide-[var(--nv-line)] text-sm">
        {[['Included', tier.included], ['Overage', tier.overage], ['Setup fee', tier.setupFee]].map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-4 py-2">
            <dt className="text-[var(--nv-muted)]">{label}</dt>
            <dd className="text-right font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>

      <ul className="mt-5 space-y-2.5 text-sm">
        {tier.features.map((line) => (
          <li key={line} className="flex gap-2">
            <Check className={cn('mt-0.5 h-4 w-4 shrink-0', tier.popular ? 'text-[var(--nv-orange)]' : 'text-[var(--nv-ink)]')} aria-hidden />
            {line}
          </li>
        ))}
      </ul>

      <div className="mt-auto pt-6">
        {enterprise
          ? <ButtonLink to={`/request-quote?agent=${agent.slug}`} variant="secondary" className="w-full">Contact sales</ButtonLink>
          : (
            <ButtonLink to={`/request-demo?agent=${agent.slug}&tier=${tier.id}`} variant={tier.popular ? 'primary' : 'secondary'} className="w-full">
              Choose {tier.name}
            </ButtonLink>
          )}
      </div>
    </Panel>
  );
}
