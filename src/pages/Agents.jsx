import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  AlertTriangle, ArrowRight, Bot, Check, CheckCircle2, Clock, Lock, Megaphone, Mic, PhoneIncoming, ShoppingCart, Sparkles,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { errorText } from '@/components/admin/userBits';
import {
  getAgentCatalog, getAgentInstanceVersion, getAgentLanguages, listAgentInstances, listAvailableAgentTypes, listAvailableAgents,
  getDemoAgents, getVoiceCampaigns, listOwnPhoneNumbers,
} from '@/lib/api';
import { BookDemoButton, demoForCard, useCardDemoBooking } from '@/components/demos/CardDemoBooking';
import { accountReadiness } from '@/lib/campaignRefusals';
import { useAuth } from '@/lib/AuthContext';
import { agentRoute, agentTypeLabel, canonicalAgentType, isConfigurableAgentType } from '@/lib/agents';
import {
  INSTANCE_STATES, INSTANCE_STATE_LABELS, activeSummary, instanceState, languageNames,
} from '@/lib/agentInstances';
import { ROLES, agentInstancesAvailable, canManageBilling, featureOn, isSharedMode } from '@/lib/rbac';
import { formatDateTime, displayTimeZone } from '@/lib/ops';
import { workspacePath } from '@/lib/agentWorkspace';
import { cn } from '@/lib/utils';
import { Pill } from '@/components/setup/SetupUi';
import { AGENTS as NVIP_AGENTS, getAgentByBackendKey, runsOnBackend } from '@/config/agents';

const TYPE_DESCRIPTIONS = {
  sdr_outbound: 'Calls your prospects from campaigns, qualifies interest, books meetings and sends brochures.',
  sdr_inbound: 'Answers calls to your number, qualifies callers and books demos. Reuses your business details and catalog.',
};

/** The NVIP catalog icon of a backend agent (config/agents.js: `sdr` -> Outbound Lead Gen, ...); else a robot. */
function AgentIcon({ agentKey, icon, muted = false }) {
  const Icon = icon || getAgentByBackendKey(agentKey)?.icon || Bot;
  return (
    <span aria-hidden="true" className={cn('nvw-agent-icon h-14 w-14 shrink-0', muted && 'opacity-80')}>
      <Icon className="h-6 w-6" />
    </span>
  );
}

/** Up to three of the agent's tools, with orange check circles (as on the public agent cards). */
function ToolList({ tools }) {
  if (!tools?.length) return null;
  return (
    <ul className="space-y-2 text-sm">
      {tools.slice(0, 3).map((tool) => (
        <li key={tool} className="flex items-center gap-2.5 text-foreground/85">
          <span aria-hidden="true" className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[var(--nvw-orange-text)]">
            <Check className="h-3 w-3" strokeWidth={3} />
          </span>
          {tool}
        </li>
      ))}
    </ul>
  );
}

/**
 * The action of an agent the organisation hasn't bought: Purchase (billing) for those who manage billing. Pricing is per
 * agent, so it opens that agent's plans on the Billing page.
 */
function PurchaseAction({ agent, user }) {
  if (!canManageBilling(user)) {
    return <span className="text-xs text-muted-foreground">Ask your Tenant Admin to purchase</span>;
  }
  const billingKey = getAgentByBackendKey(agent.key)?.billingKey;
  return (
    <Button asChild className="group/btn px-5">
      <Link to={billingKey ? `/billing?agent=${billingKey}` : '/billing'} data-testid={`agent-purchase-${agent.key}`}>
        <ShoppingCart aria-hidden="true" />Purchase<span className="sr-only"> {agent.name}</span>
      </Link>
    </Button>
  );
}

/**
 * A click anywhere on an agent's card opens it (`to`), as its Open button does; the card's own links and buttons
 * (Edit configuration, Set up, Details) still do their own thing. Keyboard users have the Open link itself.
 */
function useOpenOnClick(to) {
  const navigate = useNavigate();
  if (!to) return {};
  return {
    onClick: (e) => {
      if (e.defaultPrevented || e.target.closest('a, button, input, select, textarea, [role="button"]')) return;
      if (window.getSelection?.()?.toString()) return; // selecting text is not a click to open
      navigate(to);
    },
    className: 'cursor-pointer',
  };
}

