import { describe, expect, it } from 'vitest';
import { STARTER_EMPLOYERS } from '../feed/starter';
import { QUESTION_KINDS } from './kind-names';
import { SAMPLE_QUESTIONS } from './sample-set';

/* `SAMPLE_QUESTIONS`, held to what it's for. */

const LISTS = new Set(['select', 'choice', 'checkboxes']);
const textOf = ({ asked, hint = '', options = [] }: (typeof SAMPLE_QUESTIONS)[number]) =>
  [asked, hint, ...options].join('\n');

describe('the set of sample questions', () => {
  it('is about 50, each asked once, across every kind and in more than one language', () => {
    expect(SAMPLE_QUESTIONS.length).toBeGreaterThanOrEqual(45);
    expect(SAMPLE_QUESTIONS.length).toBeLessThanOrEqual(60);
    const asked = SAMPLE_QUESTIONS.map(({ asked }) => asked.toLowerCase());
    expect(new Set(asked).size).toBe(asked.length);
    expect(new Set(SAMPLE_QUESTIONS.map(({ kind }) => kind))).toEqual(new Set(QUESTION_KINDS));
    expect(new Set(SAMPLE_QUESTIONS.map(({ language }) => language))).toEqual(
      new Set(['en', 'de', 'es', 'fr']),
    );
  });

  it('gives the choices of a list, and none for a question answered in words', () => {
    for (const question of SAMPLE_QUESTIONS) {
      expect(question.asked.trim()).not.toBe('');
      expect((question.options?.length ?? 0) > 0, question.asked).toBe(LISTS.has(question.field));
    }
  });

  it('names no employer whose board fillfree reads, as every name in it is made up', () => {
    const names = STARTER_EMPLOYERS.flatMap(({ name, company }) => [name, company]);
    for (const question of SAMPLE_QUESTIONS) {
      const text = textOf(question).toLowerCase();
      const named = names.filter((name) =>
        new RegExp(`\\b${name.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(text),
      );
      expect(named, question.asked).toEqual([]);
    }
  });
});
