import { companyKey } from '../jobs/match';
import type { SettingsRepository } from '../storage/settings';

/*
 * What the person chose where an employer asks them not to use AI (SPEC 2.4: "the choice is
 * remembered for that company"): to write their answers themselves, or to use their AI anyway.
 * It's kept by company, as `companyKey` reads its name, so "Practice Studio, Inc." and "Practice
 * Studio" share one choice, and the company's next application follows it.
 */

/** Write them myself, or use my AI anyway. */
export const NO_AI_CHOICES = ['myself', 'their-ai'] as const;
export type NoAiChoice = (typeof NO_AI_CHOICES)[number];

/** The longest company key kept, as settings keys are. */
const LONGEST = 200;

/** Where the choices are kept. */
type Kept = Pick<SettingsRepository, 'get' | 'update'>;

/** A company's key, as its choice is kept under; nothing where its name has no words. */
const keyFor = (company: string): string | undefined => {
  const key = companyKey(company).slice(0, LONGEST);
  return key === '' ? undefined : key;
};

/** What they chose at a company; nothing where they haven't chosen there. */
export async function noAiChoiceAt(
  settings: Kept,
  company: string,
): Promise<NoAiChoice | undefined> {
  const key = keyFor(company);
  if (key === undefined) return undefined;
  // Their own key only: "Constructor GmbH" is "constructor", which every object has.
  const chosen = await settings.get('noAiChoices');
  return Object.hasOwn(chosen, key) ? chosen[key] : undefined;
}

/**
 * Keeps what they chose at a company, for its next application: whether it was kept, as it isn't
 * for a name with no words.
 */
export async function keepNoAiChoice(
  settings: Kept,
  company: string,
  choice: NoAiChoice,
): Promise<boolean> {
  const key = keyFor(company);
  if (key === undefined) return false;
  await settings.update('noAiChoices', (chosen) => ({ ...chosen, [key]: choice }));
  return true;
}
