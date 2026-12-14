import 'fake-indexeddb/auto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Dexie } from 'dexie';
import { afterEach, describe, expect, it } from 'vitest';
import { BROWSERS, readReport, SYSTEMS } from '../../worker/src/report';
import { AppDb } from '../storage/db';
import { sendTotals } from './send';
import { COUNTED, Totals } from './totals';

/*
 * TELEMETRY.md against what the extension sends (SPEC 2.9): the fields it documents are exactly a
 * report's, the names it lists are exactly those counted, and a report holds nothing else.
 */

const DOC = readFileSync(resolve(import.meta.dirname, '../../TELEMETRY.md'), 'utf8');

/** The doc's text under a second-level heading, to the next one. */
function section(title: string): string {
  const start = DOC.indexOf(`\n## ${title}\n`);
  if (start === -1) throw new Error(`TELEMETRY.md has no section "${title}".`);
  const next = DOC.indexOf('\n## ', start + 1);
  return DOC.slice(start, next === -1 ? undefined : next);
}

const ticked = (text: string) => [...text.matchAll(/`([^`]+)`/gu)].map(([, value = '']) => value);

/** The names in a table's first column, each in backticks. */
const firstColumn = (text: string) =>
  [...text.matchAll(/^\| `([^`]+)` \|/gmu)].map(([, name = '']) => name);

/** The values in one table row's second column: `field`'s, in "The report". */
const valuesOf = (field: string) =>
  ticked(new RegExp(`^\\| \`${field}\` \\|(.*)\\|$`, 'mu').exec(section('The report'))?.[1] ?? '');

/** What a placeholder can be: the list in the paragraph after "`<step>` is one of". */
function listed(placeholder: string): string[] {
  const names = section('The names counted');
  const at = names.indexOf(`\`<${placeholder}>\` is one of`);
  if (at === -1) throw new Error(`TELEMETRY.md doesn't list <${placeholder}>.`);
  const after = names.slice(names.indexOf('\n\n', at) + 2);
  return ticked(after.split('\n\n')[0] ?? '');
}

/** The error codes, in the doc's text block. */
const codes = () =>
  /```text\n([^`]*)```/u.exec(section('The names counted'))?.[1]?.split(/\s+/u).filter(Boolean) ??
  [];

/** Every name the doc says can be counted: its table's, each placeholder filled each way. */
function documentedNames(): Set<string> {
  const values: Record<string, string[]> = {
    step: listed('step'),
    kind: listed('kind'),
    site: listed('site'),
    code: codes(),
  };
  const expand = (pattern: string): string[] => {
    const placeholder = /<(\w+)>/u.exec(pattern);
    if (placeholder === null) return [pattern];
    const [whole, name = ''] = placeholder;
    const each = values[name];
    if (each === undefined) throw new Error(`TELEMETRY.md doesn't list <${name}>.`);
    return each.flatMap((value) => expand(pattern.replace(whole, value)));
  };
  return new Set(firstColumn(section('The names counted')).flatMap(expand));
}

/** The fields a report has, as the doc's table gives them. */
const documentedFields = () => firstColumn(section('The report'));

/** Whether `value` is a report as the doc describes one. */
function asDocumented(value: unknown) {
  const report = value as { browser: string; os: string; counts: Record<string, unknown> };
  const names = documentedNames();
  return {
    fields: Object.keys(report).sort(),
    browser: valuesOf('browser').includes(report.browser),
    os: valuesOf('os').includes(report.os),
    undocumented: Object.keys(report.counts).filter((name) => !names.has(name)),
    notCounts: Object.values(report.counts).filter(
      (n) => typeof n !== 'number' || !Number.isInteger(n) || n < 1,
    ),
  };
}

const opened: AppDb[] = [];
afterEach(async () => {
  for (const db of opened.splice(0)) {
    db.close();
    await Dexie.delete(db.name);
  }
});

describe('TELEMETRY.md', () => {
  it('lists a report’s four fields, the browsers and systems the endpoint takes, and an example that’s one', () => {
    expect(documentedFields()).toEqual(['version', 'browser', 'os', 'counts']);
    expect(valuesOf('browser')).toEqual([...BROWSERS]);
    expect(valuesOf('os')).toEqual([...SYSTEMS]);

    const example = /```json\n([^`]*)```/u.exec(section('The report'))?.[1] ?? '';
    expect(asDocumented(JSON.parse(example))).toEqual({
      fields: ['browser', 'counts', 'os', 'version'],
      browser: true,
      os: true,
      undocumented: [],
      notCounts: [],
    });
    // And the Worker takes it whole: nothing refused, no name dropped.
    expect(readReport(JSON.parse(example))).toMatchObject({ dropped: 0 });
  });

  it('lists every name the extension counts, and no other', () => {
    expect([...documentedNames()].sort()).toEqual([...COUNTED].sort());
  });

  it('a day with every counted event sends exactly its fields, and nothing a person typed or a page held', async () => {
    const db = new AppDb(crypto.randomUUID());
    opened.push(db);
    // Invented, and planted wherever fillfree keeps what a person gives it or a page held.
    const planted = {
      name: 'Ama Mensah',
      email: 'ama.mensah@example.test',
      answer: 'I kept the night ferries running through a winter of storms',
      title: 'Senior Dispatcher',
      company: 'Northwind Freight',
      address: 'https://careers.northwind.example.test/jobs/4471',
    };
    await db.table('profiles').put({ id: 'p1', updatedAt: 1, ...planted });
    await db.table('bank').put({ id: 'b1', updatedAt: 1, shelf: 'answers', text: planted.answer });
    await db.table('records').put({ id: 'r1', updatedAt: 1, ...planted });
    await db.table('jobs').put({ id: 'j1', updatedAt: 1, createdAt: 1, listed: [], ...planted });
    await db.table('postings').put({ jobId: 'j1', text: `${planted.title}, ${planted.company}` });

    const yesterday = new Date(2026, 11, 13, 15, 0).getTime();
    const totals = new Totals(db, { now: () => yesterday, build: 'chrome' });
    for (const name of COUNTED) await totals.count(name);

    const bodies: string[] = [];
    await sendTotals({
      db,
      address: 'https://totals.example.test/report',
      on: () => Promise.resolve(true),
      about: () => Promise.resolve({ version: '0.1.0', browser: 'chrome', os: 'mac' }),
      now: () => new Date(2026, 11, 14, 10, 0).getTime(),
      fetch: (_address, init) => {
        bodies.push(init.body as string);
        return Promise.resolve(new Response(null, { status: 204 }));
      },
    });

    expect(bodies).toHaveLength(1);
    const [body = ''] = bodies;
    const report = JSON.parse(body) as { counts: Record<string, number> };
    expect(asDocumented(report)).toEqual({
      fields: [...documentedFields()].sort(),
      browser: true,
      os: true,
      undocumented: [],
      notCounts: [],
    });
    expect(Object.keys(report.counts).sort()).toEqual([...COUNTED].sort());
    for (const value of Object.values(planted)) expect(body).not.toContain(value);
    for (const word of ['Mensah', 'Northwind', 'Dispatcher', 'ferries', 'example.test', '4471']) {
      expect(body).not.toContain(word);
    }
  });
});
