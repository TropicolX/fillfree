import type { Job } from '../../jobs/job';
import type { JobsRepository } from '../../jobs/jobs-repository';
import { ApplicationRecord, type Contact } from '../../tracker/record';
import type { RecordsRepository } from '../../tracker/records-repository';
import { cardOf, STAGE_NAMES } from './board';
import { dayOf, listOf } from './next-steps';

/*
 * "Download CSV" on the Applications page (SPEC 4.11; DESIGN 7, "Adding an application by hand,
 * and a CSV of them"): every application a row, for a spreadsheet, newest added first.
 */

/** The columns, in order, as the first row names them. */
export const COLUMNS = [
  'Title',
  'Company',
  'Stage',
  'Added on',
  'Applied on',
  'Link',
  'Next step',
  'Next step due',
  'Notes',
  'Contacts',
] as const;

/**
 * A field as RFC 4180 writes it: quoted where it holds a comma, a quote or a line break, its
 * quotes doubled. One starting as a formula would (=, +, -, @, a tab or a return) has an
 * apostrophe put first, so a spreadsheet shows it and doesn't run it: a title can come from a
 * web page.
 */
export function csvField(value: string): string {
  const plain = /^[=+\-@\t\r]/u.test(value) ? `'${value}` : value;
  return /[",\r\n]/u.test(plain) ? `"${plain.replaceAll('"', '""')}"` : plain;
}

/** Rows as a CSV file: a byte order mark first, so Excel reads it as UTF-8; rows end CR LF. */
export function csvText(rows: readonly (readonly string[])[]): string {
  return `\uFEFF${rows.map((row) => `${row.map(csvField).join(',')}\r\n`).join('')}`;
}

/** A contact as one line: name, role, email, phone and link, as far as they're known. */
const contactLine = ({ name, role, email, phone, link }: Contact): string =>
  [name, role, email, phone, link].filter((part) => part !== undefined).join(', ');

/** An application's row: as its card names it, and its next step as its page lists them. */
export function rowOf(record: ApplicationRecord, job?: Pick<Job, 'title' | 'company'>): string[] {
  const card = cardOf(record, job);
  const [next] = listOf(record.steps).todo;
  return [
    card.title,
    card.company ?? '',
    STAGE_NAMES[record.stage],
    dayOf(record.createdAt),
    record.sentAt === undefined ? '' : dayOf(record.sentAt),
    record.address ?? '',
    next?.words ?? '',
    next?.due ?? '',
    record.notes,
    record.contacts.map(contactLine).join('; '),
  ];
}

/** The file's name, by the day it's made: "fillfree-applications-2026-12-13.csv". */
export const csvName = (now: number): string => `fillfree-applications-${dayOf(now)}.csv`;

/**
 * The CSV of every application kept, newest added first, each by its job where the feed has it.
 * A record that doesn't read as one is left out, as the board leaves it out.
 */
export async function applicationsCsv(
  records: Pick<RecordsRepository, 'list'>,
  jobs: Pick<JobsRepository, 'get'>,
): Promise<string> {
  const read = (await records.list()).flatMap((row) => {
    const parsed = ApplicationRecord.safeParse(row);
    return parsed.success ? [parsed.data] : [];
  });
  read.sort((one, other) => other.createdAt - one.createdAt);
  const rows = await Promise.all(
    read.map(async (record) =>
      rowOf(record, record.jobId === undefined ? undefined : await jobs.get(record.jobId)),
    ),
  );
  return csvText([COLUMNS, ...rows]);
}
