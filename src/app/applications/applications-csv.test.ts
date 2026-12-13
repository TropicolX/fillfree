import { describe, expect, it } from 'vitest';
import { ApplicationRecord } from '../../tracker/record';
import { applicationsCsv, COLUMNS, csvField, csvName, csvText, rowOf } from './applications-csv';

/* The CSV of applications, over made-up applications. */

const BOM = String.fromCharCode(0xfeff);
const on = (date: number, hour = 12) => new Date(2026, 11, date, hour).getTime();

const record = (id: string, over: Partial<ApplicationRecord> = {}) =>
  ApplicationRecord.parse({
    id,
    createdAt: on(1),
    updatedAt: on(2),
    title: 'Fleet Planner',
    ...over,
  });

describe('a field of the CSV', () => {
  it('is as it is where nothing in it needs quoting', () => {
    expect(csvField('Harbour Pilot')).toBe('Harbour Pilot');
    expect(csvField('')).toBe('');
    expect(csvField('Café crew’s lead')).toBe('Café crew’s lead');
  });

  it('is quoted where it holds a comma, a quote or a line break, its quotes doubled', () => {
    expect(csvField('Ystad, Sweden')).toBe('"Ystad, Sweden"');
    expect(csvField('The "night" run')).toBe('"The ""night"" run"');
    expect(csvField('First line\nsecond')).toBe('"First line\nsecond"');
    expect(csvField('Ends\r\n')).toBe('"Ends\r\n"');
  });

  it('starts with an apostrophe where it would start a formula', () => {
    for (const first of ['=', '+', '-', '@', '\t', '\r']) {
      expect(csvField(`${first}SUM(A1)`), JSON.stringify(first)).toMatch(/^"?'/u);
    }
    expect(csvField('=HYPERLINK("https://x.example")')).toBe(
      `"'=HYPERLINK(""https://x.example"")"`,
    );
    expect(csvField('- call back')).toBe("'- call back");
    // Inside a field, they're as written.
    expect(csvField('Pay: 40k-50k')).toBe('Pay: 40k-50k');
  });
});

describe('the CSV of applications', () => {
  it('starts with a byte order mark, each row ended CR LF', () => {
    expect(
      csvText([
        ['Title', 'Company'],
        ['Deck Officer', 'Island Lines, North'],
      ]),
    ).toBe(`${BOM}Title,Company\r\nDeck Officer,"Island Lines, North"\r\n`);
  });

  it('is a row an application, as its card names it, with its days, link, next step, notes and people', () => {
    const planner = record('a1', {
      address: 'https://jobs.lever.co/northwind/1/apply',
      jobId: 'job-1',
      stage: 'screening',
      sentAt: on(3, 9),
      sentBy: 'person',
      notes: 'Asked about the night routes.\nCall after the 20th.',
      steps: [
        { id: 's1', words: 'Send the portfolio', at: on(2) },
        { id: 's2', words: 'Call the recruiter back', at: on(2), due: '2026-12-18' },
        { id: 's3', words: 'Thank the panel', at: on(2), due: '2026-12-10', doneAt: on(3) },
      ],
      contacts: [
        { id: 'c1', name: 'Ines Okafor', role: 'Recruiter', email: 'ines@northwind.example' },
        { id: 'c2', name: 'Tom Reyes', phone: '555 0100' },
      ],
    });

    expect(rowOf(planner, { title: 'Fleet Planner', company: 'Northwind Freight' })).toEqual([
      'Fleet Planner',
      'Northwind Freight',
      'Screening',
      '2026-12-01',
      '2026-12-03',
      'https://jobs.lever.co/northwind/1/apply',
      'Call the recruiter back',
      '2026-12-18',
      'Asked about the night routes.\nCall after the 20th.',
      'Ines Okafor, Recruiter, ines@northwind.example; Tom Reyes, 555 0100',
    ]);
  });

  it('leaves out what an application doesn’t have', () => {
    expect(rowOf(record('a2', { title: 'Deck Officer', byHand: { stage: 'saved' } }))).toEqual([
      'Deck Officer',
      '',
      'Saved',
      '2026-12-01',
      '',
      '',
      '',
      '',
      '',
      '',
    ]);
  });

  it('is named by the day it’s made', () => {
    expect(csvName(on(13, 23))).toBe('fillfree-applications-2026-12-13.csv');
  });

  it('heads its rows with the columns, newest added first, by the job where the feed has it', async () => {
    const rows = [
      record('old', { title: 'Harbour Pilot', createdAt: on(1) }),
      { id: 'broken', title: 42 },
      record('new', { title: 'Job Application for Fleet Planner', createdAt: on(5), jobId: 'j1' }),
    ];
    const text = await applicationsCsv(
      { list: () => Promise.resolve(rows as ApplicationRecord[]) },
      {
        get: (id) =>
          Promise.resolve(
            id === 'j1'
              ? ({ title: 'Fleet Planner', company: 'Northwind Freight' } as never)
              : undefined,
          ),
      },
    );

    const lines = text.slice(BOM.length).split('\r\n');
    expect(text.startsWith(BOM)).toBe(true);
    expect(lines[0]).toBe(COLUMNS.join(','));
    expect(lines.slice(1).map((line) => line.split(',').slice(0, 3))).toEqual([
      ['Fleet Planner', 'Northwind Freight', 'Saved'],
      ['Harbour Pilot', '', 'Saved'],
      [''],
    ]);
  });
});
