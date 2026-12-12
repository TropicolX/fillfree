import { describe, expect, it } from 'vitest';
import { BankEntry } from '../bank/entry';
import { asksOf } from '../jobs/fit/asks';
import { Profile } from '../profiles/profile';
import { flagsOf } from './traced';
import { type Known, type Place, truthAt } from './truth';

const NOW = new Date('2026-06-15T00:00:00Z');

const PLANNING = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Planning roles',
  contact: { fullName: 'Ines Marlow' },
  summary: 'Route planner who keeps a fleet on time.',
  experience: [
    {
      id: 'x1',
      company: 'Northwind Freight',
      title: 'Route Planner',
      start: '2021-01',
      end: null,
      current: true,
      highlights: [
        'Planned delivery routes for 40 drivers across three depots',
        'Helped cut fuel costs by 12% by moving drivers to night runs',
      ],
    },
    {
      id: 'x2',
      company: 'Harbour Ferries',
      title: 'Dispatcher',
      start: '2019-02',
      end: '2020-12',
      highlights: ['Moved the depot’s rota onto Kubernetes'],
    },
  ],
  education: [{ id: 'd1', institution: 'Leeds College', degree: 'Foundation degree' }],
  skills: [{ id: 's1', name: 'Python' }],
  projects: [{ id: 'q1', name: 'Rota Board', highlights: ['Shared the rota with 3 depots'] }],
});

/** Another profile of theirs: the same planning job, with a line the first leaves out. */
const OFFICE = Profile.parse({
  id: 'p2',
  createdAt: 2,
  updatedAt: 2,
  name: 'Office roles',
  summary: 'Planner who has written Python for 3 years.',
  experience: [
    {
      id: 'y1',
      company: 'Northwind Freight',
      title: 'Route Planner',
      start: '2021-01',
      end: null,
      current: true,
      highlights: ['Trained 6 new planners'],
    },
    {
      id: 'y2',
      company: 'Northwind Freight',
      title: 'Warehouse Lead',
      start: '2020-12',
      end: '2020-12',
      highlights: ['Ran the night shift of 14 pickers'],
    },
  ],
  projects: [{ id: 'r1', name: 'Rota Board', highlights: ['Opened it to 90 drivers'] }],
});

/** A story told at the planning job: one fact confirmed, one not. */
const STORY = BankEntry.parse({
  id: 'e1',
  createdAt: 3,
  updatedAt: 3,
  shelf: 'stories',
  profileId: null,
  where: { kind: 'job', name: 'Northwind Freight' },
  words: 'The winter the depot flooded, I rebuilt the rota from scratch.',
  facts: [
    { id: 'f1', text: 'cut late deliveries by 30%', confirmed: true },
    { id: 'f2', text: 'saved 200 hours a year', confirmed: false },
    { id: 'f3', text: 'rebuilt the night rota by hand', confirmed: false },
  ],
});

const KNOWN: Known = {
  profile: PLANNING,
  profiles: [PLANNING, OFFICE],
  entries: [STORY],
  now: NOW,
};

const PLANNER: Place = { part: 'job', id: 'x1' };
const DISPATCHER: Place = { part: 'job', id: 'x2' };

/** What's flagged in a line where it sits, against the posting's terms where it's given some. */
const flagged = (line: string, place: Place = PLANNER, posting?: string) =>
  flagsOf(
    line,
    truthAt(place, KNOWN),
    posting === undefined
      ? []
      : (asksOf({ title: 'Route Planner', company: 'Practice Studio', place: 'Leeds' }, [
          { headings: ['What you’ll bring'], lines: [posting] },
        ])?.terms ?? []),
  );

