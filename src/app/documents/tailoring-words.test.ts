import { describe, expect, it } from 'vitest';
import { asksOf } from '../../jobs/fit/asks';
import { Profile } from '../../profiles/profile';
import type { Run } from '../../tailoring/changed-words';
import { type Change, orderFor } from '../../tailoring/changes';
import type { KeptTailoring } from '../../tailoring/kept-tailorings';
import type { Offer } from '../../ai/offer';
import {
  flagWords,
  groupsOf,
  hasLines,
  inUseWords,
  landedWords,
  lineOf,
  noneHeldWords,
  offerWords,
  orderWords,
  standingWords,
  withoutAiWords,
} from './tailoring-words';

const PLANNER = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Planning roles',
  summary: 'Route planner who keeps a fleet on time.',
  experience: [
    {
      id: 'x1',
      company: 'Northwind Freight',
      title: 'Route Planner',
      summary: 'Planning for three depots.',
      highlights: [
        'Trained 6 new planners',
        'Planned delivery routes for 40 drivers',
        'Moved the rota into SQL reports',
      ],
    },
    { id: 'x2', company: '', title: 'Dispatcher', highlights: ['Answered the depot phone'] },
    { id: 'x3', company: '', title: '', highlights: ['Covered the night desk'] },
  ],
  skills: [
    { id: 's1', name: 'Excel' },
    { id: 's2', name: 'SQL' },
    { id: 's3', name: 'Route planning' },
  ],
  projects: [{ id: 'q1', name: 'Rota Board', highlights: ['Shared the rota with 3 depots'] }],
});

const TERMS =
  asksOf({ title: 'Route Planner', company: 'Practice Studio', place: 'Leeds' }, [
    { headings: ['What you’ll bring'], lines: ['Route planning and SQL'] },
  ])?.terms ?? [];

const rewrite = (at: Extract<Change, { kind: 'rewrite' }>['at']): Change => ({
  kind: 'rewrite',
  at,
  words: 'New words',
  answers: 'A passage',
  flags: [],
});

const ORDER: Change = { kind: 'order', of: { part: 'skills' }, by: TERMS, leads: [] };

const STORY: Change = {
  kind: 'story',
  entry: 't1',
  under: { part: 'job', id: 'x1' },
  words: 'Moved every route in one night.',
  answers: 'Calm problem solving.',
  flags: [],
  by: TERMS,
};

/** The runs as the page marks them: [marked] in brackets. */
const shown = (runs: readonly Run[]) =>
  runs.map(({ words, marked }) => (marked ? `[${words}]` : words)).join('');