/** Today's card: the agent and a link to its screen, or (`locked`: not in the plan) a Purchase button. */
function LegacyCard({ agent, locked = false, user, demo, onBookDemo }) {
  const route = locked ? null : agentRoute(agent);
  const nvip = getAgentByBackendKey(agent.key);
  const open = useOpenOnClick(route);
  return (
    <article onClick={open.onClick} className={cn('nvw-agent-card flex flex-col gap-5 p-6', open.className)} data-featured={route ? 'true' : undefined}
      data-locked={locked ? 'true' : undefined} data-testid={`agent-card-${agent.key}`}>
      <div className="relative flex items-start gap-4">
        <AgentIcon agentKey={agent.key} />
        <div className="min-w-0 flex-1 pt-1">
          <div className="flex items-start justify-between gap-2">
            <h2 className="text-[1.2rem] font-bold tracking-[-0.02em]">{agent.name}</h2>
            {agent.industry && (
              <span className="shrink-0 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-semibold capitalize text-[var(--nvw-orange-ink)]">
                {String(agent.industry).replace(/_/g, ' ')}
              </span>
            )}
          </div>
          {route && (
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.18)]" />
              Available in your workspace
            </p>
          )}
          {locked && (
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Lock className="h-3 w-3" aria-hidden="true" />
              Not in your plan
            </p>
          )}
        </div>
      </div>
      <p className="relative text-sm leading-relaxed text-muted-foreground">
        {agent.description || nvip?.summary || 'No description.'}
      </p>
      <ToolList tools={nvip?.tools} />
      <div className="relative mt-auto flex items-center justify-between gap-3 border-t border-border pt-4">
        <div className="flex flex-wrap items-center gap-2">
          {locked ? (
            <PurchaseAction agent={agent} user={user} />
          ) : route ? (
            <Button asChild className="group/btn px-5"><Link to={route}>Open<ArrowRight className="transition-transform duration-200 group-hover/btn:translate-x-0.5" aria-hidden="true" /></Link></Button>
          ) : (
            <span className="text-xs text-muted-foreground">Coming soon to your workspace</span>
          )}
          <BookDemoButton demo={demo} cardKey={agent.key} agentName={agent.name} onOpen={onBookDemo} />
        </div>
        {nvip?.slug && (
          <Link to={`/marketplace/${nvip.slug}`} className="nvw-link text-sm">
            Details<span className="sr-only"> about {agent.name}</span>
          </Link>
        )}
      </div>
    </article>
  );
}

const SETUP_HINTS = {
  sdr_outbound: 'About 10 min to set up · 8 steps',
  sdr_inbound: 'About 5 min to set up after Outbound',
};
const STATE_TONES = { not_set_up: 'warn', draft: 'warn', active: 'good', not_in_plan: 'neutral' };