describe('the traceability check (SPEC 2.4)', () => {
  it('passes a line that says what the job’s own lines say, in other words', () => {
    expect(flagged('Planned routes for 40 drivers at three depots')).toEqual([]);
    expect(flagged('Helped cut fuel costs by twelve percent with night runs')).toEqual([]);
  });

  it('flags a figure the job never gives, as the line writes it', () => {
    expect(flagged('Planned routes for 45 drivers at 4 depots')).toEqual([
      { kind: 'figure', what: '45' },
      { kind: 'figure', what: '4' },
    ]);
  });

  it('flags a name or a posting’s term that only another job or the skills list says', () => {
    expect(
      flagged(
        'Planned routes in Python on Kubernetes-based tools, with route optimisation',
        PLANNER,
        'Route optimisation, Python and Kubernetes',
      ),
    ).toEqual([
      { kind: 'unsaid', what: 'Python' },
      { kind: 'unsaid', what: 'Kubernetes' },
      { kind: 'unsaid', what: 'Route optimisation' },
    ]);
  });

  it('flags a name or a term once, as part of the longer term that holds it', () => {
    expect(flagged('Planned routes with AIS charts', PLANNER, 'AIS charts')).toEqual([
      { kind: 'unsaid', what: 'AIS charts' },
    ]);
    expect(
      flagged('Planned route optimisation', PLANNER, 'Route optimisation and optimisation'),
    ).toEqual([{ kind: 'unsaid', what: 'Route optimisation' }]);
  });

  it('takes a term as said where its words are in order, a word or two apart', () => {
    const terms = asksOf({ title: 'Route Planner', company: 'Practice Studio', place: 'Leeds' }, [
      { headings: ['What you’ll bring'], lines: ['Plan routes and Excel'] },
    ])?.terms;
    const line = 'Plan routes for 40 drivers';
    const theirs = (said: string[], unconfirmed: string[] = []) => ({ said, unconfirmed });
    expect(flagsOf(line, theirs(['Plan delivery routes for 40 drivers']), terms)).toEqual([]);
    // Too far apart, or across two of their lines, isn't saying it.
    const apart = ['Plan the rota for 40 drivers, then the routes'];
    for (const said of [apart, ['Rotas to plan', 'Routes for 40 drivers']]) {
      expect(flagsOf(line, theirs(said), terms)).toEqual([{ kind: 'unsaid', what: 'Plan routes' }]);
    }
    // Said that way only in a fact they haven't confirmed: named with it.
    const fact = 'plan delivery routes at night';
    expect(flagsOf(line, theirs(['Routes for 40 drivers'], [fact]), terms)).toEqual([
      { kind: 'unconfirmed', what: 'Plan routes', fact },
    ]);
  });

  it('flags a claim stronger than theirs, a verb or a size, and a qualification', () => {
    expect(flagged('Led a cut of 12% in fuel costs for an enterprise fleet')).toEqual([
      { kind: 'stronger', what: 'Led' },
      { kind: 'stronger', what: 'enterprise' },
    ]);
    expect(flagged('Certified planner of delivery routes')).toEqual([
      { kind: 'unsaid', what: 'Certified' },
    ]);
    // Each one, though the one before it is theirs.
    expect(flagged('Route planner with a degree and a diploma', { part: 'summary' })).toEqual([
      { kind: 'unsaid', what: 'diploma' },
    ]);
  });

  it('holds a job’s line to the same job in other profiles, not to another job', () => {
    expect(flagged('Trained 6 new planners on delivery routes')).toEqual([]);
    expect(flagged('Planned routes for a night shift of 14 pickers')).toEqual([
      { kind: 'figure', what: '14' },
      { kind: 'more', what: 'shift, pickers' },
    ]);
  });

  it('flags a line saying more than what’s true there, in words of its own', () => {
    expect(flagged('Planned delivery routes for the depot', DISPATCHER)).toEqual([
      { kind: 'more', what: 'planned, delivery, routes' },
    ]);
    // A summary describing them in words they never used is a claim about them, so it's flagged
    // for them to judge; their own words, reordered, aren't.
    const summary: Place = { part: 'summary' };
    expect(flagged('Route planner. Known for calm rotas.', summary)).toEqual([
      { kind: 'more', what: 'known, calm' },
    ]);
    expect(flagged('Reliable, detail-minded route planner', summary)).toEqual([
      { kind: 'more', what: 'reliable, detail-minded' },
    ]);
    expect(flagged('Keeps a fleet on time as a route planner', summary)).toEqual([]);
    // A word or two of its own is saying the same thing another way.
    expect(flagged('Mapped delivery routes for 40 drivers across three depots')).toEqual([]);
    expect(
      flagged('Mapped and charted delivery routes for 40 drivers across three depots'),
    ).toEqual([]);
  });

  it('counts no words of its own where asked not to, and still flags the rest', () => {
    const truth = truthAt(DISPATCHER, KNOWN);
    expect(flagsOf('Planned delivery routes for the depot', truth, [], { more: false })).toEqual(
      [],
    );
    expect(flagsOf('Planned delivery routes for 4 depots', truth, [], { more: false })).toEqual([
      { kind: 'figure', what: '4' },
    ]);
  });

  it('holds a line to the profile as given, not an older copy kept with the rest', () => {
    const known: Known = { ...KNOWN, profiles: [{ ...PLANNING, experience: [] }, OFFICE] };
    expect(flagsOf('Planned routes for 40 drivers', truthAt(PLANNER, known))).toEqual([]);
  });

  it('holds a project’s line to the same project in their other profiles', () => {
    const board: Place = { part: 'project', id: 'q1' };
    expect(flagged('Opened the Rota Board to 90 drivers at 3 depots', board)).toEqual([]);
    expect(flagged('Opened the Rota Board to 40 drivers', board)).toEqual([
      { kind: 'figure', what: '40' },
    ]);
  });

  it('holds the summary to all profiles, the bank, and the years their dates give', () => {
    const summary: Place = { part: 'summary' };
    // Five years and some at Northwind Freight, and seven since the first job.
    expect(
      flagged('Route planner with 5 years of planning and 3 years of Python', summary),
    ).toEqual([]);
    expect(flagged('Route planner with 7 years on Kubernetes', summary)).toEqual([]);
    expect(flagged('Route planner with 8 years of planning', summary)).toEqual([
      { kind: 'figure', what: '8' },
    ]);
  });

  it('passes a line from a confirmed fact, and flags one from an unconfirmed fact', () => {
    expect(flagged('Cut late deliveries by 30% after the depot flooded')).toEqual([]);
    expect(flagged('Saved 200 hours a year after the depot flooded')).toEqual([
      { kind: 'unconfirmed', what: '200', fact: 'saved 200 hours a year' },
    ]);
    // Under another job, the story's facts aren't what's true there.
    expect(flagged('Cut late deliveries by 30% after the depot flooded', DISPATCHER)).toEqual([
      { kind: 'figure', what: '30%' },
      { kind: 'more', what: 'cut, late, deliveries, flooded' },
    ]);
    // Drawn from an unconfirmed fact with no figure in it: its words alone.
    expect(flagged('Rebuilt the night rota by hand')).toEqual([
      { kind: 'unconfirmed', what: 'rebuilt, rota, hand', fact: 'rebuilt the night rota by hand' },
    ]);
  });

  it('checks a first word as a name only by an inner capital, and flags each once', () => {
    expect(flagged('SQL routes for 40 drivers. TideLog routes too.')).toEqual([
      { kind: 'unsaid', what: 'SQL' },
      { kind: 'unsaid', what: 'TideLog' },
    ]);
    expect(flagged('Planned routes on one tool: Kubernetes')).toEqual([
      { kind: 'unsaid', what: 'Kubernetes' },
    ]);
    expect(flagged('Route planner. Keeps a fleet on time.', { part: 'summary' })).toEqual([]);
    expect(flagged('Planned 45 routes, then 45 more')).toEqual([{ kind: 'figure', what: '45' }]);
    expect(flagged('One of three planners of delivery routes for 40 drivers')).toEqual([]);
    expect(flagged('Planned Northwind’s routes for 40 drivers, as I’m asked')).toEqual([]);
    expect(flagged('I’ve planned routes for Northwind Freight’s 40 drivers')).toEqual([]);
  });
});
