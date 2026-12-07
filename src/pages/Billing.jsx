import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { CreditCard } from 'lucide-react';
import {
  cancelBillingSubscription, changeBillingPlan, createCheckoutSession, createPortalSession,
  getBillingPlans, getBillingSubscription, resumeBillingSubscription, syncBillingSubscription,
} from '@/lib/api';
import { errorMessage } from '@/hooks/useApiAction';
import { cn } from '@/lib/utils';
import ConfirmDialog from '@/components/ops/ConfirmDialog';
import OpsButton from '@/components/ops/OpsButton';
import { ErrorState, SkeletonRows } from '@/components/ops/States';
import CurrentPlan from '@/components/billing/CurrentPlan';
import PlanCards from '@/components/billing/PlanCards';
import BackLink from '@/components/shared/BackLink';
import { AGENTS, getAgentByBillingKey } from '@/config/agents';
import { BILLING_CHANGED, formatDate, redirectTo } from '@/components/billing/billingUi';

// After Checkout the plan is switched on by Stripe's webhook, not by this page. Ask the backend until it has.
const CONFIRM_EVERY_MS = 2500;
const CONFIRM_ATTEMPTS = 12;

// The agents sold through billing, in the pricing pages' order.
const BILLED = AGENTS.filter((agent) => agent.billingKey);

/** The agent a backend plan key belongs to ("hiring_growth" -> HireSmartz). */
const agentOfPlan = (planKey) => BILLED.find((agent) => planKey?.startsWith(`${agent.billingKey}_`));
const bought = (entry) => Boolean(entry?.plan);

/**
 * Billing & subscription. Pricing is per agent, exactly as on the public pricing page (config/agents.js TIERS): each
 * agent has its own tab with Starter / Growth / Enterprise, and is bought, changed and cancelled on its own.
 * `?agent=<billing key>` opens that agent's tab (the Agents page's Purchase button links here that way).
 */
