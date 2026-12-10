import { expect } from 'vitest';
import { page } from 'vitest/browser';
import type { Step } from '../report/report';

/**
 * For a browser test: the way to report an error is beside it, its code and "Report it", which
 * opens the error's report in a tab of its own.
 */
export async function expectReportIt(code: string, step: Step) {
  const link = page.getByRole('link', { name: 'Report it' });
  await expect.element(link).toHaveAttribute('href', `#/report?code=${code}&step=${step}`);
  await expect.element(link).toHaveAttribute('target', '_blank');
  expect(link.element().parentElement?.textContent).toBe(`Code ${code} · Report it`);
}