describe('the words of a tailoring’s changes', () => {
  it('groups the changes as the resume runs, each where it sits in its part', () => {
    const changes: Change[] = [
      rewrite({ part: 'job', id: 'x1', line: 1 }),
      {
        kind: 'story',
        entry: 'e1',
        under: { part: 'job', id: 'x1' },
        words: 'Cut late deliveries by a third',
        answers: 'A passage',
        flags: [],
        by: [],
      },
      { kind: 'order', of: { part: 'skills' }, by: TERMS, leads: [] },
      rewrite({ part: 'project', id: 'q1', line: 0 }),
      rewrite({ part: 'job', id: 'x1', line: 'summary' }),
      { kind: 'order', of: { part: 'job', id: 'x1' }, by: TERMS, leads: [] },
      rewrite({ part: 'summary' }),
    ];
    const groups = groupsOf(PLANNER, changes);
    expect(groups.map(({ name, rows }) => [name, rows.map(({ at }) => at)])).toEqual([
      ['Summary', [6]],
      // The order, then the summary and lines as they run, then a story's new line.
      ['Route Planner, Northwind Freight', [5, 4, 0, 1]],
      ['Rota Board', [3]],
      ['Skills', [2]],
    ]);
    expect(
      groups.flatMap(({ rows }) => rows.map(({ at, change }) => change === changes[at])),
    ).toEqual(changes.map(() => true));
    // A role with no company is named by its title alone, one with neither says so, and one
    // with no changes isn't there.
    expect(groupsOf(PLANNER, [rewrite({ part: 'job', id: 'x2', line: 0 })])[0]?.name).toBe(
      'Dispatcher',
    );
    expect(groupsOf(PLANNER, [rewrite({ part: 'job', id: 'x3', line: 0 })])[0]?.name).toBe(
      'A role without a title',
    );
    expect(groupsOf(PLANNER, [])).toEqual([]);
  });

  it('gives each line as the person has it, and none where it isn’t there', () => {
    expect(lineOf(PLANNER, { part: 'summary' })).toBe('Route planner who keeps a fleet on time.');
    expect(lineOf(PLANNER, { part: 'job', id: 'x1', line: 'summary' })).toBe(
      'Planning for three depots.',
    );
    expect(lineOf(PLANNER, { part: 'job', id: 'x1', line: 1 })).toBe(
      'Planned delivery routes for 40 drivers',
    );
    expect(lineOf(PLANNER, { part: 'project', id: 'q1', line: 0 })).toBe(
      'Shared the rota with 3 depots',
    );
    expect(lineOf(PLANNER, { part: 'job', id: 'x1', line: 3 })).toBeUndefined();
    expect(lineOf(PLANNER, { part: 'job', id: 'x9', line: 0 })).toBeUndefined();
    // A blank summary is none, as it's none to the request.
    expect(
      lineOf(Profile.parse({ ...PLANNER, summary: ' ' }), { part: 'summary' }),
    ).toBeUndefined();
    expect(lineOf(PLANNER, { part: 'job', id: 'x2', line: 'summary' })).toBeUndefined();
  });

  it('says what an order puts first, skills by name and lines by the words they say', () => {
    const [skills, job] = orderFor(PLANNER, TERMS).filter(
      (change): change is Extract<Change, { kind: 'order' }> => change.kind === 'order',
    );
    if (skills === undefined || job === undefined) throw new Error('Expected two orders.');
    expect(shown(orderWords(skills, PLANNER))).toBe(
      'Puts first the skills this job asks for: [Route planning] and [SQL].',
    );
    expect(shown(orderWords({ ...job, leads: ['depots', 'routes', 'fuel'] }, PLANNER))).toBe(
      'Puts first the lines that say [depots], [routes] and [fuel].',
    );
    expect(shown(orderWords({ ...job, leads: ['depots'] }, PLANNER))).toBe(
      'Puts first the lines that say [depots].',
    );
  });

  it('names the three the posting asks most for, and counts the rest', () => {
    const order: Change = {
      kind: 'order',
      of: { part: 'job', id: 'x1' },
      by: TERMS,
      leads: ['depots', 'routes', 'fuel', 'rotas', 'drivers'],
    };
    expect(shown(orderWords(order, PLANNER))).toBe(
      'Puts first the lines that say [depots], [routes], [fuel] and 2 more.',
    );
  });

  it('says why a line was flagged in one sentence', () => {
    expect(flagWords({ kind: 'figure', what: '40%' })).toBe(
      'Says 40%, which your profile doesn’t.',
    );
    expect(flagWords({ kind: 'unsaid', what: 'Kubernetes' })).toBe(
      'Says Kubernetes, which your profile doesn’t.',
    );
    expect(flagWords({ kind: 'stronger', what: 'led' })).toBe(
      'Says “led”, more than your profile does.',
    );
    expect(flagWords({ kind: 'more', what: 'planned, delivery, routes' })).toBe(
      'Says what your profile doesn’t: planned, delivery, routes.',
    );
    expect(flagWords({ kind: 'unconfirmed', what: '12%', fact: 'Cut fuel costs by 12%' })).toBe(
      'Uses a fact you haven’t confirmed: “Cut fuel costs by 12%”.',
    );
  });

  it('says what asking their AI does, and who pays', () => {
    const offer: Offer = {
      id: 'anthropic',
      ref: { kind: 'anthropic' },
      account: 'Anthropic',
      free: false,
      price: 0.031,
    };
    expect(offerWords(offer)).toBe(
      'Your AI says your lines in this job’s words. Your Anthropic account pays for it.',
    );
  });

  it('counts what their AI brought, and says nothing where none of it held', () => {
    const summary = rewrite({ part: 'summary' });
    expect(landedWords([ORDER, summary, summary, STORY])).toBe(
      'Your AI’s lines are here: 2 lines and 1 from your stories.',
    );
    expect(landedWords([summary])).toBe('Your AI’s lines are here: 1 line.');
    expect(landedWords([STORY, STORY])).toBe('Your AI’s lines are here: 2 from your stories.');
    expect(landedWords([ORDER])).toBeUndefined();
    expect(hasLines([ORDER])).toBe(false);
    expect(hasLines([ORDER, STORY])).toBe(true);
  });

  it('says none of their AI’s lines held, and that the order changes only where one does', () => {
    expect(noneHeldWords([ORDER])).toBe(
      'None of your AI’s lines held up against the posting, so only the order changes.',
    );
    expect(noneHeldWords([])).toBe('None of your AI’s lines held up against the posting.');
  });

  it('says why no AI of theirs can say their lines, and what would let one', () => {
    expect(withoutAiWords('none-connected')).toBe(
      'With an AI connected, it can say your lines in this job’s words too.',
    );
    expect(withoutAiWords(undefined)).toBe(withoutAiWords('none-connected'));
    expect(withoutAiWords('signed-out')).toBe(
      'Your AI is signed out. Connect it again and it can say your lines in this job’s words.',
    );
    expect(withoutAiWords('needs-stronger')).toBe(
      'Your AI is for small tasks. A stronger one could say your lines in this job’s words.',
    );
    for (const why of ['needs-structured', 'needs-search', 'too-large'] as const) {
      expect(withoutAiWords(why)).toBe(
        'None of your AIs can say your lines in this job’s words. Another one could.',
      );
    }
    expect(withoutAiWords('all-spent')).toBe(
      'Your free AIs have used up today’s allowance. Once one is back, it can say your lines in ' +
        'this job’s words.',
    );
  });

  it('counts the changes in use, one as one, and says how a job’s tailoring stands', () => {
    const kept = (...on: boolean[]) =>
      ({ changes: on.map(() => ({ kind: 'order' })), on }) as unknown as KeptTailoring;
    expect(inUseWords(kept(true, true, false, true, true, true, false))).toBe(
      '5 of 7 changes in use',
    );
    expect(inUseWords(kept(true))).toBe('1 of 1 change in use');
    expect(standingWords(kept(false, true))).toBe('1 of 2 changes in use');
    expect(standingWords(kept())).toBe('Already leads with what it asks');
    expect(standingWords(undefined)).toBe('Changed since you tailored it');
  });
});
