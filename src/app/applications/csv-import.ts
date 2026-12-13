import { MOST_NOTES, type Stage } from '../../tracker/record';
import type { FromFile } from '../../tracker/records-repository';
import { LONGEST, linkOf, sentAtOn } from './add-application';
import type { Table } from './csv-table';
import { dayOf } from './next-steps';

/*
 * What "Import CSV" makes of a file's table (SPEC 4.11; DESIGN 7, "Importing applications from a
 * CSV"): the column that holds each part of an application, chosen by its name, and each row as
 * an application to add.
 */

/** The parts of an application a column gives, in the order the sheet asks for them. */
export const PARTS = ['title', 'company', 'applied', 'link', 'notes'] as const;
export type Part = (typeof PARTS)[number];

/** Each part's column, by its place in the table; none where it isn't in the file. */
export type Columns = Partial<Record<Part, number>>;

/** What's chosen in the sheet: each part's column, and the stage every application goes to. */
export interface Choices {
  columns: Columns;
  stage: Stage;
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

/** A day the file gives, as a date field does ("2026-12-03"); none where it isn't a real one. */
export function dayIn(text: string): string | undefined {
  const written = /^(\d{4})-(\d{2})-(\d{2})(?:[T ]|$)/u.exec(text.trim());
  if (written === null) return undefined;
  const [, year = '', month = '', date = ''] = written;
  const day = new Date(Number(year), Number(month) - 1, Number(date));
  return day.getMonth() === Number(month) - 1 && day.getDate() === Number(date)
    ? `${year}-${month}-${date}`
    : undefined;
}

/** What a file's rows give: an application each, and how many had no title and are left out. */
export interface FromRows {
  applications: FromFile[];
  untitled: number;
}

/**
 * Each row as an application, as "Add application" takes one: its title and company trimmed and
 * stopped where the record stops them; its link where it's a web address; sent at noon on its day,
 * or now where that's today, where its stage is past Saved and the day is today or before.
 */
export function applicationsIn(
  { rows }: Table,
  { columns, stage }: Choices,
  now: number,
): FromRows {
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
    const day = stage === 'saved' ? undefined : dayIn(cell('applied'));
    const notes = cell('notes').slice(0, MOST_NOTES);
    applications.push({
      title,
      stage,
      ...(company === '' ? {} : { company }),
      ...(typeof link === 'string' && link.length <= LONGEST.link ? { address: link } : {}),
      ...(day === undefined || day > today ? {} : { sentAt: sentAtOn(day, now) }),
      ...(notes === '' ? {} : { notes }),
    });
  }
  return { applications, untitled };
}

/** "43 applications", "1 application". */
const howMany = (count: number): string =>
  `${count.toLocaleString()} application${count === 1 ? '' : 's'}`;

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
    ...(already > 0 ? [`${already.toLocaleString()} already in your applications`] : []),
    ...(untitled > 0 ? [`${untitled.toLocaleString()} with no job title`] : []),
  ];
  const added = adding > 0 ? `${adding.toLocaleString()} to add.` : 'Nothing to add.';
  return out.length === 0 ? added : `${added} Left out: ${out.join(', ')}.`;
}

/** The sheet's main button: "Import 43 applications", or "Import applications" with none. */
export const importWords = (adding: number): string =>
  adding > 0 ? `Import ${howMany(adding)}` : 'Import applications';

/** The toast once they're kept: "Imported 43 applications." */
export const importedWords = (count: number): string => `Imported ${howMany(count)}.`;