/** One agent type with its configuration state (agent instances). */
function AgentTypeCard({ agentType, name, description, instance, payload, languages, user, primary, phoneNumbers = [], campaigns = [], demo, onBookDemo }) {
  const state = instanceState(instance);
  const summary = state === INSTANCE_STATES.ACTIVE ? activeSummary(instance, payload) : null;
  const canConfigure = agentInstancesAvailable(user);
  const badge = (
    <Pill tone={canConfigure ? STATE_TONES[state] : 'neutral'} data-testid={`agent-state-${agentType}`}>
      {canConfigure ? INSTANCE_STATE_LABELS[state] : 'Managed by your admin'}
    </Pill>
  );
  const open = useOpenOnClick(workspacePath(agentType, 'overview'));
  const cardClass = cn('nvw-agent-card flex flex-col gap-4 p-6', open.className);
  const featured = primary && state === INSTANCE_STATES.NOT_SET_UP ? 'true' : undefined;

  if (summary) {
    const voice = payload?.voice?.voice_id;
    const gender = payload?.persona?.gender;
    const voiceLabel = gender || voice ? `${voice || 'Default'}${gender ? ` (${gender})` : ''}` : null;
    return (
      <article onClick={open.onClick} className={cardClass} data-featured="true" data-testid={`agent-card-${agentType}`}>
        <div className="relative flex items-start gap-4">
          <AgentIcon agentKey={agentType} />
          <div className="min-w-0 flex-1 pt-1">
            <h2 className="text-[1.2rem] font-bold tracking-[-0.02em]">{name}</h2>
            <p className="truncate text-sm text-muted-foreground">
              {[summary.persona, languageNames(summary.languages, languages), `v${summary.version}`].filter(Boolean).join(' · ')}
            </p>
          </div>
          {badge}
        </div>
        <ul className="relative space-y-2.5 text-sm" data-testid={`agent-status-${agentType}`}>
          {agentType === 'sdr_inbound'
            ? <InboundNumberRow phoneNumbers={phoneNumbers} />
            : <CampaignsRow campaigns={campaigns} />}
          <StatusRow icon={Mic} label="Voice" value={voiceLabel || 'Default'} capitalize />
          <StatusRow icon={Clock} label="Last edited"
            value={summary.editedAt ? formatDateTime(summary.editedAt, displayTimeZone(user)) : '—'} />
        </ul>
        {/* Open: the agent's workspace (Overview), styled as the other agents' Open; Edit configuration: its
            Configuration tab. New campaign lives in Outbound SDR's Campaigns tab. */}
        <div className="relative mt-auto flex flex-wrap gap-2 border-t border-border pt-4">
          <Button asChild className="group/btn px-5">
            <Link to={workspacePath(agentType, 'overview')} data-testid={`agent-open-${agentType}`}>
              Open<ArrowRight className="transition-transform duration-200 group-hover/btn:translate-x-0.5" aria-hidden="true" />
            </Link>
          </Button>
          {canConfigure && <Button asChild variant="outline"><Link to={workspacePath(agentType, 'configuration')}>Edit configuration</Link></Button>}
          <BookDemoButton demo={demo} cardKey={agentType} agentName={name} onOpen={onBookDemo} />
        </div>
      </article>
    );
  }

  // Not set up / draft: laid out as the other cards (icon + name + one line, description, three check rows,
  // the action under a divider), so the grid reads as one set.
  const nvip = getAgentByBackendKey(agentType);
  return (
    <article onClick={open.onClick} className={cardClass} data-featured={featured} data-testid={`agent-card-${agentType}`}>
      <div className="relative flex items-start gap-4">
        <AgentIcon agentKey={agentType} />
        <div className="min-w-0 flex-1 pt-1">
          <h2 className="text-[1.2rem] font-bold tracking-[-0.02em]">{name}</h2>
          {SETUP_HINTS[agentType] && (
            <p className="mt-1 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
              <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span className="truncate">{SETUP_HINTS[agentType]}</span>
            </p>
          )}
        </div>
        {badge}
      </div>
      <p className="relative text-sm leading-relaxed text-muted-foreground">{description}</p>
      {agentType === 'sdr_inbound' && !phoneNumbers.some((number) => number.inbound_mode === 'shared') ? (
        <ul className="relative text-sm"><InboundNumberRow phoneNumbers={phoneNumbers} /></ul>
      ) : null}
      <ToolList tools={nvip?.tools} />
      <div className="relative mt-auto flex items-center justify-between gap-3 border-t border-border pt-4">
        <div className="flex flex-wrap items-center gap-2">
          {canConfigure ? (
            <Button asChild variant={primary ? 'default' : 'outline'} className="group/btn px-5">
              <Link to={workspacePath(agentType, 'configuration')}>
                {state === INSTANCE_STATES.DRAFT ? 'Continue setup' : 'Set up agent'}
                <ArrowRight className="transition-transform duration-200 group-hover/btn:translate-x-0.5" aria-hidden="true" />
              </Link>
            </Button>
          ) : <span className="text-xs text-muted-foreground">Your Tenant Admin manages agent setup.</span>}
          <BookDemoButton demo={demo} cardKey={agentType} agentName={name} onOpen={onBookDemo} />
        </div>
        {nvip?.slug && (
          <Link to={`/marketplace/${nvip.slug}`} className="nvw-link text-sm">
            Details<span className="sr-only"> about {name}</span>
          </Link>
        )}
      </div>
    </article>
  );
}

/** One line of a set-up agent's live status: an icon, a label and its value (`warn`: something to fix). */
function StatusRow({ icon: Icon, label, value, warn = false, capitalize = false }) {
  return (
    <li className="flex items-center gap-2.5">
      <span aria-hidden="true" className={cn('flex h-6 w-6 shrink-0 items-center justify-center rounded-full',
        warn ? 'bg-amber-500/15 text-amber-500' : 'bg-primary/10 text-[var(--nvw-orange-text)]')}>
        <Icon className="h-3.5 w-3.5" />
      </span>
      <span className="shrink-0 text-muted-foreground">{label}</span>
      <span className={cn('min-w-0 truncate text-right font-medium ml-auto', capitalize && 'capitalize',
        warn ? 'text-amber-500' : 'text-foreground/90')} title={typeof value === 'string' ? value : undefined}>
        {value}
      </span>
    </li>
  );
}

