/**
 * NVIP agent catalog — the single source of truth for which agent types exist.
 *
 * Every agent on the platform is a configurable template (architecture doc §2),
 * so adding or changing an agent here updates the marketplace, pricing page,
 * workspace badges and activation checklist in one place.
 *
 * When an agent's own backend is ready, its type-specific screens are plugged
 * in via src/agents/<type>/ — see src/agents/index.js.
 *
 * `backend` links a card to the NVIP-Backend agent catalog (`agents.key`) and
 * agent type it runs on. Mind the names: this catalog's `sdr` card is the
 * *Inbound* SDR, while the backend's `sdr` key is *Outbound* SDR
 * (agent type `sdr_outbound`). `agentType: null` means no backend agent exists
 * yet, so the workspace shows the card as "Coming soon".
 *
 * `startingPrice` is the Starter-tier monthly platform fee; full tiers are in TIERS below.
 *
 * `billingKey` is the agent's key in NVIP-Backend billing (features/billing/plans.py): its plans there are
 * `<billingKey>_starter` and `<billingKey>_growth`, at the same prices as TIERS. Change both together.
 * `pricing` is the agent's tab label, heading and description on the plans & pricing views (Billing).
 */
import { Megaphone, MessageSquare, UserSearch, House, LayoutGrid, TrendingUp, Building2 } from 'lucide-react';

export const AGENT_TYPES = {
  RECEPTIONIST: 'receptionist',
  OUTBOUND: 'outbound',
  SDR: 'sdr',
  HIRING: 'hiring',
  REAL_ESTATE: 'real_estate',
};

export const CATEGORIES = [
  { id: 'all', label: 'All agents', icon: LayoutGrid },
  { id: 'sales', label: 'Sales', icon: TrendingUp },
  { id: 'recruitment', label: 'Recruitment', icon: UserSearch },
  { id: 'real_estate', label: 'Real Estate', icon: Building2 },
];

