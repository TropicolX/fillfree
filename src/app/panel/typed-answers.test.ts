import { describe, expect, it } from 'vitest';
import type { Step } from '../../engine/plan';
import type { Field } from '../../page/snapshot/fields';
import { leftOnTabs, theirsIn, typedIn } from './typed-answers';

/* The answers typed on a form's own page, offered to keep once the person sent it themselves. */

let ids = 0;
const field = (label: string, more: Partial<Field> = {}): Field => ({
  id: `e${String((ids += 1))}`,
  kind: 'text',
  label,
  group: '',
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
  ...more,
});

const SPONSOR = 'Will you need visa sponsorship?';
const WHY = 'Why do you want to work at Harbourline?';
const START = 'When could you start?';

const sponsor: Step = {
  field: field(SPONSOR),
  topic: 'visa-sponsorship',
  by: 'person',
  why: 'never-guessed',
};
const why: Step = { field: field(WHY, { kind: 'longText' }), topic: 'question', by: 'model' };
const start: Step = { field: field(START), topic: 'start-date', by: 'person', why: 'missing' };

describe('the questions that were the person’s on a form', () => {
  it('are the ones its cards ask: never guessed, missing from the profile, or open', () => {
    const name: Step = {
      field: field('Full name'),
      topic: 'full-name',
      by: 'code',
      from: 'profile',
      fit: { kind: 'text', text: 'Ama Mensah', sure: true },
    };
    const filled: Step = { field: field('Email'), topic: 'email', by: 'nobody', why: 'filled' };
    const resume: Step = {
      field: field('Resume', { kind: 'file' }),
      topic: 'resume',
      by: 'upload',
    };

    expect(theirsIn([name, sponsor, filled, why, resume, start])).toEqual([
      { question: SPONSOR, topic: 'visa-sponsorship' },
      { question: WHY, topic: 'question' },
      { question: START, topic: 'start-date' },
    ]);
  });

  it('take in one an answer kept from an earlier form fills, not one the saved answers fill', () => {
    const kept: Step = {
      field: field(SPONSOR),
      topic: 'visa-sponsorship',
      by: 'code',
      from: 'saved',
      fit: { kind: 'text', text: 'No', sure: true },
      kept: {},
    };
    const saved: Step = {
      field: field('Are you legally allowed to work here?'),
      topic: 'work-authorization',
      by: 'code',
      from: 'saved',
      fit: { kind: 'text', text: 'Yes', sure: true },
    };

    // Changed on the page, it's offered in place of the one kept.
    expect(theirsIn([kept, saved])).toEqual([
      { question: SPONSOR, topic: 'visa-sponsorship', put: 'No' },
    ]);
  });

  it('leave out what a card’s answer wouldn’t be kept under: an assessment, a file, a tick, shared words', () => {
    const steps: Step[] = [
      {
        field: field('What is 12 x 12?'),
        topic: 'question',
        by: 'person',
        why: 'assessment',
        assessment: 'test',
      },
      { field: field('Portfolio', { kind: 'file' }), topic: 'unknown', by: 'model' },
      { field: field('I agree to the terms', { kind: 'checkbox' }), topic: 'unknown', by: 'model' },
      { field: field('Line 2'), topic: 'unknown', by: 'model' },
      { field: field('Line 2'), topic: 'unknown', by: 'model' },
      sponsor,
    ];

    expect(theirsIn(steps)).toEqual([{ question: SPONSOR, topic: 'visa-sponsorship' }]);
  });
});

describe('what’s offered of an application sent by hand', () => {
  const theirs = theirsIn([sponsor, why, start]);

  it('leaves out what a kept answer put in, with this company’s name, and offers it changed', () => {
    const swapped = 'I want to crew Harbourline’s night crossings.';
    const kept: Step = {
      field: field(WHY, { kind: 'longText' }),
      topic: 'question',
      by: 'code',
      from: 'saved',
      fit: { kind: 'text', text: swapped, sure: true },
      kept: { company: 'Harbour Ferries' },
    };
    const before = [{ question: WHY, words: 'I want to crew Harbour Ferries’ night crossings.' }];

    expect(typedIn(theirsIn([kept]), [{ question: WHY, answer: swapped }], before)).toEqual([]);
    const changed = 'I want to crew the night crossings to the islands.';
    expect(typedIn(theirsIn([kept]), [{ question: WHY, answer: changed }], before)).toEqual([
      { question: WHY, topic: 'question', words: changed, last: before[0]?.words },
    ]);
  });

  it('is each answer it was sent with to a question of theirs, in the form’s order, trimmed', () => {
    const sent = [
      { question: 'Full name', answer: 'Ama Mensah' },
      { question: `${WHY} *`, answer: '  I grew up by the ferry slips.  ' },
      { question: SPONSOR, answer: 'No' },
      { question: START, answer: '' },
    ];

    expect(typedIn(theirs, sent, [])).toEqual([
      { question: WHY, topic: 'question', words: 'I grew up by the ferry slips.' },
      { question: SPONSOR, topic: 'visa-sponsorship', words: 'No' },
    ]);
  });

  it('leaves out one kept in the same words, and says what was kept where it differs', () => {
    const sent = [
      { question: SPONSOR, answer: 'no' },
      { question: START, answer: 'In two weeks' },
    ];
    const kept = [
      { question: 'will you need visa sponsorship', words: 'No.' },
      { question: START, words: 'At once' },
    ];

    expect(typedIn(theirs, sent, kept)).toEqual([
      { question: START, topic: 'start-date', words: 'In two weeks', last: 'At once' },
    ]);
  });

  it('offers a question once, where the form sent it twice', () => {
    const sent = [
      { question: SPONSOR, answer: 'No' },
      { question: SPONSOR, answer: 'Yes' },
    ];

    expect(typedIn(theirs, sent, [])).toEqual([
      { question: SPONSOR, topic: 'visa-sponsorship', words: 'No' },
    ]);
  });
});

describe('what was the person’s on each tab’s form', () => {
  it('adds what each look at the same form finds, and starts afresh at another', () => {
    const left = leftOnTabs();
    const [first, second] = theirsIn([sponsor, why]);
    if (first === undefined || second === undefined) throw new Error('Two questions are theirs.');

    left.note(7, { form: 'https://jobs.example/apply', theirs: [first] });
    left.note(7, { form: 'https://jobs.example/apply', theirs: [first, second] });
    left.note(8, { form: 'https://jobs.example/other', theirs: [second] });

    expect(left.on(7)?.theirs).toEqual([first, second]);
    left.note(7, { form: 'https://jobs.example/next', theirs: [] });
    expect(left.on(7)?.theirs).toEqual([]);
    expect(left.on(8)?.theirs).toEqual([second]);
    expect(left.on(9)).toBeUndefined();
  });
});