/** Outbound SDR's campaigns: how many run, are scheduled, or were paused by the system (needs attention). */
function CampaignsRow({ campaigns }) {
  const count = (status) => campaigns.filter((c) => c.status === status).length;
  const blocked = campaigns.filter((c) => c.status === 'paused' && c.paused_by_kind !== 'user').length;
  const parts = [
    count('processing') && `${count('processing')} running`,
    count('scheduled') && `${count('scheduled')} scheduled`,
    count('paused') - blocked > 0 && `${count('paused') - blocked} paused`,
  ].filter(Boolean);
  if (blocked) {
    return <StatusRow icon={AlertTriangle} label="Campaigns" warn
      value={`${blocked} blocked${parts.length ? ` · ${parts.join(' · ')}` : ''}`} />;
  }
  return <StatusRow icon={Megaphone} label="Campaigns" value={parts.length ? parts.join(' · ') : 'None running'} />;
}

/** Inbound SDR's number: the one it answers, or a warning that none is connected. */
function InboundNumberRow({ phoneNumbers }) {
  const numbers = phoneNumbers.filter((number) => number.inbound_mode === 'shared');
  if (!numbers.length) return <StatusRow icon={AlertTriangle} label="Number" value="Not connected yet" warn />;
  return <StatusRow icon={PhoneIncoming} label="Answers"
    value={numbers.map((number) => number.phone_number || number.label || 'not synced yet').join(', ')} />;
}


/**
 * An NVIP catalog agent with no backend agent type yet (none today): shown so the workspace lists the
 * whole lineup, never as something to open. "View details" opens its public brochure (/marketplace/:slug).
 */
function ComingSoonCard({ agent }) {
  const Icon = agent.icon;
  return (
    <article className="nvw-agent-card flex flex-col gap-4 p-6" data-muted="true" data-testid={`agent-card-nvip-${agent.type}`}>
      <div className="relative flex items-start justify-between gap-2">
        <AgentIcon icon={Icon} muted />
        <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
          <Sparkles className="h-3 w-3 text-[var(--nvw-orange-text)]" aria-hidden="true" />
          Coming soon
        </span>
      </div>
      <h2 className="text-[1.2rem] font-bold tracking-[-0.02em]">{agent.name}</h2>
      <p className="flex-1 text-sm leading-relaxed text-muted-foreground">{agent.summary}</p>
      <Link to={`/marketplace/${agent.slug}`} className="nvw-link group/link inline-flex items-center gap-1.5 self-start text-sm">
        View details<span className="sr-only"> about {agent.name}</span>
        <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover/link:translate-x-0.5" aria-hidden="true" />
      </Link>
    </article>
  );
}

/** Agents the organisation cannot use: one dashed card naming them all. */
export function NotInPlanCard({ names, user, testId = 'agent-card-locked' }) {
  return (
    <article className="nvw-agent-card flex flex-col gap-3 p-6" data-muted="true" data-testid={testId}>
      <Pill className="self-start">{INSTANCE_STATE_LABELS.not_in_plan}</Pill>
      <h2 className="flex items-center gap-2 text-lg font-semibold"><Lock className="h-4 w-4" aria-hidden="true" /> {names.join(' · ')}</h2>
      <p className="flex-1 text-sm text-muted-foreground">More agents run on the same platform. Add them when you need them.</p>
      {canManageBilling(user) ? (
        <Link to="/billing" className="nvw-link self-start">See plans</Link>
      ) : (
        <p className="text-xs text-muted-foreground">Ask your Tenant Admin about plans.</p>
      )}
    </article>
  );
}

/**
 * The agents the signed-in user's organisation may use. With agent instances on (and a Tenant Admin),
 * SDR's agent types show their configuration state; otherwise the cards open the agents' screens as before.
 * Nothing here reveals how an agent is set up in Vapi.
 */
