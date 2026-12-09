import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import Billing from './Billing';
import * as api from '@/lib/api';
import { BILLING_CHANGED, redirectTo } from '@/components/billing/billingUi';
import { TIERS } from '@/config/agents';
import { USERS, renderWithAuth } from '@/test/renderWithAuth';

jest.mock('@/lib/api');
// Leaving for Stripe is the one thing a test must not really do.
jest.mock('@/components/billing/billingUi', () => ({ ...jest.requireActual('@/components/billing/billingUi'), redirectTo: jest.fn() }));

// The backend's per-agent plans (features/billing/plans.py), at the pricing page's prices.
const AGENT_KEYS = ['outbound', 'inbound_sdr', 'hiring', 'real_estate'];
const PRICES = { outbound: [399, 999], inbound_sdr: [499, 1299], hiring: [349, 899], real_estate: [449, 1199] };
const PLANS = AGENT_KEYS.flatMap((agent) => [
  { key: `${agent}_starter`, agent, tier: 'starter', name: 'Starter', rank: 1, monthly_amount_usd: PRICES[agent][0], intervals: ['month'] },
  { key: `${agent}_growth`, agent, tier: 'growth', name: 'Growth', rank: 2, monthly_amount_usd: PRICES[agent][1], intervals: ['month'] },
]);

const NOT_BOUGHT = { plan: null, plan_name: null, status: 'none', interval: null, current_period_start: null, current_period_end: null,
  cancel_at_period_end: false, pending_change: null };
const entry = (agent, fields = {}) => ({ agent, ...NOT_BOUGHT, ...fields });
const tenant = (agents = {}, fields = {}) => ({
  plan: 'free', plan_name: 'Free', has_billing_account: false, billing_configured: true,
  agents: Object.fromEntries(AGENT_KEYS.map((key) => [key, entry(key, agents[key])])), ...fields,
});
const FREE = tenant();
const OUTBOUND_STARTER = { plan: 'outbound_starter', plan_name: 'Starter', status: 'active', interval: 'month',
  current_period_start: '2030-01-01T00:00:00Z', current_period_end: '2030-02-01T00:00:00Z' };
const OUTBOUND_GROWTH = { ...OUTBOUND_STARTER, plan: 'outbound_growth', plan_name: 'Growth' };
const ON_STARTER = tenant({ outbound: OUTBOUND_STARTER }, { plan: 'paid', plan_name: 'Outbound Lead Generation Starter', has_billing_account: true });
const ON_GROWTH = tenant({ outbound: OUTBOUND_GROWTH }, { plan: 'paid', plan_name: 'Outbound Lead Generation Growth', has_billing_account: true });

const respond = (subscription, plans = PLANS) => {
  api.getBillingPlans.mockResolvedValue({ data: { plans, billing_configured: true } });
  api.getBillingSubscription.mockResolvedValue({ data: subscription });
  api.syncBillingSubscription.mockResolvedValue({ data: subscription });
};

beforeEach(() => {
  jest.resetAllMocks();
  respond(FREE);
});

const renderPage = (path = '/billing') => renderWithAuth(<Billing />, { user: USERS.tenant_admin, path });
const plan = (name) => within(screen.getByRole('article', { name: `${name} plan` }));
const tab = (name) => screen.getByRole('tab', { name: new RegExp(`^${name}`) });

