import { Link } from 'react-router-dom';
import { ArrowRight, Sparkles } from 'lucide-react';
import StatusBadge from '@/components/ops/StatusBadge';

/**
 * After a completed demo call (decided 04 Dec 2026): the demo was a sample, what the customer gets with a plan, the
 * steps to get it, and a "Buy a plan" button to Billing.  HireSmartz also shows an example score card: real scores
 * come only with a plan.  Demos are told apart by `demo_agent.agent_key` (the catalog row key), never by their text.
 */
export const DEMO_RESULTS = {
  demo_sdr_outbound: {
    gets: 'Your own Outbound SDR calls your real leads, qualifies them and books meetings on your calendar.',
    setup: 'Add your products and leads, and connect your calendar.',
  },
  demo_sdr_inbound: {
    gets: 'Your own Inbound SDR answers calls to your business number, qualifies callers and books meetings.',
    setup: 'Add your products and business number, and connect your calendar.',
  },
  demo_real_estate: {
    gets: "Your own Real Estate agent calls your real property leads, answers from your own project details, books "
      + "site visits on your calendar and shows each lead's budget and needs.",
    setup: 'Add your projects and leads, and connect your calendar.',
  },
  demo_hiring: {
    gets: 'HireSmartz interviews your real candidates for your own job descriptions, scores every answer with AI and '
      + 'moves each candidate along your hiring pipeline.',
    setup: 'Add your job descriptions and candidates.',
  },
};
const FALLBACK = {
  gets: 'Your own AI agent working on your real business: your leads, your calendar and your data.',
  setup: 'Add your business details and connect your calendar.',
};
export const BILLING_PATH = '/billing';

export const resultFor = (agentKey) => DEMO_RESULTS[agentKey] || FALLBACK;

/** HireSmartz: what a candidate's score looks like.  Every number here is an example, never this call's result. */
export const EXAMPLE_SCORES = [
  { label: 'Communication', score: 8 },
  { label: 'Relevant experience', score: 7 },
  { label: 'Fit for the role', score: 9 },
];
export const EXAMPLE_OVERALL = 80;

function ExampleScoreCard() {
  return (
    <section aria-label="Example candidate score" className="rounded-lg border border-dashed border-border p-4">
      <div className="flex flex-wrap items-center gap-2">
        <h4 className="text-sm font-semibold">Candidate score</h4>
        <StatusBadge label="Example" tone="neutral" />
      </div>
      <p className="mt-2 text-2xl font-semibold">{EXAMPLE_OVERALL}<span className="text-sm text-muted-foreground">/100</span></p>
      <ul className="mt-3 space-y-2">
        {EXAMPLE_SCORES.map(({ label, score }) => (
          <li key={label} className="text-sm">
            <div className="flex justify-between"><span>{label}</span><span>{score}/10</span></div>
            <div className="mt-1 h-1.5 rounded-full bg-[hsl(var(--surface-2))]" aria-hidden="true">
              <div className="h-1.5 rounded-full bg-[var(--ops-accent)]" style={{ width: `${score * 10}%` }} />
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-3 text-xs text-muted-foreground">
        This is an example, not a score of your call. With a plan, HireSmartz scores every candidate's answers like this.
      </p>
    </section>
  );
}

export default function DemoResultCard({ booking }) {
  const name = booking.demo_agent?.name || 'AI agent';
  const key = booking.demo_agent?.agent_key;
  const { gets, setup } = resultFor(key);
  return (
    <article aria-label={`${name} demo result`} className="ops-card space-y-4 p-5" data-testid={`demo-result-${booking.id}`}>
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-lg font-semibold">Your {name} demo is complete</h3>
        <StatusBadge label="Demo call" tone="info" />
      </div>
      <p className="text-sm">
        This was a demo call. It used sample details, not your real data, and nothing from it was added to your workspace.
      </p>
      {key === 'demo_hiring' && <ExampleScoreCard />}
      <div>
        <h4 className="text-sm font-semibold">With a plan, you get</h4>
        <p className="mt-1 text-sm text-muted-foreground">{gets}</p>
      </div>
      <div>
        <h4 className="text-sm font-semibold">How to get it</h4>
        <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
          <li>Choose a plan on the Billing page.</li>
          <li>{setup}</li>
          <li>Your agent then works with your real data, live.</li>
        </ol>
      </div>
      <Link to={BILLING_PATH}
        className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-transparent bg-[var(--ops-accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--ops-accent-hover)]">
        <Sparkles className="h-4 w-4" aria-hidden="true" /> Buy a plan <ArrowRight className="h-4 w-4" aria-hidden="true" />
      </Link>
    </article>
  );
}
