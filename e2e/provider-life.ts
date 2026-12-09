import type { Page } from '@playwright/test';
import { expect } from './fixtures';
import { putSetting, storedSetting } from './onboarding-steps';
import { readStore } from './storage';

/** The names of the keys and tokens kept, never the keys. */
export const secretsKept = async (page: Page): Promise<unknown> =>
  (await readStore(page, 'fillfree-secrets', 'secrets')) ?? [];

/**
 * A connected AI's life in settings (SPEC 4.1: every provider can be "tested with a 'test
 * connection' button, switched and removed"), for the one connection there is. It's listed by
 * `name`, in use. "Test it" sends it one more request, by the count `requests` gives of what its
 * stand-in has had, and says it answered. With a second AI beside it, never asked anything, it's
 * switched away from and back to. Then it's removed, asked first, and what was kept for it goes
 * too, all but what `leaves` names. The ChatGPT plan isn't removed but signed out of (`signOut`),
 * which is asked its own way.
 */
export async function livesInSettings(
  page: Page,
  extensionId: string,
  {
    name,
    requests,
    signOut = false,
    leaves = [],
  }: {
    name: string;
    requests: () => number | Promise<number>;
    signOut?: boolean;
    leaves?: string[];
  },
): Promise<void> {
  const made = (await storedSetting(page, 'aiConnections')) as { id: string; kind: string }[];
  expect(made).toHaveLength(1);
  const [mine] = made;
  if (mine === undefined) throw new Error('Nothing is connected.');
  const other =
    mine.kind === 'lm-studio'
      ? { id: 'ollama', kind: 'ollama', name: 'Ollama', baseUrl: 'http://localhost:11434/v1' }
      : {
          id: 'lm-studio',
          kind: 'lm-studio',
          name: 'LM Studio',
          baseUrl: 'http://localhost:1234/v1',
        };
  await putSetting(page, 'aiConnections', [
    ...made,
    {
      id: other.id,
      kind: other.kind,
      model: 'a-model-never-asked',
      baseUrl: other.baseUrl,
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 8000 },
    },
  ]);

  // Listed by its name, and in use: the first connected is.
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings`);
  const rows = page.getByRole('region', { name: 'Your AI' }).getByRole('listitem');
  const row = rows.filter({ has: page.getByText(name, { exact: true }) });
  const otherRow = rows.filter({ has: page.getByText(other.name, { exact: true }) });
  await expect(row).toContainText('In use');

  // Tested: "Test it" sends it one more request, and says it answered.
  const before = await requests();
  await row.getByRole('button', { name: 'Test it' }).click();
  await expect(row).toContainText(/It answered in (under a second|\d+\.\d seconds)\./);
  expect(await requests()).toBe(before + 1);

  // Switched: away from it, and back.
  await otherRow.getByRole('button', { name: 'Use this one' }).click();
  await expect(otherRow).toContainText('In use');
  await expect.poll(() => storedSetting(page, 'defaultConnection')).toBe(other.id);
  await row.getByRole('button', { name: 'Use this one' }).click();
  await expect(row).toContainText('In use');
  await expect.poll(() => storedSetting(page, 'defaultConnection')).toBe(mine.id);

  // Removed: asked first, then gone with what was kept for it, and the other takes over.
  const [press, asks] = signOut
    ? (['Sign out', 'Sign out of ChatGPT?'] as const)
    : (['Remove', 'Remove this AI?'] as const);
  await row.getByRole('button', { name: press }).click();
  await page.getByRole('dialog', { name: asks }).getByRole('button', { name: press }).click();
  await expect(rows).toHaveCount(1);
  await expect(otherRow).toContainText('In use');
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({ id: other.id }),
  ]);
  expect(await secretsKept(page)).toEqual(leaves);
}
