import { describe, expect, it } from 'vitest';
import { checkedAnswer } from '../writing/checked';
import { askedOf, typedOnCard, type Answering } from '../writing/write';
import { SAMPLE_QUESTIONS, type SampleQuestion } from './sample-set';
import { wordsIn, type Rule } from './rules';

/*
 * SPEC 4.14's rules, on `SAMPLE_QUESTIONS`: each rule a question or the hint under it sets
 * is read, a draft that breaks it is caught by the check every draft goes through, and so is one
 * over its field's limit.
 */

/** The rules the set's questions set, by how each question starts; the rest set none. */
const RULES: Readonly<Record<string, readonly Rule[]>> = {
  'In 150 words or fewer, describe a time': [{ kind: 'most-words', count: 150 }],
  'What draws you to Northwind?': [
    { kind: 'fewest-sentences', count: 3 },
    { kind: 'most-sentences', count: 4 },
  ],
  'Why do you want to join Harbour Ferries': [{ kind: 'most-words', count: 300 }],
  'In 3-5 sentences, describe your PhD research.': [
    { kind: 'fewest-sentences', count: 3 },
    { kind: 'most-sentences', count: 5 },
  ],
  'In 1–2 sentences, describe your master’s or PhD program': [
    { kind: 'fewest-sentences', count: 1 },
    { kind: 'most-sentences', count: 2 },
  ],
};
const rulesSet = (asked: string) =>
  Object.entries(RULES).find(([start]) => asked.startsWith(start))?.[1] ?? [];

/** The set's questions a draft is written for: those asked in words, not chosen from a list. */
const WRITTEN = SAMPLE_QUESTIONS.filter(({ field }) => field === 'text' || field === 'longText');

const answering = ({ asked, hint }: SampleQuestion, maxLength?: number): Answering => ({
  question: asked,
  ...(hint === undefined ? {} : { hint }),
  ...(maxLength === undefined ? {} : { maxLength }),
  entry: typedOnCard('I wrote the crew guide for the spring timetable.'),
});

/** A made-up sentence, with no figure in it. */
const SENTENCE = 'I wrote the guide for the crew.';

/** A draft of so many sentences as the model gives it: a passage for each part of the question. */
function draftOf(to: Answering, sentences: number): string[] {
  const parts = askedOf(to).parts.length;
  expect(sentences).toBeGreaterThanOrEqual(parts);
  const passages: string[][] = Array.from({ length: parts }, () => []);
  for (let at = 0; at < sentences; at++) passages[at % parts]?.push(SENTENCE);
  return passages.map((passage) => passage.join(' '));
}

/** What the check makes of a draft of so many sentences: the kinds of the rules it breaks. */
function brokenKinds(to: Answering, sentences: number): string[] {
  const checked = checkedAnswer({ parts: draftOf(to, sentences) }, to);
  if (!checked.ok) throw new Error(`not taken: ${checked.why}`);
  return checked.broken.map(({ rule }) => rule.kind);
}

/** How many sentences break a rule, where a draft can: a least of one, any draft keeps. */
function breaking(rule: Rule, parts: number): number | undefined {
  if (rule.kind === 'most-sentences') return rule.count + 1;
  if (rule.kind === 'fewest-sentences') return rule.count - 1 >= parts ? rule.count - 1 : undefined;
  if (rule.kind === 'most-words') return Math.ceil((rule.count + 1) / wordsIn(SENTENCE).length);
  throw new Error(`no rule of this kind in the set: ${rule.kind}`);
}

describe('rules on the sample questions', () => {
  it('reads every rule a question or the hint under it sets, and none where neither does', () => {
    for (const question of SAMPLE_QUESTIONS) {
      expect(askedOf(answering(question)).rules, question.asked).toEqual(rulesSet(question.asked));
    }
  });

  it('has a question in the set for each rule, so none is there unchecked', () => {
    for (const start of Object.keys(RULES)) {
      expect(SAMPLE_QUESTIONS.filter(({ asked }) => asked.startsWith(start))).toHaveLength(1);
    }
  });

  it('catches a draft that breaks each rule, as every draft is checked', () => {
    const caught: string[] = [];
    for (const question of WRITTEN) {
      const to = answering(question);
      const { parts } = askedOf(to);
      for (const rule of rulesSet(question.asked)) {
        const sentences = breaking(rule, parts.length);
        if (sentences === undefined) continue;
        expect(brokenKinds(to, sentences), question.asked).toContain(rule.kind);
        caught.push(`${question.asked.slice(0, 30)}: ${rule.kind}`);
      }
    }
    // Every rule a draft can break: all but the least of one in "In 1–2 sentences".
    expect(caught).toHaveLength(7);
  });

  it('lets a draft that keeps them all through, with nothing said', () => {
    for (const question of WRITTEN) {
      const to = answering(question);
      const fewest = rulesSet(question.asked).flatMap((rule) =>
        rule.kind === 'fewest-sentences' ? [rule.count] : [],
      );
      const sentences = Math.max(askedOf(to).parts.length, ...fewest);
      expect(brokenKinds(to, sentences), question.asked).toEqual([]);
    }
  });

  it('catches a draft over its field’s limit, on every question in the set written in words', () => {
    // The set keeps no field's limit, as a form sets one in its markup: each is given one here.
    const LIMIT = 400;
    expect(WRITTEN).toHaveLength(36);
    for (const question of WRITTEN) {
      const to = answering(question, LIMIT);
      const sentences = Math.ceil((LIMIT + 1) / SENTENCE.length);
      expect(brokenKinds(to, sentences), question.asked).toContain('most-characters');
    }
  });
});
