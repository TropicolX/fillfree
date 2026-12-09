import type { Found } from '../../agent/policy';
import type { Assessment } from '../../questions/assessment';

/*
 * An assessment's name, said the same way everywhere it's shown (DESIGN 6, "An assessment"): the
 * panel's list of what's left, the agent's card where it stopped for one, and the queue's row.
 */

/** Each kind's one name, and its name for more than one. */
const NAMES: Record<Assessment, { one: string; many: string }> = {
  test: { one: 'a test of what you know', many: 'tests of what you know' },
  'take-home': { one: 'a take-home task', many: 'take-home tasks' },
  timed: { one: 'a timed test', many: 'timed tests' },
  recorded: { one: 'an answer to record', many: 'answers to record' },
};

/** What the person does with one: "Answer it", "Do it", "Record it". */
const DO_IT: Record<Assessment, string> = {
  test: 'Answer it',
  'take-home': 'Do it',
  timed: 'Do it',
  recorded: 'Record it',
};

/** One kind's name: "a timed test". */
export const nameOf = (assessment: Assessment) => NAMES[assessment].one;

/**
 * Every one found, each kind named once in the order it was first found, with a count where it
 * comes more than once: "a timed test", "a timed test and 2 answers to record".
 */
export function named(found: readonly Pick<Found, 'assessment'>[]): string {
  const counts = new Map<Assessment, number>();
  for (const { assessment } of found) counts.set(assessment, (counts.get(assessment) ?? 0) + 1);
  const each = [...counts].map(([kind, count]) =>
    count === 1 ? NAMES[kind].one : `${String(count)} ${NAMES[kind].many}`,
  );
  const last = each.pop() ?? '';
  return each.length === 0 ? last : `${each.join(', ')} and ${last}`;
}

/** The agent's status where it stopped for them: "This page has a timed test. Do it, then carry on." */
export function stoppedFor(found: readonly Found[]): string {
  const [only, ...more] = found;
  const doIt = only !== undefined && more.length === 0 ? DO_IT[only.assessment] : 'Do them';
  return `This page has ${named(found)}. ${doIt}, then carry on.`;
}
