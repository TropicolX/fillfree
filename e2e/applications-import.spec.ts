import type { Page } from '@playwright/test';
import { zipOf } from '../src/documents/zip-writer';
import { expect, test } from './fixtures';
import { readStore } from './storage';

/*
 * "Import a CSV" on the built dashboard, from a file in the shape each tool's export gives (SPEC
 * 4.11; DESIGN 7, "Importing applications from a CSV"): Google Sheets' download of a template,
 * Notion's zip, and Excel's "CSV UTF-8", plain "CSV" where a comma is the decimal point, "CSV"
 * on a Mac, and "Unicode Text". Each file's text is written here as its tool writes it.
 */

/** What an imported application keeps that a file gives. */
interface Kept {
  title: string;
  company?: string;
  stage: string;
  address?: string;
  sentAt?: number;
  notes: string;
}

interface Picked {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** A day as year, month and day, in the browser's time zone, which is this machine's. */
const dayOf = (at: number | undefined) => {
  if (at === undefined) return undefined;
  const day = new Date(at);
  return [day.getFullYear(), day.getMonth() + 1, day.getDate()];
};

/**
 * Imports a file from the empty Applications page, the sheet saying `from`, with every choice as
 * the sheet makes it, and gives each application kept, by its title.
 */
async function imported(page: Page, extensionId: string, file: Picked, from: string) {
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'import a CSV' }).click();
  await (await choosing).setFiles(file);
  const sheet = page.getByRole('dialog', { name: 'Import applications' });
  await expect(sheet.getByText(from)).toBeVisible();
  await sheet.getByRole('button', { name: /^Import \d+ applications?$/u }).click();
  await expect(page.getByText(/^Imported \d+ applications?\.$/u)).toBeVisible();
  const ids = (await readStore(page, 'fillfree', 'records')) as string[];
  const kept = (await Promise.all(
    ids.map((id) => readStore(page, 'fillfree', 'records', id)),
  )) as Kept[];
  return new Map(kept.map((one) => [one.title, one]));
}

const lines = (rows: readonly string[], end: string) => rows.join(end) + end;

test('Google Sheets’ download of a template: its names under a title, its unticked boxes left', async ({
  page,
  extensionId,
}) => {
  // UTF-8 with no byte order mark; the template's title and help above its names, and a box in
  // every row of the sheet, unticked under the last application.
  const csv = lines(
    [
      'Job Search Tracker,,,,,,,',
      '"Add a row for each job you apply to, then change its status as you hear back.",,,,,,,',
      ',,,,,,,',
      'Company,Position,Location,Status,Date Applied,Link,Notes,Followed up',
      'Island Lines,Deck Officer,Port,Interviewing,12/3/2026,https://careers.example.com/deck,"Second round, Friday",TRUE',
      'Harbourline,Purser,Remote,Applied,11/15/2026,,,FALSE',
      'Brightwater Ports,Harbour Pilot,Port,Wishlist,,,,FALSE',
      ...Array.from({ length: 200 }, () => ',,,,,,,FALSE'),
    ],
    '\r\n',
  );
  const kept = await imported(
    page,
    extensionId,
    {
      name: 'Job Search Tracker - Applications.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csv, 'utf8'),
    },
    'From Job Search Tracker - Applications.csv: 3 rows.',
  );

  expect(kept.size).toBe(3);
  expect(kept.get('Deck Officer')).toMatchObject({
    company: 'Island Lines',
    stage: 'interviewing',
    address: 'https://careers.example.com/deck',
  });
  expect(dayOf(kept.get('Deck Officer')?.sentAt)).toEqual([2026, 12, 3]);
  expect(kept.get('Deck Officer')?.notes).toContain('Second round, Friday');
  expect(kept.get('Deck Officer')?.notes).toContain('Location: Port');
  expect(dayOf(kept.get('Purser')?.sentAt)).toEqual([2026, 11, 15]);
  expect(kept.get('Harbour Pilot')).toMatchObject({ stage: 'saved' });
  const board = page.getByRole('region', { name: 'Your applications 3' });
  await expect(board.getByRole('grid', { name: 'Interviewing 1' })).toBeVisible();
});