export default function Billing() {
  const [params, setParams] = useSearchParams();
  const checkout = params.get('checkout');
  // Back from Stripe's upgrade page: the plan that was paid for.
  const upgradeTo = params.get('upgrade');
  const [agentKey, setAgentKey] = useState(() => {
    const asked = params.get('agent') || agentOfPlan(upgradeTo)?.billingKey;
    return getAgentByBillingKey(asked) ? asked : null;
  });
  const [plans, setPlans] = useState(null);
  const [subscription, setSubscription] = useState(null);
  const [configured, setConfigured] = useState(true);
  const [loadError, setLoadError] = useState(null);
  // Plans are monthly only (as on the pricing page).
  const billingInterval = 'month';
  const [busy, setBusy] = useState(null);
  const [confirm, setConfirm] = useState(null);
  const [notice, setNotice] = useState(null);

  const load = useCallback(async () => {
    try {
      const [planResponse, subscriptionResponse] = await Promise.all([getBillingPlans(), getBillingSubscription()]);
      setPlans(planResponse.data.plans);
      setConfigured(planResponse.data.billing_configured !== false);
      setSubscription(subscriptionResponse.data);
      setLoadError(null);
      // A webhook can be missed (e.g. `stripe listen` not running): re-read the plans from Stripe itself.
      if (subscriptionResponse.data.has_billing_account) {
        syncBillingSubscription().then(({ data }) => setSubscription(data)).catch(() => {});
      }
    } catch (error) {
      setLoadError(errorMessage(error, 'Billing could not be loaded.'));
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  // No agent asked for: open the first one the organisation has bought, else the first one.
  useEffect(() => {
    if (agentKey || !subscription) return;
    setAgentKey((BILLED.find((agent) => bought(subscription.agents?.[agent.billingKey])) || BILLED[0]).billingKey);
  }, [agentKey, subscription]);

  // Tell the sidebar which plans the organisation has now.
  const planKey = subscription?.plan;
  const planName = subscription?.plan_name;
  useEffect(() => {
    if (planKey) window.dispatchEvent(new CustomEvent(BILLING_CHANGED, { detail: { key: planKey, name: planName } }));
  }, [planKey, planName]);

  // Back from Stripe Checkout or Stripe's upgrade page.
  useEffect(() => {
    const keepAgent = (key) => setParams(key ? { agent: key } : {}, { replace: true });
    const returnedFor = params.get('agent');
    if (checkout === 'cancelled') {
      setNotice({ tone: 'info', text: 'Checkout was cancelled. You have not been charged.' });
      keepAgent(returnedFor);
      return undefined;
    }
    let done = null;
    let agent = null;
    if (checkout === 'success' && getAgentByBillingKey(returnedFor)) {
      agent = getAgentByBillingKey(returnedFor);
      done = (data) => bought(data.agents?.[agent.billingKey]);
    } else if (upgradeTo && agentOfPlan(upgradeTo)) {
      agent = agentOfPlan(upgradeTo);
      done = (data) => data.agents?.[agent.billingKey]?.plan === upgradeTo;
    }
    if (!done) return undefined;
    let stopped = false;
    let timer;
    let attempts = 0;
    setNotice({ tone: 'info', text: 'Confirming your payment with Stripe…', pending: true });
    const poll = async () => {
      try {
        // Asks Stripe directly, so the plan shows even when the webhook has not arrived.
        const { data } = await syncBillingSubscription();
        if (stopped) return;
        setSubscription(data);
        if (done(data)) {
          const entry = data.agents[agent.billingKey];
          setNotice({ tone: 'good', text: `Payment confirmed. Your ${agent.pricing.title} ${entry.plan_name} plan is now active.` });
          keepAgent(agent.billingKey);
          return;
        }
      } catch {
        // Try again below; a failed poll is not a failed payment.
      }
      attempts += 1;
      if (attempts >= CONFIRM_ATTEMPTS) {
        setNotice({ tone: 'warn', text: 'Your payment is still being confirmed. This usually takes a few seconds — refresh this page shortly. You have not been charged twice.' });
        keepAgent(agent.billingKey);
        return;
      }
      timer = setTimeout(poll, CONFIRM_EVERY_MS);
    };
    poll();
    return () => { stopped = true; clearTimeout(timer); };
    // Runs once per return from Stripe; `params` is read for the agent only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [checkout, upgradeTo, setParams]);

  const agent = getAgentByBillingKey(agentKey);
  const agentSubscription = subscription?.agents?.[agentKey] || null;
  const fail = (error, fallback) => toast.error(errorMessage(error, fallback));

  const startCheckout = async (plan) => {
    setBusy(plan.key);
    try {
      const { data } = await createCheckoutSession(plan.key, billingInterval);
      redirectTo(data.url);
    } catch (error) {
      fail(error, 'Checkout could not be started.');
      setBusy(null);
    }
  };

  const openPortal = async () => {
    setBusy('portal');
    try {
      const { data } = await createPortalSession();
      redirectTo(data.url);
    } catch (error) {
      fail(error, 'The billing portal could not be opened.');
      setBusy(null);
    }
  };

  const resume = async () => {
    setBusy('resume');
    try {
      const { data } = await resumeBillingSubscription(agentKey);
      setSubscription(data);
      setNotice({ tone: 'good', text: `Your ${agent.pricing.title} subscription will renew as normal.` });
    } catch (error) {
      fail(error, 'The subscription could not be resumed.');
    } finally {
      setBusy(null);
    }
  };

  const choose = (plan, kind) => {
    if (kind === 'subscribe') startCheckout(plan);
    else setConfirm({ kind, plan });
  };

  const applyChange = async () => {
    const { plan } = confirm;
    try {
      const { data } = await changeBillingPlan(plan.key, billingInterval);
      setSubscription(data.subscription);
      if (data.result === 'payment_required') {
        // Every upgrade is paid on Stripe's hosted page; it comes back to /billing?upgrade=<plan>.
        redirectTo(data.payment_url);
        return true;
      }
      const name = `${agent.pricing.title} ${plan.name}`;
      if (data.result === 'scheduled') {
        setNotice({ tone: 'info', text: `You will move to ${name} on ${formatDate(data.effective_at)}. Until then you keep all your current features.` });
      } else if (data.result === 'pending_payment') {
        setNotice({ tone: 'warn', text: `Your ${name} upgrade starts as soon as Stripe has taken the payment.`, href: data.payment_url, linkLabel: 'Complete payment' });
      } else {
        setNotice({ tone: 'good', text: `You are now on ${name}. Stripe charges only the prorated difference for this period.` });
      }
      return true;
    } catch (error) {
      fail(error, 'The plan could not be changed.');
      return false;
    }
  };

  const applyCancel = async () => {
    try {
      const { data } = await cancelBillingSubscription(agentKey);
      setSubscription(data);
      const entry = data.agents[agentKey];
      setNotice({ tone: 'warn', text: `Your ${agent.pricing.title} subscription is cancelled. ${entry.plan_name} stays active until ${formatDate(entry.current_period_end)}.` });
      return true;
    } catch (error) {
      fail(error, 'The subscription could not be cancelled.');
      return false;
    }
  };

  const pastDue = BILLED.filter((a) => ['past_due', 'unpaid'].includes(subscription?.agents?.[a.billingKey]?.status));
  const target = confirm?.plan;

  let confirmProps = null;
  if (confirm?.kind === 'upgrade') {
    confirmProps = {
      title: `Upgrade ${agent.pricing.title} to ${target.name}`, confirmLabel: 'Continue to payment', onConfirm: applyChange,
      description: `You will go to Stripe's secure payment page to review and pay the prorated difference for the rest of this billing period. You can change your card there. ${target.name} starts as soon as the payment succeeds.`,
    };
  } else if (confirm?.kind === 'downgrade') {
    confirmProps = {
      title: `Downgrade ${agent.pricing.title} to ${target.name}`, confirmLabel: `Downgrade to ${target.name}`, onConfirm: applyChange,
      description: `You keep ${agentSubscription.plan_name} until ${formatDate(agentSubscription.current_period_end)}, then move to ${target.name} at your next billing date. Nothing is removed before then.`,
    };
  } else if (confirm?.kind === 'cancel') {
    confirmProps = {
      title: `Cancel ${agent.pricing.title}`, confirmLabel: 'Cancel subscription', danger: true, onConfirm: applyCancel,
      description: `${agentSubscription.plan_name} stays active until ${formatDate(agentSubscription.current_period_end)}. After that ${agent.pricing.title} is no longer included and you are not charged for it again.`,
    };
  }

  return <>
    <main className="ops space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <BackLink className="mb-3" />
          <h1 className="text-3xl font-semibold tracking-tight">Billing &amp; subscription</h1>
          <p className="mt-1 max-w-xl text-sm text-muted-foreground">Each agent is bought on its own. Choose a plan per agent, change it at any time, and manage your payment details.</p>
        </div>
        {subscription?.has_billing_account && (
          <OpsButton onClick={openPortal} busy={busy === 'portal'}><CreditCard className="h-4 w-4" aria-hidden="true" /> Manage payment details</OpsButton>
        )}
      </header>

      {notice && (
        <div role="status" className={`ops-tone ops-tone-${notice.tone} flex flex-wrap items-center gap-3 rounded-[14px] p-4 text-sm`}>
          <p className="flex-1">{notice.text}</p>
          {notice.href && <OpsButton variant="primary" size="sm" onClick={() => redirectTo(notice.href)}>{notice.linkLabel}</OpsButton>}
          {!notice.pending && <OpsButton variant="quiet" size="sm" onClick={() => setNotice(null)}>Dismiss</OpsButton>}
        </div>
      )}
      {pastDue.length > 0 && (
        <div role="alert" className="ops-tone ops-tone-bad flex flex-wrap items-center gap-3 rounded-[14px] p-4 text-sm">
          <p className="flex-1"><strong>Your last payment for {pastDue.map((a) => a.pricing.title).join(', ')} failed.</strong> Update your payment method so your plan is not interrupted.</p>
          <OpsButton variant="primary" size="sm" onClick={openPortal} busy={busy === 'portal'}>Update payment method</OpsButton>
        </div>
      )}
      {!configured && (
        <div role="status" className="ops-tone ops-tone-warn rounded-[14px] p-4 text-sm">
          Billing is not set up on this server yet, so plans cannot be bought. Ask your platform administrator to add the Stripe settings.
        </div>
      )}

      {loadError && <ErrorState title="Billing could not be loaded." message={loadError} onRetry={load} />}
      {!loadError && !subscription && <div aria-busy="true"><SkeletonRows rows={1} label="Loading your plan" /></div>}

      {subscription && plans && agent && <>
        <div role="tablist" aria-label="Agents" className="flex flex-wrap gap-2">
          {BILLED.map((a) => {
            const selected = a.billingKey === agentKey;
            return (
              <button key={a.billingKey} type="button" role="tab" aria-selected={selected} onClick={() => setAgentKey(a.billingKey)}
                className={cn('inline-flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-semibold transition-colors',
                  selected ? 'border-transparent bg-[var(--ops-accent)] text-white' : 'border-border text-muted-foreground hover:text-foreground')}>
                {a.pricing.tab}
                {bought(subscription.agents?.[a.billingKey]) && (
                  <span className={cn('h-1.5 w-1.5 rounded-full', selected ? 'bg-white' : 'bg-[var(--ops-good)]')} aria-label="(subscribed)" />
                )}
              </button>
            );
          })}
        </div>

        <section aria-label={`${agent.pricing.title} plans`} className="space-y-4">
          <div>
            <div className="max-w-3xl">
              <h2 className="text-2xl font-semibold tracking-tight">{agent.pricing.title} — plans &amp; pricing</h2>
              <p className="mt-1 text-sm text-muted-foreground">{agent.pricing.description}</p>
            </div>
          </div>

          {bought(agentSubscription) && (
            <CurrentPlan agentName={agent.pricing.title} subscription={agentSubscription} busy={busy}
              onResume={resume} onCancel={() => setConfirm({ kind: 'cancel' })} />
          )}

          <PlanCards agent={agent} plans={plans} subscription={agentSubscription} interval={billingInterval}
            busyPlan={busy} onChoose={choose} />
        </section>
      </>}
    </main>
    {confirmProps && <ConfirmDialog open onOpenChange={(open) => { if (!open) setConfirm(null); }} {...confirmProps} />}
  </>;
}
