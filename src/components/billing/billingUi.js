import { DEFAULT_TIME_ZONE } from '@/lib/ops';

/** Window event the Billing page sends when the organisation's plan is known or changes; the sidebar listens. */
export const BILLING_CHANGED = 'smartsdr:billing-changed';

/** Sends the browser to a Stripe-hosted page (Checkout, Customer Portal, an invoice). A function so tests can replace it. */
export const redirectTo = (url) => window.location.assign(url);

// A subscription status from the backend -> what the visitor reads, and the tone that colours it.
export const STATUS = {
  none: { label: 'Free', tone: 'neutral' },
  active: { label: 'Active', tone: 'good' },
  trialing: { label: 'Trial', tone: 'info' },
  past_due: { label: 'Payment failed', tone: 'bad' },
  unpaid: { label: 'Unpaid', tone: 'bad' },
  incomplete: { label: 'Awaiting payment', tone: 'warn' },
  incomplete_expired: { label: 'Expired', tone: 'neutral' },
  paused: { label: 'Paused', tone: 'warn' },
  canceled: { label: 'Cancelled', tone: 'neutral' },
};

export const INVOICE_STATUS = {
  paid: { label: 'Paid', tone: 'good' },
  open: { label: 'Open', tone: 'warn' },
  uncollectible: { label: 'Uncollectible', tone: 'bad' },
  void: { label: 'Void', tone: 'neutral' },
};

export function formatDate(iso, timeZone = DEFAULT_TIME_ZONE) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('en-GB', { timeZone, day: 'numeric', month: 'short', year: 'numeric' }).format(date);
}

/** An amount in a currency's smallest unit (Stripe's), e.g. 24900 usd -> "$249.00". */
export function formatMoney(minorUnits, currency = 'usd') {
  if (minorUnits == null) return '—';
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: String(currency).toUpperCase() }).format(minorUnits / 100);
  } catch {
    return `${(minorUnits / 100).toFixed(2)} ${String(currency).toUpperCase()}`;
  }
}

/** A plan's whole-dollar price, e.g. 999 -> "$999". */
export function formatPrice(amount) {
  return `$${amount.toLocaleString('en-US')}`;
}
