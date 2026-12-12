import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { Job } from '../../jobs/job';
import { ApplicationRecord } from '../../tracker/record';
import type { Live } from '../live';
import shell from '../shell.module.css';
import { shortDay } from '../short-day';
import { ApplicationsPage } from './ApplicationsPage';
import type { StartAsking } from './BeforeStart';
import type { Reading } from './application-view';
import { type Card, cardOf } from './board';
import type { Moving } from './board-moves';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';

/* An application's own page on the Applications page, over made-up applications. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  history.replaceState(null, '', location.pathname + location.search);
});

const NOW = new Date(2026, 11, 12, 14, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;
const SENT = NOW - 9 * DAY;

const fixed = <T>(value: T): Live<T> => ({
  subscribe: () => () => undefined,
  value: () => value,
});

/** A value that changes as the test says, telling whoever's showing it. */
function changing<T>(first: T) {
  let value = first;
  const listeners = new Set<() => void>();
  return {
    live: {
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      value: () => value,
    } satisfies Live<T>,
    set: (next: T) => {
      value = next;
      for (const each of listeners) each();
    },
  };
}

/** None of the queue's ways is pressed here. */
const unused = () => Promise.reject(new Error('Not asked of an application’s page.'));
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

const JOB = Job.parse({
  id: 'j7',
  createdAt: 1,
  updatedAt: 1,
  source: 'remote-ok',
  sourceId: '7',
  title: 'Fleet Planner',
  company: 'Northwind Freight',
  place: 'Ystad, Sweden',
  listing: 'https://remote-ok.example/jobs/7',
});

const record = (id: string, over: Partial<ApplicationRecord> = {}) =>
  ApplicationRecord.parse({
    id,
    createdAt: NOW - 12 * DAY,
    updatedAt: NOW - 2 * DAY,
    address: `https://job-boards.greenhouse.io/northwind/jobs/${id}`,
    title: 'Job Application for Fleet Planner at Northwind Freight',
    jobId: JOB.id,
    company: 'Northwind Freight',
    stage: 'screening',
    by: 'agent',
    sentAt: SENT,
    sentBy: 'agent',
    ...over,
  });

const PLANNER = record('a1');
const PILOT = record('a2', {
  title: 'Harbour Pilot',
  address: 'https://careers.brightwater.example/jobs/9',
  jobId: undefined,
  stage: 'saved',
  company: 'Brightwater Ports',
  by: 'panel',
  sentAt: undefined,
  sentBy: undefined,
});

/** Each application's page, from its record and the job where the feed has it. */
const readingOf =
  (records: readonly ApplicationRecord[]) =>
  (id: string): Live<Reading> => {
    const kept = records.find((each) => each.id === id);
    if (kept === undefined) return fixed<Reading>('gone');
    return fixed<Reading>(kept.jobId === JOB.id ? { record: kept, job: JOB } : { record: kept });
  };

function show({
  records = [PLANNER, PILOT],
  application = readingOf(records),
  moving = { move: unused, putBack: unused },
}: {
  records?: readonly ApplicationRecord[];
  application?: (id: string) => Live<Reading>;
  moving?: Moving;
} = {}) {
  const cards: readonly Card[] = records.map((each) =>
    cardOf(each, each.jobId === JOB.id ? JOB : undefined),
  );
  // Inside the dashboard's page, as it's shown.
  const host = document.createElement('main');
  host.className = shell['page'] ?? '';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(ApplicationsPage, {
          queue: fixed([]),
          board: fixed(cards),
          application,
          moving,
          control,
          actions,
          asking,
          now: () => NOW,
        }),
      ),
    );
  });
}

const detail = (name: string) => page.getByRole('article', { name });

