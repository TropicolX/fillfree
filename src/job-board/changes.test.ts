import { describe, expect, it } from 'vitest';
import type { PostingAsks } from '../jobs/fit/asks';
import { Changes, changesSince, withChanges } from './changes';
import { asksIn, BoardFile, jobsIn, packed } from './file';
import type { BoardJob, EmployerJobs } from './job';

const NORTHWIND = { board: 'ashby' as const, name: 'northwind', company: 'Northwind Freight' };
const HARBOUR = { board: 'lever' as const, name: 'harbour', company: 'Harbour Ferries' };

const asking = (...words: string[]): PostingAsks => ({
  title: ['software', 'engineer'],
  terms: words.map((shown) => ({ key: shown.toLowerCase(), shown, weight: 2, asked: true })),
  languages: [],
});
const job = (id: string, over: Partial<BoardJob> = {}): BoardJob => ({
  job: id,
  title: 'Software Engineer',
  places: ['Ystad, Sweden'],
  countries: ['SE'],
  regions: [],
  remote: false,
  ...over,
});
const at = (employer: EmployerJobs['employer'], ...jobs: BoardJob[]) => ({ employer, jobs });

/** A file's jobs by whose they are and their number, with the terms each asks for. */
const read = (file: BoardFile) => {
  const asks = asksIn(file);
  return jobsIn(file).map((one) => [
    one.employer.name,
    one.job,
    asks(one.at)?.terms.map(({ shown }) => shown),
  ]);
};
/** A file's jobs after what employers have now, by way of the changes and as they'd be sent. */
const after = (before: readonly EmployerJobs[], now: readonly EmployerJobs[]) => {
  const file = packed(before);
  const changes = Changes.parse(JSON.parse(JSON.stringify(changesSince(file, now))));
  return { changes, now: withChanges(file, changes) };
};

describe('the changes since a file was written', () => {
  it('are none where every job is as it was, whatever order they come in', () => {
    const was = [
      at(NORTHWIND, job('1', { asks: asking('Sonar') }), job('2')),
      at(HARBOUR, job('3'), job('3')),
    ];
    const { changes } = after(was, [
      at(HARBOUR, job('3'), job('3')),
      at(NORTHWIND, job('2'), job('1', { asks: asking('Sonar') })),
    ]);
    expect(changes).toEqual({ gone: [], added: packed([]) });
  });

  it('have every job of an employer that’s licensed to sponsor since, or no longer', () => {
    const licensed = { ...NORTHWIND, licensed: { GB: 'Northwind Freight UK Ltd' } };
    const inUk = job('1', { countries: ['GB'] });
    const start = after(
      [at(NORTHWIND, inUk), at(HARBOUR, job('2'))],
      [at(licensed, inUk), at(HARBOUR, job('2'))],
    );
    expect(start.changes.gone).toEqual([0]);
    expect(jobsIn(start.now).map((one) => one.licensed)).toEqual([undefined, licensed.licensed]);
    expect(after([at(licensed, inUk)], [at(NORTHWIND, inUk)]).changes.gone).toEqual([0]);
    expect(after([at(licensed, inUk)], [at(licensed, inUk)]).changes.gone).toEqual([]);
  });

  it('make it a file of the jobs there are now', () => {
    const same = job('1', { asks: asking('Sonar', 'Tides') });
    const was = [at(NORTHWIND, same, job('2', { asks: asking('AIS') })), at(HARBOUR, job('3'))];
    const { changes, now } = after(was, [
      at(HARBOUR, job('3', { title: 'Backend Engineer' })),
      at(NORTHWIND, same, job('4', { asks: asking('ECDIS', 'Sonar') })),
    ]);
    // 2 is gone, 3 has another title, and 4 is new.
    expect(changes.gone).toEqual([1, 2]);
    expect(read(changes.added)).toEqual([
      ['harbour', '3', undefined],
      ['northwind', '4', ['ECDIS', 'Sonar']],
    ]);
    expect(read(now)).toEqual([
      ['northwind', '1', ['Sonar', 'Tides']],
      ['harbour', '3', undefined],
      ['northwind', '4', ['ECDIS', 'Sonar']],
    ]);
    expect(jobsIn(now)[1]?.title).toBe('Backend Engineer');
  });

  it('are made around employers on a board this copy doesn’t know', () => {
    const newer = { ...HARBOUR, board: 'workable' as const, name: 'newer' };
    const was = packed([at(newer, job('1')), at(HARBOUR, job('2'), job('3'))]);
    const now = [at(HARBOUR, job('3')), at(newer, job('4')), at(NORTHWIND, job('5'))];
    /** As a newer collector would send it, with another board's name in place of one known here. */
    const sent = (one: unknown): unknown =>
      JSON.parse(JSON.stringify(one).replaceAll('"workable"', '"newer-board"'));
    const file = withChanges(
      BoardFile.parse(sent(was)),
      Changes.parse(sent(changesSince(was, now))),
    );
    expect(read(file).map(([name, id]) => [name, id])).toEqual([
      ['harbour', '3'],
      ['northwind', '5'],
    ]);
  });

  it.each([
    [2, 1],
    [1, 2],
    [2, 2],
    [2, 0],
  ])('leave as many of a job its board lists %i times as it now does, %i', (was, is) => {
    const times = (count: number) =>
      at(NORTHWIND, ...Array.from({ length: count }, () => job('1')));
    const { now } = after([times(was), at(HARBOUR, job('3'))], [times(is), at(HARBOUR, job('3'))]);
    expect(jobsIn(now).filter((one) => one.job === '1')).toHaveLength(is);
    expect(now.jobs).toHaveLength(is + 1);
  });

  it.each<[string, EmployerJobs]>([
    ['a term', at(NORTHWIND, job('1', { asks: asking('Tides') }))],
    [
      'its pay',
      at(
        NORTHWIND,
        job('1', { asks: asking('Sonar'), pay: { currency: 'SEK', min: 9, per: 'hour' } }),
      ),
    ],
    [
      'what its employer is called',
      at({ ...NORTHWIND, company: 'Northwind' }, job('1', { asks: asking('Sonar') })),
    ],
    ['whose it is', at({ ...NORTHWIND, name: 'harbour' }, job('1', { asks: asking('Sonar') }))],
    [
      'its employer’s board',
      at({ ...NORTHWIND, board: 'workable' }, job('1', { asks: asking('Sonar') })),
    ],
    ['its board’s server', at({ ...NORTHWIND, eu: true }, job('1', { asks: asking('Sonar') }))],
  ])('have a job again where %s is another', (_, now) => {
    const { changes } = after([at(NORTHWIND, job('1', { asks: asking('Sonar') }))], [now]);
    expect(changes.gone).toEqual([0]);
    expect(changes.added.jobs).toHaveLength(1);
  });
});
