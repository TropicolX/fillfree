import { describe, expect, it } from 'vitest';
import { checked, type AgentElement } from './action';

/* What the model answers, checked against a made-up page before anything is done. */

const PAGE: AgentElement[] = [
  { id: 'e1', role: 'text', label: 'First name' },
  { id: 'e2', role: 'select', label: 'Country', options: ['Norway', 'Sweden'] },
  { id: 'e3', role: 'button', label: 'Next' },
  { id: 'e4', role: 'text', label: 'Employee ID', locked: true },
  // Never guessed, and no answer saved: the person's alone (SPEC 2.4).
  {
    id: 'e6',
    role: 'choice',
    label: 'Will you need sponsorship?',
    options: ['Yes', 'No'],
    guarded: true,
  },
  // A button that starts a test: the person's to press (SPEC 2.4).
  { id: 'e7', role: 'button', label: 'Start the 30-minute test', guarded: true },
  // The job they're in has no end: left empty, it says so.
  { id: 'e8', role: 'month', label: 'To', answered: true },
];

const step = (action: object) => ({ step: action });

describe('an action the model answers, checked by code', () => {
  it('is allowed where it names what’s there, in the way it can be used', () => {
    for (const action of [
      { action: 'fill', id: 'e1', value: 'Alex' },
      { action: 'fill', id: 'e2', value: 'Sweden' },
      { action: 'click', id: 'e3' },
      { action: 'scroll', direction: 'down' },
      { action: 'go_to', url: 'https://job-boards.greenhouse.io/northwind/jobs/1' },
      { action: 'ask_user', ids: [], question: 'Which of your two resumes should go in?' },
      { action: 'stop', reason: 'The form is filled up to its submit button.' },
    ]) {
      expect(checked(step(action), PAGE)).toEqual({ ok: true, action });
    }
  });

  it('is a wait, with why, where it isn’t an action or names nothing on the page', () => {
    expect(checked({ step: { action: 'submit' } }, PAGE)).toEqual({
      ok: false,
      why: 'That answer was not one of the actions.',
    });
    expect(checked('click e3', PAGE)).toMatchObject({ ok: false });
    expect(checked(step({ action: 'click', id: '#next-button' }), PAGE)).toMatchObject({
      ok: false,
    });
    expect(checked(step({ action: 'click', id: 'e9' }), PAGE)).toEqual({
      ok: false,
      why: 'There is no e9 on this page.',
    });
  });

  it('is a wait where it would change what can’t be changed, fill a button, or pick no choice', () => {
    expect(checked(step({ action: 'fill', id: 'e4', value: '42' }), PAGE)).toEqual({
      ok: false,
      why: "e4 can't be changed.",
    });
    expect(checked(step({ action: 'fill', id: 'e8', value: '2026-01' }), PAGE)).toEqual({
      ok: false,
      why: 'e8 is answered as it is: leave it so.',
    });
    expect(checked(step({ action: 'fill', id: 'e3', value: 'Next' }), PAGE)).toEqual({
      ok: false,
      why: "e3 is a button: it's clicked, not filled.",
    });
    expect(checked(step({ action: 'fill', id: 'e2', value: 'Denmark' }), PAGE)).toEqual({
      ok: false,
      why: '"Denmark" is not one of e2\'s choices.',
    });
  });

  it('is a wait where it would press what starts an assessment, which is the person’s to do', () => {
    expect(checked(step({ action: 'click', id: 'e7' }), PAGE)).toEqual({
      ok: false,
      why: "e7 starts an assessment: it's the person's to do.",
      handOver: PAGE.find(({ id }) => id === 'e7'),
    });
    // A guarded question's fill or click is a wait as it was, handing nothing over.
    expect(checked(step({ action: 'fill', id: 'e6', value: 'No' }), PAGE)).not.toHaveProperty(
      'handOver',
    );
    expect(checked(step({ action: 'click', id: 'e6' }), PAGE)).not.toHaveProperty('handOver');
  });

  it('takes a choice cut short in the model’s view as the one whole choice it starts', () => {
    const consent = `I agree to the processing of my data ${'for this application '.repeat(12)}`;
    const page: AgentElement[] = [
      { id: 'e5', role: 'choice', label: 'Consent', options: [consent, 'I do not agree'] },
    ];
    const cut = `${consent.replace(/\s+/g, ' ').trim().slice(0, 199)}…`;

    expect(checked(step({ action: 'fill', id: 'e5', value: cut }), page)).toEqual({
      ok: true,
      action: { action: 'fill', id: 'e5', value: consent },
    });
    // Cut words two choices start with name neither.
    const twins: AgentElement[] = [
      { id: 'e5', role: 'choice', label: 'Consent', options: [`${consent}A`, `${consent}B`] },
    ];
    expect(checked(step({ action: 'fill', id: 'e5', value: cut }), twins)).toMatchObject({
      ok: false,
    });
  });

  it('is a wait where it would go anywhere but a web address', () => {
    expect(checked(step({ action: 'go_to', url: 'javascript:alert(1)' }), PAGE)).toEqual({
      ok: false,
      why: 'javascript:alert(1) is not a web address.',
    });
    expect(checked(step({ action: 'go_to', url: 'next page' }), PAGE)).toMatchObject({
      ok: false,
    });
  });
});

describe('a page filled in one call', () => {
  it('checks each fill as one is: those refused are said, with why, and the rest go in', () => {
    expect(
      checked(
        step({
          action: 'fill_page',
          fills: [
            { id: 'e1', value: 'Alex' },
            { id: 'e9', value: 'Rivera' },
            { id: 'e2', value: 'Denmark' },
            { id: 'e6', value: 'No' },
          ],
        }),
        PAGE,
      ),
    ).toEqual({
      ok: true,
      action: { action: 'fill_page', fills: [{ id: 'e1', value: 'Alex' }] },
      refused: [
        { id: 'e9', why: 'There is no e9 on this page.' },
        { id: 'e2', why: '"Denmark" is not one of e2\'s choices.' },
        { id: 'e6', why: "e6 is the person's to answer: fillfree never answers it." },
      ],
    });
  });

  it('is a wait where none of its fills can go in, and the person’s question is never answered', () => {
    expect(
      checked(step({ action: 'fill_page', fills: [{ id: 'e4', value: '42' }] }), PAGE),
    ).toEqual({ ok: false, why: "e4: e4 can't be changed." });
    expect(checked(step({ action: 'fill', id: 'e6', value: 'No' }), PAGE)).toMatchObject({
      ok: false,
    });
    expect(checked(step({ action: 'click', id: 'e6' }), PAGE)).toMatchObject({ ok: false });
  });
});
