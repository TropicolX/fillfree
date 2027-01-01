import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { KeptInterview, KeptInterviews } from '../../calendars/kept-interviews';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { Job } from '../../jobs/job';
import { type LogLevel, setLogSink } from '../../lib/logger';
import { ApplicationRecord, type Contact } from '../../tracker/record';
import type { Live } from '../live';
import buttons from '../../ui/components/button.module.css';
import shell from '../shell.module.css';
import { shortDay } from '../short-day';
import { ApplicationsPage } from './ApplicationsPage';
import type { StartAsking } from './BeforeStart';
import type { ApplicationChanges } from './application-changes';
import type { Opened, Reading } from './application-view';
import { type Card, cardOf } from './board';
import type { Moving } from './board-moves';
import type { WritingToThem } from './writing-to-them';
import type { PostingPeople, SiteLook } from './people-reads';
import { readySteps } from './get-ready';
import { timeWords } from './interview-words';
import type { CardChanges } from './Interviews';
import type { Found } from './posting-people';
import type { Site } from '../../research/site';
import type { QueueActions } from './queue-actions';
import type { QueueControl } from './queue-control';
/** A day as the text matcher reads it, which takes its no-break spaces for spaces. */
const spaced = (day: string) => day.replace(/\u00a0/g, ' ');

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
  start: () => Promise.resolve(),
  resume: () => undefined,
  stop: () => Promise.resolve(),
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
  takeOut: unused,
  putBack: unused,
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
  changes = { note: unused, add: unused, replace: unused, take: unused, giveBack: unused },
  people,
  look,
  interviews,
  interviewChanges,
  writing,
}: {
  records?: readonly ApplicationRecord[];
  application?: (id: string) => Live<Reading>;
  interviews?: (id: string) => Live<readonly KeptInterview[] | undefined>;
  interviewChanges?: CardChanges;
  moving?: Moving;
  changes?: ApplicationChanges;
  people?: (opened: Opened) => Promise<PostingPeople>;
  look?: (site: Site) => Promise<SiteLook>;
  writing?: WritingToThem;
} = {}) {
  const cards: readonly Card[] = records.map((each) =>
    cardOf(each, each.jobId === JOB.id ? JOB : undefined),
  );
  // Inside the dashboard's page, as it's shown.
  const host = document.createElement('main');
  host.className = shell['headed'] ?? '';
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
          changes,
          control,
          actions,
          asking,
          now: () => NOW,
          ...(people !== undefined && { people }),
          ...(look !== undefined && { look }),
          ...(interviews !== undefined && { interviews }),
          ...(interviewChanges !== undefined && { interviewChanges }),
          ...(writing !== undefined && { writing }),
        }),
      ),
    );
  });
}

const detail = (name: string) => page.getByRole('article', { name });

/** Text as a pattern matches it, each character as itself. */
const literal = (text: string) => text.replace(/[.*+?^$(){}|[\]\\]/gu, '\\$&');

/** An article's text from its start that's its head, as said, and then its parts. */
const headed = (head: string) => new RegExp(`^${literal(head)}Next steps`, 'u');

/** The stage track's words: each stage's name, then its day or that it's not yet. */
const track = (...stages: [name: string, at?: number | 'not yet'][]) =>
  stages
    .map(([name, at]) =>
      at === undefined ? name : `${name}${at === 'not yet' ? at : shortDay(at, NOW)}`,
    )
    .join('');

