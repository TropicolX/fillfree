import { describe, expect, it } from 'vitest';
import { QueueItem } from '../../queue/item';
import { clockTime } from '../clock';
import { queueWords, readyToSend, wayOn } from './queue-words';

/* What the Applications page says of each application in the queue. */

const NOW = new Date(2026, 11, 2, 14, 0).getTime();

const queued = (over: Partial<QueueItem>) =>
  QueueItem.parse({
    id: 'q1',
    createdAt: 1,
    updatedAt: 1,
    address: 'https://careers.northwind.example/jobs/fleet-planner',
    title: 'Fleet Planner',
    state: 'waiting',
    ...over,
  });

describe('the queue’s words', () => {
  it('puts each where it stands, what needs the person apart from what’s ready to submit', () => {
    // Up next, or applying as it should, says no more than its group's heading does.
    const cases: [Partial<QueueItem>, string, string | undefined][] = [
      [{}, 'next', undefined],
      [{ state: 'running' }, 'applying', undefined],
      // Waiting out a rate limit, counted on its row, as the runner keeps it.
      [
        { state: 'running', notBefore: NOW + 3 * 60_000, limited: 1 },
        'applying',
        `Your AI asked fillfree to slow down. It carries on at ${clockTime(NOW + 3 * 60_000)}.`,
      ],
      // Resting till a used-up free allowance is back, which isn't counted as a rate limit.
      [
        { state: 'running', notBefore: new Date(2026, 11, 3, 1, 0).getTime() },
        'applying',
        `Your free AIs have used up today’s allowance. It carries on at ${clockTime(new Date(2026, 11, 3, 1, 0))}.`,
      ],
      [
        { state: 'paused', why: 'ready-to-submit' },
        'ready',
        'Every answer is in. Check it, then submit it yourself.',
      ],
      // With some they were asked and left empty, never that every answer is in (DESIGN 6).
      [
        { state: 'paused', why: 'ready-to-submit', question: 'Notice period' },
        'ready',
        'You left “Notice period” empty. Check the form, then submit it yourself.',
      ],
      [
        { state: 'paused', why: 'ready-to-submit', question: 'Notice period', questions: 2 },
        'ready',
        'You left 2 questions empty. Check the form, then submit it yourself.',
      ],
      [
        { state: 'paused', why: 'daily-cap' },
        'ready',
        'That’s today’s limit of applications fillfree sends for you. Check it, then submit it yourself.',
      ],
      [
        { state: 'paused', why: 'bot-check' },
        'needs-you',
        'There’s a check on the page only you can do.',
      ],
      [
        { state: 'paused', why: 'site-access' },
        'needs-you',
        'Allow fillfree on careers.northwind.example?',
      ],
      // Where the run went on to another site's page, that's the site it names.
      [
        { state: 'paused', why: 'site-access', site: 'https://apply.harbourworks.example/form' },
        'needs-you',
        'Allow fillfree on apply.harbourworks.example?',
      ],
      [
        {
          state: 'paused',
          why: 'asks-no-ai',
          noAi: { said: 'Please do not use AI.', company: 'Harbour Ferries' },
        },
        'needs-you',
        'Harbour Ferries asks you not to use AI, so fillfree stopped before asking yours. “Please do not use AI.”',
      ],
      [
        { state: 'paused', why: 'asks-no-ai', noAi: { said: 'Please do not use AI.' } },
        'needs-you',
        'This employer asks you not to use AI, so fillfree stopped before asking yours. “Please do not use AI.”',
      ],
      // Where they chose to write their own: theirs to finish, still in what needs them.
      [
        {
          state: 'paused',
          why: 'own-answers',
          noAi: { said: 'Please do not use AI.', company: 'Harbour Ferries' },
        },
        'needs-you',
        'You chose to write your own answers for Harbour Ferries. Finish them in its tab, then submit it yourself.',
      ],
      [
        { state: 'paused', why: 'own-answers', noAi: { said: 'Please do not use AI.' } },
        'needs-you',
        'You chose to write your own answers for this job. Finish them in its tab, then submit it yourself.',
      ],
      [
        { state: 'paused', why: 'submit-unclear' },
        'needs-you',
        'fillfree pressed submit but can’t tell if it went. Check the page before you do anything else.',
      ],
      [
        { state: 'paused', why: 'ai-network' },
        'needs-you',
        'Your AI couldn’t answer, so it stopped there.',
      ],
      // A failure that wasn't its AI's, as the side panel says it.
      [
        { state: 'paused', why: 'ai-unknown' },
        'needs-you',
        'fillfree couldn’t carry on here, so it stopped. Try again.',
      ],
      [
        { state: 'paused', why: 'asked', question: 'Which office would you work from?' },
        'needs-you',
        'It needs you for this: “Which office would you work from?”',
      ],
      // A count where there are more; its AI's words said to be its AI's (DESIGN 6).
      [
        { state: 'paused', why: 'asked', question: 'Office', questions: 3 },
        'needs-you',
        'It needs you for 3 questions on the page.',
      ],
      [
        {
          state: 'paused',
          why: 'asked',
          question: 'Which office would you work from?',
          byAi: true,
        },
        'needs-you',
        'Your AI asks: “Which office would you work from?”',
      ],
      [{ state: 'paused', why: 'asked' }, 'needs-you', 'It has a question only you can answer.'],
      // Each named, as the agent's card names them (DESIGN 6).
      [
        { state: 'paused', why: 'assessment', assessments: ['timed'] },
        'needs-you',
        'It has a timed test, which is yours to do.',
      ],
      [
        { state: 'paused', why: 'assessment', assessments: ['recorded', 'test', 'recorded'] },
        'needs-you',
        'It has 2 answers to record and a test of what you know, which are yours to do.',
      ],
      [
        { state: 'paused', why: 'assessment' },
        'needs-you',
        'It has a test or a task that’s yours to do.',
      ],
      [{ state: 'ended', why: 'sent' }, 'done', 'Sent.'],
      [{ state: 'ended', why: 'refused' }, 'done', 'Skipped. LinkedIn jobs stay hands-on.'],
      [{ state: 'ended', why: 'skipped' }, 'done', 'Skipped.'],
      // Skipped where the person didn't allow its site, naming the site: its own, or the one the
      // run went on to (SPEC 2.7).
      [
        { state: 'ended', why: 'not-allowed' },
        'done',
        'Skipped. You didn’t allow fillfree on careers.northwind.example.',
      ],
      [
        {
          state: 'ended',
          why: 'not-allowed',
          site: 'https://apply.harbourworks.example:8443/form',
        },
        'done',
        'Skipped. You didn’t allow fillfree on apply.harbourworks.example:8443.',
      ],
      [{ state: 'ended', why: 'you-sent' }, 'done', 'You sent it.'],
      [{ state: 'ended', why: 'cancelled' }, 'done', 'Over.'],
    ];

    expect(cases.map(([over]) => queueWords(queued(over), NOW))).toEqual(
      cases.map(([, group, words]) => (words === undefined ? { group } : { group, words })),
    );
  });

  it('carries on after the person’s part, tries again after a failure, and has no way on otherwise', () => {
    const ways = [
      'bot-check',
      'account',
      'verify-email',
      'asked',
      'assessment',
      'ai-network',
      'ai-auth',
      'stopped-before-submit',
      'ready-to-submit',
      'daily-cap',
      'site-access',
      'submit-unclear',
      'asks-no-ai',
      'own-answers',
      'stuck',
      'budget',
      undefined,
    ].map((why) => [why, wayOn(why)]);

    expect(ways).toEqual([
      ['bot-check', 'Carry on'],
      ['account', 'Carry on'],
      ['verify-email', 'Carry on'],
      ['asked', 'Carry on'],
      ['assessment', 'Carry on'],
      ['ai-network', 'Try again'],
      ['ai-auth', 'Try again'],
      ['stopped-before-submit', 'Try again'],
      ['ready-to-submit', undefined],
      ['daily-cap', undefined],
      ['site-access', 'Allow it'],
      ['submit-unclear', undefined],
      ['asks-no-ai', undefined],
      ['own-answers', undefined],
      ['stuck', undefined],
      ['budget', undefined],
      [undefined, undefined],
    ]);
  });

  it('waits for the person’s own submit where it’s ready, or where they write their own answers', () => {
    expect(
      ['ready-to-submit', 'daily-cap', 'own-answers', 'asks-no-ai', 'stuck', undefined].filter(
        (why) => readyToSend(why),
      ),
    ).toEqual(['ready-to-submit', 'daily-cap', 'own-answers']);
  });
});
