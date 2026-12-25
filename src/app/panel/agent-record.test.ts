import { describe, expect, it } from 'vitest';
import type { AgentElement } from '../../agent/action';
import { recordOf, standsForForm } from './agent-record';

/* The tracker's record of a made-up application the agent worked on. */

const PAGE = 'https://job-boards.greenhouse.io/northwind/jobs/4417702';
const WHEN = () => 1_700;

const FORM: AgentElement[] = [
  { id: 'e1', role: 'text', label: 'First name', value: 'Alex' },
  { id: 'e2', role: 'longText', label: 'Why Northwind?\n  In a few lines', value: 'The routes.' },
  { id: 'e3', role: 'text', label: 'Preferred name' },
  { id: 'e4', role: 'text', label: 'Middle name', value: '' },
  { id: 'e5', role: 'checkbox', label: 'I agree to the privacy notice', value: 'ticked' },
  { id: 'e6', role: 'checkbox', label: 'Send me other jobs', value: 'not ticked' },
  { id: 'e7', role: 'text', label: 'Your word for it', value: 'not ticked' },
  { id: 'e8', role: 'choice', label: 'Can you start in March?', value: 'Yes' },
  { id: 'e9', role: 'file', label: 'Resume/CV', value: 'alex-rivera.pdf' },
  { id: 'e10', role: 'file', label: 'Cover Letter', value: 'northwind-letter.pdf' },
  { id: 'e11', role: 'file', label: 'Work samples' },
  { id: 'e15', role: 'file', label: 'Transcript', value: 'grades.pdf' },
  { id: 'e16', role: 'password', label: 'Create an account', value: 'harbour-lights-22' },
  { id: 'e17', role: 'text', label: 'Confirm your password', value: 'harbour-lights-22' },
  { id: 'e18', role: 'text', label: 'One-time passcode', value: '480213' },
  { id: 'e12', role: 'text', label: '  ', value: 'Something' },
  { id: 'e13', role: 'button', label: 'Submit application', value: 'Submit' },
  { id: 'e14', role: 'link', label: 'Privacy notice', value: 'Read it' },
];

describe('the record the agent keeps', () => {
  it('holds each question that held an answer, whoever put it in, and the resume and cover letter as documents', () => {
    const record = recordOf(
      { address: PAGE, elements: FORM },
      '  Fleet Planner at Northwind ',
      { why: 'paused', pause: { why: 'review', action: { action: 'click', id: 'e13' } } },
      WHEN,
    );

    expect(record).toEqual({
      address: PAGE,
      title: 'Fleet Planner',
      company: 'Northwind',
      by: 'agent',
      documents: [
        { kind: 'resume', name: 'alex-rivera.pdf' },
        { kind: 'cover-letter', name: 'northwind-letter.pdf' },
      ],
      answers: [
        { question: 'First name', answer: 'Alex' },
        { question: 'Why Northwind? In a few lines', answer: 'The routes.' },
        { question: 'I agree to the privacy notice', answer: 'ticked' },
        { question: 'Your word for it', answer: 'not ticked' },
        { question: 'Can you start in March?', answer: 'Yes' },
        { question: 'Transcript', answer: 'grades.pdf' },
      ],
    });
  });

  it('keeps where each answer came from, where the run knew it (SPEC 2.4)', () => {
    const elements: AgentElement[] = [
      { id: 'e1', role: 'text', label: 'First name', value: 'Alex', came: { from: 'profile' } },
      {
        id: 'e2',
        role: 'longText',
        label: 'Why Northwind?',
        value: 'Northwind runs the routes I grew up on.',
        came: { from: 'kept', company: 'Harbour Ferries' },
      },
      { id: 'e3', role: 'longText', label: 'A crossing you planned', value: 'The night one.' },
      {
        id: 'e4',
        role: 'longText',
        label: 'Anything else?',
        value: 'The tides.',
        came: { from: 'new' },
      },
    ];

    expect(recordOf({ address: PAGE, elements }, 'Fleet Planner', undefined, WHEN).answers).toEqual(
      [
        { question: 'First name', answer: 'Alex', came: { from: 'profile' } },
        {
          question: 'Why Northwind?',
          answer: 'Northwind runs the routes I grew up on.',
          came: { from: 'kept', company: 'Harbour Ferries' },
        },
        { question: 'A crossing you planned', answer: 'The night one.' },
        { question: 'Anything else?', answer: 'The tides.', came: { from: 'new' } },
      ],
    );
  });

  it('stands as applied, from when it went, once the application was sent', () => {
    expect(
      recordOf({ address: PAGE, elements: FORM }, 'Fleet Planner', { why: 'sent' }, WHEN),
    ).toMatchObject({ stage: 'applied', sentAt: 1_700, sentBy: 'agent' });
    for (const ending of [{ why: 'cancelled' } as const, undefined]) {
      const record = recordOf({ address: PAGE, elements: FORM }, 'Fleet Planner', ending, WHEN);
      expect(record).not.toHaveProperty('stage');
      expect(record).not.toHaveProperty('sentAt');
    }
  });

  it('takes a reading for the form only where the run works on it and there’s something to answer', () => {
    expect(standsForForm({ address: PAGE, elements: FORM })).toBe(true);
    const links: AgentElement[] = [
      { id: 'e1', role: 'link', label: 'Apply for this job' },
      { id: 'e2', role: 'button', label: 'Share' },
    ];
    expect(standsForForm({ address: PAGE, elements: links })).toBe(false);
    expect(standsForForm({ address: PAGE, elements: [] })).toBe(false);
    // A sign-in in the way, or LinkedIn, the run stops at before working on it.
    expect(standsForForm({ address: PAGE, elements: FORM, blocker: 'account' })).toBe(false);
    expect(
      standsForForm({ address: 'https://www.linkedin.com/jobs/view/1/apply/', elements: FORM }),
    ).toBe(false);
  });
});