export const AGENTS = [
  {
    type: AGENT_TYPES.OUTBOUND,
    slug: 'outbound-lead-gen',
    backend: { catalogKey: 'sdr', agentType: 'sdr_outbound' },
    billingKey: 'outbound',
    pricing: { tab: 'Outbound', title: 'Outbound Lead Generation', description: 'Dials lead lists at scale, qualifies prospects in natural conversation, books meetings and logs every outcome to CRM.' },
    name: 'Outbound Lead Gen',
    shortName: 'Outbound',
    category: 'sales',
    icon: Megaphone,
    popular: true,
    summary: 'Calls approved, consented lists — qualifies interest and books follow-ups automatically.',
    startingPrice: 399,
    primaryUsers: 'Sales teams, MSPs',
    captures: ['Interest level', 'Objections', 'Best callback time', 'Do-not-contact requests'],
    tools: ['Campaign calling with set hours, retries and do-not-call', 'Meeting booking (Nylas)', 'CRM sync (Zoho)'],
    systemOfRecord: 'CRM',
    booking: 'Callback / sales meeting',
    guardrails: ['DNC enforced', 'Consent checked before every dial', 'Calling-hour window', 'Attempt caps'],
  },
  {
    type: AGENT_TYPES.SDR,
    slug: 'inbound-voice-sdr',
    backend: { catalogKey: 'sdr_inbound', agentType: 'sdr_inbound' },
    billingKey: 'inbound_sdr',
    pricing: { tab: 'Inbound SDR', title: 'Inbound Voice SDR', description: 'Answers inbound sales enquiries instantly, qualifies against your ICP in real time, books a meeting and warm-transfers high-intent callers with full context.' },
    name: 'Inbound Voice SDR',
    shortName: 'SDR',
    category: 'sales',
    icon: MessageSquare,
    summary: 'Qualifies inbound interest, syncs to your CRM, and books demos off a live calendar.',
    startingPrice: 499,
    primaryUsers: 'Businesses receiving sales calls',
    captures: ['Product interest', 'Company size', 'Budget signal', 'Timeline'],
    tools: ['CRM create / update', 'Demo booking (Nylas)', 'Email confirmation (Nylas)'],
    systemOfRecord: 'CRM',
    booking: 'Demo',
    guardrails: ['Live calendar slots only', 'No duplicate CRM records', 'High intent → human rep'],
  },
  {
    type: AGENT_TYPES.HIRING,
    slug: 'hiring-recruitment',
    backend: { catalogKey: 'hiring', agentType: 'hiring' },
    billingKey: 'hiring',
    pricing: { tab: 'Hiring', title: 'Hiring', description: 'Calls candidates for a voice intake and an audio screening round, scores resumes and call answers with AI, and keeps the transcript, recording and scores for every candidate. A person makes every hiring decision.' },
    name: 'Hiring',
    shortName: 'Hiring',
    category: 'recruitment',
    icon: UserSearch,
    summary: 'Calls candidates with your intake and screening questions, scores resumes and answers, and leaves the decision to you.',
    startingPrice: 349,
    primaryUsers: 'Recruiters, staffing teams, MSPs',
    captures: ['Answers to your intake questions (1–8 per job)', 'Audio screening answers', 'Resume details', 'Interview result'],
    tools: ['Intake and audio screening calls', 'Resume upload and AI scoring', 'AI-written screening questions'],
    booking: 'Interview',
    guardrails: ['No auto hire/reject', 'Recording consent gated', 'No protected-characteristic questions'],
  },
  {
    type: AGENT_TYPES.REAL_ESTATE,
    slug: 'real-estate',
    backend: { catalogKey: 'real_estate', agentType: 'real_estate' },
    billingKey: 'real_estate',
    pricing: { tab: 'Real Estate', title: 'Real Estate Agent', description: 'Calls property leads one by one or in bulk from an Excel/CSV file, talks from your knowledge base, qualifies intent and budget, scores each lead and books site visits on your calendar.' },
    name: 'Real Estate Agent',
    shortName: 'Real Estate',
    category: 'real_estate',
    icon: House,
    summary: 'Calls property leads, talks from your knowledge base, scores each lead and books site visits.',
    startingPrice: 449,
    primaryUsers: 'Brokerages, property managers',
    captures: ['Site visit request & time', 'Purpose (buy / rent)', 'Property type', 'Budget', 'Callback time'],
    tools: ['Calls from your knowledge base', 'Site-visit booking (Nylas)', 'Bulk calls (Excel / CSV)'],
    booking: 'Site visit',
    guardrails: ['DNC enforced', 'Calling-hour window', 'Talks only from your knowledge base'],
  },
];

/**
 * Package tiers per agent (doc §13.2). `price` is the monthly platform fee in USD
 * (null = quoted); `included` / `overage` are display strings.
 */
const ENTERPRISE = { id: 'enterprise', name: 'Enterprise', price: null, included: 'Custom', overage: 'Negotiated' };

