import type { Locator, Page } from '@playwright/test';

/** The tile of one of Settings' parts, by the part's name ("Applying"), which its own starts with. */
export const part = (page: Page, name: string): Locator =>
  page
    .getByRole('navigation', { name: 'Parts of Settings' })
    .getByRole('link', { name: new RegExp(`^${name}( |$)`, 'u') });