export default function AgentsPage() {
  const { user } = useAuth();
  const [agents, setAgents] = useState(null);
  // Every published agent with `usable` (legacy view): the ones not bought get a Purchase card.
  const [catalog, setCatalog] = useState([]);
  // null: not loaded / not used; { byType, payloads }: loaded.
  const [instances, setInstances] = useState(null);
  const [languages, setLanguages] = useState([]);
  const configurable = agentInstancesAvailable(user);
  const newMode = featureOn(user, 'agent_instances');
  const [phoneNumbers, setPhoneNumbers] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  // Book a demo from a card (Tenant Admins only; the backend answers 403 to anyone else): the demos offered, each
  // with the card it belongs to (product_agent_key) and whether it is already used. Asked once, and after a booking.
  const tenantAdmin = user?.role === ROLES.TENANT_ADMIN;
  const [demos, setDemos] = useState([]);
  const loadDemos = useCallback(() => {
    if (!tenantAdmin) { setDemos([]); return; }
    Promise.resolve().then(() => getDemoAgents())
      .then((response) => setDemos(Array.isArray(response?.data) ? response.data : []))
      .catch(() => setDemos([])); // no demos: no buttons
  }, [tenantAdmin]);
  useEffect(() => { loadDemos(); }, [loadDemos]);
  const cardDemo = useCardDemoBooking(loadDemos);
  const demoProps = (key) => ({ demo: demoForCard(demos, key), onBookDemo: cardDemo.openFor });

  useEffect(() => {
    let cancelled = false;
    listAvailableAgents()
      .then((response) => { if (!cancelled) setAgents(response.data); })
      .catch((e) => {
        if (cancelled) return;
        toast.error(errorText(e, 'Failed to load agents'));
        setAgents([]);
      });
    // Tenant users only (403 for a Super Admin): a failure just leaves the purchasable agents out.
    if (!newMode) {
      Promise.resolve().then(() => getAgentCatalog())
        .then((response) => { if (!cancelled) setCatalog(response?.data || []); })
        .catch(() => {});
    }
    return () => { cancelled = true; };
  }, [newMode]);

  useEffect(() => {
    if (!newMode) { setInstances(null); return undefined; }
    let cancelled = false;
    (async () => {
      try {
        if (!configurable) {
          const [typesRes, catalogRes] = await Promise.all([listAvailableAgentTypes(), getAgentCatalog().catch(() => ({ data: [] }))]);
          if (!cancelled) setInstances({ byType: {}, payloads: {}, types: typesRes.data || [], catalog: catalogRes.data || [] });
          return;
        }
        // The agent types the tenant uses (Inbound SDR included, with `usable`) and the whole catalog (Not in plan).
        const [rowsRes, typesRes, catalogRes] = await Promise.all([
          listAgentInstances(), listAvailableAgentTypes(), getAgentCatalog().catch(() => ({ data: [] })),
        ]);
        const rows = rowsRes.data || [];
        const byType = Object.fromEntries(rows.map((row) => [canonicalAgentType(row.agent_type), row]));
        const active = rows.filter((row) => row.published_version != null);
        const versions = await Promise.allSettled(active.map((row) => getAgentInstanceVersion(row.agent_type, row.published_version)));
        const payloads = Object.fromEntries(active.map((row, i) => [
          canonicalAgentType(row.agent_type), versions[i].status === 'fulfilled' ? versions[i].value.data.payload : null,
        ]));
        if (!cancelled) setInstances({ byType, payloads, types: typesRes.data || [], catalog: catalogRes.data || [] });
      } catch (e) {
        // 403: the feature is off for the organisation after all; keep today's cards.
        if (!cancelled) setInstances({ failed: e?.response?.status || true });
      }
    })();
    getAgentLanguages().then((r) => { if (!cancelled) setLanguages(r.data || []); }).catch(() => {});
    if (newMode) {
      listOwnPhoneNumbers().then((r) => { if (!cancelled) setPhoneNumbers(r.data || []); }).catch(() => {});
      // Paused campaigns carry the reason calling is blocked (agent_not_ready, no_caller_id, shared_assistants_off).
      Promise.resolve().then(() => getVoiceCampaigns()).then((r) => { if (!cancelled) setCampaigns(r?.data?.campaigns || []); }).catch(() => {});
    }
    return () => { cancelled = true; };
  }, [configurable, newMode]);

  const useTypes = newMode && Boolean(instances);
  const waiting = !agents || (newMode && !instances);

  const outboundEntry = instances?.types?.find((entry) => (entry.agent_type || canonicalAgentType(entry.key)) === 'sdr_outbound');
  const readiness = useTypes && !instances.failed ? accountReadiness({
    sharedMode: isSharedMode(user),
    outboundUsable: Boolean(outboundEntry?.usable),
    published: configurable ? instances.byType?.sdr_outbound?.published_version != null : null,
    numbers: phoneNumbers,
    platformCallerId: featureOn(user, 'allow_platform_caller_id'),
    campaigns,
    user,
  }) : [];

  // Cards sorted into what the organisation can use now and what it could add, with counts for the summary.
  const stats = { ready: 0, setup: 0, locked: 0 };
  const { mine, addable } = (() => {
    const mineList = [];
    const lockedList = [];
    if (newMode && instances?.failed) return { mine: mineList, addable: lockedList };
    if (!useTypes) {
      const owned = new Set((agents || []).map((agent) => agent.id));
      const purchasable = catalog.filter((entry) => !entry.usable && entry.has_screen !== false && !owned.has(entry.id));
      (agents || []).forEach((agent) => {
        if (agentRoute(agent)) stats.ready += 1;
        mineList.push(<LegacyCard key={agent.id} agent={agent} user={user} {...demoProps(agent.key)} />);
      });
      purchasable.forEach((agent) => lockedList.push(<LegacyCard key={agent.id} agent={agent} locked user={user} {...demoProps(agent.key)} />));
      stats.locked = lockedList.length;
      return { mine: mineList, addable: lockedList };
    }
    const shown = new Set(instances.types.map((entry) => entry.id));
    const typeOf = (entry) => entry.agent_type || canonicalAgentType(entry.key);
    const locked = [];
    // A type with no screen of its own that is not set up here (Hiring Screening) runs on its pack's screen: no card,
    // as in the legacy list. Inbound SDR has no screen either but is set up here, so it keeps its card.
    const runsInsideAnother = (entry) => entry.has_screen === false && !isConfigurableAgentType(typeOf(entry));
    // Not bought: a Purchase card each. Outbound / Inbound SDR are keyed by their type, so their card (and its
    // Purchase link, /billing?agent=outbound | inbound_sdr) keeps the same test id as their set-up card.
    const addLocked = (entry) => {
      const type = typeOf(entry);
      locked.push(isConfigurableAgentType(type)
        ? { ...entry, key: type, name: agentTypeLabel(type), description: TYPE_DESCRIPTIONS[type] || entry.description }
        : entry);
    };
    instances.types.forEach((entry) => {
      const type = typeOf(entry);
      if (runsInsideAnother(entry)) return;
      if (!entry.usable) {
        addLocked(entry);
      } else if (!isConfigurableAgentType(type)) {
        if (agentRoute(entry)) stats.ready += 1;
        mineList.push(<LegacyCard key={entry.id} agent={entry} user={user} {...demoProps(entry.key)} />);
      } else {
        if (instanceState(instances.byType[type]) === INSTANCE_STATES.ACTIVE) stats.ready += 1;
        else if (configurable) stats.setup += 1;
        mineList.push(
          <AgentTypeCard key={entry.id} agentType={type} name={agentTypeLabel(type)} primary={type === 'sdr_outbound'}
            description={TYPE_DESCRIPTIONS[type] || entry.description}
            instance={instances.byType[type]} payload={instances.payloads[type]} languages={languages} user={user} phoneNumbers={phoneNumbers || []} campaigns={campaigns}
            {...demoProps(type)} />,
        );
      }
    });
    instances.catalog.filter((entry) => !entry.usable && !shown.has(entry.id) && !runsInsideAnother(entry)).forEach(addLocked);
    // Agents to buy in the NVIP lineup's order (Outbound SDR, Inbound SDR, Hiring, Real Estate); unknown ones last.
    const rank = (entry) => {
      const i = NVIP_AGENTS.indexOf(getAgentByBackendKey(entry.key));
      return i === -1 ? NVIP_AGENTS.length : i;
    };
    locked.sort((a, b) => rank(a) - rank(b));
    locked.forEach((entry) => lockedList.push(<LegacyCard key={entry.id} agent={entry} locked user={user} {...demoProps(entry.key)} />));
    stats.locked = lockedList.length;
    return { mine: mineList, addable: lockedList };
  })();

  // NVIP catalog agents the backend has no agent for, and that no backend list above mentions (by key or type).
  const backendKeys = new Set([
    ...[...(agents || []), ...catalog].map((a) => a.key),
    ...[...(instances?.types || []), ...(instances?.catalog || [])].flatMap((e) => [e.key, e.agent_type]),
  ].filter(Boolean));
  const comingSoon = waiting || instances?.failed ? [] : NVIP_AGENTS.filter(
    (agent) => !runsOnBackend(agent) && !backendKeys.has(agent.backend.catalogKey),
  );
  const empty = mine.length === 0 && addable.length === 0;

  return (
    <div className="ops max-w-6xl mx-auto space-y-10 pt-2 pb-12" data-testid="agents-page">
      <AgentsHero user={user} useTypes={useTypes} stats={waiting || instances?.failed || empty ? null : stats}
        total={mine.length} blocked={readiness.length > 0} />

      {useTypes && !instances.failed && readiness.length > 0 && <ReadinessPanel issues={readiness} />}

      {waiting ? (
        <SkeletonGrid />
      ) : instances?.failed ? (
        <EmptyState role="alert" icon={AlertTriangle} title="We couldn't load your agents"
          text="Agent setup couldn't be loaded. Refresh the page to try again." />
      ) : empty ? (
        <EmptyState icon={Bot} title="No agents yet"
          text="No agents are available to your organisation yet. Ask your platform administrator to enable one." />
      ) : (
        <>
          {mine.length > 0 && (
            <AgentSection id="your-agents" title="Your agents" count={mine.length}
              hint={useTypes && stats.setup > 0 ? 'Open an agent to see its activity, or finish setting it up.'
                : useTypes ? 'Open an agent to see its activity.' : 'Open an agent to start working with it.'}>
              <div className="grid auto-rows-fr gap-6 sm:grid-cols-2 lg:grid-cols-3">{mine}</div>
            </AgentSection>
          )}
          {addable.length > 0 && (
            <AgentSection id="add-agents" title={mine.length ? 'Add to your workspace' : 'Choose your agents'} count={addable.length}
              hint={mine.length ? 'More agents run on the same platform. Add them to your plan when you need them.'
                : 'Buy the agents your team needs. Each has its own plan, and you set it up once after buying.'}
              action={canManageBilling(user) ? (
                <Link to="/billing" className="nvw-link group/link inline-flex items-center gap-1.5 text-sm">
                  Compare plans<ArrowRight className="h-4 w-4 transition-transform group-hover/link:translate-x-0.5" aria-hidden="true" />
                </Link>
              ) : null}>
              <div className="grid auto-rows-fr gap-6 sm:grid-cols-2 lg:grid-cols-3">{addable}</div>
            </AgentSection>
          )}
        </>
      )}

      {comingSoon.length > 0 && (
        <section className="space-y-5" aria-labelledby="nvip-more-agents" data-testid="nvip-coming-soon">
          <SectionHeading id="nvip-more-agents" title="More NVIP agents" hint="On the way. Have a look at what they will do." />
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {comingSoon.map((agent) => <ComingSoonCard key={agent.type} agent={agent} />)}
          </div>
        </section>
      )}
      {cardDemo.dialog}
    </div>
  );
}