export const TIERS = {
  [AGENT_TYPES.OUTBOUND]: [
    { id: 'starter', name: 'Starter', price: 399, included: '500 min', overage: '$0.45/min',
      features: ['1 active outbound campaign, 1 voice persona', 'Standard qualification script and call flow', '1 CRM integration (standard connector)', 'Call logging, transcript & outcome written back to CRM'] },
    { id: 'growth', name: 'Growth', price: 999, popular: true, included: '2,000 min', overage: '$0.38/min',
      features: ['Multiple concurrent campaigns and lead lists', 'Up to 3 CRM/calendar integrations', 'Call recording and full transcripts', 'Priority support and dedicated onboarding'] },
    { ...ENTERPRISE,
      features: ['Unlimited campaigns across regions/brands, dedicated infra & SLA', 'Custom CRM/dialer integrations beyond standard connectors', 'Custom voice persona, branding, multi-language scripts', 'Advanced analytics, DNC/TCPA compliance, dedicated CSM'] },
  ],
  [AGENT_TYPES.SDR]: [
    { id: 'starter', name: 'Starter', price: 499, included: '600 min', overage: '$0.42/min',
      features: ['1 inbound number/line', 'Standard FAQ + lead-qualification script', 'Live calendar booking for qualified callers', 'Basic CRM logging of call outcome'] },
    { id: 'growth', name: 'Growth', price: 1299, popular: true, included: '2,500 min', overage: '$0.35/min',
      features: ['Multiple inbound numbers/lines', 'Warm transfer to live agents with call context', 'Multilingual support', 'Advanced CRM write-back and call-analytics dashboard'] },
    { ...ENTERPRISE,
      features: ['Custom latency/uptime SLA, dedicated telephony infra', 'Deep CRM / contact-centre (CCaaS) integration', 'Custom escalation routing and knowledge-base ingestion', 'Full white-labelled voice persona'] },
  ],
  [AGENT_TYPES.HIRING]: [
    { id: 'starter', name: 'Starter', price: 349, included: '150 intake calls', overage: '$2.75/intake call',
      features: ['1 active job requisition workflow', 'Standard intake-call script (150 calls included)', 'Scored transcript and recording per candidate'] },
    { id: 'growth', name: 'Growth', price: 899, popular: true, included: '600 intake + 250 screening', overage: '$2.75 intake / $3.25 screening',
      features: ['Multiple concurrent job requisitions', 'Audio-screening round with AI scoring', 'Resume upload and AI scoring'] },
    { ...ENTERPRISE,
      features: ['Unlimited requisitions across departments/locations', 'Custom scoring rubric per role'] },
  ],
  [AGENT_TYPES.REAL_ESTATE]: [
    { id: 'starter', name: 'Starter', price: 449, included: '400 min', overage: '$0.45/min',
      features: ['1 property region/office', 'Standard enquiry + qualification script', 'Knowledge base per tenant', 'Site-visit booking on your calendar'] },
    { id: 'growth', name: 'Growth', price: 1199, popular: true, included: '1,800 min', overage: '$0.40/min',
      features: ['Multiple listings/regions', 'Bulk calling from an Excel/CSV file', 'Lead scoring (hot / warm / cold)'] },
    { ...ENTERPRISE,
      features: ['Brokerage-wide deployment across multiple offices', 'Dedicated infra & SLA', 'White-labelled, branded voice persona per office'] },
  ],
};

const PER_MINUTE_NOTE = 'Usage is metered in credits = $/min, deducted from the Included pool first. Add-ons (extra connectors, concurrency, compliance packages) and MSP roll-up discounts are available on every tier.';

/** How usage is metered, shown under each agent's tiers. */
export const PRICING_NOTES = {
  [AGENT_TYPES.OUTBOUND]: PER_MINUTE_NOTE,
  [AGENT_TYPES.SDR]: PER_MINUTE_NOTE,
  [AGENT_TYPES.HIRING]: 'Usage is metered in credits = $/intake call (Starter) or $/intake + $/screening call (Growth), deducted from the Included pool first. Add-ons and MSP roll-up discounts are available on every tier.',
  [AGENT_TYPES.REAL_ESTATE]: PER_MINUTE_NOTE,
};

/** "$1,199" from 1199. */
export const formatUsd = (amount) => `$${amount.toLocaleString('en-US')}`;

export const getAgentByType = (type) => AGENTS.find((a) => a.type === type);
export const getAgentBySlug = (slug) => AGENTS.find((a) => a.slug === slug);
export const getAgentByBillingKey = (key) => AGENTS.find((a) => a.billingKey === key);

/**
 * The catalog card for a backend catalog key or agent type:
 * `sdr` / `sdr_outbound` → Outbound Lead Gen, `sdr_inbound` → Inbound Voice SDR, `hiring` → Hiring.
 */
export function getAgentByBackendKey(key) {
  if (!key) return undefined;
  return AGENTS.find((a) => a.backend.catalogKey === key || (a.backend.agentType !== null && a.backend.agentType === key));
}

/** Whether the agent has a backend agent type, i.e. a tenant can actually use it in the workspace today. */
export const runsOnBackend = (agent) => Boolean(agent?.backend?.agentType);

/** Whether the public catalog offers the agent today: it runs on the backend and is not held back as Coming soon. */
export const isAvailable = (agent) => runsOnBackend(agent) && !agent?.comingSoon;