/** Fleet Planner's track: kept, sent, and at Screening with no move to it kept. */
const PLANNER_TRACK = track(
  ['Saved', NOW - 12 * DAY],
  ['Applied', SENT],
  ['Screening'],
  ['Interviewing', 'not yet'],
  ['Offer', 'not yet'],
);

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
      .poll(() => opened.element().textContent)
      .toMatch(
        headed(
          [
            'Back to your applications',
            'Fleet Planner',
            'Northwind Freight\u00a0· Ystad, Sweden',
            PLANNER_TRACK,
            // The way to the job after "or", as a head's other ways are.
            'Move',
            'or',
            'See the job',
          ].join(''),
        ),
      );
    await expect
      .element(opened.getByRole('link', { name: 'See the job' }))
      .toHaveAttribute('href', '#/jobs/j7');
    await expect.element(opened.getByRole('button', { name: 'Move: Fleet Planner' })).toBeVisible();
  });

  it('heads it as a job’s page is: the title at the band’s size, who it’s for in the lead’s type, and “Move” the white pill', async () => {
    location.hash = '#/applications/a1';
    show();

    const opened = detail('Fleet Planner');
    const heading = opened.getByRole('heading', { level: 2, name: 'Fleet Planner' });
    await expect.element(heading).toBeVisible();
    const title = heading.element();
    // What a token's font or colour is drawn as.
    const drawn = (property: 'font' | 'color', token: string) => {
      const probe = document.createElement('p');
      probe.style[property] = `var(${token})`;
      document.body.append(probe);
      const style = getComputedStyle(probe);
      const { fontSize, fontWeight, fontFamily, color } = style;
      probe.remove();
      return { fontSize, fontWeight, fontFamily, color };
    };
    const { fontSize, fontWeight, fontFamily } = drawn('font', '--type-head-band');
    expect(getComputedStyle(title)).toMatchObject({ fontSize, fontWeight, fontFamily });
    expect(getComputedStyle(title).color).toBe(drawn('color', '--brand-text').color);

    // Who it's for in the lead's type, muted, as a job's facts are on its head.
    const about = opened.getByText('Northwind Freight · Ystad, Sweden').element();
    expect(getComputedStyle(about).fontSize).toBe(drawn('font', '--type-step-lead').fontSize);
    expect(getComputedStyle(about).color).toBe(drawn('color', '--brand-muted').color);

    const move = opened.getByRole('button', { name: 'Move: Fleet Planner' }).element();
    expect(move.classList.contains(buttons['cta'] ?? '')).toBe(true);
    expect(move.querySelector('svg')).not.toBeNull();
  });

  it('shows the track from Saved, the company alone without its job, and opens its own page', async () => {
    location.hash = '#/applications/a2';
    show();

    const opened = detail('Harbour Pilot');
    await expect
      .poll(() => opened.element().textContent)
      .toMatch(
        headed(
          `Back to your applicationsHarbour PilotBrightwater Ports${track(
            ['Saved', PILOT.createdAt],
            ['Applied', 'not yet'],
            ['Screening', 'not yet'],
            ['Interviewing', 'not yet'],
            ['Offer', 'not yet'],
          )}MoveorOpen its page`,
        ),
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
      .poll(() => detail('Harbour Pilot').element().textContent)
      .toMatch(headed(`Back to your applicationsHarbour Pilot${PLANNER_TRACK}MoveorOpen its page`));
  });

  it('has no way to a page where it was added by hand with no link', async () => {
    location.hash = '#/applications/a4';
    show({
      records: [
        record('a4', {
          title: 'Deck Officer',
          jobId: undefined,
          company: 'Island Lines',
          address: undefined,
          byHand: { stage: 'screening' },
        }),
      ],
    });

    await expect
      .poll(() => detail('Deck Officer').element().textContent)
      .toMatch(
        headed(
          `Back to your applicationsDeck OfficerIsland Lines${track(
            ['Saved'],
            ['Applied', SENT],
            ['Screening', NOW - 12 * DAY],
            ['Interviewing', 'not yet'],
            ['Offer', 'not yet'],
          )}Move`,
        ),
      );
  });

  it('shows where it stands as a list of stages, the one it’s at the current step', async () => {
    location.hash = '#/applications/a1';
    show({
      records: [
        record('a1', {
          stage: 'interviewing',
          moves: [
            { to: 'screening', at: NOW - 7 * DAY },
            { to: 'interviewing', at: NOW - 3 * DAY },
          ],
        }),
      ],
    });

    const stages = detail('Fleet Planner').getByRole('list', { name: 'Stages' });
    await expect.element(stages).toBeVisible();
    const items = stages.getByRole('listitem');
    expect(items.elements()).toHaveLength(5);
    expect(items.nth(3).element().textContent).toBe(`Interviewing${shortDay(NOW - 3 * DAY, NOW)}`);
    await expect.element(items.nth(3)).toHaveAttribute('aria-current', 'step');
    for (const at of [0, 1, 2, 4])
      expect(items.nth(at).element()).not.toHaveAttribute('aria-current');
    // The one it's at in the strong type, and the ones to come muted.
    const weight = (at: number, name: string) =>
      Number(getComputedStyle(items.nth(at).getByText(name).element()).fontWeight);
    expect(weight(3, 'Interviewing')).toBeGreaterThan(weight(2, 'Screening'));
    expect(getComputedStyle(items.nth(4).element()).color).not.toBe(
      getComputedStyle(items.nth(2).element()).color,
    );
  });

  it('ends the track where it was rejected, after the furthest stage it reached, its end muted', async () => {
    location.hash = '#/applications/a1';
    show({
      records: [
        record('a1', {
          stage: 'rejected',
          moves: [
            { to: 'screening', at: NOW - 7 * DAY },
            { to: 'rejected', at: NOW - 2 * DAY },
          ],
        }),
      ],
    });

    const stages = detail('Fleet Planner').getByRole('list', { name: 'Stages' });
    await expect
      .poll(() => stages.element().textContent)
      .toBe(
        track(
          ['Saved', NOW - 12 * DAY],
          ['Applied', SENT],
          ['Screening', NOW - 7 * DAY],
          ['Rejected', NOW - 2 * DAY],
        ),
      );
    const end = stages.getByRole('listitem').last();
    await expect.element(end).toHaveAttribute('aria-current', 'step');
    // Its segment the head's muted text at half, not the highlighter of a stage it's at on the
    // way, nor the white of the stages done.
    const segment = end.element().firstElementChild;
    if (segment === null) throw new Error('The end has no segment');
    const probe = document.createElement('p');
    probe.style.color = 'var(--brand-muted)';
    document.body.append(probe);
    const muted = getComputedStyle(probe).color;
    probe.remove();
    expect(getComputedStyle(segment).backgroundColor).toBe(muted);
    expect(getComputedStyle(segment).opacity).toBe(
      getComputedStyle(document.documentElement).getPropertyValue('--veil-end').trim(),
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

  it('fills the stage a move from the page reaches, and Offer then pops; a step back or Undo draws nothing', async () => {
    location.hash = '#/applications/a1';
    let now = PLANNER;
    const reading = changing<Reading>({ record: now, job: JOB });
    const standing = (record: ApplicationRecord) => {
      now = record;
      reading.set({ record, job: JOB });
    };
    const move = vi.fn<Moving['move']>((_id, stage) => {
      const before = now;
      standing({ ...now, stage, moves: [...now.moves, { to: stage, at: Date.now() }] });
      return Promise.resolve({ before, after: now });
    });
    const putBack = vi.fn<Moving['putBack']>(({ before }) => {
      standing(before);
      return Promise.resolve(true);
    });
    show({ application: () => reading.live, moving: { move, putBack } });
    const moveTo = async (stage: string) => {
      await detail('Fleet Planner').getByRole('button', { name: 'Move: Fleet Planner' }).click();
      await page.getByRole('menuitem', { name: stage }).click();
    };
    // The stage it's at, whether its segment fills, and whether it pops as Offer.
    const at = () => {
      const stage = detail('Fleet Planner').element().querySelector('[aria-current="step"]');
      return [
        stage?.children[1]?.textContent,
        stage?.firstElementChild?.hasAttribute('data-filling'),
        stage?.hasAttribute('data-offered'),
      ];
    };

    await moveTo('Interviewing');
    await expect.poll(at).toEqual(['Interviewing', true, false]);
    await moveTo('Offer');
    await expect.poll(at).toEqual(['Offer', true, true]);
    await moveTo('Applied');
    await expect.poll(at).toEqual(['Applied', false, false]);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(at).toEqual(['Offer', false, false]);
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

  it('holds the head’s shape while it’s read, so nothing under it moves once it is', async () => {
    // At the dashboard's narrowest (DESIGN 9): narrower, who it's for and its ways wrap, which a
    // line held for them can't know.
    await page.viewport(1_024, 900);
    try {
      const reading = changing<Reading>(undefined);
      show({ application: () => reading.live });
      location.hash = '#/applications/a1';

      await expect
        .element(page.getByRole('heading', { level: 2, name: 'Loading the application' }))
        .toBeVisible();
      const head = () => document.querySelector('article header')?.getBoundingClientRect().height;
      const held = head();

      reading.set({ record: PLANNER, job: JOB });

      await expect
        .element(page.getByRole('heading', { level: 2, name: 'Fleet Planner' }))
        .toBeVisible();
      expect(head()).toBe(held);
    } finally {
      await page.viewport(414, 896);
    }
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
      .toHaveTextContent(
        'fillfree couldn’t read this application.fillfree hasn’t deleted anything.',
      );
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

describe('finding people at an application’s company', () => {
  it('searches LinkedIn and Google for who hires there, each in a new tab', async () => {
    location.hash = '#/applications/a2';
    show();

    const find = detail('Harbour Pilot').getByRole('group', { name: 'Find people' });
    const linkedin = find.getByRole('link', {
      name: 'Recruiters at Brightwater Ports, on LinkedIn, opens in a new tab',
    });
    const google = find.getByRole('link', {
      name: 'Recruiters and hiring managers at Brightwater Ports, on Google, opens in a new tab',
    });
    await expect.element(linkedin).toHaveAttribute('target', '_blank');
    await expect.element(google).toHaveAttribute('target', '_blank');
    expect(
      new URL(linkedin.element().getAttribute('href') ?? '').searchParams.get('keywords'),
    ).toBe('Brightwater Ports recruiter');
    expect(new URL(google.element().getAttribute('href') ?? '').searchParams.get('q')).toMatch(
      /^site:linkedin\.com\/in "Brightwater Ports" /u,
    );
    await expect
      .element(find.getByText('Each opens in a new tab. fillfree doesn’t read those pages.'))
      .toBeVisible();
  });

  it('has no searches where it has no company', async () => {
    location.hash = '#/applications/a4';
    show({
      records: [record('a4', { title: 'Deck Officer', jobId: undefined, company: undefined })],
    });

    await expect
      .element(detail('Deck Officer').getByRole('heading', { name: 'Contacts' }))
      .toBeVisible();
    expect(
      detail('Deck Officer').getByRole('group', { name: 'Find people' }).elements(),
    ).toHaveLength(0);
  });
});

describe('who an application’s posting names', () => {
  const AMA: Found = { name: 'Ama Mensah', email: 'ama@brightwater.example' };
  const POSTER: Found = {
    name: 'kofi_a',
    role: 'Posted the job on Hacker News',
    link: 'https://news.ycombinator.com/user?id=kofi_a',
  };
  const ONLY_ADDRESS: Found = { name: 'esi@brightwater.example', email: 'esi@brightwater.example' };

  /** The pilot's page, read again as its contacts change, with "Add" keeping one as asked. */
  function showPilot({
    found = [AMA, POSTER, ONLY_ADDRESS],
    over = {},
    adding,
    site,
    look,
  }: {
    found?: readonly Found[];
    over?: Partial<ApplicationRecord>;
    adding?: (item: Omit<Contact, 'id'>) => Promise<Contact | undefined>;
    site?: Site;
    look?: (site: Site) => Promise<SiteLook>;
  } = {}) {
    const store = changing<Reading>({ record: { ...PILOT, ...over } });
    const people = vi.fn<(opened: Opened) => Promise<PostingPeople>>(() =>
      Promise.resolve({ people: [...found], ...(site !== undefined && { site }) }),
    );
    const add = vi.fn(
      adding ??
        ((item: Omit<Contact, 'id'>) => {
          const current = store.live.value();
          if (typeof current !== 'object') return Promise.resolve(undefined);
          const kept = { id: `c${String(current.record.contacts.length + 1)}`, ...item };
          store.set({
            record: { ...current.record, contacts: [...current.record.contacts, kept] },
          });
          return Promise.resolve(kept);
        }),
    );
    location.hash = '#/applications/a2';
    show({
      records: [PILOT],
      application: () => store.live,
      changes: {
        note: unused,
        add: ((_id: string, _list: 'contacts', item: Omit<Contact, 'id'>) =>
          add(item)) as ApplicationChanges['add'],
        replace: unused,
        take: unused,
        giveBack: unused,
      },
      people,
      ...(look !== undefined && { look }),
    });
    const find = detail('Harbour Pilot').getByRole('group', { name: 'Find people' });
    return { find, add, people, store };
  }

  it('lists each with where they’re from and how to reach them, before the searches', async () => {
    const { find, people } = showPilot();

    const rows = find.getByRole('list').first().getByRole('listitem');
    await expect
      .poll(() => rows.nth(0).element().textContent)
      .toMatch(/^Ama MensahIn the postingama@brightwater\.example/u);
    await expect
      .poll(() => rows.nth(1).element().textContent)
      .toMatch(/^kofi_aPosted the job on Hacker Newsnews\.ycombinator\.com\/user/u);
    // An address that's their name isn't said twice.
    await expect
      .poll(() => rows.nth(2).element().textContent)
      .toMatch(/^esi@brightwater\.exampleIn the postingAdd$/u);
    await expect
      .element(rows.nth(1).getByRole('link'))
      .toHaveAttribute('href', 'https://news.ycombinator.com/user?id=kofi_a');
    await expect.element(rows.nth(1).getByRole('link')).toHaveAttribute('target', '_blank');
    await expect
      .element(find.getByRole('button', { name: 'Add Ama Mensah to contacts' }))
      .toBeVisible();
    expect(people).toHaveBeenCalledWith({ record: PILOT });
    // The searches still follow.
    await expect
      .element(find.getByRole('link', { name: /^Recruiters at Brightwater Ports, on LinkedIn/u }))
      .toBeVisible();
  });

  it('puts “Add” on the right beside each one’s name, the way to reach them under both', async () => {
    const { find } = showPilot();

    const add = find.getByRole('button', { name: 'Add Ama Mensah to contacts' });
    await expect.element(add).toBeVisible();
    const name = find.getByText('Ama Mensah', { exact: true }).element().getBoundingClientRect();
    const button = add.element().getBoundingClientRect();
    const address = find.getByRole('link', { name: 'ama@brightwater.example' });
    expect(button.left).toBeGreaterThan(name.right);
    expect(button.top).toBeLessThanOrEqual(name.top);
    expect(address.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(button.bottom);
  });

  it('adds someone as a contact, who leaves for the list above, focus going to the next “Add”', async () => {
    const { find, add } = showPilot();

    await find.getByRole('button', { name: 'Add Ama Mensah to contacts' }).click();

    expect(add).toHaveBeenCalledWith(AMA);
    const contacts = detail('Harbour Pilot').getByRole('region', { name: 'Contacts' });
    await expect.element(contacts.getByText('Ama Mensah', { exact: true })).toBeVisible();
    await expect.element(find.getByText('Ama Mensah', { exact: true })).not.toBeInTheDocument();
    await expect
      .element(find.getByRole('button', { name: 'Add kofi_a to contacts' }))
      .toHaveFocus();
    await expect.element(find.getByText('Added Ama Mensah.')).toBeInTheDocument();

    // The last one added, focus goes to the first search.
    await userEvent.keyboard('{Enter}');
    await find.getByRole('button', { name: 'Add esi@brightwater.example to contacts' }).click();
    await expect
      .element(find.getByRole('link', { name: /^Recruiters at Brightwater Ports, on LinkedIn/u }))
      .toHaveFocus();
    expect(find.getByRole('button', { name: /^Add /u }).elements()).toHaveLength(0);
    expect(add).toHaveBeenCalledTimes(3);
  });

  it('offers someone again whose contact is deleted after they were added', async () => {
    const { find, store } = showPilot();
    const ama = find.getByRole('button', { name: 'Add Ama Mensah to contacts' });

    await ama.click();
    await expect.element(ama).not.toBeInTheDocument();
    store.set({ record: PILOT });

    await expect.element(ama).toBeVisible();
  });

  it('leaves out someone already a contact, by their address, case aside', async () => {
    const { find } = showPilot({
      over: { contacts: [{ id: 'c1', name: 'Ama', email: 'AMA@brightwater.example' }] },
    });
    await expect
      .element(find.getByRole('button', { name: 'Add kofi_a to contacts' }))
      .toBeVisible();
    expect(
      find.getByRole('button', { name: 'Add Ama Mensah to contacts' }).elements(),
    ).toHaveLength(0);
  });

  it('offers no one once an application keeps 50 contacts, leaving the searches', async () => {
    const crew = (count: number) =>
      Array.from({ length: count }, (_, at) => ({
        id: `c${String(at)}`,
        name: `Crew ${String(at)}`,
      }));
    const { find, store } = showPilot({ over: { contacts: crew(49) } });
    const kofi = find.getByRole('button', { name: 'Add kofi_a to contacts' });
    await expect.element(kofi).toBeVisible();

    store.set({ record: { ...PILOT, contacts: crew(50) } });

    await expect.element(kofi).not.toBeInTheDocument();
    expect(find.getByRole('button', { name: /^Add /u }).elements()).toHaveLength(0);
    await expect
      .element(find.getByRole('link', { name: /^Recruiters at Brightwater Ports, on LinkedIn/u }))
      .toBeVisible();
  });

  it('keeps someone who couldn’t be added, says so with its code, and logs why', async () => {
    const logged: { level: LogLevel; message: string }[] = [];
    const restore = setLogSink((level, message) => logged.push({ level, message }));
    try {
      const { find } = showPilot({ adding: () => Promise.reject(new Error('The disk is full.')) });

      await find.getByRole('button', { name: 'Add Ama Mensah to contacts' }).click();

      await expect
        .element(find.getByRole('alert'))
        .toHaveTextContent('fillfree couldn’t save that contact. Try again.');
      await expectReportIt('E161', 'applications');
      await expect
        .element(find.getByRole('button', { name: 'Add Ama Mensah to contacts' }))
        .toBeVisible();
      expect(logged).toEqual([
        {
          level: 'error',
          message: 'Applications: someone found for an application couldn’t be added',
        },
      ]);
    } finally {
      restore();
    }
  });

  it('shows who the posting names on an application with no company, with no searches', async () => {
    const { find } = showPilot({ found: [AMA], over: { company: undefined } });

    await expect
      .element(find.getByRole('button', { name: 'Add Ama Mensah to contacts' }))
      .toBeVisible();
    expect(find.getByRole('link', { name: /opens in a new tab$/u }).elements()).toHaveLength(0);
  });

  describe('people on the company’s own site', () => {
    const SITE: Site = {
      domain: 'brightwater.example',
      pages: ['https://brightwater.example/'],
    };
    const ATO: Found = {
      name: 'Ato Kwarteng',
      role: 'Head of Talent',
      link: 'https://brightwater.example/team#:~:text=Ato%20Kwarteng',
    };
    const looks = 'Look for people on brightwater.example';

    /** A look whose answer the test gives when it's ready. */
    function answered() {
      let answer: (look: SiteLook) => void = () => undefined;
      const look = vi.fn<(site: Site) => Promise<SiteLook>>(
        () =>
          new Promise((resolve) => {
            answer = resolve;
          }),
      );
      return {
        look,
        answer: (result: SiteLook) => {
          answer(result);
        },
      };
    }

    type Find = ReturnType<typeof showPilot>['find'];
    /** The group's words on screen, apart from what's only said aloud. */
    const onScreen = (find: Find, words: string) => () =>
      find
        .getByText(words, { exact: true })
        .elements()
        .filter((each) => each.closest('[aria-live]') === null).length;
    /** What the group last said aloud. */
    const spoken = (find: Find) => () => find.element().querySelector('[aria-live]')?.textContent;
    const focused = () => document.activeElement?.textContent;

    it('looks at the press, saying so in the button’s place, then lists who it names', async () => {
      const { look, answer } = answered();
      const { find, add } = showPilot({ found: [AMA], site: SITE, look });

      await find.getByRole('button', { name: looks }).click();

      expect(look).toHaveBeenCalledWith(SITE);
      await expect.poll(focused).toBe('Looking for people on brightwater.example');
      expect(spoken(find)()).toBe('');
      await expect.element(find.getByRole('button', { name: looks })).not.toBeInTheDocument();

      answer({ read: true, people: [ATO] });

      const ato = find.getByRole('button', { name: 'Add Ato Kwarteng to contacts' });
      await expect.element(ato).toHaveFocus();
      await expect.element(find.getByText('On brightwater.example', { exact: true })).toBeVisible();
      await expect
        .poll(() => find.getByRole('listitem').nth(1).element().textContent)
        .toMatch(/^Ato KwartengHead of Talentbrightwater\.example\/teamAdd$/u);
      expect(spoken(find)()).toBe('Found one person on brightwater.example.');

      await ato.click();
      expect(add).toHaveBeenCalledWith(ATO);
      await expect
        .element(find.getByText('No one else on brightwater.example to add.'))
        .toBeVisible();
    });

    it('says where the site names no one who hires', async () => {
      const { look, answer } = answered();
      const { find } = showPilot({ found: [], site: SITE, look });

      await find.getByRole('button', { name: looks }).click();
      answer({ read: true, people: [] });

      const none = 'No one who hires is named on brightwater.example.';
      await expect.poll(onScreen(find, none)).toBe(1);
      expect(focused()).toBe(none);
      expect(spoken(find)()).toBe(none);
    });

    it('gives the button back where the browser wasn’t let read the site, with why and how to read it', async () => {
      const { look, answer } = answered();
      const { find } = showPilot({ found: [], site: SITE, look });

      await find.getByRole('button', { name: looks }).click();
      answer({ read: false, refused: true });

      const unread =
        'You didn’t allow brightwater.example. fillfree hasn’t read it. To look there, try again and say yes when your browser asks.';
      await expect.poll(onScreen(find, unread)).toBe(1);
      await expect.poll(spoken(find)).toBe(unread);
      await expect.element(find.getByRole('button', { name: looks })).toHaveFocus();
    });

    it('says it couldn’t read the site, with its code, and gives the button back', async () => {
      const { look, answer } = answered();
      const { find } = showPilot({ found: [], site: SITE, look });

      await find.getByRole('button', { name: looks }).click();
      answer({ read: false, refused: false });

      await expect
        .element(find.getByRole('alert'))
        .toHaveTextContent('fillfree couldn’t read brightwater.example. Try again.');
      await expectReportIt('E603', 'applications');
      await expect.element(find.getByRole('button', { name: looks })).toHaveFocus();

      // Pressed again, it looks again.
      await find.getByRole('button', { name: looks }).click();
      expect(look).toHaveBeenCalledTimes(2);
    });

    it('offers once someone both the posting and the site name, from the posting', async () => {
      const { look, answer } = answered();
      const { find } = showPilot({ found: [AMA], site: SITE, look });

      await find.getByRole('button', { name: looks }).click();
      answer({ read: true, people: [{ ...AMA, role: 'Head of People' }, ATO] });

      await expect
        .element(find.getByRole('button', { name: 'Add Ato Kwarteng to contacts' }))
        .toHaveFocus();
      expect(
        find.getByRole('button', { name: 'Add Ama Mensah to contacts' }).elements(),
      ).toHaveLength(1);
    });

    it('moves focus to the site’s button once the last one the posting names is added', async () => {
      const { find } = showPilot({ found: [AMA], site: SITE, look: answered().look });

      await find.getByRole('button', { name: 'Add Ama Mensah to contacts' }).click();

      await expect.element(find.getByRole('button', { name: looks })).toHaveFocus();
    });

    it('offers the look on an application with no company and no one named', async () => {
      const { find } = showPilot({
        found: [],
        site: SITE,
        look: answered().look,
        over: { company: undefined },
      });

      await expect.element(find.getByRole('button', { name: looks })).toBeVisible();
    });

    it('offers no look once the application keeps 50 contacts', async () => {
      const crew = (count: number) =>
        Array.from({ length: count }, (_, at) => ({
          id: `c${String(at)}`,
          name: `Crew ${String(at)}`,
        }));
      const { find, store } = showPilot({
        found: [],
        site: SITE,
        look: () => Promise.reject(new Error('Not asked with 50 contacts.')),
        over: { contacts: crew(49) },
      });
      const button = find.getByRole('button', { name: looks });
      await expect.element(button).toBeVisible();

      store.set({ record: { ...PILOT, contacts: crew(50) } });

      await expect.element(button).not.toBeInTheDocument();
    });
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

describe('what an application’s page says under its head', () => {
  const part = (name: string) => page.getByRole('region', { name });

  it('says who sent it, what went with it, and each answer as it was sent, its breaks kept', async () => {
    location.hash = '#/applications/a1';
    show({
      records: [
        record('a1', {
          documents: [
            { kind: 'resume', name: 'Ada Okafor resume.pdf' },
            { kind: 'cover-letter', name: 'Ada Okafor letter.pdf' },
          ],
          answers: [
            { question: 'Why Northwind?', answer: 'I plan routes.\n\nI like ships.' },
            { question: 'Notice period', answer: 'Four weeks' },
          ],
        }),
      ],
    });

    const told = part('What you told them');
    await expect
      .element(told)
      .toHaveTextContent(
        [
          'What you told them',
          `fillfree sent it on ${spaced(shortDay(SENT, NOW))}.`,
          'Resume: Ada Okafor resume.pdf',
          'Cover letter: Ada Okafor letter.pdf',
          'Why Northwind?',
          'I plan routes.',
          'I like ships.',
          'Notice period',
          'Four weeks',
        ].join(''),
      );
    // Each question over its answer, the form's order kept, 16px from the next.
    const answers = told.element().querySelector('dl');
    expect([...(answers?.querySelectorAll('dt') ?? [])].map((each) => each.textContent)).toEqual([
      'Why Northwind?',
      'Notice period',
    ]);
    expect(answers?.querySelector('dd')?.querySelectorAll('p')).toHaveLength(2);
    expect(answers === null ? '' : getComputedStyle(answers).rowGap).toBe('16px');
    const question = answers?.querySelector('dt');
    // In the muted type, so it isn't read as a part's title, which is strong.
    expect(
      question === null || question === undefined ? '' : getComputedStyle(question).fontWeight,
    ).toBe('400');
  });

  it('says they sent it, and where fillfree saw no answers', async () => {
    location.hash = '#/applications/a1';
    show({ records: [record('a1', { sentBy: 'person' })] });

    await expect
      .element(part('What you told them'))
      .toHaveTextContent(
        `What you told themYou sent it on ${spaced(shortDay(SENT, NOW))}.No answers were kept with it.`,
      );
  });

  it('says what it will show once one not sent yet is', async () => {
    location.hash = '#/applications/a2';
    show();

    await expect
      .element(part('What you told them'))
      .toHaveTextContent(
        'What you told themNot sent yet. Once it is, what it told them shows here.',
      );
  });

  it('lists what happened to it, the latest first, each with its day', async () => {
    location.hash = '#/applications/a1';
    const moved = NOW - 3 * DAY;
    show({ records: [record('a1', { moves: [{ to: 'screening', at: moved }] })] });

    const happened = part('History').getByRole('listitem');
    await expect.element(happened.first()).toBeVisible();
    expect(happened.elements().map((each) => each.textContent)).toEqual([
      `Moved to Screening ${shortDay(moved, NOW)}`,
      `Sent by fillfree ${shortDay(SENT, NOW)}`,
      `Saved ${shortDay(NOW - 12 * DAY, NOW)}`,
    ]);
  });

  it('holds each part’s place while it’s read, and has none where there’s no application', async () => {
    location.hash = '#/applications/a1';
    show({ application: () => fixed<Reading>(undefined) });

    await expect.element(part('Next steps')).toBeVisible();
    await expect.element(part('Next steps').getByRole('textbox')).not.toBeInTheDocument();
    await expect.element(part('Notes')).toBeVisible();
    await expect.element(part('Notes').getByRole('textbox')).not.toBeInTheDocument();
    await expect.element(part('What you told them')).toBeVisible();
    await expect.element(part('History')).toBeVisible();
    expect(part('History').getByRole('listitem').elements()).toHaveLength(0);

    root?.unmount();
    document.body.replaceChildren();
    location.hash = '#/applications/gone';
    show();
    await expect
      .element(page.getByRole('heading', { name: 'That application isn’t here' }))
      .toBeVisible();
    await expect.element(part('History')).not.toBeInTheDocument();
    await expect.element(part('Notes')).not.toBeInTheDocument();
    await expect.element(part('Next steps')).not.toBeInTheDocument();
  });

  it('puts what’s next first, then their notes, then who and when, kept as they go back to the board', async () => {
    location.hash = '#/applications/a1';
    const note = vi.fn<ApplicationChanges['note']>(() => Promise.resolve(true));
    show({
      records: [record('a1', { notes: 'Ask about the night rota.' }), PILOT],
      changes: { note, add: unused, replace: unused, take: unused, giveBack: unused },
    });

    const opened = detail('Fleet Planner');
    await expect
      .poll(() =>
        opened
          .getByRole('region')
          .elements()
          .map((each) => each.querySelector('h3')?.textContent),
      )
      .toEqual(['Next steps', 'Notes', 'What you told them', 'Contacts', 'History']);
    const box = part('Notes').getByRole('textbox', { name: 'Notes' });
    await expect.element(box).toHaveValue('Ask about the night rota.');
    await box.fill('Ask about the night rota. Called back.');
    await opened.getByRole('link', { name: 'Back to your applications' }).click();
    expect(location.hash).toBe('#/applications');
    expect(note.mock.calls).toEqual([['a1', 'Ask about the night rota. Called back.']]);
  });

  it('puts who and when beside the rest from 1280px, after a rule, and under that after them', async () => {
    const box = (name: string) => part(name).element().getBoundingClientRect();
    await page.viewport(1_280, 900);
    try {
      location.hash = '#/applications/a1';
      const ama = { id: 'c1', name: 'Ama Mensah', role: 'Recruiter' };
      show({
        records: [record('a1', { contacts: [{ ...ama, email: 'ama.mensah@northwind.example' }] })],
        writing: { open: unused, write: unused },
      });
      // Beside the dashboard's rail, as it's shown, so the page is as narrow as it gets at 1280px.
      const host = document.querySelector('main');
      if (host === null) throw new Error('No page shown');
      const frame = document.createElement('div');
      frame.className = shell['shell'] ?? '';
      frame.append(document.createElement('div'), host);
      document.body.append(frame);
      await expect.element(part('History')).toBeVisible();
      // Beside the first column, from its top, the head and the rest at the lead's measure.
      expect(box('Contacts').left).toBeGreaterThan(box('Notes').right);
      expect(box('Contacts').top).toBe(box('Next steps').top);
      expect(box('History').left).toBe(box('Contacts').left);
      expect(box('History').top).toBeGreaterThan(box('Contacts').bottom);
      expect(box('Notes').width).toBeLessThanOrEqual(540);
      const side = part('Contacts').element().parentElement;
      if (side === null) throw new Error('Contacts has no column');
      expect(getComputedStyle(side).borderInlineStartWidth).toBe('1px');
      // Its ways to reach them run under "Write to them" and its menu, so the column doesn't cut
      // the address short.
      await expect
        .element(part('Contacts').getByRole('button', { name: 'Write to them' }))
        .toBeVisible();
      const address = part('Contacts').getByText('ama.mensah@northwind.example').element();
      expect(address.scrollWidth).toBeLessThanOrEqual(address.clientWidth);
    } finally {
      await page.viewport(414, 896);
    }
    // Under 1280px, one column, in the same order.
    await expect.poll(() => box('Contacts').top).toBeGreaterThan(box('What you told them').bottom);
    expect(box('Contacts').left).toBe(box('Notes').left);
  });

  it('keeps 300 long answers inside the page’s column, the page scrolling', async () => {
    location.hash = '#/applications/a1';
    const answers = Array.from({ length: 300 }, (_, index) => ({
      question: `Question ${String(index + 1)}: tell us about a route you planned under pressure`,
      answer: 'Rerouted the night ferries round the storm, and kept every sailing. '.repeat(6),
    }));
    show({ records: [record('a1', { answers })] });

    const told = part('What you told them');
    await expect.element(told.getByText('Question 300', { exact: false })).toBeInTheDocument();
    const article = told.element().closest('article')?.getBoundingClientRect();
    expect(told.element().getBoundingClientRect().right).toBeLessThanOrEqual(article?.right ?? 0);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    expect(document.documentElement.scrollHeight).toBeGreaterThan(innerHeight);
  });
});

describe('an application’s interviews on its page', () => {
  const part = (name: string) => page.getByRole('region', { name });
  const at = (day: number, hour: number, minute = 0) =>
    new Date(2026, 11, day, hour, minute).getTime();
  const interview = (uid: string, over: Partial<KeptInterview> = {}): KeptInterview => ({
    uid,
    calendarId: 'calendar-1',
    recordId: 'a1',
    title: '',
    start: at(13, 10),
    end: at(13, 10, 45),
    place: '',
    people: [],
    foundAt: NOW - DAY,
    ...over,
  });
  const TOMORROW = interview('tomorrow', {
    title: 'Northwind Freight: Fleet Planner interview',
    place: 'Northwind House, 4 Quay Street',
    call: 'https://meet.example/abc-defg-hij',
    people: ['ama.mensah@northwind.example', 'talent@ats.example'],
  });
  const PANEL = interview('panel', {
    title: 'Panel with the planning team',
    start: at(15, 15),
    end: at(15, 16),
    place: 'https://video.example/j/42',
    people: ['one@northwind.example', 'two@northwind.example', 'three@northwind.example'],
  });
  const SCREEN = interview('screen', {
    title: 'Phone screen',
    start: at(10, 9),
    end: at(10, 9, 30),
  });
  const AMA: Contact = { id: 'c1', name: 'Ama Mensah', email: 'Ama.Mensah@Northwind.example' };
  const withAma = [record('a1', { contacts: [AMA] }), PILOT];
  const cards = () =>
    part('Interviews')
      .getByRole('listitem')
      .elements()
      .map((each) => each.textContent);

  it('shows them first with one coming, coming up first, the soonest first, then past, each with its call last', async () => {
    location.hash = '#/applications/a1';
    show({ records: withAma, interviews: () => fixed([SCREEN, PANEL, TOMORROW]) });

    await expect
      .poll(() =>
        detail('Fleet Planner')
          .getByRole('region')
          .elements()
          .map((each) => each.querySelector('h3')?.textContent),
      )
      .toEqual(['Interviews', 'Next steps', 'Notes', 'What you told them', 'Contacts', 'History']);
    // The first one's own title only says the page's again, so it isn't there.
    expect(cards()).toEqual([
      `Tomorrow ${timeWords(TOMORROW.start, TOMORROW.end, NOW)}` +
        'Northwind House, 4 Quay Street' +
        'With Ama Mensah and 1 other' +
        'Join the call',
      `In\u00a03\u00a0days ${timeWords(PANEL.start, PANEL.end, NOW)}` +
        'Panel with the planning team' +
        'With 3 people' +
        'Join the call',
      `${timeWords(SCREEN.start, SCREEN.end, NOW)}Phone screen`,
    ]);
  });

  it('opens each call in a new tab, and never opens a place that isn’t a web address', async () => {
    location.hash = '#/applications/a1';
    const scripted = interview('scripted', { place: 'javascript:alert(1)', start: at(14, 9) });
    show({ records: withAma, interviews: () => fixed([TOMORROW, PANEL, scripted]) });

    const joins = part('Interviews').getByRole('link', { name: 'Join the call' });
    await expect.poll(() => joins.elements().length).toBe(2);
    expect(
      joins
        .elements()
        .map((each) => ['href', 'target', 'rel'].map((name) => each.getAttribute(name))),
    ).toEqual([
      ['https://meet.example/abc-defg-hij', '_blank', 'noreferrer'],
      ['https://video.example/j/42', '_blank', 'noreferrer'],
    ]);
    await expect.element(part('Interviews').getByText('javascript:alert(1)')).toBeVisible();
    expect(part('Interviews').getByRole('link').elements()).toHaveLength(2);
  });

  it('offers the call while it’s on, and once it’s over neither the call nor its address', async () => {
    location.hash = '#/applications/a1';
    const on = interview('on', {
      title: 'Second round',
      start: NOW - 10 * 60_000,
      end: NOW + 20 * 60_000,
      call: 'https://meet.example/on-now',
    });
    const over = interview('over', {
      title: 'Phone screen',
      start: at(10, 9),
      end: at(10, 9, 30),
      place: 'https://video.example/j/7',
      call: 'https://meet.example/past-call',
    });
    show({ records: withAma, interviews: () => fixed([over, on]) });

    await expect.element(part('Interviews').getByText('Phone screen')).toBeVisible();
    expect(cards()).toEqual([
      `Today ${timeWords(on.start, on.end, NOW)}Second roundJoin the call`,
      `${timeWords(over.start, over.end, NOW)}Phone screen`,
    ]);
    await expect
      .element(part('Interviews').getByRole('link', { name: 'Join the call' }))
      .toHaveAttribute('href', 'https://meet.example/on-now');
  });

  it('has no part where none were found; one over shows after the next steps, and one coming before them, a step half written kept', async () => {
    location.hash = '#/applications/a1';
    const found = changing<readonly KeptInterview[]>([]);
    show({ records: withAma, interviews: () => found.live });
    const parts = () =>
      detail('Fleet Planner')
        .getByRole('region')
        .elements()
        .slice(0, 3)
        .map((each) => each.querySelector('h3')?.textContent);

    await expect.element(part('Notes')).toBeVisible();
    expect(part('Interviews').elements()).toHaveLength(0);
    await expect.element(part('Next steps').getByText('Nothing next yet.')).toBeVisible();
    found.set([SCREEN]);

    await expect.element(part('Interviews').getByText('Phone screen')).toBeVisible();
    expect(parts()).toEqual(['Next steps', 'Interviews', 'Notes']);
    await expect.element(part('Next steps').getByText('Nothing next yet.')).toBeVisible();

    const step = part('Next steps').getByRole('textbox', { name: 'Add a next step' });
    await step.fill('Ask about the night shift');
    found.set([SCREEN, TOMORROW]);

    // The interview is what's next now.
    await expect.poll(parts).toEqual(['Interviews', 'Next steps', 'Notes']);
    expect(page.getByText('Nothing next yet.').elements()).toHaveLength(0);
    await expect.element(step).toHaveValue('Ask about the night shift');
    await expect.element(step).toHaveFocus();
  });

  it('shows the next one’s “Get ready” steps as the page opens, and only those, unless they’re all done', async () => {
    location.hash = '#/applications/a1';
    const changes: CardChanges = {
      tick: unused,
      addStep: unused,
      editStep: unused,
      deleteStep: unused,
      restoreStep: unused,
      rate: unused,
      remember: unused,
    };
    const toggles = () =>
      part('Interviews')
        .getByRole('button', { name: /^Get ready/ })
        .elements()
        .map((each) => each.getAttribute('aria-expanded'));
    show({
      records: withAma,
      interviews: () => fixed([PANEL, SCREEN, TOMORROW]),
      interviewChanges: changes,
    });
    await expect.poll(toggles).toEqual(['true', 'false']);
    // One they put away stays away, and one they open opens.
    const toggle = part('Interviews').getByRole('button', { name: /^Get ready/ });
    await toggle.first().click();
    await toggle.last().click();
    await expect.poll(toggles).toEqual(['false', 'true']);

    root?.unmount();
    document.body.replaceChildren();
    const ready = readySteps(true).map(({ id }) => id);
    show({
      records: withAma,
      interviews: () => fixed([{ ...TOMORROW, ready }]),
      interviewChanges: changes,
    });
    await expect.poll(toggles).toEqual(['false']);
  });

  it('keeps a long title and place inside the page’s column', async () => {
    location.hash = '#/applications/a1';
    const long = interview('long', {
      title: `Interview-${'x'.repeat(400)}`,
      place: `Building-${'y'.repeat(400)}`,
    });
    show({ records: withAma, interviews: () => fixed([long]) });

    const card = part('Interviews').getByRole('listitem');
    await expect.element(card).toBeVisible();
    const article = card.element().closest('article')?.getBoundingClientRect();
    expect(card.element().getBoundingClientRect().right).toBeLessThanOrEqual(article?.right ?? 0);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
  });

  it('offers “Get ready” on one coming up, its “What you told them” bringing that part in with focus on its heading, and ticks a step as it’s kept', async () => {
    location.hash = '#/applications/a1';
    const found = changing<readonly KeptInterview[]>([TOMORROW, SCREEN]);
    const tick = vi.fn<KeptInterviews['tick']>((uid, step, on) => {
      found.set(
        found.live
          .value()
          .map((each) => (each.uid === uid ? { ...each, ready: on ? [step] : [] } : each)),
      );
      return Promise.resolve(true);
    });
    // What they told them runs past the window, so the part can be brought to its top.
    const answers = Array.from({ length: 40 }, (_, at) => ({
      question: `Question ${String(at + 1)}`,
      answer: 'I plan fleets for a living.',
    }));
    show({
      records: [record('a1', { contacts: [AMA], answers }), PILOT],
      interviews: () => found.live,
      interviewChanges: {
        tick,
        addStep: unused,
        editStep: unused,
        deleteStep: unused,
        restoreStep: unused,
        rate: unused,
        remember: unused,
      },
    });

    const card = part('Interviews').getByRole('listitem').filter({ hasText: 'Northwind House' });
    const past = part('Interviews').getByRole('listitem').filter({ hasText: 'Phone screen' });
    expect(past.getByRole('button').elements()).toHaveLength(0);
    // On its own page, a button: there's no page to go to.
    expect(card.getByRole('link', { name: 'What you told them' }).elements()).toHaveLength(0);
    await card.getByRole('button', { name: 'What you told them' }).click();

    const heading = page.getByRole('heading', { level: 3, name: 'What you told them' });
    await expect.element(heading).toHaveFocus();
    // At the window's top, its answers under it, not just inside the window at its foot.
    const top = heading.element().getBoundingClientRect().top;
    // The window scrolls by whole pixels, so a heading at a fractional place can land under one
    // above its top.
    expect(top).toBeGreaterThan(-1);
    expect(top).toBeLessThan(40);

    await card.getByText('Look up who you’re meeting').click();
    expect(tick).toHaveBeenCalledWith('tomorrow', 'people', true);
    await expect
      .element(card.getByRole('checkbox', { name: 'Look up who you’re meeting' }))
      .toBeChecked();
    await expect
      .element(card.getByRole('button', { name: /^Get ready/ }))
      .toHaveTextContent('Get ready, 1 of 6 done');
  });

  it('adds a step of their own to “Get ready” on its page, as it’s kept', async () => {
    location.hash = '#/applications/a1';
    const found = changing<readonly KeptInterview[]>([TOMORROW]);
    const addStep = vi.fn<KeptInterviews['addStep']>((uid, words) => {
      found.set(
        found.live
          .value()
          .map((each) => (each.uid === uid ? { ...each, own: [{ id: 'own-1', words }] } : each)),
      );
      return Promise.resolve('own-1');
    });
    show({
      records: withAma,
      interviews: () => found.live,
      interviewChanges: {
        tick: unused,
        addStep,
        editStep: unused,
        deleteStep: unused,
        restoreStep: unused,
        rate: unused,
        remember: unused,
      },
    });

    const card = part('Interviews').getByRole('listitem').filter({ hasText: 'Northwind House' });
    await userEvent.fill(card.getByRole('textbox', { name: 'Add a step' }), 'Print the portfolio');
    await userEvent.keyboard('{Enter}');

    expect(addStep).toHaveBeenCalledWith('tomorrow', 'Print the portfolio');
    await expect.element(card.getByRole('checkbox', { name: 'Print the portfolio' })).toBeVisible();
  });

  it('asks “How did it go?” and what to remember on one past, keeping each, and its history has a line for each one said', async () => {
    location.hash = '#/applications/a1';
    const FIRST = interview('first', {
      title: 'First chat',
      start: at(5, 9),
      end: at(5, 9, 30),
      went: 'well',
      remember: 'Ask about the night rota.',
    });
    const found = changing<readonly KeptInterview[]>([TOMORROW, SCREEN, FIRST]);
    const rate = vi.fn<KeptInterviews['rate']>((uid, went) => {
      found.set(found.live.value().map((each) => (each.uid === uid ? { ...each, went } : each)));
      return Promise.resolve(true);
    });
    const remember = vi.fn<KeptInterviews['remember']>(() => Promise.resolve(true));
    show({
      records: withAma,
      interviews: () => found.live,
      interviewChanges: {
        tick: unused,
        addStep: unused,
        editStep: unused,
        deleteStep: unused,
        restoreStep: unused,
        rate,
        remember,
      },
    });

    const phone = part('Interviews').getByRole('listitem').filter({ hasText: 'Phone screen' });
    await phone.getByText('Not sure').click();

    expect(rate).toHaveBeenCalledWith('screen', 'unsure');
    await expect.element(phone.getByRole('radio', { name: 'Not sure' })).toBeChecked();
    // One said before this visit says it, with "Change".
    const first = part('Interviews').getByRole('listitem').filter({ hasText: 'First chat' });
    await expect.element(first.getByRole('button', { name: 'Change how it went' })).toBeVisible();
    expect(first.getByRole('radiogroup').elements()).toHaveLength(0);
    expect(first.element().textContent).toContain('Went wellChange');
    const notes = first.getByRole('textbox', { name: 'What to remember (optional)' });
    await expect.element(notes).toHaveValue('Ask about the night rota.');
    await notes.fill('Ask about the night rota. They plan in Excel.');
    // Kept at once as they leave the box.
    await userEvent.tab();
    expect(remember).toHaveBeenCalledWith('first', 'Ask about the night rota. They plan in Excel.');
    const tomorrow = part('Interviews')
      .getByRole('listitem')
      .filter({ hasText: 'Northwind House' });
    expect(tomorrow.getByRole('radiogroup').elements()).toHaveLength(0);
    expect(
      tomorrow.getByRole('textbox', { name: 'What to remember (optional)' }).elements(),
    ).toHaveLength(0);
    expect(
      part('History')
        .getByRole('listitem')
        .elements()
        .map((each) => each.textContent),
    ).toEqual([
      `Interview: not sure ${shortDay(SCREEN.start, NOW)}`,
      `Interview: went well ${shortDay(FIRST.start, NOW)}`,
      `Sent by fillfree ${shortDay(SENT, NOW)}`,
      `Saved ${shortDay(NOW - 12 * DAY, NOW)}`,
    ]);
  });

  it('opened at “What you told them”, brings that part in with focus on its heading once it’s read, and only then', async () => {
    location.hash = '#/applications/a1?focus=told';
    const reading = changing<Reading>(undefined);
    show({ application: () => reading.live });

    const heading = page.getByRole('heading', { level: 3, name: 'What you told them' });
    await expect.element(heading).toBeInTheDocument();
    expect(document.activeElement).not.toBe(heading.element());
    reading.set({ record: PLANNER, job: JOB });

    await expect.element(heading).toHaveFocus();
    // Read again, it leaves focus where the person has since put it.
    const move = detail('Fleet Planner').getByRole('button', { name: 'Move: Fleet Planner' });
    move.element().focus();
    reading.set({ record: { ...PLANNER, contacts: [AMA] }, job: JOB });
    await expect.element(part('Contacts').getByText('Ama Mensah')).toBeVisible();
    await expect.element(move).toHaveFocus();
  });
});
