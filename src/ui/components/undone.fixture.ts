import { expect } from 'vitest';
import { page } from 'vitest/browser';

/**
 * For a browser test: presses the "Undo" of the toast showing, and gives what's said once that
 * toast has gone: "It’s back." where it's undone, nothing where nothing was.
 */
export async function saidOnceUndone(): Promise<string> {
  const undo = page.getByRole('button', { name: 'Undo' });
  await undo.click();
  await expect.element(undo).not.toBeInTheDocument();
  // What's said of it comes a moment after the toast has gone.
  await new Promise((done) => setTimeout(done, 200));
  const region = page.getByRole('region', { name: 'notifications' }).elements()[0];
  return region?.textContent ?? '';
}
