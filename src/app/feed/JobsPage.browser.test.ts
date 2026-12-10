import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { Job } from '../../jobs/job';
import type { QueueItem } from '../../queue/item';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import type { NewJobs } from '../new-jobs';
import { JobsPage } from './JobsPage';

/* The feed's page, over made-up jobs and stand-ins for what it reads. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  scrollTo(0, 0);
});

/** A made-up job, first kept at `at`. */
const job = (id: number, at: number, more: Partial<Job> = {}): Job =>
  Job.parse({
    id: `j${String(id)}`,
    createdAt: at,
    updatedAt: at,
    source: 'remote-ok',
    sourceId: String(id),
    title: `Fleet Planner ${String(id)}`,
    company: 'Northwind Freight',
    place: 'Ystad, Sweden',
    listing: `https://remoteok.com/remote-jobs/${String(id)}`,
    ...more,
  });

/** New jobs as the page hears of them: a count to set, and how often it was told they're seen. */
function counting() {
  let count = 0;
  let seen = 0;
  const seenAt: (number | undefined)[] = [];
  const listeners = new Set<() => void>();
  const fresh: NewJobs = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    count: () => count,
    seen: (at) => {
      seen += 1;
      seenAt.push(at);
      count = 0;
      for (const each of listeners) each();
    },
  };
  const arrive = (more: number) => {
    count += more;
    for (const each of listeners) each();
  };
  return { fresh, arrive, seen: () => seen, seenAt };
}

/** The queue as the page reads it, with what's added kept in `added`. */
function queueOf(queued: ReadonlyMap<string, QueueItem['state']> = new Map(), fails = false) {
  const added: string[] = [];
  return {
    queued: { subscribe: () => () => undefined, value: () => queued },
    addToQueue: (each: Job) => {
      if (fails) return Promise.reject(new Error('The queue can’t be written to.'));
      added.push(each.title);
      return Promise.resolve();
    },
    added,
  };
}

function show(
  jobs: () => Promise<Job[]>,
  seenAt = 0,
  lookUp: (job: Job) => Promise<Job> = (each) => Promise.resolve(each),
  queue = queueOf(),
) {
  const counted = counting();
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    // On the Jobs page, as the dashboard gives it (`SHOWN_ON`).
    shown.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'jobs' } },
        createElement(JobsPage, {
          jobs,
          seenAt: () => Promise.resolve(seenAt),
          fresh: counted.fresh,
          lookUp,
          queued: queue.queued,
          addToQueue: queue.addToQueue,
        }),
      ),
    );
  });
  return counted;
}

const rows = () => page.getByRole('list', { name: 'Jobs' }).getByRole('listitem');

