import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight, LogOut, OctagonPause, Search, ShieldCheck } from 'lucide-react';
import BrandLockup, { NetsmartzMark } from '@/components/shared/BrandLockup';
import { cn } from '@/lib/utils';
import { useAuth } from '@/lib/AuthContext';
import { PLATFORM_NAV, PLATFORM_NAV_GROUPS, visibleNavItems } from '@/lib/adminNav';
import { pausedCount, usePlatformControls } from '@/lib/platformControls';
import JumpTo from '@/components/admin/JumpTo';
import ThemeToggle from '@/components/shared/ThemeToggle';

const itemClass = ({ isActive }, collapsed = false) => cn(
  'group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors whitespace-nowrap',
  collapsed && 'md:justify-center md:px-2',
  isActive ? 'bg-[var(--pine)] text-white' : 'text-[var(--mist)] hover:text-[var(--ink)] hover:bg-[var(--stone)]',
);

/**
 * The platform control area's own shell (/admin/*): a sidebar with only the platform pages
 * (lib/adminNav.js PLATFORM_NAV), kept apart from the tenant app and its Settings. On a phone the
 * sidebar becomes a row of links above the page. From md up it can be collapsed to icons only,
 * like the tenant app's nav (components/layout/WorkspaceHeader.jsx); collapsed links keep their name as
 * the accessible label and a hover title.
 *
 * The links are grouped (Monitor, Customers, Product, Safety). While all outbound calling is paused, every page
 * shows a red banner, and Controls shows how many things are paused.
 */