/** "Good morning" / "Good afternoon" / "Good evening" for the viewer's local time. */
function greeting(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

function firstName(user) {
  const source = user?.name || user?.full_name || '';
  return source.trim().split(/\s+/)[0] || '';
}

/**
 * The page's welcome: who is signed in, what the page is for, and how many agents are ready or waiting. When every
 * agent in the plan is set up and there is nothing left to add, the counters give way to one "all ready" badge.
 */
function AgentsHero({ user, useTypes, stats, total = 0, blocked = false }) {
  const name = firstName(user);
  const org = user?.tenant?.name;
  const allReady = Boolean(stats) && total > 0 && stats.ready === total && stats.setup === 0 && stats.locked === 0;
  let line = useTypes
    ? 'Set an agent up once. Campaigns and phone numbers then use it.'
    : 'The AI agents available to your organisation, ready when you are.';
  if (stats && total === 0 && stats.locked > 0) {
    line = 'No agents in your plan yet. Pick the ones your team needs below to get started.';
  } else if (allReady) {
    line = blocked
      ? 'Every agent in your plan is set up. Sort out the item below and they can start calling.'
      : 'Every agent in your plan is set up and ready to work. Open one to get started.';
  }
  return (
    <header className="nvw-agents-hero relative overflow-hidden rounded-[28px] border border-border px-6 py-8 sm:px-10 sm:py-10">
      <div aria-hidden="true" className="nvw-agents-hero-glow" />
      <div className="relative flex flex-col gap-8 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-xl space-y-3">
          <p className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3 py-1 text-xs font-semibold text-[var(--nvw-orange-ink)]">
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
            {org ? `${org} · AI agents` : 'Your AI agents'}
          </p>
          <h1 className="nvw-h1">
            {greeting()}{name ? `, ${name}` : ''}
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">{line}</p>
        </div>
        {allReady ? (
          <div className="flex items-center gap-4 rounded-2xl border border-emerald-500/25 bg-emerald-500/[0.07] px-5 py-4 backdrop-blur-sm sm:min-w-[22rem]"
            data-testid="agents-all-ready">
            <span aria-hidden="true"
              className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-emerald-500/15 text-emerald-600 ring-1 ring-emerald-500/30 dark:text-emerald-400">
              <CheckCircle2 className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.08em] text-emerald-700 dark:text-emerald-400">All set</p>
              <p className="text-lg font-bold leading-snug tracking-tight">
                {total === 1 ? 'Your agent is ready' : `All ${total} agents ready`}
              </p>
              <p className="text-xs text-muted-foreground">Everything in your plan is set up.</p>
            </div>
          </div>
        ) : stats && (
          <dl className="grid grid-cols-3 gap-3 sm:min-w-[24rem]" data-testid="agents-summary">
            <Stat label="Ready" value={stats.ready} tone="good" />
            <Stat label="Need setup" value={stats.setup} tone={stats.setup ? 'warn' : 'neutral'} />
            <Stat label="Can add" value={stats.locked} tone="neutral" />
          </dl>
        )}
      </div>
    </header>
  );
}

