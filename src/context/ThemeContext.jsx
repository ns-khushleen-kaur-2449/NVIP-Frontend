import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { ThemeProvider as NextThemesProvider, useTheme as useNextTheme } from 'next-themes';

/**
 * Light / dark theme. The choice is written to <html data-theme="…"> (which
 * swaps the CSS tokens in index.css) and remembered in localStorage. With no
 * saved choice, it follows the operating system. public/index.html applies the
 * saved theme before React loads, so the page never flashes the wrong theme.
 */
export const THEME_KEY = 'nvip_theme';

export const ThemeContext = createContext(null);

/**
 * Lets a part of the app show a theme other than the saved one without saving it: a setter for next-themes'
 * forcedTheme (undefined = follow the saved theme). PublicLayout uses it: the public site opens light while the app
 * default is dark, and <html> (the .dark class and data-theme) must say the same as the page, or the CSS mixes both
 * themes. null outside AppThemeProvider (predev, tests).
 */
export const ForceThemeContext = createContext(null);

/** next-themes' provider for the full app (App.js), plus ForceThemeContext. Takes next-themes' props. */
export function AppThemeProvider({ children, ...props }) {
  const [forcedTheme, setForcedTheme] = useState(undefined);
  return (
    <ForceThemeContext.Provider value={setForcedTheme}>
      <NextThemesProvider {...props} forcedTheme={forcedTheme}>
        {children}
      </NextThemesProvider>
    </ForceThemeContext.Provider>
  );
}

/**
 * Inside the full app (App.js) the theme belongs to next-themes, which the SDR screens use. This gives the NVIP
 * pages (ThemeToggle, the --nv-* tokens) that same one theme instead of a second, separate switch: it mirrors
 * next-themes into <html data-theme> and answers useTheme() from it. Render it inside next-themes' provider.
 */
export function NextThemesBridge({ children }) {
  const { resolvedTheme, forcedTheme, setTheme } = useNextTheme();
  // resolvedTheme ignores forcedTheme; <html data-theme> must match the .dark class next-themes applies.
  const theme = (forcedTheme ?? resolvedTheme) === 'light' ? 'light' : 'dark';

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const toggleTheme = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme, setTheme]);
  const value = useMemo(() => ({ theme, setTheme, toggleTheme }), [theme, setTheme, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

function systemTheme() {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function savedTheme() {
  try {
    const v = localStorage.getItem(THEME_KEY);
    return v === 'light' || v === 'dark' ? v : null;
  } catch {
    return null;
  }
}

export function ThemeProvider({ children }) {
  const [saved, setSaved] = useState(savedTheme);
  const [system, setSystem] = useState(systemTheme);
  const theme = saved ?? system;

  // Follow OS changes while the user hasn't picked a theme themselves.
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    if (!mq) return undefined;
    const onChange = (e) => setSystem(e.matches ? 'dark' : 'light');
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  const setTheme = useCallback((next) => {
    setSaved(next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      /* storage blocked — the choice lasts for this visit only */
    }
  }, []);

  const toggleTheme = useCallback(() => setTheme(theme === 'dark' ? 'light' : 'dark'), [theme, setTheme]);

  const value = useMemo(() => ({ theme, setTheme, toggleTheme }), [theme, setTheme, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
