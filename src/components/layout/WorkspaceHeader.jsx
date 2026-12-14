import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { useTheme } from 'next-themes';
import {
  Users, PhoneCall, Inbox as InboxIcon, CalendarClock, Package, Layers, Phone, Mic, UploadCloud,
  Megaphone, ClipboardCheck, Bot, ChevronDown, ChevronRight, Settings, LogOut, GitCompareArrows, Crown, BarChart3,
  CalendarPlus, Menu, X, Sun, Moon,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { getBillingSubscription } from '@/lib/api';
import { BILLING_CHANGED } from '@/components/billing/billingUi';
import { useAuth } from '@/lib/AuthContext';
import BrandLockup from '@/components/shared/BrandLockup';
import NotificationBell from '@/components/ops/NotificationBell';
import {
  canManageBilling, canViewAssistants, canViewOperations, featureEnabled, featureOn, hasPermission,
  homePath, isSharedMode, PERMISSIONS, voiceTabEnabled,
} from '@/lib/rbac';

// The Agents page is the workspace's home: reached from the brand mark and the account menu, not from header tabs.
// Shown only with agents.view, the permission the /agents route requires; otherwise the link leads to the 403 page.
const canViewAgents = (user) => hasPermission(user, PERMISSIONS.AGENTS_VIEW);

// LEGACY MODE only: Voice Agent's views, reached as /voice_agent?tab=<id> (or their own route when they carry `path`).
const VOICE_TABS = [
  { id: 'builder', label: 'Lead-to-Campaign Builder', icon: Layers },
  { id: 'logs', label: 'Call Logs', icon: Phone },
  { id: 'csv', label: 'CSV Call Campaign', icon: UploadCloud },
  { id: 'campaigns', label: 'Voice Campaigns', icon: Megaphone, path: '/voice-campaigns' },
  { id: 'single', label: 'Single Call', icon: PhoneCall },
];

// LEGACY MODE only: secondary surfaces, grouped under "Pipeline".
const PIPELINE_NAV = [
  // Operations: appointments when booking is on; callbacks, do-not-call and intent review for Tenant Admins.
  { path: '/operations', label: 'Operations', icon: ClipboardCheck,
    requires: (user) => canViewOperations(user) || featureEnabled(user, 'appointment_booking') },
  { path: '/prospecting', label: 'Prospecting', icon: Users },
  { path: '/conversion', label: 'Conversion', icon: GitCompareArrows },
  { path: '/inbox', label: 'Inbox', icon: InboxIcon },
  { path: '/catalog', label: 'Catalog', icon: Package, requires: (user) => featureEnabled(user, 'product_catalog') },
  { path: '/meetings', label: 'Meetings', icon: CalendarClock },
  { path: '/reports', label: 'Reports & Analytics', icon: BarChart3 },
];

const ROLE_LABELS = { tenant_admin: 'Tenant Admin', super_admin: 'Super Admin' };

const allowed = (user) => (item) => !item.requires || item.requires(user);
const pathActive = (pathname, path) => pathname === path || pathname.startsWith(`${path}/`);

/** Up to two initials from the signed-in user's name or email, for the avatar. */
function initialsOf(user) {
  const source = (user?.name || user?.full_name || user?.email || '').split('@')[0];
  const parts = source.split(/[\s._-]+/).filter(Boolean);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || 'U';
}

const displayName = (user) => user?.name || user?.full_name || user?.email?.split('@')[0] || 'Signed in';

/**
 * An open/close panel anchored to a trigger: closes on a click outside, on Escape (focus returns to the trigger) and
 * when the page changes. Panels render only while open.
 */
function usePanel() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const triggerRef = useRef(null);
  const location = useLocation();

  useEffect(() => setOpen(false), [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (e) => { if (!rootRef.current?.contains(e.target)) setOpen(false); };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = useCallback(() => setOpen((v) => !v), []);
  const close = useCallback(() => setOpen(false), []);
  return { open, toggle, close, rootRef, triggerRef };
}

/** The organisation's plan, for its Tenant Admin. Re-read when they leave Billing and when Billing reports a change. */
function usePlan(user) {
  const location = useLocation();
  const [plan, setPlan] = useState(null);
  const billingAdmin = canManageBilling(user);
  const onBilling = location.pathname.startsWith('/billing');
  useEffect(() => {
    if (!billingAdmin) return undefined;
    let stopped = false;
    Promise.resolve(getBillingSubscription())
      .then(({ data }) => { if (!stopped) setPlan({ key: data.plan, name: data.plan_name }); })
      .catch(() => { if (!stopped) setPlan(null); });
    return () => { stopped = true; };
  }, [billingAdmin, onBilling]);
  useEffect(() => {
    if (!billingAdmin) return undefined;
    const update = (e) => setPlan(e.detail);
    window.addEventListener(BILLING_CHANGED, update);
    return () => window.removeEventListener(BILLING_CHANGED, update);
  }, [billingAdmin]);
  return { billingAdmin, plan };
}

const tabClass = 'nvw-item nvw-tab flex items-center gap-2 whitespace-nowrap rounded-full px-3.5 py-2 text-sm font-medium transition-colors';
const menuItemClass =
  'nvw-menu-item flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors';

/** A header tab that opens a list of links (legacy-mode Voice Agent and Pipeline). */
function NavGroup({ label, icon: Icon, items, active }) {
  const panel = usePanel();
  return (
    <div ref={panel.rootRef} className="relative">
      <button
        ref={panel.triggerRef}
        type="button"
        onClick={panel.toggle}
        aria-expanded={panel.open}
        data-active={active ? 'true' : undefined}
        className={tabClass}
      >
        <Icon className="nvw-icon h-4 w-4 shrink-0" aria-hidden />
        {label}
        <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 opacity-70 transition-transform', panel.open && 'rotate-180')} aria-hidden />
      </button>
      {panel.open && (
        <div className="nvw-menu absolute left-0 top-full z-50 mt-2 w-64 rounded-2xl p-1.5">
          {items.map((item) => (
            <Link key={item.to} to={item.to} data-active={item.active ? 'true' : undefined} className={menuItemClass}>
              <item.icon className="nvw-icon h-4 w-4 shrink-0" aria-hidden />
              {item.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Light/dark switch beside the notification bell, styled like it. Shows where a click takes you: sun in dark, moon in light. */
function ThemeButton() {
  const { resolvedTheme, setTheme } = useTheme();
  const isDark = resolvedTheme !== 'light';
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';
  return (
    <button type="button" onClick={() => setTheme(isDark ? 'light' : 'dark')} aria-label={label} title={label}
      data-testid="theme-toggle"
      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-card transition-colors hover:bg-[hsl(var(--surface-2))] focus-visible:outline focus-visible:outline-2">
      {isDark ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
    </button>
  );
}

/** Avatar chip on the right; opens the account menu (profile, plan, Settings, Logout). */
function AccountMenu({ user, logout }) {
  const panel = usePanel();
  const { billingAdmin, plan } = usePlan(user);
  // Pricing is per agent: 'paid' once any agent is bought (its name then lists them), else 'free'.
  const paid = Boolean(plan?.key) && plan.key !== 'free';
  const name = displayName(user);
  const role = ROLE_LABELS[user?.role];

  return (
    <div ref={panel.rootRef} className="sm:relative">
      <button
        ref={panel.triggerRef}
        type="button"
        onClick={panel.toggle}
        aria-label="Account menu"
        aria-haspopup="true"
        aria-expanded={panel.open}
        className="nvw-account flex items-center gap-2.5 rounded-full py-1 pl-1 pr-1 transition-colors sm:pr-3"
      >
        <span aria-hidden="true" className="nvw-avatar grid h-8 w-8 shrink-0 place-items-center rounded-full text-[0.72rem] font-bold">
          {initialsOf(user)}
        </span>
        <span className="hidden min-w-0 text-left leading-tight sm:block">
          <span className="block max-w-[9rem] truncate text-[0.8rem] font-semibold text-[var(--nvw-side-ink)]">{name}</span>
          {role && <span className="block max-w-[9rem] truncate text-[0.68rem] text-[var(--nvw-side-muted)]">{role}</span>}
        </span>
        <ChevronDown className={cn('hidden h-4 w-4 shrink-0 text-[var(--nvw-side-muted)] transition-transform sm:block', panel.open && 'rotate-180')} aria-hidden />
      </button>

      {/* Under sm the panel hangs from the full-width header (its root is not positioned), so it never runs off the left edge. */}
      {panel.open && (
        <div className="nvw-menu absolute right-3 top-full z-50 mt-2 w-[min(19rem,calc(100vw-1.5rem))] rounded-2xl p-1.5 sm:right-0">
          {/* Who is signed in */}
          <div className="flex items-center gap-3 px-3 pb-3 pt-2.5">
            <span aria-hidden="true" className="nvw-avatar grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-bold">
              {initialsOf(user)}
            </span>
            <span className="min-w-0 leading-tight">
              <span className="block truncate text-sm font-semibold text-[var(--nvw-side-ink)]">{name}</span>
              {user?.email && <span className="block truncate text-xs text-[var(--nvw-side-muted)]">{user.email}</span>}
              {role && (
                <span className="mt-1.5 inline-block rounded-full bg-[var(--nvw-orange-soft)] px-2 py-0.5 text-[0.65rem] font-semibold text-[var(--nvw-orange-ink)]">
                  {role}
                </span>
              )}
            </span>
          </div>

          {/* The organisation's plan; only its Tenant Admin sees it. */}
          {billingAdmin && (
            <div className="nvw-menu-card mx-1 mb-1.5 rounded-xl p-2.5">
              {plan && (
                <p data-testid="current-plan" className="px-1 pb-2 text-xs text-[var(--nvw-side-muted)]">
                  {paid ? 'Your plans: ' : 'You are on the '}
                  <span className="font-semibold text-[var(--nvw-orange-text)]">{plan.name}</span>
                  {!paid && ' plan'}
                </p>
              )}
              <NavLink
                to="/billing"
                className="nvw-upgrade group flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm font-semibold transition-colors"
              >
                <Crown className="h-4 w-4 shrink-0 transition-transform duration-200 group-hover:-rotate-12 group-hover:scale-110" aria-hidden />
                <span className="flex-1">{paid ? 'Manage Plan' : 'Upgrade Plan'}</span>
                <ChevronRight className="h-4 w-4 shrink-0 opacity-60 transition-transform group-hover:translate-x-0.5" aria-hidden />
              </NavLink>
            </div>
          )}

          <div className="nvw-menu-sep border-t pt-1.5">
            {canViewAgents(user) && (
              <NavLink to="/agents" end className={menuItemClass}>
                <Bot className="nvw-icon h-4 w-4 shrink-0" aria-hidden />
                My agents
              </NavLink>
            )}
            {/* Users, Teams and Tenants open from Settings → General → Administration (lib/adminNav.js). */}
            <NavLink to="/settings" className={menuItemClass}>
              <Settings className="nvw-icon h-4 w-4 shrink-0" aria-hidden />
              Settings
            </NavLink>
          </div>

          <div className="nvw-menu-sep mt-1.5 border-t pt-1.5">
            <button type="button" onClick={logout} className={menuItemClass}>
              <LogOut className="nvw-icon h-4 w-4 shrink-0" aria-hidden />
              Logout
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The signed-in app's header: brand and primary tabs on the left, notifications and the account menu on the right.
 * On narrow screens the tabs move into a menu under the header.
 */
export function WorkspaceHeader() {
  const location = useLocation();
  const { user, logout } = useAuth();
  const mobile = usePanel();
  const agentInstancesMode = featureOn(user, 'agent_instances');
  const { pathname } = location;

  const primary = [
    // NEW MODE: while shared assistants are off, calls still use the Assistant builder's configuration.
    ...(agentInstancesMode
      ? [{ path: '/voice_agent?tab=create', label: 'Assistant builder', icon: Mic,
        requires: () => canViewAssistants(user) && !isSharedMode(user) }]
      : []),
  ].filter(allowed(user)).map((item) => ({ ...item, to: item.path, active: pathActive(pathname, item.path.split('?')[0]) }));

  // LEGACY MODE groups. With no ?tab=, Voice Agent shows the campaign builder.
  const params = new URLSearchParams(location.search);
  const onVoiceAgent = pathname.startsWith('/voice_agent');
  const currentTab = onVoiceAgent ? (params.get('tab') || (params.get('view') === 'logs' ? 'logs' : 'builder')) : null;
  const voice = agentInstancesMode ? [] : VOICE_TABS
    .filter((tab) => allowed(user)(tab) && voiceTabEnabled(user, tab.id))
    .map((tab) => ({
      ...tab,
      to: tab.path || `/voice_agent?tab=${tab.id}`,
      active: tab.path ? pathname.startsWith(tab.path) : onVoiceAgent && currentTab === tab.id,
    }));
  const pipeline = agentInstancesMode ? [] : PIPELINE_NAV
    .filter(allowed(user))
    .map((item) => ({ ...item, to: item.path, active: pathActive(pathname, item.path) }));

  // Book a Demo: only the Tenant Admin may ask for one (the backend refuses every other role). A button of its own under
  // the account chip, not an item inside its menu; not shown on the Book a Demo page itself.
  const hasNav = primary.length + voice.length + pipeline.length > 0;

  const showBookDemo = user?.role === 'tenant_admin' && !pathActive(pathname, '/book-demo');

  return (
    <>
    <header className="nvw-header sticky top-0 z-40" data-testid="workspace-header">
      <div className="nvw-header-row flex h-16 items-center gap-3">
        {/* With no header tabs, the brand mark is the way home (the Agents page). */}
        <Link to={homePath(user)} aria-label="NVIP by Netsmartz — your agents"
          className="flex shrink-0 items-center rounded-lg text-[var(--nvw-side-ink)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nv-orange)] focus-visible:ring-offset-2">
          <BrandLockup size="sm" collapseOnXs />
        </Link>

        {hasNav && <span aria-hidden="true" className="nvw-header-sep mx-2 hidden h-6 w-px md:block" />}

        {hasNav && <nav aria-label="Workspace" className="hidden min-w-0 items-center gap-1 md:flex">
          {primary.map((item) => (
            <Link key={item.path} to={item.to} data-active={item.active ? 'true' : undefined} aria-current={item.active ? 'page' : undefined} className={tabClass}>
              <item.icon className="nvw-icon h-4 w-4 shrink-0" aria-hidden />
              {item.label}
            </Link>
          ))}
          {voice.length > 0 && (
            <NavGroup label="Voice Agent" icon={PhoneCall} items={voice} active={voice.some((t) => t.active)} />
          )}
          {pipeline.length > 0 && (
            <NavGroup label="Pipeline" icon={Layers} items={pipeline} active={pipeline.some((t) => t.active)} />
          )}
        </nav>}

        <div className="ml-auto flex shrink-0 items-center gap-2">
          <ThemeButton />
          <NotificationBell />
          <AccountMenu user={user} logout={logout} />
          {hasNav && <div ref={mobile.rootRef} className="md:hidden">
            <button
              ref={mobile.triggerRef}
              type="button"
              onClick={mobile.toggle}
              aria-label={mobile.open ? 'Close menu' : 'Open menu'}
              aria-expanded={mobile.open}
              className="nvw-account grid h-9 w-9 place-items-center rounded-full"
            >
              {mobile.open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
            </button>
            {mobile.open && (
              <nav aria-label="Workspace menu" className="nvw-menu absolute inset-x-3 top-full z-50 mt-2 max-h-[75vh] overflow-y-auto rounded-2xl p-1.5">
                {primary.map((item) => (
                  <Link key={item.path} to={item.to} data-active={item.active ? 'true' : undefined} className={menuItemClass}>
                    <item.icon className="nvw-icon h-4 w-4 shrink-0" aria-hidden />
                    {item.label}
                  </Link>
                ))}
                {[['Voice Agent', voice], ['Pipeline', pipeline]].filter(([, items]) => items.length).map(([label, items]) => (
                  <div key={label} className="nvw-menu-sep mt-1.5 border-t pt-1.5">
                    <p className="nvw-label px-3 pb-1 pt-1">{label}</p>
                    {items.map((item) => (
                      <Link key={item.to} to={item.to} data-active={item.active ? 'true' : undefined} className={menuItemClass}>
                        <item.icon className="nvw-icon h-4 w-4 shrink-0" aria-hidden />
                        {item.label}
                      </Link>
                    ))}
                  </div>
                ))}
              </nav>
            )}
          </div>}
        </div>
      </div>
    </header>
    {showBookDemo && (
      <div className="nvw-header-row flex justify-end pt-3" data-testid="book-demo-row">
        <Link
          to="/book-demo"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--nv-orange)] px-4 py-2 text-sm font-semibold text-white shadow-[0_10px_22px_-12px_rgba(254,119,37,0.85)] transition-[filter] hover:brightness-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--nv-orange)] focus-visible:ring-offset-2"
        >
          <CalendarPlus className="h-4 w-4 shrink-0" aria-hidden />
          Book a Demo
        </Link>
      </div>
    )}
    </>
  );
}

export default WorkspaceHeader;