describe('the feed’s page', () => {
  it('lists each job with who and where, the sources it’s on linked back, and what’s new since the last look', async () => {
    const both = job(2, 200, {
      title: 'Senior Fleet Planner',
      source: 'greenhouse',
      sourceId: 'northwind/2',
      listing: 'https://job-boards.greenhouse.io/northwind/jobs/2',
      alsoOn: [
        { source: 'remote-ok', sourceId: '9', listing: 'https://remoteok.com/remote-jobs/9' },
      ],
    });
    const { seen } = show(() => Promise.resolve([both, job(1, 100, { place: '' })]), 150);

    await expect.element(page.getByText('2 jobs')).toBeVisible();
    await expect.element(rows().first()).toMatchTextContent(/^NewSenior Fleet Planner/);
    await expect.element(rows().nth(1)).not.toMatchTextContent(/New/);
    await expect.element(rows().first()).toMatchTextContent(/Northwind Freight · Ystad, Sweden/);
    await expect.element(rows().nth(1)).toMatchTextContent(/Northwind Freight(?! ·)/);
    const greenhouse = rows().first().getByRole('link', { name: 'Greenhouse' });
    await expect.element(greenhouse).toHaveAttribute('href', both.listing);
    await expect.element(greenhouse).toHaveAttribute('target', '_blank');
    await expect
      .element(rows().first().getByRole('link', { name: 'Remote OK' }))
      .toHaveAttribute('href', 'https://remoteok.com/remote-jobs/9');
    // Looking at it is seeing it, as it was when read: the rail's count goes.
    expect(seen()).toBe(1);
  });

  it('adds a job to the queue at the person’s press where its page is known, and says so once it’s in', async () => {
    const onBoard = (id: number) =>
      job(id, 100 + id, {
        source: 'greenhouse',
        sourceId: `northwind/${String(id)}`,
        listing: `https://job-boards.greenhouse.io/northwind/jobs/${String(id)}`,
      });
    const queue = queueOf(
      new Map([
        ['j2', 'paused'],
        ['j3', 'ended'],
      ]),
    );
    // Newest first: a board's job, one in the queue, one the queue is done with, and one whose
    // application page isn't known.
    show(
      () => Promise.resolve([onBoard(4), onBoard(2), onBoard(3), job(1, 50)]),
      0,
      undefined,
      queue,
    );
    await expect.element(page.getByText('4 jobs')).toBeVisible();

    await userEvent.click(
      rows().first().getByRole('button', { name: 'Add to your queue: Fleet Planner 4' }),
    );

    expect(queue.added).toEqual(['Fleet Planner 4']);
    // Added but not yet read again as queued (the stand-in's read never changes), its press stays
    // off, so a second press can't add the job twice.
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(
      rows().first().getByRole('button', { name: 'Add to your queue: Fleet Planner 4' }).element(),
    ).toBeDisabled();
    await expect.element(rows().nth(1)).toMatchTextContent(/In your queue/);
    for (const row of [rows().nth(2), rows().nth(3)]) {
      await expect
        .element(row.getByRole('button', { name: /to your queue/ }))
        .not.toBeInTheDocument();
      await expect.element(row).not.toMatchTextContent(/In your queue/);
    }
  });

  it('brings in jobs kept while it’s open only at the person’s word, marked new', async () => {
    let kept = [job(1, 100)];
    const { arrive, seen, seenAt } = show(() => Promise.resolve(kept), 150);
    await expect.element(page.getByText('1 job', { exact: true })).toBeVisible();

    kept = [job(3, 300), job(2, 200), ...kept];
    arrive(2);
    await expect.element(rows()).toHaveLength(1);
    await userEvent.click(page.getByRole('button', { name: 'Show 2 new jobs' }));

    await expect.element(page.getByText('3 jobs')).toBeVisible();
    await expect.element(rows().first()).toMatchTextContent(/^NewFleet Planner 3/);
    await expect.element(page.getByRole('button', { name: /^Show/ })).not.toBeInTheDocument();
    expect(seen()).toBe(2);
    // Seen as each read found it, so one kept after either read is still new.
    expect(seenAt).toEqual([100, 300]);
  });

  it('draws only the rows near the screen of a long list, and the rest as it scrolls', async () => {
    const many = Array.from({ length: 5_000 }, (_, at) => job(at, 5_000 - at));
    show(() => Promise.resolve(many));
    await expect.element(page.getByText('5,000 jobs')).toBeVisible();

    const drawn = rows().elements();
    expect(drawn.length).toBeLessThan(60);
    expect(drawn[0]?.getAttribute('aria-setsize')).toBe('5000');
    scrollTo(0, 96 * 2_000);
    await expect
      .poll(() =>
        rows()
          .elements()
          .map((each) => Number(each.getAttribute('aria-posinset'))),
      )
      .toContain(2_001);
    expect(rows().elements().length).toBeLessThan(60);
  });

  it('says so when there are no jobs yet, or they can’t be read', async () => {
    show(() => Promise.resolve([]));
    await expect.element(page.getByRole('heading', { name: 'no jobs yet.' })).toBeVisible();
    root?.unmount();
    document.body.replaceChildren();

    show(() => Promise.reject(new Error('Database closed.')));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read your jobs. Reload the page to try again.');
    await expectReportIt('E125', 'jobs');
  });

  it('applies where the employer’s page is known, and looks for it at the person’s press where it isn’t', async () => {
    const board = job(1, 100, {
      title: 'Deck Hand',
      source: 'greenhouse',
      sourceId: 'northwind/1',
      listing: 'https://job-boards.greenhouse.io/northwind/jobs/1',
    });
    const listed = job(2, 90, { title: 'Harbour Pilot' });
    const elsewhere = job(3, 80, { title: 'Mate' });
    const looked: string[] = [];
    show(
      () => Promise.resolve([board, listed, elsewhere]),
      0,
      (each) => {
        looked.push(each.title);
        return Promise.resolve(
          Job.parse(
            each.title === 'Harbour Pilot'
              ? {
                  ...each,
                  application: {
                    state: 'found',
                    posting: { board: 'lever', company: 'northwind', job: 'a1', applying: false },
                    address: 'https://jobs.lever.co/northwind/a1/apply',
                    from: 'lookup',
                    at: 1,
                  },
                }
              : { ...each, application: { state: 'missing', at: 1 } },
          ),
        );
      },
    );

    // On the employer's own board: its form, with nothing looked up.
    await expect
      .element(page.getByRole('link', { name: 'Apply: Deck Hand' }))
      .toHaveAttribute('href', 'https://job-boards.greenhouse.io/northwind/jobs/1');
    // A board's listing is never where it's applied to: it's looked for, at the press.
    await userEvent.click(page.getByRole('button', { name: 'Find where to apply: Harbour Pilot' }));
    await expect
      .element(page.getByRole('link', { name: 'Apply: Harbour Pilot' }))
      .toHaveAttribute('href', 'https://jobs.lever.co/northwind/a1/apply');
    // Not on the boards: the listing is where the person goes on from.
    await userEvent.click(page.getByRole('button', { name: 'Find where to apply: Mate' }));
    await expect
      .element(page.getByRole('link', { name: 'Open the listing: Mate' }))
      .toHaveAttribute('href', elsewhere.listing);
    expect(looked).toEqual(['Harbour Pilot', 'Mate']);
  });

  it('says so where the boards couldn’t be reached, keeps nothing, and tries again at the press', async () => {
    const listed = job(1, 100, { title: 'Harbour Pilot' });
    let tries = 0;
    show(
      () => Promise.resolve([listed]),
      0,
      (each) => {
        tries += 1;
        return tries === 1
          ? Promise.reject(new Error('No employer’s board could be reached.'))
          : Promise.resolve(Job.parse({ ...each, application: { state: 'missing', at: 1 } }));
      },
    );

    await userEvent.click(page.getByRole('button', { name: 'Find where to apply: Harbour Pilot' }));
    const again = page.getByRole('button', {
      name: 'Try again to find where to apply: Harbour Pilot',
    });
    await expect.element(again).toHaveTextContent('Couldn’t reach the boards. Try again.');
    await expectReportIt('E602', 'jobs');
    await userEvent.click(again);

    await expect
      .element(page.getByRole('link', { name: 'Open the listing: Harbour Pilot' }))
      .toBeVisible();
    expect(tries).toBe(2);
  });

  it('says so where a job couldn’t be added to the queue, with its code under its press', async () => {
    const onBoard = job(4, 104, {
      source: 'greenhouse',
      sourceId: 'northwind/4',
      listing: 'https://job-boards.greenhouse.io/northwind/jobs/4',
    });
    show(() => Promise.resolve([onBoard]), 0, undefined, queueOf(new Map(), true));

    await userEvent.click(page.getByRole('button', { name: 'Add to your queue: Fleet Planner 4' }));

    await expect
      .element(
        page.getByRole('button', { name: 'Try again to add to your queue: Fleet Planner 4' }),
      )
      .toHaveTextContent('Couldn’t add it. Try again');
    await expectReportIt('E126', 'jobs');
  });
});
