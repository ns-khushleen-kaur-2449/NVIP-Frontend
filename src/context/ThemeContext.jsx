import { createContext, useCallback, useEffect, useMemo, useState } from 'react';
import { ThemeProvider as NextThemesProvider, useTheme as useNextTheme } from 'next-themes';

/**
 * Light / dark theme. next-themes owns the choice (storageKey 'smartsdr-theme', set in App.jsx); NextThemesBridge
 * mirrors it into <html data-theme="…"> (which swaps the --nv-* tokens in index.css) and exposes it as ThemeContext.
 * public/index.html applies the saved theme before React loads, so the page never flashes the wrong theme.
 */

/** { theme: 'light' | 'dark', setTheme, toggleTheme }. PublicLayout provides its own value for the public pages. */
export const ThemeContext = createContext(null);

/**
 * Lets a part of the app show a theme other than the saved one without saving it: a setter for next-themes'
 * forcedTheme (undefined = follow the saved theme). PublicLayout uses it: the public site opens light while the app
 * default is dark, and <html> (the .dark class and data-theme) must say the same as the page, or the CSS mixes both
 * themes. null outside AppThemeProvider (tests).
 */
export const ForceThemeContext = createContext(null);

/** next-themes' provider for the app (App.jsx), plus ForceThemeContext. Takes next-themes' props. */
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
 * Gives the NVIP pages (ThemeToggle, the --nv-* tokens) the same one theme as next-themes: it mirrors next-themes
 * into <html data-theme> and answers ThemeContext from it. Render it inside next-themes' provider.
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
