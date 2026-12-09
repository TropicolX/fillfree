import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { logger } from '../lib/logger';
import type { SettingsRepository } from '../storage/settings';
import { followTheme, type ThemePreference } from '../ui/theme';

interface ThemeChoice {
  preference: ThemePreference;
  choose: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeChoice | null>(null);

/**
 * Holds the theme choice: applies it before paint, follows the system while it's "system", and
 * saves a new choice to settings.
 */
export function ThemeProvider({
  initial,
  settings,
  children,
}: {
  initial: ThemePreference;
  settings: SettingsRepository;
  children: ReactNode;
}) {
  const [preference, setPreference] = useState(initial);

  useLayoutEffect(
    () =>
      followTheme(document.documentElement, preference, matchMedia('(prefers-color-scheme: dark)')),
    [preference],
  );

  const choose = useCallback(
    (next: ThemePreference) => {
      setPreference(next);
      settings.set('theme', next).catch((error: unknown) => {
        logger.warn('Settings: could not save the theme', error);
      });
    },
    [settings],
  );

  const value = useMemo(() => ({ preference, choose }), [preference, choose]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** The theme choice and the way to change it, for the settings page. */
export function useTheme(): ThemeChoice {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme needs a ThemeProvider above it.');
  return value;
}
