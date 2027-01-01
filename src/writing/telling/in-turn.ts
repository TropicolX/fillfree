import { themeOf } from '../../questions/themes';
import type { SettingsRepository } from '../../storage/settings';
import type { Checked } from '../checked';
import type { Answering } from '../write';
import { tellsStory } from './tell';

/** The most shapes kept of a kind of question: enough to know which they've gone longest without. */
const MOST_KEPT = 6;

/**
 * An answer written with the shapes their earlier ones of its kind were told in, and the shape it's
 * told in kept for the next (SPEC 4.14: "a person's next answer of a kind has another"). Where the
 * settings can't be read or kept, it's written all the same.
 */
export async function inTurn(
  settings: Pick<SettingsRepository, 'get' | 'update'>,
  answering: Answering,
  write: (answering: Answering) => Promise<Checked | undefined>,
): Promise<Checked | undefined> {
  if (!tellsStory(answering)) return write(answering);
  const kind = themeOf(answering.question)?.id ?? 'any';
  const told = await settings.get('shapesTold').catch(() => undefined);
  const used = told?.[kind] ?? [];
  const checked = await write({ ...answering, shown: { ...answering.shown, used } });
  const shape = checked?.ok === true ? checked.shape : undefined;
  if (shape !== undefined) {
    await settings
      .update('shapesTold', (all) => ({
        ...all,
        [kind]: [...(all[kind] ?? []), shape].slice(-MOST_KEPT),
      }))
      .catch(() => undefined);
  }
  return checked;
}
