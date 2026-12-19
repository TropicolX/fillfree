import { MOST_NOTES, type Stage, STAGES } from '../../tracker/record';
import type { FromFile } from '../../tracker/records-repository';
import { LONGEST, linkOf, sentAtOn } from './add-application';
import { dayIn, type Order, orderIn, type OrderFound } from './csv-days';
import type { Table } from './csv-table';
import { dayOf } from './next-steps';
import { figure } from '../../lib/written-in';

/*
 * What "Import CSV" makes of a file's table (SPEC 4.11; DESIGN 7, "Importing applications from a
 * CSV"): the column that holds each part of an application, chosen by its name; the stage each of
 * its stages goes to, by the names trackers give them; and each row as an application to add.
 */

/** The parts of an application a column gives, in the order the sheet asks for them. */
export const PARTS = ['title', 'company', 'stage', 'applied', 'link', 'notes'] as const;
export type Part = (typeof PARTS)[number];

/** Each part's column, by its place in the table; none where it isn't in the file. */
export type Columns = Partial<Record<Part, number>>;

/**
 * What's chosen in the sheet: each part's column; with a column for the stage, the stage each of
 * its values goes to, by its key; with none, the stage every application goes to; the order days
 * in numbers are read in; and whether the columns no part takes go into the notes.
 */
export interface Choices {
  columns: Columns;
  stages: Readonly<Record<string, Stage>>;
  stage: Stage;
  order: Order;
  others: boolean;
}

/** A name as it's compared: lower case, without accents, its words apart by anything else. */
export const keyOf = (name: string): string =>
  name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** The names each part's column goes by, the likeliest first (DESIGN 7's lists). */
const NAMES: Record<Part, readonly string[]> = {
  title: ['job title', 'title', 'position', 'position title', 'role', 'job', 'job name'],
  company: ['company', 'company name', 'employer', 'organisation', 'organization'],
  stage: ['stage', 'status', 'application status', 'list', 'progress'],
  applied: ['applied on', 'date applied', 'applied', 'application date', 'applied date'],
  link: ['link', 'job link', 'url', 'job url', 'posting', 'job posting', 'website link'],
  notes: ['notes', 'note', 'comments'],
};

/**
 * Each part's column, by the names it goes by, a column for one part at most. A first column
 * called "Name" is the job's title where nothing else is: Notion's first column is its title.
 */
export function columnsFor(names: readonly string[]): Columns {
  const keys = names.map(keyOf);
  const taken = new Set<number>();
  const columns: Columns = {};
  for (const part of PARTS) {
    for (const name of NAMES[part]) {
      const at = keys.findIndex((key, index) => key === name && !taken.has(index));
      if (at === -1) continue;
      columns[part] = at;
      taken.add(at);
      break;
    }
  }
  if (columns.title === undefined && keys[0] === 'name' && !taken.has(0)) columns.title = 0;
  return columns;
}

/** How many parts a row's cells name, as `tableOf` finds a template's row of names by. */
export const partsNamed = (row: readonly string[]): number => Object.keys(columnsFor(row)).length;

/**
 * The values trackers and sheet templates give each stage (DESIGN 7's lists). No reply and no
 * response are Applied: sent and not answered.
 */
const STAGE_VALUES: Record<Stage, readonly string[]> = {
  saved: [
    'saved',
    'wishlist',
    'wish list',
    'bookmarked',
    'interested',
    'not started',
    'not applied',
    'to apply',
    'applying',
  ],
  applied: [
    'applied',
    'submitted',
    'sent',
    'followed up',
    'waiting',
    'no reply',
    'no response',
    'ghosted',
  ],
  screening: ['screening', 'phone screen', 'recruiter call', 'assessment', 'take home'],
  interviewing: ['onsite', 'final round'],
  offer: ['offer', 'offered', 'offer received', 'negotiating', 'accepted', 'hired'],
  rejected: ['rejected', 'not selected', 'unsuccessful'],
  withdrawn: ['withdrawn', 'withdrew', 'i withdrew'],
};

/**
 * The stage a value of the Stage column names: any starting "Interview" (Interview scheduled,
 * Interviewed, Interview 2) is Interviewing. None for a value fillfree doesn't know.
 */
export function stageNamed(value: string): Stage | undefined {
  const key = keyOf(value);
  if (key.startsWith('interview')) return 'interviewing';
  return STAGES.find((stage) => STAGE_VALUES[stage].includes(key));
}

/** The stage a value goes to until it's chosen: the one it names, else Applied. */
export const stageFor = (key: string): Stage => stageNamed(key) ?? 'applied';

/** A value the Stage column holds: as it's first written, its key, and how many rows hold it. */
export interface StageValue {
  written: string;
  key: string;
  rows: number;
}

/**
 * Each value the column holds, case and spacing aside, in the order of the stages they name, then
 * the most rows first. Rows with no title aren't counted, as they aren't imported.
 */