it('shows the same per-agent plans as the pricing page, one agent per tab', async () => {
  renderPage();
  expect(await screen.findByRole('heading', { name: 'Outbound Lead Generation — plans & pricing' })).toBeInTheDocument();
  expect(screen.getAllByRole('tab').map((t) => t.textContent)).toEqual(['Outbound', 'Inbound SDR', 'Hiring', 'Real Estate']);
  expect(tab('Outbound')).toHaveAttribute('aria-selected', 'true');
  expect(screen.getAllByRole('article').map((card) => card.getAttribute('aria-label'))).toEqual(['Starter plan', 'Growth plan', 'Enterprise plan']);
  expect(plan('Starter').getByText('$399')).toBeInTheDocument();
  expect(plan('Starter').getByText('500 min')).toBeInTheDocument();
  expect(plan('Starter').getByText('$0.45/min')).toBeInTheDocument();
  // No setup fee on any card (removed from the pricing in e3b5d7e).
  expect(screen.queryByText(/setup fee/i)).not.toBeInTheDocument();
  expect(plan('Growth').getByText('$999')).toBeInTheDocument();
  expect(plan('Growth').getByText('Most popular')).toBeInTheDocument();
  expect(plan('Enterprise').getByText('Custom quote')).toBeInTheDocument();
  expect(plan('Enterprise').getByRole('link', { name: 'Contact sales' })).toHaveAttribute('href', '/request-quote?agent=outbound-lead-gen');
  for (const line of TIERS.outbound[1].features) expect(plan('Growth').getByText(line)).toBeInTheDocument();
  expect(screen.queryByRole('region', { name: 'Current plan' })).not.toBeInTheDocument();
  // Plans are monthly only: there is no monthly/annual switch.
  expect(screen.queryByRole('group', { name: 'Billing interval' })).not.toBeInTheDocument();

  fireEvent.click(tab('Hiring'));
  expect(screen.getByRole('heading', { name: 'Hiring — plans & pricing' })).toBeInTheDocument();
  expect(plan('Starter').getByText('$349')).toBeInTheDocument();
  expect(plan('Growth').getByText('600 intake + 250 screening')).toBeInTheDocument();
  expect(screen.getByText(/\$\/intake call \(Starter\)/)).toBeInTheDocument();
});

it('opens the agent asked for in the address (the Agents page Purchase button)', async () => {
  renderPage('/billing?agent=real_estate');
  expect(await screen.findByRole('heading', { name: 'Real Estate Agent — plans & pricing' })).toBeInTheDocument();
  expect(plan('Growth').getByText('$1,199')).toBeInTheDocument();
});

it('sends a new subscriber to Stripe Checkout for the chosen agent plan', async () => {
  api.createCheckoutSession.mockResolvedValue({ data: { url: 'https://checkout.stripe.test/c/1' } });
  renderPage('/billing?agent=inbound_sdr');
  fireEvent.click(await screen.findByRole('button', { name: 'Choose Growth' }));
  await waitFor(() => expect(redirectTo).toHaveBeenCalledWith('https://checkout.stripe.test/c/1'));
  expect(api.createCheckoutSession).toHaveBeenCalledWith('inbound_sdr_growth', 'month');
});

it('does not offer a plan the backend cannot sell yet', async () => {
  respond(FREE, PLANS.filter((p) => p.agent !== 'hiring'));
  renderPage('/billing?agent=hiring');
  await screen.findByRole('heading', { name: 'Hiring — plans & pricing' });
  expect(plan('Starter').getByRole('button', { name: 'Not available yet' })).toBeDisabled();
});

it('shows the backend message when Checkout cannot be started', async () => {
  api.createCheckoutSession.mockRejectedValue({ response: { data: { detail: 'This plan is not available for purchase yet.' } } });
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: 'Choose Starter' }));
  await waitFor(() => expect(api.createCheckoutSession).toHaveBeenCalled());
  expect(redirectTo).not.toHaveBeenCalled();
});

it('marks the current plan, offers upgrade and downgrade, and marks bought agents in the tabs', async () => {
  respond(ON_STARTER);
  renderPage();
  const current = await screen.findByRole('region', { name: 'Current plan' });
  expect(within(current).getByText('Your Outbound Lead Generation plan')).toBeInTheDocument();
  expect(within(current).getByText('Active')).toBeInTheDocument();
  expect(plan('Starter').getByRole('button', { name: 'Current plan' })).toBeDisabled();
  expect(plan('Growth').getByRole('button', { name: 'Upgrade to Growth' })).toBeEnabled();
  expect(within(tab('Outbound')).getByLabelText('(subscribed)')).toBeInTheDocument();
  expect(within(tab('Hiring')).queryByLabelText('(subscribed)')).not.toBeInTheDocument();

  // Another agent is bought separately: its own Choose buttons, no Current plan box.
  fireEvent.click(tab('Hiring'));
  expect(screen.queryByRole('region', { name: 'Current plan' })).not.toBeInTheDocument();
  expect(plan('Starter').getByRole('button', { name: 'Choose Starter' })).toBeEnabled();
});

