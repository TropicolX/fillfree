import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { logger } from '../lib/logger';
import type { SettingsRepository } from '../storage/settings';
import { followTheme, type ThemePreference } from '../ui/theme';

interface ThemeChoice {
  preference: ThemePreference;
  /** Shows it at once and saves it; rejects, the last one back, where it doesn't save. */
  choose: (preference: ThemePreference) => Promise<void>;
}

const ThemeContext = createContext<ThemeChoice | null>(null);

/** How long a page waits for the theme that's saved, before it's drawn in the system's. */
const THEME_WAIT_MS = 200;

/**
 * The theme a page is first drawn in: the one saved, or the system's where it can't be read or takes
 * so long to read that the page would stay blank meanwhile. `saved` is the one saved, once it's read.
 */
export async function firstTheme(
  settings: Pick<SettingsRepository, 'get'>,
): Promise<{ initial: ThemePreference; saved: Promise<ThemePreference> }> {
  const saved = settings.get('theme').catch((): ThemePreference => 'system');
  const late = new Promise<ThemePreference>((resolve) => {
    setTimeout(resolve, THEME_WAIT_MS, 'system');
  });
  return { initial: await Promise.race([saved, late]), saved };
}

/**
 * Holds the theme choice: applies it before paint, follows the system while it's "system", and
 * saves a new choice to settings. With `saved`, the one saved takes its place once it's read, where
 * the page was drawn before it was.
 */
export function ThemeProvider({
  initial,
  saved,
  settings,
  children,
}: {
  initial: ThemePreference;
  saved?: Promise<ThemePreference>;
  settings: Pick<SettingsRepository, 'set'>;
  children: ReactNode;
}) {
  const [preference, setPreference] = useState(initial);

  useLayoutEffect(
    () =>
      followTheme(document.documentElement, preference, matchMedia('(prefers-color-scheme: dark)')),
    [preference],
  );

  // What's saved, and the latest choice: one that doesn't save goes back to what last did, only
  // while it's still the latest.
  const kept = useRef(initial);
  const latest = useRef(0);
  const choose = useCallback(
    async (next: ThemePreference) => {
      const mine = ++latest.current;
      setPreference(next);
      try {
        await settings.set('theme', next);
        kept.current = next;
      } catch (error) {
        logger.warn('Settings: could not save the theme', error);
        if (latest.current === mine) setPreference(kept.current);
        throw error;
      }
    },
    [settings],
  );

  useEffect(() => {
    void saved?.then((read) => {
      // A choice made meanwhile is the newer one.
      if (latest.current > 0) return;
      kept.current = read;
      setPreference(read);
    });
  }, [saved]);

  const value = useMemo(() => ({ preference, choose }), [preference, choose]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

/** The theme choice and the way to change it, for the settings page. */
export function useTheme(): ThemeChoice {
  const value = useContext(ThemeContext);
  if (!value) throw new Error('useTheme needs a ThemeProvider above it.');
  return value;
}