export function stageValues({ rows }: Table, { title, stage }: Columns): StageValue[] {
  if (title === undefined || stage === undefined) return [];
  const values = new Map<string, StageValue>();
  for (const row of rows) {
    if ((row[title] ?? '').trim() === '') continue;
    const written = (row[stage] ?? '').trim();
    const key = keyOf(written);
    const value = values.get(key);
    if (value === undefined) values.set(key, { written, key, rows: 1 });
    else value.rows += 1;
  }
  const order = (key: string) => STAGES.indexOf(stageFor(key));
  return [...values.values()].sort(
    (one, other) => order(one.key) - order(other.key) || other.rows - one.rows,
  );
}

/** What the Applied on column's days in numbers say of their order, from the rows with a title. */
export function ordersIn({ rows }: Table, { title, applied }: Columns): OrderFound | undefined {
  if (title === undefined || applied === undefined) return undefined;
  return orderIn(
    rows.filter((row) => (row[title] ?? '').trim() !== '').map((row) => row[applied] ?? ''),
  );
}

/**
 * The columns no part takes that hold something in a row with a title, by their place: what the
 * notes can keep, so nothing in the file is lost without their say.
 */
export function otherColumns({ columns: names, rows }: Table, columns: Columns): number[] {
  const { title } = columns;
  if (title === undefined) return [];
  const titled = rows.filter((row) => (row[title] ?? '').trim() !== '');
  const taken = new Set(Object.values(columns));
  return names.flatMap((_, at) =>
    !taken.has(at) && titled.some((row) => (row[at] ?? '').trim() !== '') ? [at] : [],
  );
}

/** What a file's rows give: an application each, and how many had no title and are left out. */
export interface FromRows {
  applications: FromFile[];
  untitled: number;
}

/**
 * Each row as an application, as "Add application" takes one: at the stage its value goes to, or
 * the one for all; its title and company trimmed and stopped where the record stops them; its link
 * where it's a web address; sent at noon on its day, or now where that's today, where its stage is
 * past Saved and the day is today or before. Its notes are the Notes column's, then a link that
 * isn't a web address, then each other column with something in it, a line each, by its name.
 */
export function applicationsIn(
  table: Table,
  { columns, stages, stage: forAll, order, others }: Choices,
  now: number,
): FromRows {
  const { columns: names, rows } = table;
  const left = others ? otherColumns(table, columns) : [];
  const today = dayOf(now);
  const applications: FromFile[] = [];
  let untitled = 0;
  for (const row of rows) {
    const cell = (part: Part): string => {
      const at = columns[part];
      return at === undefined ? '' : (row[at] ?? '').trim();
    };
    const title = cell('title').slice(0, LONGEST.title);
    if (title === '') {
      untitled += 1;
      continue;
    }
    const company = cell('company').slice(0, LONGEST.company);
    const link = linkOf(cell('link'));
    const address = typeof link === 'string' && link.length <= LONGEST.link ? link : undefined;
    const key = keyOf(cell('stage'));
    const stage = columns.stage === undefined ? forAll : (stages[key] ?? stageFor(key));
    const day = stage === 'saved' ? undefined : dayIn(cell('applied'), order);
    const notes = [
      cell('notes'),
      address === undefined && cell('link') !== '' ? `Link: ${cell('link')}` : '',
      ...left.map((at) => {
        const value = (row[at] ?? '').trim();
        return value === '' ? '' : `${names[at] ?? ''}: ${value}`;
      }),
    ]
      .filter((line) => line !== '')
      .join('\n')
      .slice(0, MOST_NOTES);
    applications.push({
      title,
      stage,
      ...(company === '' ? {} : { company }),
      ...(address === undefined ? {} : { address }),
      ...(day === undefined || day > today ? {} : { sentAt: sentAtOn(day, now) }),
      ...(notes === '' ? {} : { notes }),
    });
  }
  return { applications, untitled };
}

/** "43 applications", "1 application". */
const howMany = (count: number): string => `${figure(count)} application${count === 1 ? '' : 's'}`;

/**
 * The sheet's line over its buttons: how many it adds and what it leaves out, or the column it
 * still needs.
 */
export function countLine({
  adding,
  already,
  untitled,
  titled,
}: {
  adding: number;
  already: number;
  untitled: number;
  titled: boolean;
}): string {
  if (!titled) return 'Choose the column with each job’s title.';
  const out = [
    ...(already > 0 ? [`${figure(already)} already in your applications`] : []),
    ...(untitled > 0 ? [`${figure(untitled)} with no job title`] : []),
  ];
  const added = adding > 0 ? `${figure(adding)} to add.` : 'Nothing to add.';
  return out.length === 0 ? added : `${added} Left out: ${out.join(', ')}.`;
}

/** The sheet's main button: "Import 43 applications", or "Import applications" with none. */
export const importWords = (adding: number): string =>
  adding > 0 ? `Import ${howMany(adding)}` : 'Import applications';

/** The toast once they're kept: "Imported 43 applications." */
export const importedWords = (count: number): string => `Imported ${howMany(count)}.`;
