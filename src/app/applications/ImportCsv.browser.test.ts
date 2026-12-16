import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { zipOf } from '../../documents/zip-writer';
import { ShownAt } from '../../errors/Failure';
import { matchOf } from '../../jobs/match';
import { setLogSink, type LogLevel } from '../../lib/logger';
import { ApplicationRecord } from '../../tracker/record';
import { type FromFile, pageOf } from '../../tracker/records-repository';
import type { Live } from '../live';
import { ApplicationsPage } from './ApplicationsPage';
import type { Reading } from './application-view';
import type { StartAsking } from './BeforeStart';
import { type Card, cardOf, dayWords } from './board';
import { orderOfLanguage } from './csv-days';
import { MOST_BYTES, MOST_ROWS } from './csv-table';
import type { Importing } from './ImportApplications';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';

/* "Import CSV" on the Applications page, over stand-ins for the records kept. */

let root: Root | undefined;
let restore: (() => void) | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  restore?.();
  restore = undefined;
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 16, 10).getTime();

const fixed = <T>(value: T): Live<T> => ({
  subscribe: () => () => undefined,
  value: () => value,
});

/** None of the page's other ways is pressed here. */
const unused = () => Promise.reject(new Error('Not asked here.'));
const control: QueueControl = {
  on: fixed(false),
  start: () => undefined,
  resume: () => undefined,
  stop: () => undefined,
  keptAwake: unused,
};
const actions: QueueActions = {
  goTo: unused,
  closes: unused,
  skip: unused,
  carryOn: unused,
  allow: unused,
  sent: unused,
  chooseNoAi: unused,
};
const asking: StartAsking = { asks: unused, save: unused, keep: unused, settle: unused };

const KEPT: Card = {
  id: 'kept',
  stage: 'applied',
  title: 'Fleet Planner',
  company: 'Northwind Freight',
  day: { sent: true, at: NOW },
  came: NOW,
  due: [],
};

/** A board whose cards change as `set` says. */
function changing(first: readonly Card[]) {
  let cards = first;
  const told = new Set<() => void>();
  const live: Live<readonly Card[]> = {
    subscribe: (tell) => {
      told.add(tell);
      return () => told.delete(tell);
    },
    value: () => cards,
  };
  const set = (next: readonly Card[]) => {
    cards = next;
    for (const tell of told) tell();
  };
  return { live, set };
}

/**
 * The page over `cards`, importing as `over` says: by default each application given is kept,
 * and none is a job kept already. What's asked of it is kept in `asked`.
 */
function show(cards: readonly Card[] = [KEPT], over: Partial<Importing> = {}) {
  const board = changing(cards);
  const asked = {
    kept: 0,
    added: [] as FromFile[][],
    undone: [] as string[][],
  };
  const importing: Importing = {
    kept: () => {
      asked.kept += 1;
      return Promise.resolve({ pages: [], matches: [] });
    },
    add: (applications) => {
      asked.added.push([...applications]);
      const records = applications.map((application, index) =>
        ApplicationRecord.parse({
          ...application,
          id: `new${String(index)}`,
          createdAt: NOW,
          updatedAt: NOW,
          imported: { stage: application.stage },
        }),
      );
      board.set([...records.map((record) => cardOf(record)), ...board.live.value()]);
      return Promise.resolve(records);
    },
    undo: (ids) => {
      asked.undone.push([...ids]);
      board.set(board.live.value().filter(({ id }) => !ids.includes(id)));
      return Promise.resolve();
    },
    ...over,
  };
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(ApplicationsPage, {
          queue: fixed([]),
          board: board.live,
          application: () => fixed<Reading>(undefined),
          moving: { move: unused, putBack: unused },
          changes: { note: unused, add: unused, replace: unused, take: unused, giveBack: unused },
          control,
          actions,
          asking,
          importing,
          now: () => NOW,
        }),
      ),
    );
  });
  return { asked };
}

const SHEET =
  'Company Name ,Job Title,Date Applied,Job Link,Location\r\n' +
  'Island Lines,Deck Officer,2026-12-03,careers.example.com/deck,Port\r\n' +
  'Harbourline,Purser,,,\r\n' +
  ',,,,Nowhere\r\n';

const STAGED =
  'Title,Company,Status\r\n' +
  'Deck Officer,Island Lines,Phone screen\r\n' +
  'Purser,Harbourline,Maybe later\r\n' +
  'Steward,Brightwater Ports, phone SCREEN\r\n' +
  'Pilot,Northwind Freight,\r\n';

