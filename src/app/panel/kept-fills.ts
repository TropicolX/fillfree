import { fitWords } from '../../engine/fit';
import type { Step } from '../../engine/plan';
import { logger } from '../../lib/logger';
import { keptUnder } from './cards';
import { applicationAt } from './drafts';
import type { PanelServices } from './seen';

/**
 * Each answer kept from an earlier form that a run put in, noted in its application's record, and
 * the application on its entry as one that used it (SPEC 4.14), as a card's answer is noted when
 * it goes in. One after another: the first may make the record the rest go into. One that can't
 * be noted is still in the form.
 */
export async function noteKeptFills(
  records: PanelServices['records'],
  at: { address?: string | undefined; title: string },
  filled: readonly Step[],
  form: readonly Step[],
): Promise<void> {
  const application = applicationAt(at.address, at.title);
  if (records === undefined || application === undefined) return;
  for (const step of filled) {
    const entry = step.by === 'code' ? step.kept?.entryId : undefined;
    const question = keptUnder(step, form);
    if (step.by !== 'code' || entry === undefined || question === undefined) continue;
    await records
      .keep(application, { question, answer: fitWords(step.fit) }, entry)
      .catch((error: unknown) => {
        logger.warn('Panel: a kept answer a run put in wasn’t noted in its application', error);
      });
  }
}
