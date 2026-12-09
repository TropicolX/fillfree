import { describe, expect, it } from 'vitest';
import type { Standing } from '../bank/standing';
import type { Field } from '../page/snapshot/fields';
import { kindFromWording } from '../questions/kinds';
import { SAMPLE_QUESTIONS } from '../questions/sample-set';
import { askedInAnotherLanguage, isNeverGuessed, type NeverGuessed } from './classify';
import { fitWords } from './fit';
import { plan, type Step } from './plan';
import { listCouldTake, savedWords } from './saved-fit';
import { QUESTION_SET } from './question-set';
import { ASKED_IN_OTHER_LANGUAGES } from './question-set-languages';

/* SPEC 2.4's never-guessed questions, as forms in fillfree's other languages ask them. */

const field = (label: string, hint = ''): Field => ({
  id: 'e1',
  kind: 'text',
  label,
  group: '',
  hint,
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
});

/** A saved answer to every topic that takes one, each of which a box for words would take. */
const saved: Standing[] = [
  { topic: 'work', country: 'DE', choice: 'yes' },
  { topic: 'elsewhere', choice: 'sponsor' },
  { topic: 'moving', choice: 'yes' },
  { topic: 'start', choice: 'two-weeks', date: null },
  {
    topic: 'salary',
    choice: 'range',
    range: { currency: 'EUR', min: 60_000, max: 70_000, per: 'year' },
  },
  { topic: 'gender', choice: 'woman' },
  { topic: 'ethnicity', choice: 'not-say' },
  { topic: 'disability', choice: 'no' },
  { topic: 'veteran', choice: 'no' },
];

const stepFor = (label: string, hint = ''): Step | undefined =>
  plan([field(label, hint)], { profile: undefined, saved, workIn: ['DE'], jobIn: ['DE'] })[0];

/** A hint in English, as a form in another language can give one, longer than its question. */
const HINT =
  'Please answer yes or no. We are an equal opportunity employer and we consider every ' +
  'applicant for this role, whatever their answer.';

const neverGuessed = ASKED_IN_OTHER_LANGUAGES.flatMap(([asked, , topic]) =>
  isNeverGuessed(topic) ? [[asked, topic] as const] : [],
);
const english = QUESTION_SET.filter((question) => !ASKED_IN_OTHER_LANGUAGES.includes(question));

describe('a never-guessed question asked in another language', () => {
  it('is the person’s, never a model’s, nor a saved answer in English words', () => {
    const notTheirs = neverGuessed
      .map(([asked]) => ({ asked, step: stepFor(asked) }))
      .filter(({ step }) => step?.by !== 'person' || step.why !== 'never-guessed')
      .map(
        ({ asked, step }) =>
          `${asked}: ${step?.by === 'code' ? fitWords(step.fit) : String(step?.by)}`,
      );

    expect(neverGuessed.length).toBeGreaterThan(60);
    expect(notTheirs).toEqual([]);
  });

  it('is the person’s though its hint is in English and longer than it', () => {
    const notTheirs = neverGuessed
      .filter(([asked]) => stepFor(asked, HINT)?.by !== 'person')
      .map(([asked]) => asked);

    expect(notTheirs).toEqual([]);
  });

  it('opens no list for a saved answer, and has none to say', () => {
    const offered = neverGuessed.filter(([asked, topic]: readonly [string, NeverGuessed]) => {
      const list = { ...field(asked), kind: 'select' as const };
      return (
        listCouldTake(list, topic, saved, ['DE'], ['DE']) ||
        savedWords(list, topic, saved, ['DE'], ['DE']) !== undefined
      );
    });

    expect(offered).toEqual([]);
  });

  it('is sorted as sensitive, with no request', () => {
    const otherwise = neverGuessed
      .map(([asked]) => [asked, kindFromWording(asked)] as const)
      .filter(([, kind]) => kind !== 'sensitive');

    expect(otherwise).toEqual([]);
  });

  it('leaves an English one its saved answer, a label too short to tell its language by too', () => {
    const counted = english.filter(([asked]) => askedInAnotherLanguage(field(asked)));
    // `SAMPLE_QUESTIONS`' English too, with their hints and choices, where "U.S." isn't Dutch.
    const sample = SAMPLE_QUESTIONS.filter(({ language }) => language === 'en').flatMap(
      ({ asked, hint = '', options = [] }) =>
        [asked, ...options].filter((label) => askedInAnotherLanguage(field(label, hint))),
    );

    expect(counted).toEqual([]);
    expect(sample).toEqual([]);
    expect(stepFor('Veteran Status')).toMatchObject({ by: 'code', from: 'saved' });
    expect(stepFor('Visa sponsorship')).toMatchObject({ by: 'code', from: 'saved' });
    // "Sponsoring" is English as well as German, French and Dutch.
    expect(stepFor('Will you need visa sponsoring?')).toMatchObject({ by: 'code', from: 'saved' });
  });
});
