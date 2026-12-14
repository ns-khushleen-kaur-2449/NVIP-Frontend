import { useContext } from 'react';
import { useTheme as useNextTheme } from 'next-themes';
import { Sun, Moon } from 'lucide-react';
import { cn } from '@/lib/utils';
import { ThemeContext } from '@/context/ThemeContext';

const VARIANTS = {
  // The signed-in app (top bar, admin area, sign-in screens).
  app: 'flex h-9 w-9 items-center justify-center rounded-full border border-[var(--line)] text-[var(--ink)]/70 transition-colors hover:text-[var(--pine)]',
  // The public site's chrome tokens, so it fits the public nav in both themes.
  public: 'grid h-9 w-9 shrink-0 place-items-center rounded-full border border-[var(--nv-chrome-border)] text-[var(--nv-chrome-muted)] transition-colors hover:bg-[var(--nv-chrome-hover)] hover:text-[var(--nv-chrome-fg)]',
};

/**
 * Light/dark switch. Inside the app, ThemeContext (NextThemesBridge, or PublicLayout's own theme on the public pages)
 * decides the theme; without it (isolated renders) it falls back to next-themes directly.
 */
export default function ThemeToggle({ className, variant = 'app' }) {
  const ctx = useContext(ThemeContext);
  const next = useNextTheme();
  const isDark = ctx ? ctx.theme === 'dark' : next.resolvedTheme !== 'light';
  const toggle = ctx ? ctx.toggleTheme : () => next.setTheme(isDark ? 'light' : 'dark');
  const label = isDark ? 'Switch to light mode' : 'Switch to dark mode';

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      className={cn(VARIANTS[variant], className)}
    >
      {isDark ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
    </button>
  );
}
