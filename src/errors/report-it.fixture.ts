import { expect } from 'vitest';
import { page } from 'vitest/browser';
import type { SiteName, Step } from '../report/report';
import { DOT } from '../lib/text';

/**
 * For a browser test: the way to report an error is beside it, its code and "Report it", which
 * opens the error's report, with the site where there's one, in a tab of its own.
 */
export async function expectReportIt(code: string, step: Step, site?: SiteName) {
  const link = page.getByRole('link', { name: 'Report it' });
  // As an address writes it: a space in "another site" is a plus.
  const at = site === undefined ? '' : `&site=${site.replace(' ', '+')}`;
  await expect.element(link).toHaveAttribute('href', `#/report?code=${code}${at}&step=${step}`);
  await expect.element(link).toHaveAttribute('target', '_blank');
  expect(link.element().parentElement?.textContent).toBe(`Code ${code}${DOT}Report it`);
}