export default function AdminLayout() {
  const { user, logout } = useAuth();
  const items = visibleNavItems(user, PLATFORM_NAV);
  const [collapsed, setCollapsed] = useState(false);
  const { pathname } = useLocation();
  const controls = usePlatformControls(pathname);
  const badges = { controls: pausedCount(controls) };
  const globalPause = controls?.global_pause;
  // Ctrl K / ⌘K opens "Jump to" from any admin page.
  const [jumping, setJumping] = useState(false);
  useEffect(() => {
    const onKey = (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setJumping(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const groups = PLATFORM_NAV_GROUPS
    .map((name) => ({ name, items: items.filter((item) => item.group === name) }))
    .filter((group) => group.items.length > 0);

  return (
    <div className="min-h-screen flex flex-col md:flex-row bg-background" data-testid="admin-layout">
      <aside className={cn(
        'mk shrink-0 md:h-screen md:sticky md:top-0 flex flex-col bg-[var(--paper)] border-b md:border-b-0 md:border-r border-[var(--line)] transition-[width] duration-200',
        collapsed ? 'md:w-[76px]' : 'md:w-[240px]',
      )}>
        <div role="img" aria-label="NVIP by Netsmartz"
          className={cn('flex h-16 items-center px-4 md:border-b border-[var(--line)]', collapsed && 'md:justify-center md:px-2')}>
          {collapsed ? (
            <>
              <BrandLockup size="side" className="text-[var(--ink)] md:hidden" />
              <NetsmartzMark size={30} className="hidden md:block" />
            </>
          ) : <BrandLockup size="side" className="text-[var(--ink)]" />}
        </div>
        <p className={cn('flex items-center gap-2 px-5 pt-3 text-[0.72rem] font-semibold uppercase tracking-[0.08em] text-[var(--mist)]', collapsed && 'md:hidden')}>
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--pine)]" aria-hidden="true" />
          Platform admin · Super Admin
        </p>

        <div className={cn('px-3 pt-3', collapsed && 'md:px-2')}>
          <button type="button" onClick={() => setJumping(true)} aria-label="Jump to a tenant, person or page (Ctrl K)"
            title={collapsed ? 'Jump to (Ctrl K)' : undefined}
            className={cn('flex w-full items-center gap-2 rounded-xl border border-[var(--line)] bg-background px-3 py-2 text-sm text-[var(--mist)] transition-colors hover:border-[var(--pine)] hover:text-[var(--ink)]',
              collapsed && 'md:justify-center md:px-0')}>
            <Search className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className={cn('flex-1 text-left', collapsed && 'md:hidden')}>Jump to…</span>
            <kbd className={cn('rounded border border-[var(--line)] px-1.5 text-[0.65rem] font-medium', collapsed && 'md:hidden')}>Ctrl K</kbd>
          </button>
        </div>

        <nav aria-label="Platform admin" className="flex md:flex-col gap-1 px-3 pb-3 md:py-3 overflow-x-auto md:overflow-x-hidden md:overflow-y-auto md:flex-1">
          {groups.map((group, index) => (
            <div key={group.name} role="group" aria-label={group.name} className="flex md:flex-col gap-1 md:gap-0.5">
              {collapsed
                ? index > 0 && <div aria-hidden="true" className="hidden md:block mx-2 my-2 border-t border-[var(--line)]" />
                : <p aria-hidden="true" className={cn('hidden md:block px-3 pb-1 text-[0.68rem] font-semibold uppercase tracking-[0.08em] text-[var(--mist)]', index > 0 ? 'pt-4' : 'pt-1')}>{group.name}</p>}
              {group.items.map((item) => {
                const Icon = item.icon;
                const count = item.badge ? badges[item.badge] : 0;
                const label = count ? `${item.label}, ${count} paused` : item.label;
                return (
                  <NavLink key={item.path} to={item.path} className={(state) => cn(itemClass(state, collapsed), 'relative')}
                    aria-label={collapsed || count ? label : undefined} title={collapsed ? label : undefined}>
                    {({ isActive }) => (
                      <>
                        <Icon className={cn('h-4 w-4 shrink-0', isActive ? 'text-white' : 'text-[var(--mist)] group-hover:text-[var(--pine)]')} />
                        <span className={cn('flex-1', collapsed && 'md:hidden')}>{item.label}</span>
                        {count > 0 && (
                          <span aria-hidden="true" data-testid={`nav-badge-${item.badge}`} className={cn(
                            'rounded-full px-1.5 min-w-[1.25rem] text-center text-[0.7rem] font-semibold leading-5',
                            isActive ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300',
                            collapsed && 'md:absolute md:right-1 md:top-1 md:min-w-0 md:px-1 md:leading-4',
                          )}>{count}</span>
                        )}
                      </>
                    )}
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="hidden md:block border-t border-[var(--line)] px-3 py-3 space-y-1">
          <div className={cn('flex items-center gap-2 px-1 pt-1', collapsed ? 'justify-center' : 'justify-between')}>
            {user?.email && !collapsed && <span className="text-xs text-[var(--mist)] truncate">{user.email}</span>}
            <ThemeToggle className="h-8 w-8 shrink-0" />
          </div>
          <button type="button" onClick={logout} aria-label={collapsed ? 'Logout' : undefined} title={collapsed ? 'Logout' : undefined}
            className={cn(itemClass({ isActive: false }, collapsed), 'w-full')}>
            <LogOut className="h-4 w-4 shrink-0" />
            {!collapsed && <span>Logout</span>}
          </button>
        </div>

        <button
          type="button"
          aria-label={collapsed ? 'Expand the sidebar' : 'Collapse the sidebar'}
          onClick={() => setCollapsed((v) => !v)}
          className="hidden md:flex shrink-0 items-center justify-center border-t border-[var(--line)] py-2.5 text-[var(--mist)] transition-colors hover:bg-[var(--stone)] hover:text-[var(--ink)]"
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </aside>

      <JumpTo open={jumping} onOpenChange={setJumping} pages={items} />

      <main className="flex-1 min-w-0">
        <div className="md:hidden flex items-center justify-end gap-2 px-4 pt-3">
          <ThemeToggle className="h-8 w-8" />
          <button type="button" onClick={logout} className="text-sm text-muted-foreground hover:text-foreground inline-flex items-center gap-1">
            <LogOut className="h-4 w-4" /> Logout
          </button>
        </div>
        {globalPause?.paused && pathname !== '/admin/controls' && (
          <div role="status" data-testid="global-pause-banner"
            className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-red-200 bg-red-50 px-4 md:px-8 py-2.5 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            <OctagonPause className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span className="font-semibold">All outbound calling is paused.</span>
            {globalPause.reason && <span className="min-w-0 truncate">Reason: {globalPause.reason}</span>}
            <Link to="/admin/controls" className="ml-auto font-semibold underline underline-offset-2">Open Controls</Link>
          </div>
        )}
        <div className="page-content">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
