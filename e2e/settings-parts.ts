import type { Locator, Page } from '@playwright/test';

/** The tile of one of Settings' parts, by its name ("Applying"). */
export const part = (page: Page, name: string): Locator =>
  page
    .getByRole('navigation', { name: 'Parts of Settings' })
    .getByRole('link', { name, exact: true });
