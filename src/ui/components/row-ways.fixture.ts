import { type Locator, page, userEvent } from 'vitest/browser';

/**
 * For a browser test of a row's second way on (`row-ways.module.css`): how much of it shows, its
 * own opacity times that of every box round it.
 */
export const seen = (at: Element | null): number =>
  at === null ? 1 : Number(getComputedStyle(at).opacity) * seen(at.parentElement);

/** What a tap at its middle lands on. */
export function tapped(at: Element): Element | null {
  const box = at.getBoundingClientRect();
  return document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
}

/**
 * Presses a way that shows only while its row is in use as a pointer does: on the row first, so
 * it shows and takes the press. Playwright looks at what's under the press before it moves there.
 */
export async function pressInRow(
  way: Locator,
  row: 'listitem' | 'row' = 'listitem',
): Promise<void> {
  await userEvent.hover(page.getByRole(row).filter({ has: way }));
  await userEvent.click(way);
}