const WIDE =
  'Title,Salary,Location,Contact\r\n' +
  'Deck Officer,"$48,000",Port,\r\n' +
  'Purser,,,Ama Mensah\r\n';

const DATED =
  'Title,Company,Date Applied\r\n' +
  'Deck Officer,Island Lines,03/04/2026\r\n' +
  'Purser,Harbourline,"December 3, 2026 → December 5, 2026"\r\n' +
  'Steward,Brightwater Ports,05/06/2026 9:30\r\n';

/** A sheet template: its title and a line of help above its names, its boxes unticked under. */
const TEMPLATE =
  'Job Search Tracker,,,,\r\n' +
  '"Add a row for each application, then move it along as you hear back.",,,,\r\n' +
  ',,,,\r\n' +
  'Company,Position,Status,Date Applied,Link\r\n' +
  'Island Lines,Deck Officer,Applied,2026-12-03,\r\n' +
  'Harbourline,Purser,Interviewing,2026-12-08,\r\n' +
  ',,FALSE,,\r\n';

/** A day as the card says it, in the browser's own language. */
const applied = (at: number) =>
  dayWords({ stage: 'applied', came: at, day: { sent: true, at } }, NOW);
const imported = (at: number) =>
  dayWords({ stage: 'applied', came: at, day: { sent: false, at, imported: true } }, NOW);

/** Chooses a file as the picker would hand it over. */
async function choose(contents: BlobPart, name = 'job-search.csv') {
  const input = document.querySelector<HTMLInputElement>('input[type="file"]');
  if (input === null) throw new Error('There is no file input.');
  await userEvent.upload(input, new File([contents], name, { type: 'text/csv' }));
}

const sheet = () => page.getByRole('dialog', { name: 'Import applications' });
const stages = () => sheet().getByRole('region', { name: 'Stages' });
const others = () =>
  sheet().getByRole('checkbox', { name: 'Add them to each application’s notes' });
/** What the first rows say, each its title, company and day, then its stage. */
const firstRows = () =>
  sheet()
    .getByRole('region', { name: 'First rows' })
    .getByRole('listitem')
    .elements()
    .map((row) => row.textContent);
/** A part's select, named by its value then its part. */
const picker = (part: string) => sheet().getByRole('button', { name: new RegExp(`${part}$`, 'u') });
const importButton = () => page.getByRole('button', { name: 'Import a CSV' });
const logs = () => {
  const logged: { level: LogLevel; message: string }[] = [];
  restore = setLogSink((level, message) => logged.push({ level, message }));
  return logged;
};

