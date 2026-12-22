import { Link } from 'react-router-dom';
import { ArrowRight, CheckCircle2, Info, Sparkles } from 'lucide-react';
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

/** Buy a plan, as a link to Billing. */
export function BuyPlanLink({ className }) {
  return (
    <Link to={BILLING_PATH}
      className={`inline-flex h-9 shrink-0 items-center justify-center gap-1.5 rounded-lg border border-transparent bg-[var(--ops-accent)] px-4 text-sm font-semibold text-white hover:bg-[var(--ops-accent-hover)] ${className || ''}`}>
      <Sparkles className="h-4 w-4" aria-hidden="true" /> Buy a plan <ArrowRight className="h-4 w-4" aria-hidden="true" />
    </Link>
  );
}

/** A completed demo's result: shown inside the demo's row once it is opened. */
export default function DemoResultCard({ booking }) {
  const name = booking.demo_agent?.name || 'AI agent';
  const key = booking.demo_agent?.agent_key;
  const { gets, setup } = resultFor(key);
  const steps = ['Choose a plan on the Billing page.', setup, 'Your agent then works with your real data, live.'];
  return (
    <article aria-label={`${name} demo result`} data-testid={`demo-result-${booking.id}`}
      className="ops-card overflow-hidden">
      <div className="flex items-start gap-3 border-b border-border px-4 py-3">
        <span aria-hidden="true" className="ops-tone ops-tone-good flex h-8 w-8 shrink-0 items-center justify-center rounded-full">
          <CheckCircle2 className="h-4 w-4" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold leading-tight">Your {name} demo is complete</h4>
            <StatusBadge label="Demo call" tone="info" />
          </div>
          <p className="mt-1 flex gap-1.5 text-xs text-muted-foreground">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>
              This was a demo call. It used sample details, not your real data, and nothing from it was added to your
              workspace.
            </span>
          </p>
        </div>
      </div>
      <div className="space-y-4 p-4">
        {key === 'demo_hiring' && <ExampleScoreCard />}
        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-3">
            <div>
              <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">With a plan, you get</h5>
              <p className="mt-1.5 text-sm leading-relaxed">{gets}</p>
            </div>
            <BuyPlanLink />
          </div>
          <div>
            <h5 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">How to get it</h5>
            <ol className="mt-2 space-y-2">
              {steps.map((step, index) => (
                <li key={index} className="flex items-start gap-2.5 text-sm">
                  <span aria-hidden="true"
                    className="ops-tone ops-tone-accent flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold">
                    {index + 1}
                  </span>
                  <span className="text-muted-foreground">{step}</span>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </div>
    </article>
  );
}
