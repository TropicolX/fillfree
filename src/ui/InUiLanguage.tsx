import type { ReactNode } from 'react';
import { I18nProvider } from 'react-aria-components';

/** The language fillfree's pages are written in, as their `<html lang>` says. */
export const UI_LOCALE = 'en-GB';

/**
 * A page in fillfree's language throughout: React Aria's own words ("Dismiss", "Show
 * suggestions") follow it, where they'd otherwise follow the browser's.
 */
export function InUiLanguage({ children }: { children: ReactNode }) {
  return <I18nProvider locale={UI_LOCALE}>{children}</I18nProvider>;
}
