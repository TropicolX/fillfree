import { expect } from 'vitest';
import { page, userEvent } from 'vitest/browser';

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