describe('importing applications from a CSV', () => {
  it('asks which column holds each part, chosen by their names, and imports them with Undo', async () => {
    const { asked } = show();

    await choose(SHEET);
    await expect.element(sheet().getByText('From job-search.csv: 3 rows.')).toBeVisible();
    await expect.element(picker('Job title')).toHaveTextContent('Job Title: Deck Officer');
    await expect.element(picker('Company')).toHaveTextContent('Company Name: Island Lines');
    await expect.element(picker('Applied on')).toHaveTextContent('Date Applied: 2026-12-03');
    await expect.element(picker('Link')).toHaveTextContent('Job Link: careers.example.com/deck');
    await expect.element(picker('Notes')).toHaveTextContent('Not in this file');
    await expect.element(picker('Stage')).toHaveTextContent('Not in this file');
    await expect.element(picker('Every application goes to')).toHaveTextContent('Applied');
    await expect.element(stages()).not.toBeInTheDocument();
    await expect
      .element(sheet().getByText(`Island Lines · ${applied(new Date(2026, 11, 3, 12).getTime())}`))
      .toBeVisible();
    await expect.element(sheet().getByText(`Harbourline · ${imported(NOW)}`)).toBeVisible();
    await expect
      .element(sheet().getByText('2 to add. Left out: 1 with no job title.'))
      .toBeVisible();

    await userEvent.click(sheet().getByRole('button', { name: 'Import 2 applications' }));
    await expect.element(page.getByText('Imported 2 applications.')).toBeVisible();
    await expect.element(sheet()).not.toBeInTheDocument();
    expect(asked.added).toEqual([
      [
        {
          title: 'Deck Officer',
          company: 'Island Lines',
          address: 'https://careers.example.com/deck',
          stage: 'applied',
          sentAt: new Date(2026, 11, 3, 12).getTime(),
          notes: 'Location: Port',
        },
        { title: 'Purser', company: 'Harbourline', stage: 'applied' },
      ],
    ]);
    await expect.element(importButton()).toHaveFocus();
    await expect.element(page.getByRole('heading', { name: 'Your applications 3' })).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(page.getByRole('heading', { name: 'Your applications 1' })).toBeVisible();
    expect(asked.undone).toEqual([['new0', 'new1']]);
    await expect.element(importButton()).toHaveFocus();
  });

  it('leaves out jobs kept already, by link or with none by title and company, read once', async () => {
    const { asked } = show([KEPT], {
      kept: () => {
        asked.kept += 1;
        return Promise.resolve({
          pages: [pageOf('https://careers.example.com/deck')],
          matches: [matchOf({ title: 'Purser', company: 'Harbourline' })],
        });
      },
    });

    await choose(SHEET);
    await expect
      .element(
        sheet().getByText(
          'Nothing to add. Left out: 2 already in your applications, 1 with no job title.',
        ),
      )
      .toBeVisible();
    // With no link, the deck officer is matched by title and company, and isn't one kept.
    await userEvent.click(picker('Link'));
    await userEvent.click(page.getByRole('option', { name: 'Not in this file' }));
    await expect
      .element(
        sheet().getByText(
          '1 to add. Left out: 1 already in your applications, 1 with no job title.',
        ),
      )
      .toBeVisible();
    expect(asked.kept).toBe(1);
  });

  it('asks for the column with the title where none goes by its name, and takes a column for one part', async () => {
    show();

    await choose('Role name,Employer\r\nDeck Officer,Island Lines\r\n');
    await expect.element(picker('Job title')).toHaveTextContent('Choose a column');
    await expect
      .element(sheet().getByText('Choose the column with each job’s title.'))
      .toBeVisible();
    await expect
      .element(sheet().getByRole('button', { name: 'Import applications' }))
      .toBeDisabled();

    await userEvent.click(picker('Job title'));
    await userEvent.click(page.getByRole('option', { name: 'Employer: Island Lines' }));
    // The column chosen for the title leaves the company.
    await expect.element(picker('Company')).toHaveTextContent('Not in this file');
    await userEvent.click(picker('Job title'));
    await userEvent.click(page.getByRole('option', { name: 'Role name: Deck Officer' }));
    await expect.element(sheet().getByText('1 to add.')).toBeVisible();
    await expect
      .element(sheet().getByRole('button', { name: 'Import 1 application' }))
      .toBeEnabled();
  });

  it('puts every application at the stage chosen', async () => {
    const { asked } = show();

    await choose(SHEET);
    await userEvent.click(picker('Every application goes to'));
    await userEvent.click(page.getByRole('option', { name: 'Interviewing' }));
    await userEvent.click(sheet().getByRole('button', { name: 'Import 2 applications' }));
    await expect.element(page.getByText('Imported 2 applications.')).toBeVisible();
    expect(asked.added[0]?.map(({ stage }) => stage)).toEqual(['interviewing', 'interviewing']);
  });

  it('asks the stage each value of the Stage column goes to, chosen by its name, and imports each at its own', async () => {
    const { asked } = show();

    await choose(STAGED);
    await expect.element(picker('Stage')).toHaveTextContent('Status: Phone screen');
    await expect.element(picker('Every application goes to')).not.toBeInTheDocument();
    // Applied for a value fillfree doesn't know and for none, then the stages in board order.
    await expect.element(picker('Maybe later · 1')).toHaveTextContent('Applied');
    await expect.element(picker('Left empty · 1')).toHaveTextContent('Applied');
    await expect.element(picker('Phone screen · 2')).toHaveTextContent('Screening');
    expect(firstRows()).toEqual([
      `Deck OfficerIsland Lines\u00a0· ${imported(NOW)}Screening`,
      `PurserHarbourline\u00a0· ${imported(NOW)}Applied`,
      `StewardBrightwater Ports\u00a0· ${imported(NOW)}Screening`,
    ]);

    await userEvent.click(picker('Maybe later · 1'));
    await userEvent.click(page.getByRole('option', { name: 'Saved' }));
    await expect.element(picker('Maybe later · 1')).toHaveTextContent('Saved');
    expect(firstRows()[1]).toBe(`PurserHarbourline\u00a0· ${imported(NOW)}Saved`);

    await userEvent.click(sheet().getByRole('button', { name: 'Import 4 applications' }));
    await expect.element(page.getByText('Imported 4 applications.')).toBeVisible();
    expect(asked.added[0]?.map(({ stage }) => stage)).toEqual([
      'screening',
      'saved',
      'screening',
      'applied',
    ]);
  });

  it('asks the stage for all again where the Stage column is taken away', async () => {
    const { asked } = show();

    await choose(STAGED);
    await userEvent.click(picker('Stage'));
    await userEvent.click(page.getByRole('option', { name: 'Not in this file' }));
    await expect.element(stages()).not.toBeInTheDocument();
    await userEvent.click(picker('Every application goes to'));
    await userEvent.click(page.getByRole('option', { name: 'Offer' }));
    await userEvent.click(sheet().getByRole('button', { name: 'Import 4 applications' }));
    await expect.element(page.getByText('Imported 4 applications.')).toBeVisible();
    expect(asked.added[0]?.map(({ stage }) => stage)).toEqual(['offer', 'offer', 'offer', 'offer']);
  });

  it('asks how days in numbers read where they read both ways, the browser’s way chosen', async () => {
    const { asked } = show();
    const april = new Date(2026, 3, 3, 12).getTime();
    const march = new Date(2026, 2, 4, 12).getTime();
    const june = new Date(2026, 5, 5, 12).getTime();
    const may = new Date(2026, 4, 6, 12).getTime();
    const long = (at: number) =>
      new Date(at).toLocaleDateString(undefined, {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    const dayFirst = orderOfLanguage() === 'day';

    await choose(DATED);
    const dates = sheet().getByRole('region', { name: 'Dates' });
    await expect.element(dates.getByText('03/04/2026 is')).toBeVisible();
    await expect.element(picker('03/04/2026 is')).toHaveTextContent(long(dayFirst ? april : march));
    await expect
      .element(sheet().getByText(`Island Lines · ${applied(dayFirst ? april : march)}`))
      .toBeVisible();

    await userEvent.click(picker('03/04/2026 is'));
    await userEvent.click(page.getByRole('option', { name: long(dayFirst ? march : april) }));
    await expect
      .element(sheet().getByText(`Island Lines · ${applied(dayFirst ? march : april)}`))
      .toBeVisible();
    await userEvent.click(sheet().getByRole('button', { name: 'Import 3 applications' }));
    await expect.element(page.getByText('Imported 3 applications.')).toBeVisible();
    expect(asked.added[0]?.map(({ sentAt }) => sentAt)).toEqual([
      dayFirst ? march : april,
      new Date(2026, 11, 3, 12).getTime(),
      dayFirst ? may : june,
    ]);
  });

  it('asks nothing of days whose order a part past 12 says', async () => {
    const { asked } = show();

    await choose('Title,Date Applied\r\nDeck Officer,03/04/2026\r\nPurser,13/04/2026\r\n');
    await expect.element(sheet().getByText('2 to add.')).toBeVisible();
    await expect.element(sheet().getByRole('region', { name: 'Dates' })).not.toBeInTheDocument();
    await userEvent.click(sheet().getByRole('button', { name: 'Import 2 applications' }));
    await expect.element(page.getByText('Imported 2 applications.')).toBeVisible();
    expect(asked.added[0]?.map(({ sentAt }) => sentAt)).toEqual([
      new Date(2026, 3, 3, 12).getTime(),
      new Date(2026, 3, 13, 12).getTime(),
    ]);
  });

  it('adds the columns no part takes to the notes, naming them', async () => {
    const { asked } = show();

    await choose(WIDE);
    await expect.element(others()).toBeChecked();
    await expect
      .element(
        sheet()
          .getByRole('region', { name: 'Other columns' })
          .getByText('Salary, Location, Contact'),
      )
      .toBeVisible();
    await userEvent.click(sheet().getByRole('button', { name: 'Import 2 applications' }));
    await expect.element(page.getByText('Imported 2 applications.')).toBeVisible();
    expect(asked.added[0]?.map(({ notes }) => notes)).toEqual([
      'Salary: $48,000\nLocation: Port',
      'Contact: Ama Mensah',
    ]);
  });

  it('leaves the other columns out of the notes where they’re left out', async () => {
    const { asked } = show();

    await choose(WIDE);
    // Pressed by its words: the box itself is drawn beside them.
    await userEvent.click(sheet().getByText('Add them to each application’s notes'));
    await expect.element(others()).not.toBeChecked();
    await userEvent.click(sheet().getByRole('button', { name: 'Import 2 applications' }));
    await expect.element(page.getByText('Imported 2 applications.')).toBeVisible();
    expect(asked.added[0]?.map(({ notes }) => notes)).toEqual([undefined, undefined]);
  });

  it('reads a template’s columns by its row of names under its title, passing over the rows above', async () => {
    show();

    await choose(TEMPLATE);
    await expect.element(sheet().getByText('From job-search.csv: 2 rows.')).toBeVisible();
    await expect.element(picker('Job title')).toHaveTextContent('Position: Deck Officer');
    await expect.element(picker('Company')).toHaveTextContent('Company: Island Lines');
    await expect.element(picker('Stage')).toHaveTextContent('Status: Applied');
    expect(firstRows()).toEqual([
      `Deck OfficerIsland Lines\u00a0· ${applied(new Date(2026, 11, 3, 12).getTime())}Applied`,
      `PurserHarbourline\u00a0· ${applied(new Date(2026, 11, 8, 12).getTime())}Interviewing`,
    ]);
  });

  it('reads the CSV in a zip, as Notion exports one, naming the file picked', async () => {
    show();
    const zip = await zipOf([
      { name: 'Applications 1a2b.csv', bytes: new TextEncoder().encode('Title\r\nPurser\r\n') },
      { name: 'Applications 1a2b_all.csv', bytes: new TextEncoder().encode(SHEET) },
    ]);

    await choose(new Uint8Array(zip), 'Export-5c1f.zip');
    await expect.element(sheet().getByText('From Export-5c1f.zip: 3 rows.')).toBeVisible();
    await expect.element(picker('Job title')).toHaveTextContent('Job Title: Deck Officer');
  });

  it('says what it can’t take from a file, and opens nothing', async () => {
    show();

    await choose('Title,Company\r\n');
    await expect.element(page.getByText('That file has no rows to import.')).toBeVisible();
    await choose(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0x00]), 'applications.xlsx');
    await expect
      .element(page.getByText('That file isn’t a CSV. Save it as CSV, then import that.'))
      .toBeVisible();
    await choose(`Title\n${'x\n'.repeat(MOST_ROWS + 1)}`);
    await expect
      .element(page.getByText('That file has more than 5,000 rows. Import it in parts.'))
      .toBeVisible();
    await choose(new Uint8Array(MOST_BYTES + 1));
    await expect
      .element(page.getByText('That file is over 5 MB. Import it in parts.'))
      .toBeVisible();
    expect(sheet().elements()).toHaveLength(0);
  });

  it('keeps the sheet as it was where they can’t be kept, saying so with its code and cause', async () => {
    const logged = logs();
    show([KEPT], { add: () => Promise.reject(new Error('QuotaExceededError: the disk is full')) });

    await choose(SHEET);
    await userEvent.click(sheet().getByRole('button', { name: 'Import 2 applications' }));
    await expect
      .element(sheet().getByText('fillfree couldn’t import them. Try again.'))
      .toBeVisible();
    await expect.element(sheet().getByText(/Code E169/u)).toBeVisible();
    await expect.element(picker('Job title')).toHaveTextContent('Job Title: Deck Officer');
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['error', 'Applications: the applications from a CSV weren’t kept'],
    ]);
  });

  it('counts every row to add where what’s kept can’t be read, logging why', async () => {
    const logged = logs();
    const { asked } = show([KEPT], {
      kept: () => Promise.reject(new Error('InvalidStateError: the database is closed')),
    });

    await choose(SHEET);
    await expect
      .element(sheet().getByText('2 to add. Left out: 1 with no job title.'))
      .toBeVisible();
    await userEvent.click(sheet().getByRole('button', { name: 'Import 2 applications' }));
    await expect.element(page.getByText('Imported 2 applications.')).toBeVisible();
    expect(asked.added[0]).toHaveLength(2);
    expect(logged.map(({ level, message }) => [level, message])).toEqual([
      ['error', 'Applications: the applications kept weren’t read for an import'],
    ]);
  });

  it('says where Undo can’t take them off, with its code', async () => {
    const logged = logs();
    show([KEPT], { undo: () => Promise.reject(new Error('DatabaseClosedError: closed')) });

    await choose(SHEET);
    await userEvent.click(sheet().getByRole('button', { name: 'Import 2 applications' }));
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect
      .element(page.getByText('fillfree couldn’t undo the import. Try again. Code E170.'))
      .toBeVisible();
    expect(logged.map(({ message }) => message)).toEqual([
      'Applications: an import wasn’t taken off again',
    ]);
  });

  it('imports from the empty page, focus going to "Import a CSV" as the board shows, and staying there as Undo empties it again', async () => {
    show([]);

    await expect.element(page.getByText('no applications yet.')).toBeVisible();
    await choose(SHEET);
    await userEvent.click(sheet().getByRole('button', { name: 'Import 2 applications' }));
    await expect.element(importButton()).toHaveFocus();

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect.element(page.getByText('no applications yet.')).toBeVisible();
    await expect.element(importButton()).toHaveFocus();
  });
});