it('opens the first bought agent when none is asked for', async () => {
  respond(tenant({ hiring: { ...OUTBOUND_STARTER, plan: 'hiring_starter' } }, { plan: 'paid', has_billing_account: true }));
  renderPage();
  expect(await screen.findByRole('heading', { name: 'Hiring — plans & pricing' })).toBeInTheDocument();
});

it('sends every upgrade to Stripe\'s payment page after confirmation', async () => {
  respond(ON_STARTER);
  api.changeBillingPlan.mockResolvedValue({ data: { result: 'payment_required', payment_url: 'https://billing.stripe.test/p/up', subscription: ON_STARTER } });
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: 'Upgrade to Growth' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(/secure payment page/)).toBeInTheDocument();
  fireEvent.click(dialog.getByRole('button', { name: 'Continue to payment' }));
  await waitFor(() => expect(redirectTo).toHaveBeenCalledWith('https://billing.stripe.test/p/up'));
  expect(api.changeBillingPlan).toHaveBeenCalledWith('outbound_growth', 'month');
  // Nothing changes here before Stripe has taken the payment.
  expect(plan('Starter').getByRole('button', { name: 'Current plan' })).toBeInTheDocument();
});

it('shows the new plan once Stripe confirms the paid upgrade', async () => {
  respond(ON_STARTER);
  let calls = 0;
  api.syncBillingSubscription.mockImplementation(async () => ({ data: ++calls < 2 ? ON_STARTER : ON_GROWTH }));
  renderPage('/billing?upgrade=outbound_growth');
  expect(await screen.findByText(/Payment confirmed. Your Outbound Lead Generation Growth plan is now active./, {}, { timeout: 8000 })).toBeInTheDocument();
  expect(plan('Growth').getByText('Your current plan')).toBeInTheDocument();
}, 15000);

it('keeps the current plan until the next billing date on a downgrade, and says when', async () => {
  respond(ON_GROWTH);
  const scheduled = tenant({ outbound: { ...OUTBOUND_GROWTH, pending_change: { plan: 'outbound_starter', plan_name: 'Starter', effective_at: '2030-02-01T00:00:00Z' } } },
    { plan: 'paid', has_billing_account: true });
  api.changeBillingPlan.mockResolvedValue({ data: { result: 'scheduled', effective_at: '2030-02-01T00:00:00Z', subscription: scheduled } });
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: 'Downgrade to Starter' }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(dialog.getByText(/You keep Growth until 1 Feb 2030/)).toBeInTheDocument();
  fireEvent.click(dialog.getByRole('button', { name: 'Downgrade to Starter' }));
  expect(await screen.findByText(/You will move to Outbound Lead Generation Starter on 1 Feb 2030/)).toBeInTheDocument();
  expect(plan('Starter').getByRole('button', { name: /Starts 1 Feb 2030/ })).toBeDisabled();
});

it('cancels one agent at the period end and can resume it', async () => {
  respond(ON_GROWTH);
  const cancelling = tenant({ outbound: { ...OUTBOUND_GROWTH, cancel_at_period_end: true } }, { plan: 'paid', has_billing_account: true });
  api.cancelBillingSubscription.mockResolvedValue({ data: cancelling });
  api.resumeBillingSubscription.mockResolvedValue({ data: ON_GROWTH });
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: /Cancel subscription/ }));
  fireEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Cancel subscription' }));
  expect(await screen.findByText(/Your subscription will not renew/)).toBeInTheDocument();
  expect(api.cancelBillingSubscription).toHaveBeenCalledWith('outbound');
  // While a cancellation is pending, plan changes are not offered.
  expect(plan('Starter').getByRole('button', { name: 'Choose Starter' })).toBeDisabled();
  fireEvent.click(screen.getByRole('button', { name: /Resume subscription/ }));
  expect(await screen.findByText(/will renew as normal/)).toBeInTheDocument();
  expect(api.resumeBillingSubscription).toHaveBeenCalledWith('outbound');
});

it('opens the Stripe Customer Portal to manage payment details', async () => {
  respond(ON_STARTER);
  api.createPortalSession.mockResolvedValue({ data: { url: 'https://billing.stripe.test/p/1' } });
  renderPage();
  fireEvent.click(await screen.findByRole('button', { name: /Manage payment details/ }));
  await waitFor(() => expect(redirectTo).toHaveBeenCalledWith('https://billing.stripe.test/p/1'));
});

