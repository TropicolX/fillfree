import { expect } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { motionEnds } from '../../ui/browser-test-motion';

/*
 * The menu at the end of a capture card's title line (DESIGN 7, "One way past a capture card"),
 * which holds its rarer ways past the question.
 */

/** The menu's button, by its name. */
export const more = () => page.getByRole('button', { name: 'More for this question' });

/** Picks one of the card's rarer ways from its menu. */
export async function fromMenu(name: string) {
  await userEvent.click(more());
  await userEvent.click(page.getByRole('menuitem', { name }));
}

/** What the card's menu offers, opened and closed again: nothing where it has no menu. */
export async function inMenu(): Promise<string[]> {
  if (more().query() === null) return [];
  await userEvent.click(more());
  await expect.element(page.getByRole('menu')).toBeVisible();
  const items = page.getByRole('menuitem').elements();
  const words = items.map((item) => item.textContent);
  await userEvent.keyboard('{Escape}');
  await expect.element(page.getByRole('menu')).not.toBeInTheDocument();
  return words;
}

/**
 * Opens the card's menu and expects it over the whole of the line it lies on: from above the tops
 * of its letters, not from halfway down them. `question` is the line's words.
 */
export async function expectMenuCoversLine(question: string) {
  await userEvent.click(more());
  await expect.element(page.getByRole('menu')).toBeVisible();
  // As it's laid out, not where its way in has moved it.
  await motionEnds();
  const line = page.getByText(question, { exact: true }).element();
  const words = document.createRange();
  words.selectNodeContents(line);
  const [first] = words.getClientRects();
  const pen = document.createElement('canvas').getContext('2d');
  if (first === undefined || pen === null) throw new Error('The line can’t be measured.');
  pen.font = getComputedStyle(line).font;
  const { fontBoundingBoxAscent, actualBoundingBoxAscent } = pen.measureText(question);
  const letters = first.top + fontBoundingBoxAscent - actualBoundingBoxAscent;
  const menu = page.getByRole('menu').element().parentElement?.getBoundingClientRect();
  expect(menu?.top).toBeLessThanOrEqual(letters);
  // Under its mark all the same: it covers none of the target.
  expect(menu?.top).toBeGreaterThanOrEqual(more().element().getBoundingClientRect().bottom - 0.5);
}
