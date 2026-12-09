import type { Settings } from '../storage/settings';

export type ThemePreference = Settings['theme'];
export type Theme = 'light' | 'dark';

/** The theme to show: the user's choice, or the system's when they chose "system". */
export function resolveTheme(preference: ThemePreference, systemPrefersDark: boolean): Theme {
  if (preference === 'system') return systemPrefersDark ? 'dark' : 'light';
  return preference;
}

/** Applies `theme` to a page's root element or an overlay's shadow host (tokens.css reads it). */
export function applyTheme(element: { dataset: DOMStringMap }, theme: Theme): void {
  element.dataset['theme'] = theme;
}

interface MediaQuery {
  readonly matches: boolean;
  addEventListener(type: 'change', listener: () => void): void;
  removeEventListener(type: 'change', listener: () => void): void;
}

/**
 * Keeps `element` on the right theme, following the system while the preference is "system".
 * Returns a function that stops following.
 */
export function followTheme(
  element: { dataset: DOMStringMap },
  preference: ThemePreference,
  media: MediaQuery,
): () => void {
  const update = () => {
    applyTheme(element, resolveTheme(preference, media.matches));
  };
  update();
  media.addEventListener('change', update);
  return () => {
    media.removeEventListener('change', update);
  };
}