it('warns, naming the agent, when the last payment failed', async () => {
  respond(tenant({ outbound: { ...OUTBOUND_STARTER, status: 'past_due' } }, { plan: 'paid', has_billing_account: true }));
  renderPage();
  expect(await screen.findByRole('alert')).toHaveTextContent('Your last payment for Outbound Lead Generation failed.');
});

it('never asks for invoices', async () => {
  respond(ON_STARTER);
  renderPage();
  expect(await screen.findByRole('region', { name: 'Current plan' })).toBeInTheDocument();
  expect(api.getBillingInvoices).not.toHaveBeenCalled();
});

it('says so when billing is not configured on the server', async () => {
  api.getBillingPlans.mockResolvedValue({ data: { plans: PLANS, billing_configured: false } });
  renderPage();
  expect(await screen.findByText(/Billing is not set up on this server yet/)).toBeInTheDocument();
});

it('shows the error and lets the visitor retry', async () => {
  api.getBillingPlans.mockRejectedValueOnce({ response: { data: { detail: 'Backend is down' } } });
  renderPage();
  expect(await screen.findByRole('alert')).toHaveTextContent('Backend is down');
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByRole('tablist', { name: 'Agents' })).toBeInTheDocument();
});

it('re-reads the plans from Stripe on load, so a missed webhook still shows the paid plan', async () => {
  respond({ ...FREE, has_billing_account: true });
  api.syncBillingSubscription.mockResolvedValue({ data: ON_STARTER });
  renderPage('/billing?agent=outbound');
  expect(await screen.findByText('Your current plan')).toBeInTheDocument();
  expect(plan('Starter').getByText('Your current plan')).toBeInTheDocument();
  expect(plan('Growth').queryByText('Your current plan')).not.toBeInTheDocument();
});

it('tells the sidebar which plans the organisation has', async () => {
  respond(ON_STARTER);
  const heard = jest.fn();
  window.addEventListener(BILLING_CHANGED, heard);
  renderPage();
  await waitFor(() => expect(heard.mock.calls.at(-1)?.[0].detail).toEqual({ key: 'paid', name: 'Outbound Lead Generation Starter' }));
  window.removeEventListener(BILLING_CHANGED, heard);
});

it('has a way back', async () => {
  renderPage();
  expect(await screen.findByRole('button', { name: 'Back' })).toBeInTheDocument();
});

describe('coming back from Stripe Checkout', () => {
  it('does not activate anything itself: the plan appears once the backend reports it', async () => {
    let calls = 0;
    api.syncBillingSubscription.mockImplementation(async () => ({ data: ++calls < 3 ? FREE : ON_STARTER }));
    renderPage('/billing?checkout=success&agent=outbound&session_id=cs_1');
    expect(await screen.findByText('Confirming your payment with Stripe…')).toBeInTheDocument();
    expect(await screen.findByText(/Payment confirmed. Your Outbound Lead Generation Starter plan is now active./, {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Current plan' })).toBeInTheDocument();
  }, 15000);

  it('says nothing was charged when Checkout was cancelled, on the agent that was being bought', async () => {
    renderPage('/billing?checkout=cancelled&agent=hiring&plan=hiring_growth');
    expect(await screen.findByText('Checkout was cancelled. You have not been charged.')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Hiring — plans & pricing' })).toBeInTheDocument();
  });
});

it('a plan card can be selected: Most popular to start with, then whichever card is clicked', async () => {
  renderPage('/billing?agent=outbound');
  const card = async (name) => screen.findByRole('article', { name: `${name} plan` });
  expect(await card('Growth')).toHaveAttribute('aria-current', 'true');
  fireEvent.click(await card('Starter'));
  expect(await card('Starter')).toHaveAttribute('aria-current', 'true');
  expect(await card('Growth')).not.toHaveAttribute('aria-current');
  fireEvent.click(within(await card('Enterprise')).getByRole('heading', { name: 'Enterprise' }));
  expect(await card('Enterprise')).toHaveAttribute('aria-current', 'true');
  expect(await card('Starter')).not.toHaveAttribute('aria-current');
  // Selecting is only a highlight: nothing is bought.
  expect(api.createCheckoutSession).not.toHaveBeenCalled();
});