describe('an application’s page', () => {
  it('opens from its card’s title at its own address, and goes back to its card', async () => {
    show();
    const board = page.getByRole('region', { name: 'Your applications 2' });
    const title = board
      .getByRole('row', { name: 'Fleet Planner' })
      .getByRole('link', { name: 'Fleet Planner' });
    await title.click();

    expect(location.hash).toBe('#/applications/a1');
    const opened = detail('Fleet Planner');
    await expect
      .element(opened.getByRole('heading', { level: 2, name: 'Fleet Planner' }))
      .toHaveFocus();
    // The board waits under it, out of sight, as they left it.
    await expect.element(board).not.toBeInTheDocument();
    expect(document.querySelector('[role="grid"]')).not.toBeNull();

    await opened.getByRole('link', { name: 'Back to your applications' }).click();
    expect(location.hash).toBe('#/applications');
    await expect.element(board).toBeVisible();
    await expect.element(board.getByRole('row', { name: 'Fleet Planner' })).toHaveFocus();
  });

  it('heads it with the job, the company and place, where it stands, “Move” and the job’s link', async () => {
    location.hash = '#/applications/a1';
    show();

    const opened = detail('Fleet Planner');
    await expect
      .element(opened)
      .toHaveTextContent(
        [
          'Back to your applications',
          'Fleet Planner',
          'Northwind Freight · Ystad, Sweden',
          `Screening · Applied ${shortDay(SENT, NOW)}`,
          'Move',
          'See the job',
        ].join(''),
      );
    await expect
      .element(opened.getByRole('link', { name: 'See the job' }))
      .toHaveAttribute('href', '#/jobs/j7');
    await expect.element(opened.getByRole('button', { name: 'Move: Fleet Planner' })).toBeVisible();
  });

  it('says only the day at Saved and Applied, the company alone without its job, and opens its own page', async () => {
    location.hash = '#/applications/a2';
    show();

    const opened = detail('Harbour Pilot');
    await expect
      .element(opened)
      .toHaveTextContent(
        `Back to your applicationsHarbour PilotBrightwater PortsSaved ${shortDay(PILOT.createdAt, NOW)}MoveOpen its page`,
      );
    const own = opened.getByRole('link', { name: 'Open its page' });
    await expect.element(own).toHaveAttribute('href', 'https://careers.brightwater.example/jobs/9');
    await expect.element(own).toHaveAttribute('target', '_blank');
    await expect.element(own).toHaveAttribute('rel', 'noreferrer');
  });

  it('has no line for who it’s for where nothing says', async () => {
    location.hash = '#/applications/a3';
    show({
      records: [record('a3', { title: 'Harbour Pilot', jobId: undefined, company: undefined })],
    });

    await expect
      .element(detail('Harbour Pilot'))
      .toHaveTextContent(
        `Back to your applicationsHarbour PilotScreening · Applied ${shortDay(SENT, NOW)}MoveOpen its page`,
      );
  });

  it('moves it from the page, with a toast and Undo, as its card does', async () => {
    location.hash = '#/applications/a1';
    const move = vi.fn<Moving['move']>(() =>
      Promise.resolve({ before: PLANNER, after: { ...PLANNER, stage: 'interviewing' } }),
    );
    show({ moving: { move, putBack: unused } });

    await detail('Fleet Planner').getByRole('button', { name: 'Move: Fleet Planner' }).click();
    await page.getByRole('menuitem', { name: 'Interviewing' }).click();

    expect(move).toHaveBeenCalledWith('a1', 'interviewing');
    await expect.element(page.getByText('Moved to Interviewing.')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Undo' })).toBeVisible();
  });

  it('holds its heading while it’s read, and keeps focus on it once it is', async () => {
    const reading = changing<Reading>(undefined);
    show({ application: () => reading.live });
    location.hash = '#/applications/a1';

    const heading = page.getByRole('heading', { level: 2, name: 'Loading the application' });
    await expect.element(heading).toHaveFocus();
    const held = heading.element();

    reading.set({ record: PLANNER, job: JOB });

    await expect
      .element(page.getByRole('heading', { level: 2, name: 'Fleet Planner' }))
      .toHaveFocus();
    expect(document.activeElement).toBe(held);
  });

  it('says so where there’s no application at its address, with the way back', async () => {
    location.hash = '#/applications/gone';
    show();

    const opened = detail('That application isn’t here');
    await expect
      .element(opened)
      .toHaveTextContent(
        'Back to your applicationsThat application isn’t hereIt may have been deleted.',
      );
  });

  it('says so, with its code, where it can’t be read', async () => {
    location.hash = '#/applications/a1';
    show({ application: () => fixed<Reading>('unread') });

    const alert = page.getByRole('alert');
    await expect
      .element(alert)
      .toHaveTextContent('fillfree couldn’t read this application.Reload the page to try again.');
    await expectReportIt('E156', 'applications');
    // Not named by a heading that isn't there.
    await expect.element(page.getByRole('article')).not.toHaveAttribute('aria-labelledby');
    await expect
      .element(page.getByRole('link', { name: 'Back to your applications' }))
      .toBeVisible();
  });

  it('wraps a long title whole, at the lead’s measure', async () => {
    const long = 'Senior Fleet Planning and Scheduling Coordinator, Northern Routes '
      .repeat(4)
      .trim();
    location.hash = '#/applications/a1';
    show({ records: [record('a1', { jobId: undefined, title: long })] });

    const heading = page.getByRole('heading', { level: 2, name: long });
    await expect.element(heading).toBeVisible();
    const article = heading.element().closest('article')?.getBoundingClientRect();
    expect(heading.element().getBoundingClientRect().right).toBeLessThanOrEqual(
      article?.right ?? 0,
    );
    expect(article?.width).toBeLessThanOrEqual(540);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
  });
});

describe('a card’s title on the board', () => {
  it('is a stop for Tab between its card and its grip', async () => {
    show();
    const row = page.getByRole('row', { name: 'Fleet Planner' });
    await expect.element(row).toBeVisible();
    row.element().focus();

    await userEvent.keyboard('{Tab}');

    await expect.element(row.getByRole('link', { name: 'Fleet Planner' })).toHaveFocus();
    await expect
      .element(row.getByRole('link', { name: 'Fleet Planner' }))
      .toHaveAttribute('href', '#/applications/a1');
  });
});
