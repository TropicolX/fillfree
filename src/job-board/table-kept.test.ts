import { describe, expect, it, vi } from 'vitest';
import { Job, type JobInput } from '../jobs/job';
import type { BoardEmployer, BoardJob, EmployerJobs } from './job';
import { isOnBoard } from './listed';
import { openTable, TableFile, tableOf } from './table';
import { AWAY, keptBeside, placesOf, THERE } from './table-kept';

const NORTHWIND = { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' };
const HARBOUR = { board: 'lever' as const, name: 'harbour', company: 'Harbour Ferries' };
const STARTUPS = { board: 'startup-jobs' as const, name: 'pike', company: 'Pike and Harrow' };
const PURSER = 'purser-pike-and-harrow-4711?utm_source=fillfree';

const job = (id: string, over: Partial<BoardJob> = {}): BoardJob => ({
  ...{ job: id, title: 'Purser', places: ['Ystad'], countries: ['SE'], regions: [], remote: false },
  ...over,
});
const by = (employer: BoardEmployer, ...jobs: BoardJob[]): EmployerJobs => ({ employer, jobs });
const HELD = [
  by(NORTHWIND, job('1', { visa: 'yes' }), job('2', { title: 'Cook' }), job('a/3')),
  by(HARBOUR, job('1', { title: 'Harbour Pilot' }), job('2'), job('3')),
  by({ ...NORTHWIND, name: 'northwind-air', company: 'Northwind Air' }, job('1', { visa: 'no' })),
  by(STARTUPS, job(PURSER)),
];
const TABLE = openTable(tableOf(HELD));

let made = 0;
/** A kept job, from another source than its employer's own board unless it says. */
const kept = (over: Partial<JobInput> & { id?: string } = {}) => {
  made += 1;
  return Job.parse({
    ...{ id: `mine ${String(made)}`, createdAt: made, updatedAt: 0, source: 'remote-ok' },
    ...{ sourceId: String(made), title: 'Diver', company: 'Kelpline', place: '' },
    listing: 'https://example.com/diver',
    ...over,
  });
};
const from = (source: string, sourceId: string) => kept({ source, sourceId });

describe('where a table’s jobs are', () => {
  it('is found by their listings’ names, one with a slash of its own too', () => {
    const [startup] = [...placesOf(TABLE, ['startup-jobs|4711']).values()];
    expect(startup).toBe(7);
    const names = ['ashby|northwind/2', 'ashby|northwind/a/3', 'ashby|northwind-air/1'];
    expect([...placesOf(TABLE, names)]).toEqual([
      ['ashby|northwind/2', 1],
      ['ashby|northwind/a/3', 2],
      ['ashby|northwind-air/1', 6],
    ]);
    const none = ['lever|northwind/1', 'ashby|northwind/4', 'ashby|north/1', 'ashby', ''];
    expect([...placesOf(TABLE, none)]).toEqual([]);
  });

  it('passes over an employer on a board this copy doesn’t know', () => {
    const file = tableOf(HELD);
    const [first, ...rest] = file.employers;
    const newer = { ...file, employers: [{ ...first, board: 'newest' }, ...rest] };
    const table = openTable(TableFile.parse(newer));
    expect([...placesOf(table, ['ashby|northwind/1', 'lever|harbour/1']).values()]).toEqual([3]);
    // Nor is one of its jobs taken for one they've kept.
    const mine = kept({ title: 'Purser', company: 'Northwind Freight', place: 'Ystad' });
    expect(keptBeside(table, [mine], { isWhole: true }).toJoin()).toEqual([]);
  });
});

describe('a job that’s on another board too', () => {
  const ON_BOTH = openTable(
    tableOf([
      by(NORTHWIND, job('1'), {
        ...job('2', { title: 'Cook', visa: 'yes' }),
        also: [{ board: 'work-at-a-startup', name: 'freight', job: '4021' }],
      }),
    ]),
  );
  const THERE_TOO = 'work-at-a-startup|freight/4021';

  it('is found by its name on either', () => {
    expect([...placesOf(ON_BOTH, [THERE_TOO, 'ashby|northwind/2'])]).toEqual([
      [THERE_TOO, 1],
      ['ashby|northwind/2', 1],
    ]);
    expect([...placesOf(ON_BOTH, ['work-at-a-startup|freight/1', '4021'])]).toEqual([]);
  });

  it('is one with the job they kept from either, which has them both then', () => {
    const own = { source: 'ashby', sourceId: 'northwind/2' };
    const other = { source: 'work-at-a-startup', sourceId: 'freight/4021' };
    for (const [mine, rest] of [
      [own, other],
      [other, own],
    ] as const) {
      const one = kept({ id: `board|${mine.source}|${mine.sourceId}`, ...mine });
      const { kept: listed, same, unlisted } = keptBeside(ON_BOTH, [one], { isWhole: true });
      expect(listed).toMatchObject([
        { ...{ id: one.id, source: mine.source, said: { visa: 'yes' } }, alsoOn: [rest] },
      ]);
      expect(listed[0]?.listed).toEqual(
        [mine, rest].map(({ source, sourceId }) => `${source}|${sourceId}`),
      );
      expect([[...same], unlisted.size]).toEqual([[1], 0]);
      // It's joined to the one they kept, though not every table has come.
      const { toJoin } = keptBeside(ON_BOTH, [one], { isWhole: false });
      expect(toJoin().map(({ id }) => id)).toEqual(['board|ashby|northwind/2']);
    }
    // Two of them kept, each is listed as the board's other that it is, and only that.
    const [mine, theirs] = [own, other].map((one) => kept(one));
    const two = keptBeside(
      ON_BOTH,
      [mine, theirs].flatMap((one) => one ?? []),
      { isWhole: true },
    );
    expect(two.kept.map(({ listed }) => listed)).toEqual([mine?.listed, theirs?.listed]);
    expect(two.toJoin()).toEqual([]);
    // One neither is kept as is the first's alone.
    const also = [
      { board: 'work-at-a-startup' as const, name: 'freight', job: '4021' },
      { board: 'new-grad' as const, name: 'freight', job: '9' },
    ];
    const onThree = openTable(tableOf([by(NORTHWIND, { ...job('2', { title: 'Cook' }), also })]));
    const three = [mine, theirs].flatMap((one) => one ?? []);
    const each = keptBeside(onThree, three, { isWhole: true });
    expect(each.kept.map(({ alsoOn }) => alsoOn.map(({ source }) => source))).toEqual([
      ['new-grad'],
      [],
    ]);
    expect(each.toJoin()).toHaveLength(1);
    // Kept with both already, it has each once.
    const { listing } = kept();
    const both = kept({ ...own, alsoOn: [{ ...other, listing }] });
    expect(keptBeside(ON_BOTH, [both], { isWhole: true }).kept).toMatchObject([
      { listed: both.listed, alsoOn: both.alsoOn },
    ]);
  });

  it('isn’t one they keep that’s another job on the same board, whichever has the other listing', () => {
    const [their, there] = [{ source: 'ashby' }, { source: 'work-at-a-startup' }];
    const { listing } = kept();
    const at = (one: { source: string }, sourceId: string) => ({ ...one, sourceId, listing });
    // Joined by its title and place to the first, before the board said it's the second.
    const first = kept({ ...at(their, 'northwind/1'), alsoOn: [at(there, 'freight/4021')] });
    const beside = keptBeside(ON_BOTH, [first], { isWhole: true });
    expect([[...beside.same], beside.places.get(first.id)]).toEqual([[0], 0]);
    expect(beside.kept.map(({ listed }) => listed)).toEqual([first.listed]);
    expect(beside.toJoin()).toEqual([]);
    // Nor is it given a second listing on a board it's on already, each time it's read.
    const second = kept({ ...at(their, 'northwind/2'), alsoOn: [at(there, 'freight/4099')] });
    const its = keptBeside(ON_BOTH, [second], { isWhole: true });
    expect([[...its.same], its.kept[0]?.listed, its.toJoin()]).toEqual([[1], second.listed, []]);
    // Nor is another they keep, that the board has as one with it now.
    const also = [
      { board: 'work-at-a-startup' as const, name: 'freight', job: '4021' },
      { board: 'new-grad' as const, name: 'freight', job: '9' },
    ];
    const onThree = openTable(tableOf([by(NORTHWIND, { ...job('2'), also })]));
    const third = kept({ ...at({ source: 'new-grad' }, 'freight/9'), id: 'third' });
    const two = keptBeside(onThree, [second, third], { isWhole: true });
    expect(two.kept.map(({ listed }) => listed)).toEqual([second.listed, third.listed]);
    expect(two.toJoin()).toEqual([]);
  });

  it('is one with no other job on that board, whose title and place are the same', () => {
    const freight = {
      board: 'work-at-a-startup' as const,
      name: 'freight',
      company: 'Northwind Freight',
    };
    const its = { ...job('2'), also: [{ ...freight, job: '4021' }] };
    const table = openTable(tableOf([by(NORTHWIND, its), by(freight, job('4022'))]));
    const names = { title: 'Purser', company: 'Northwind Freight', place: 'Ystad' };
    const mine = kept({ source: 'ashby', sourceId: 'northwind/2', ...names });
    const joins = keptBeside(table, [mine], { isWhole: true }).toJoin();
    expect(joins.map(({ id }) => id)).toEqual(['board|ashby|northwind/2']);
    // Kept from elsewhere, it's one of the two, and nothing says which.
    const other = kept({ source: 'remote-ok', sourceId: '9', ...names });
    const { same, toJoin } = keptBeside(table, [other], { isWhole: true });
    expect([same.size, toJoin()]).toEqual([0, []]);
  });
});

describe('the kept jobs beside a table', () => {
  const MINE = [
    from('ashby', 'northwind/1'),
    from('ashby', 'northwind-air/1'),
    from('startup-jobs', '4711'),
    from('ashby', 'elsewhere/1'),
    kept(),
    // Found on the board: one that's there, and one that's gone.
    kept({ id: 'board|lever|harbour/1', source: 'lever', sourceId: 'harbour/1' }),
    kept({ id: 'board|lever|harbour/9', source: 'lever', sourceId: 'harbour/9' }),
    // Kept from another source: one job of the board's, and one that could be either of two.
    kept({ title: 'Cook', company: 'Northwind Freight', place: 'Ystad, Sweden' }),
    kept({ title: 'Purser', company: 'Harbour Ferries', place: 'Ystad' }),
    // As one of two of the board's, where the other is one they've kept.
    kept({ title: 'Purser', company: 'Northwind Freight', place: 'Ystad' }),
  ];

  it('say what the board does of each it has, and those are listed once', () => {
    const { kept: listed, same, unlisted } = keptBeside(TABLE, MINE, { isWhole: true });
    expect(listed.map(({ said }) => said?.visa)).toEqual([
      ...['yes', 'no', ...Array.from({ length: 7 }, () => undefined)],
    ]);
    expect(listed.map(({ said }) => said !== undefined)).toEqual([
      ...[true, true, true, false, false, true, false, false, false],
    ]);
    expect(listed.some(isOnBoard)).toBe(false);
    expect([...same].sort()).toEqual([0, 3, 6, 7]);
    expect([...unlisted]).toEqual([MINE[6]]);
  });

  it('are told from the board’s own they’ve kept from another source', () => {
    const { toJoin } = keptBeside(TABLE, MINE, { isWhole: true });
    expect(toJoin().map(({ id }) => id)).toEqual([
      'board|ashby|northwind/2',
      'board|ashby|northwind/a/3',
    ]);
    // Only the ones where they look: one in another country may be another opening.
    const there = Uint8Array.from({ length: TABLE.length }, (_, at) => (at < 2 ? THERE : AWAY));
    const some = keptBeside(TABLE, MINE, { isWhole: true, there });
    expect(some.toJoin().map(({ id }) => id)).toEqual(['board|ashby|northwind/2']);
  });

  it('go by any listing they’re kept as, and only their companies’ jobs are read', () => {
    const { source, sourceId, listing } = from('lever', 'harbour/2');
    const mine = kept({ company: 'Harbour', alsoOn: [{ source, sourceId, listing }] });
    const jobAt = vi.fn(TABLE.jobAt);
    const {
      kept: listed,
      same,
      toJoin,
    } = keptBeside({ ...TABLE, jobAt }, [mine], { isWhole: true });
    expect(listed[0]?.said?.countries).toEqual(['SE']);
    expect([...same]).toEqual([4]);
    expect(toJoin()).toEqual([]);
    expect(new Set(jobAt.mock.calls.flat())).toEqual(new Set([4]));
  });

  it('say what the board does of the one where they look, of two that are there', () => {
    const { source, sourceId, listing } = from('ashby', 'northwind-air/1');
    const mine = kept({
      ...{ id: 'board|ashby|northwind/1', source: 'ashby', sourceId: 'northwind/1' },
      alsoOn: [{ source, sourceId, listing }],
    });
    const visaIn = (...at: number[]) => {
      const there = new Uint8Array(TABLE.length);
      for (const one of at) there[one] = 1;
      const { kept: listed, places, same } = keptBeside(TABLE, [mine], { isWhole: true, there });
      expect([...same]).toEqual([0, 6]);
      return [listed[0]?.said?.visa, places.get(mine.id)];
    };
    expect(visaIn(6)).toEqual(['no', 6]);
    // The first of them where both are, and where it isn't listed at all.
    expect(visaIn(0, 6)).toEqual(['yes', 0]);
    expect(visaIn()).toEqual([undefined, 0]);
    // With neither there, the one that's in another place.
    const there = new Uint8Array(TABLE.length).with(6, AWAY);
    const { away } = keptBeside(TABLE, [mine], { isWhole: true, there });
    expect(away[0]?.said?.visa).toBe('no');
  });

  it('wait for the rest of the board’s before any is gone from it, or joined to one of its', () => {
    const { kept: listed, unlisted, toJoin } = keptBeside(TABLE, MINE, { isWhole: false });
    expect(listed.map(({ id }) => id)).toEqual(MINE.map(({ id }) => id));
    expect(listed[0]?.said?.visa).toBe('yes');
    expect(unlisted.size).toBe(0);
    expect(toJoin()).toEqual([]);
  });

  it('are listed where they look if they were found on the board, and wherever they are if not', () => {
    const ids = {
      there: 'board|ashby|northwind/1',
      gone: 'board|lever|harbour/9',
      away: 'board|lever|harbour/1',
    };
    const mine = [
      kept({ id: ids.there, source: 'ashby', sourceId: 'northwind/1' }),
      kept({ id: ids.gone, source: 'lever', sourceId: 'harbour/9' }),
      kept({ id: ids.away, source: 'lever', sourceId: 'harbour/1' }),
      kept({ id: 'followed', source: 'lever', sourceId: 'harbour/2' }),
      kept({
        ...{ id: 'board|lever|harbour/3', source: 'lever', sourceId: 'harbour/3' },
        // There as another of its listings.
        alsoOn: [{ source: 'ashby', sourceId: 'northwind/2', listing: 'https://example.com/2' }],
      }),
    ];
    const there = Uint8Array.from({ length: TABLE.length }, (_, at) => (at < 3 ? THERE : AWAY));
    const idsOf = (jobs: Iterable<Job>) => [...jobs].map(({ id }) => id);
    const some = keptBeside(TABLE, mine, { isWhole: true, there });
    expect(idsOf(some.kept)).toEqual([ids.there, 'followed', 'board|lever|harbour/3']);
    expect(idsOf(some.unlisted)).toEqual([ids.gone]);
    // With what the board says of it, for a search that finds it there.
    expect(idsOf(some.away)).toEqual([ids.away]);
    expect(some.away[0]?.said?.countries).toEqual(['SE']);
    // One that isn't in the table could be still to come, and one that's elsewhere isn't.
    const early = keptBeside(TABLE, mine, { isWhole: false, there });
    expect([idsOf(early.away), idsOf(early.unlisted)]).toEqual([[ids.away], []]);
    // One that's in no place is in no list, as with no place chosen.
    const none = keptBeside(TABLE, mine, { isWhole: true, there: there.map(() => 0) });
    expect(idsOf(none.kept)).toEqual(['followed']);
    expect([none.away.length, none.unlisted.size]).toEqual([0, 4]);
    expect(Object.fromEntries(some.places)).toEqual({
      ...{ [ids.there]: 0, [ids.away]: 3, followed: 4, 'board|lever|harbour/3': 1 },
    });
  });
});