function Stat({ label, value, tone }) {
  const dot = { good: 'bg-emerald-500', warn: 'bg-amber-500', neutral: 'bg-muted-foreground/40' }[tone];
  return (
    <div className="rounded-2xl border border-border bg-card/70 px-4 py-3 backdrop-blur-sm">
      <dt className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <span aria-hidden="true" className={cn('h-1.5 w-1.5 rounded-full', dot)} />
        {label}
      </dt>
      <dd className="mt-1 text-2xl font-bold tabular-nums tracking-tight">{value}</dd>
    </div>
  );
}

/** What stops calling (no number, agent not published...), each with the link that fixes it. */
function ReadinessPanel({ issues }) {
  return (
    <div role="status" className="rounded-2xl border border-amber-500/30 bg-amber-500/[0.07] p-5 sm:p-6" data-testid="calling-readiness">
      <div className="flex items-start gap-4">
        <span aria-hidden="true" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-500">
          <AlertTriangle className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1 space-y-3">
          <div>
            <p className="font-semibold">A few things before your agents can call</p>
            <p className="text-sm text-muted-foreground">Sort these out and calling starts on its own.</p>
          </div>
          <ul className="divide-y divide-amber-500/15 overflow-hidden rounded-xl border border-amber-500/20 bg-card/60">
            {issues.map((issue) => (
              <li key={issue.code} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3 text-sm">
                <span className="font-medium">{issue.title}</span>
                {issue.fix?.to ? (
                  <Link className="nvw-link group/link inline-flex items-center gap-1" to={issue.fix.to}>
                    {issue.fix.label}<ArrowRight className="h-3.5 w-3.5 transition-transform group-hover/link:translate-x-0.5" aria-hidden="true" />
                  </Link>
                ) : issue.fix?.label ? <span className="text-muted-foreground">{issue.fix.label}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}

function SectionHeading({ id, title, count, hint, action }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="space-y-1">
        <h2 id={id} className="flex items-center gap-2.5 text-xl font-bold tracking-[-0.02em]">
          {title}
          {count != null && (
            <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">{count}</span>
          )}
        </h2>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {action}
    </div>
  );
}

function AgentSection({ id, children, ...heading }) {
  return (
    <section className="space-y-5" aria-labelledby={id}>
      <SectionHeading id={id} {...heading} />
      {children}
    </section>
  );
}

/** Card-shaped placeholders while the agents load, so the page doesn't jump when they arrive. */
function SkeletonGrid() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading agents" role="status">
      <div className="h-6 w-40 animate-pulse rounded-md bg-muted" />
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {[0, 1, 2].map((i) => (
          <div key={i} className="nvw-agent-card flex flex-col gap-4 p-6" aria-hidden="true">
            <div className="flex items-center gap-4">
              <div className="h-14 w-14 animate-pulse rounded-full bg-muted" />
              <div className="flex-1 space-y-2">
                <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
                <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
              </div>
            </div>
            <div className="space-y-2">
              <div className="h-3 w-full animate-pulse rounded bg-muted" />
              <div className="h-3 w-5/6 animate-pulse rounded bg-muted" />
            </div>
            <div className="mt-6 h-9 w-28 animate-pulse rounded-lg bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

function EmptyState({ icon: Icon, title, text, role }) {
  return (
    <div role={role} className="flex flex-col items-center gap-3 rounded-[22px] border border-dashed border-border px-6 py-14 text-center">
      <span aria-hidden="true" className="nvw-agent-icon h-14 w-14"><Icon className="h-6 w-6" /></span>
      <p className="text-lg font-semibold">{title}</p>
      <p className="max-w-md text-sm text-muted-foreground">{text}</p>
    </div>
  );
}