test('Notion’s export: the every-row CSV in a zip in the zip, its days written out', async ({
  page,
  extensionId,
}) => {
  // UTF-8 with a byte order mark; the title column "Name"; the view's file and the every-row
  // file, each page's own file beside them, in a second zip.
  const head = 'Name,Company,Status,Date Applied,URL,Tags';
  const rows = [
    'Deck Officer,Island Lines,Interview,"December 3, 2026",https://careers.example.com/deck,"Night, Ferries"',
    'Purser,Harbourline,Applied,"November 15, 2026",,',
    'Harbour Pilot,Brightwater Ports,Not started,,,',
  ];
  const text = (body: readonly string[]) =>
    new Uint8Array(Buffer.from(`\uFEFF${lines([head, ...body], '\n')}`, 'utf8'));
  const inner = await zipOf([
    { name: 'Job search 8d1e.csv', bytes: text(rows.slice(0, 1)) },
    { name: 'Job search 8d1e_all.csv', bytes: text(rows) },
    { name: 'Job search 8d1e/Deck Officer 3c4d.md', bytes: text([]) },
  ]);
  const outer = await zipOf([{ name: 'Export-2f1c7a9e-Part-1.zip', bytes: inner }]);
  const kept = await imported(
    page,
    extensionId,
    { name: 'Export-2f1c7a9e.zip', mimeType: 'application/zip', buffer: Buffer.from(outer) },
    'From Export-2f1c7a9e.zip: 3 rows.',
  );

  expect(kept.size).toBe(3);
  expect(kept.get('Deck Officer')).toMatchObject({
    company: 'Island Lines',
    stage: 'interviewing',
    address: 'https://careers.example.com/deck',
  });
  expect(dayOf(kept.get('Deck Officer')?.sentAt)).toEqual([2026, 12, 3]);
  expect(kept.get('Deck Officer')?.notes).toContain('Tags: Night, Ferries');
  expect(kept.get('Purser')).toMatchObject({ stage: 'applied' });
  expect(kept.get('Harbour Pilot')).toMatchObject({ stage: 'saved' });
});

test('Excel’s “CSV UTF-8”: a byte order mark, CR LF, and days with the day first', async ({
  page,
  extensionId,
}) => {
  const csv = lines(
    [
      'Job title,Company,Stage,Applied on',
      'Deck Officer,Café Harbour,Offer,03/12/2026',
      'Purser,Harbourline,Rejected,15/11/2026',
    ],
    '\r\n',
  );
  const kept = await imported(
    page,
    extensionId,
    { name: 'applications.csv', mimeType: 'text/csv', buffer: Buffer.from(`\uFEFF${csv}`, 'utf8') },
    'From applications.csv: 2 rows.',
  );

  expect(kept.get('Deck Officer')).toMatchObject({ company: 'Café Harbour', stage: 'offer' });
  expect(dayOf(kept.get('Deck Officer')?.sentAt)).toEqual([2026, 12, 3]);
  expect(kept.get('Purser')).toMatchObject({ stage: 'rejected' });
});

test('Excel’s plain “CSV” where a comma is the decimal point: Windows’ encoding and semicolons', async ({
  page,
  extensionId,
}) => {
  const csv = lines(
    [
      'Position;Company;Status;Date applied;Salary',
      'Deck Officer;Nørre Ferries;Applied;03.12.2026;48.000,50',
      'Purser;Harbourline;Screening;15.11.2026;',
    ],
    '\r\n',
  );
  const kept = await imported(
    page,
    extensionId,
    // Latin-1 is Windows' Western encoding for every letter here.
    { name: 'applications.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'latin1') },
    'From applications.csv: 2 rows.',
  );

  expect(kept.get('Deck Officer')).toMatchObject({ company: 'Nørre Ferries', stage: 'applied' });
  expect(dayOf(kept.get('Deck Officer')?.sentAt)).toEqual([2026, 12, 3]);
  expect(kept.get('Deck Officer')?.notes).toContain('Salary: 48.000,50');
  expect(kept.get('Purser')).toMatchObject({ stage: 'screening' });
});

test('Excel’s “CSV” on a Mac: rows ending in CR alone', async ({ page, extensionId }) => {
  const csv = lines(
    [
      'Title,Company,Status,Link',
      'Deck Officer,Island Lines,Withdrawn,careers.example.com/deck',
      'Purser,Harbourline,Applied,',
    ],
    '\r',
  );
  const kept = await imported(
    page,
    extensionId,
    { name: 'applications.csv', mimeType: 'text/csv', buffer: Buffer.from(csv, 'utf8') },
    'From applications.csv: 2 rows.',
  );

  expect(kept.get('Deck Officer')).toMatchObject({
    company: 'Island Lines',
    stage: 'withdrawn',
    address: 'https://careers.example.com/deck',
  });
  expect(kept.get('Purser')).toMatchObject({ company: 'Harbourline', stage: 'applied' });
});

test('Excel’s “Unicode Text”: UTF-16 with tabs between its fields', async ({
  page,
  extensionId,
}) => {
  const text = lines(
    [
      'Job Title\tCompany\tStatus',
      'Deck Officer\tCafé Harbour\tPhone screen',
      'Purser\tHarbourline\t',
    ],
    '\r\n',
  );
  const kept = await imported(
    page,
    extensionId,
    {
      name: 'applications.txt',
      mimeType: 'text/plain',
      buffer: Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]),
    },
    'From applications.txt: 2 rows.',
  );

  expect(kept.get('Deck Officer')).toMatchObject({ company: 'Café Harbour', stage: 'screening' });
  expect(kept.get('Purser')).toMatchObject({ stage: 'applied' });
});
