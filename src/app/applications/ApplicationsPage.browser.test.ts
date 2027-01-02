import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import { QueueItem } from '../../queue/item';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { backOnline, goOnline } from '../../ui/components/offline.fixture';
import { AiIsHere } from '../../ui/components/Offline';
import { expectReportIt } from '../../errors/report-it.fixture';
import type { Live } from '../live';
import type { AllowanceToday } from './allowance-words';
import type { GoalServices } from './WeeklyGoal';
import { ApplicationsPage } from './ApplicationsPage';
import type { Reading } from './application-view';
import type { Card } from './board';
import type { ApplicationChanges } from './application-changes';
import type { Moving } from './board-moves';
import type { Standing } from '../../bank/standing';
import type { StartAsking } from './BeforeStart';
import { SkipUnkept, type QueueActions } from './queue-actions';
import type { Field } from '../../page/snapshot/fields';
import { ANSWER_FIRST, PICK_FIRST } from '../panel/cards';
import type { OwnAsked, StartAsks } from './start-questions';
import type { QueueControl } from './queue-control';
import type { Lined } from './queue-view';

/* The Applications page, over a made-up queue as the background would leave it. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 2, 14, 0).getTime();

const queued = (id: string, title: string, over: Partial<QueueItem>): Lined => ({
  item: QueueItem.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    address: `https://job-boards.greenhouse.io/northwind/jobs/${id}`,
    title,
    state: 'waiting',
    ...over,
  }),
  company: 'Northwind Freight',
});

/** The board's moves, which nothing here makes. */
const unmoved: Moving = {
  move: () => Promise.reject(new Error('Not moved here.')),
  putBack: () => Promise.reject(new Error('Not moved here.')),
};
const unchanged: ApplicationChanges = {
  note: () => Promise.reject(new Error('Not changed here.')),
  add: () => Promise.reject(new Error('Not changed here.')),
  replace: () => Promise.reject(new Error('Not changed here.')),
  take: () => Promise.reject(new Error('Not changed here.')),
  giveBack: () => Promise.reject(new Error('Not changed here.')),
};

/** The queue as the page reads it: fixed, or nothing yet. */
const fixed = <T>(value: T): Live<T> => ({
  subscribe: () => () => undefined,
  value: () => value,
});

/**
 * The ways on, as the page asks for them, kept in `asked`: a tab that's there or gone, and one a
 * skip closes or leaves open, as one the person moved to their own window is left.
 */
function goingOn({
  tabThere = true,
  tabCloses = true,
  allowed = true,
  choosing = 'kept',
}: {
  tabThere?: boolean | 'fails';
  tabCloses?: boolean;
  allowed?: boolean | 'skip-fails';
  choosing?: 'kept' | 'fails';
} = {}) {
  const asked: string[] = [];
  const actions: QueueActions = {
    goTo: (item) => {
      asked.push(`go to ${item.title}`);
      // A tab closed as it's gone to, as the browser says "No tab with id".
      return tabThere === 'fails'
        ? Promise.reject(new Error('No tab with id: 41.'))
        : Promise.resolve(tabThere);
    },
    closes: (item) => Promise.resolve(tabCloses && item.tabId !== undefined),
    skip: (item) => Promise.resolve(asked.push(`skip ${item.title}`)),
    carryOn: (item) => Promise.resolve(asked.push(`carry on ${item.title}`)),
    sent: (item) => Promise.resolve(asked.push(`sent ${item.title}`)),
    allow: (item) => {
      asked.push(`allow ${item.title}`);
      // A no, and the skip after it not kept.
      return allowed === 'skip-fails'
        ? Promise.reject(new SkipUnkept(new Error('The database is closed.')))
        : Promise.resolve(allowed);
    },
    chooseNoAi: (item, choice) => {
      asked.push(`${choice} at ${item.title}`);
      return choosing === 'fails'
        ? Promise.reject(new Error('Settings could not be written.'))
        : Promise.resolve();
    },
    takeOut: () => Promise.reject(new Error('Not taken out here.')),
    putBack: () => Promise.reject(new Error('Not put back here.')),
  };
  return { actions, asked };
}

/**
 * What the queue asks before it starts: the "answer once" cards given, each read again after an
 * answer, the answers kept in `saved`. Once a topic is saved, its card is gone.
 */
function askingOf(cards: StartAsks['cards'] = [], asked: StartAsks['asked'] = []) {
  const saved: Standing[] = [];
  const kept: { question: string; words: string }[] = [];
  const reads: string[][] = [];
  const asking: StartAsking = {
    asks: (waiting) => {
      reads.push(waiting.map(({ title }) => title));
      return Promise.resolve({
        cards: cards.filter(({ topic }) => !saved.some((each) => each.topic === topic)),
        asked: asked.filter(({ keptAs }) => !kept.some(({ question }) => question === keptAs)),
        pieces: [],
        captures: [],
      });
    },
    save: (standing) => Promise.resolve(saved.push(standing)),
    keep: ({ question, words }) => Promise.resolve(kept.push({ question, words })),
    settle: () => Promise.resolve(),
  };
  return { asking, saved, kept, reads };
}

/** A question a form asks in its own words, as the step gets it. */
const own = (label: string, ask: OwnAsked['ask'], kind: Field['kind'] = 'text'): OwnAsked => ({
  field: {
    id: label,
    kind,
    label,
    group: '',
    hint: '',
    value: '',
    options: ask.with === 'words' ? [] : [...ask.choices],
    required: true,
    locked: false,
    limits: {},
  },
  topic: 'criminal-record',
  why: 'never-guessed',
  required: true,
  from: ['1'],
  keptAs: label,
  ask,
});

/** Starting and stopping, as the page asks for them, kept in `pressed`; on or off as said. */
function switching({
  on = false,
  awake = true,
  takes = () => Promise.resolve(),
}: { on?: boolean; awake?: boolean; takes?: () => Promise<void> } = {}) {
  const pressed: string[] = [];
  const control: QueueControl = {
    on: fixed(on),
    start: () => {
      pressed.push('start');
      return takes();
    },
    resume: () => pressed.push('resume'),
    stop: () => {
      pressed.push('stop');
      return takes();
    },
    keptAwake: () => Promise.resolve(awake),
  };
  return { control, pressed };
}

function show(
  lined: readonly Lined[] | 'unread' | undefined,
  control = switching().control,
  actions = goingOn().actions,
  asking = askingOf().asking,
  allowance?: () => Promise<AllowanceToday>,
  cards: readonly Card[] | 'unread' = [],
  goal?: GoalServices,
  aiIsHere = false,
) {
  const host = document.createElement('main');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    // On the Applications page, as the dashboard gives it (`SHOWN_ON`).
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'applications' } },
        createElement(
          AiIsHere.Provider,
          { value: { subscribe: () => () => undefined, value: () => aiIsHere } },
          createElement(ApplicationsPage, {
            queue: fixed(lined),
            board: fixed<readonly Card[] | 'unread'>(cards),
            application: () => fixed<Reading>(undefined),
            moving: unmoved,
            changes: unchanged,
            control,
            actions,
            asking,
            ...(allowance === undefined ? {} : { allowance }),
            ...(goal === undefined ? {} : { goal }),
            now: () => NOW,
          }),
        ),
      ),
    );
  });
}

describe('what the Applications page can’t read', () => {
  const card: Card = {
    id: 'a1',
    title: 'Dock Scheduler',
    company: 'Kelpline',
    stage: 'applied',
    day: { sent: true, at: NOW },
    came: NOW,
    due: [],
  };
  const trouble = (said: string) => page.getByText(said, { exact: false });

  it('says so of the queue alone, in its place, with the board as it is', async () => {
    show('unread', undefined, undefined, undefined, undefined, [card]);

    const queue = page.getByRole('region', { name: 'Applying for you' });
    await expect
      .element(queue.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read your queue.');
    await expect.element(queue.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect.element(page.getByText('Dock Scheduler')).toBeVisible();
  });

  it('says so of the board alone, with the queue as it is', async () => {
    show([queued('1', 'Fleet Planner', {})], undefined, undefined, undefined, undefined, 'unread');

    await expect.element(trouble('fillfree couldn’t read your applications.')).toBeVisible();
    await expect.element(page.getByText('Fleet Planner')).toBeVisible();
    // As a part's, not as big as a page's: the queue is still to be used.
    await expect
      .element(page.getByRole('heading', { name: 'fillfree couldn’t read your applications.' }))
      .not.toBeInTheDocument();
  });

  it('keeps the board an empty page has, under a queue that can’t be read', async () => {
    show('unread');
    await expect.element(trouble('fillfree couldn’t read your queue.')).toBeVisible();
    // How many there are isn't known, so the head counts nothing.
    expect(document.querySelector('header')?.textContent).not.toMatch(/\d|withdrawn|yet/);
    await expect.element(page.getByRole('region', { name: /^Your applications/ })).toBeVisible();
  });

  it('never holds the board back for a queue that’s slow to be read', async () => {
    show(undefined, undefined, undefined, undefined, undefined, [card]);
    expect(page.getByText('Dock Scheduler').elements()).toEqual([]);
    await expect.element(page.getByText('Dock Scheduler')).toBeVisible();
    await expect.element(page.getByText('Loading your queue')).toBeInTheDocument();
  });

  it('says the weekly goal couldn’t be read, and counts the week without it', async () => {
    show([], undefined, undefined, undefined, undefined, [card], {
      read: () => Promise.reject(new Error('The database is closed.')),
      keep: () => Promise.resolve(),
    });
    await expect.element(trouble('fillfree couldn’t read your weekly goal.')).toBeVisible();
    await expect.element(page.getByText('Dock Scheduler')).toBeVisible();
  });

  it('says what’s left of the allowance couldn’t be read, and starts all the same', async () => {
    const { control, pressed } = switching();
    show([queued('1', 'Fleet Planner', {})], control, goingOn().actions, askingOf().asking, () =>
      Promise.reject(new Error('The database is closed.')),
    );
    await expect
      .element(trouble('fillfree couldn’t read what’s left of today’s free allowance.'))
      .toBeVisible();
    await page.getByRole('button', { name: 'Start applying' }).click();
    expect(pressed).toEqual(['start']);
  });
});

describe('the Applications page', () => {
  it('counts the queue in its head where nothing has been sent yet', async () => {
    show([queued('1', 'Fleet Planner', {}), queued('2', 'Harbour Pilot', {})]);
    await expect.element(page.getByText('2 in your queue.')).toBeVisible();
    await expect.element(page.getByText('Each one shows up here once it’s sent.')).toBeVisible();
  });

  it('leaves those over out of its head, and has none yet where that’s all there is', async () => {
    const over = queued('1', 'Fleet Planner', { state: 'ended', why: 'skipped' });
    show([over, queued('2', 'Harbour Pilot', {})]);
    await expect.element(page.getByText('1 in your queue.')).toBeVisible();
    root?.unmount();
    show([over]);
    await expect.element(page.getByText('no applications yet.')).toBeVisible();
    await expect.element(page.getByText('Everything in your queue is done.')).toBeVisible();
  });

  it('shows the queue a group at a time, what needs the person first, each with where it stands', async () => {
    show([
      queued('1', 'Fleet Planner', { state: 'ended', why: 'sent' }),
      queued('2', 'Harbour Pilot', { state: 'paused', why: 'ready-to-submit' }),
      queued('3', 'Dock Scheduler', { state: 'running' }),
      queued('4', 'Route Analyst', { state: 'paused', why: 'bot-check' }),
      queued('5', 'Cargo Lead', {}),
    ]);

    const section = page.getByRole('region', { name: 'Applying for you' });
    await expect.element(section).toBeVisible();
    await expect
      .element(
        section.getByText('fillfree applies to these in a window of its own, so you can carry on.'),
      )
      .toBeVisible();
    const groups = section.getByRole('heading', { level: 3 });
    expect(groups.elements().map((each) => each.textContent)).toEqual([
      'Needs you1',
      'Ready to submit1',
      'Applying now1',
      'Up next1',
      'Done1',
    ]);
    const needsYou = section.getByRole('region', { name: /^Needs you/ });
    await expect
      .element(needsYou.getByRole('listitem'))
      .toHaveTextContent(
        'Route AnalystNorthwind FreightThere’s a check on the page only you can do.Carry onSkip it',
      );
  });

  it('drops a rate limit’s “carries on at” once that time comes, though nothing in the queue changes', async () => {
    let clock = NOW;
    const host = document.createElement('main');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(ApplicationsPage, {
          queue: fixed([queued('1', 'Fleet Planner', { state: 'running', notBefore: NOW + 300 })]),
          board: fixed<readonly Card[]>([]),
          application: () => fixed<Reading>(undefined),
          moving: unmoved,
          changes: unchanged,
          control: switching({ on: true }).control,
          actions: goingOn().actions,
          asking: askingOf().asking,
          now: () => clock,
        }),
      );
    });
    const row = page.getByRole('listitem');
    await expect.element(row).toMatchTextContent(/It carries on at/);

    clock = NOW + 400;

    await expect.element(row).toHaveTextContent('Fleet PlannerNorthwind Freight');
  });

  it('says before a start that it needs the internet, wherever their AI runs, as its pages do', async () => {
    goOnline(false);
    try {
      const jobs = [queued('1', 'Fleet Planner', {})];
      show(jobs, switching().control, undefined, undefined, undefined, [], undefined, true);

      await expect.element(page.getByText('This works once you’re back online.')).toBeVisible();
      await expect
        .element(page.getByRole('button', { name: 'Start applying' }))
        .toHaveAccessibleDescription('This works once you’re back online.');
    } finally {
      backOnline();
    }
  });

  it('starts the queue at the person’s press where jobs are up next, and stops it while it runs', async () => {
    const off = switching();
    show([queued('1', 'Fleet Planner', {})], off.control);

    await page.getByRole('button', { name: 'Start applying' }).click();

    expect(off.pressed).toEqual(['start']);
    root?.unmount();
    document.body.replaceChildren();
    const on = switching({ on: true });
    show([queued('1', 'Fleet Planner', { state: 'running' })], on.control);
    await expect
      .element(page.getByRole('button', { name: 'Start applying' }))
      .not.toBeInTheDocument();

    await page.getByRole('button', { name: 'Stop' }).click();

    expect(on.pressed).toEqual(['stop']);
  });

  it.each([
    ['Start applying', 'fillfree couldn’t start.', queued('1', 'Fleet Planner', {}), false],
    ['Stop', 'fillfree couldn’t stop.', queued('1', 'Fleet Planner', { state: 'running' }), true],
  ])('says so where “%s” didn’t take, and it can be pressed again', async (name, said, one, on) => {
    let fails = true;
    const { control, pressed } = switching({
      on,
      takes: () => (fails ? Promise.reject(new Error('The disk is full.')) : Promise.resolve()),
    });
    show([one], control);

    await page.getByRole('button', { name }).click();
    await expect.element(page.getByRole('alert')).toMatchTextContent(new RegExp(`^${said}`));

    fails = false;
    await page.getByRole('button', { name }).click();
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    expect(pressed).toHaveLength(2);
  });

  it('says what it’s doing where “Stop” takes a while, and takes one press of it', async () => {
    const { control, pressed } = switching({ on: true, takes: () => new Promise(() => undefined) });
    show([queued('1', 'Fleet Planner', { state: 'running' })], control);

    await page.getByRole('button', { name: 'Stop' }).click();
    const stopping = page.getByRole('button', { name: 'Stopping' });
    await expect.element(stopping).toBeVisible();
    await stopping.click({ force: true });
    expect(pressed).toEqual(['stop']);
  });

  it('stops when it’s asked to, with the start still on its way, and says nothing more of the start', async () => {
    const started = Promise.withResolvers<undefined>();
    const stopped = Promise.withResolvers<undefined>();
    const { control, pressed } = switching();
    let on = false;
    let changed: () => void = () => undefined;
    show([queued('1', 'Fleet Planner', {})], {
      ...control,
      on: {
        subscribe: (listener) => {
          changed = listener;
          return () => undefined;
        },
        value: () => on,
      },
      start: () => {
        pressed.push('start');
        return started.promise;
      },
      stop: () => {
        pressed.push('stop');
        return stopped.promise;
      },
    });
    const turn = (to: boolean) => {
      on = to;
      flushSync(changed);
    };

    await page.getByRole('button', { name: 'Start applying' }).click();
    turn(true);
    await page.getByRole('button', { name: 'Stop' }).click();
    expect(pressed).toEqual(['start', 'stop']);
    const stopping = page.getByRole('button', { name: 'Stopping' });
    await expect.element(stopping).toBeVisible();

    started.reject(new Error('The background never heard.'));
    await new Promise((done) => setTimeout(done, 30));
    await expect.element(stopping).toBeVisible();
    expect(page.getByRole('alert').elements()).toEqual([]);

    turn(false);
    stopped.resolve(undefined);
    await expect.element(page.getByRole('button', { name: 'Stopping' })).not.toBeInTheDocument();
    expect(page.getByRole('alert').elements()).toEqual([]);
  });

  it('says beside “Start applying” how far today’s free allowance goes for what’s up next, read only while the queue is off', async () => {
    let reads = 0;
    const allowance = () => {
      reads += 1;
      return Promise.resolve({
        allowances: [
          {
            id: 'openrouter-free',
            name: 'the free AI with OpenRouter',
            used: 25,
            limit: 50,
            left: 25,
          },
        ],
        average: 10,
      });
    };
    const next = ['Fleet Planner', 'Harbour Pilot', 'Dock Scheduler'].map((title, at) =>
      queued(String(at), title, {}),
    );
    show(next, switching().control, goingOn().actions, askingOf().asking, allowance);

    await expect
      .element(
        page.getByText(
          '25 requests left on your free AIs today, enough for about 2 of the 3 up next.',
        ),
      )
      .toBeVisible();
    expect(reads).toBe(1);
    root?.unmount();
    document.body.replaceChildren();
    show(
      [queued('1', 'Fleet Planner', { state: 'running' })],
      switching({ on: true }).control,
      goingOn().actions,
      askingOf().asking,
      allowance,
    );
    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    expect(reads).toBe(1);
  });

  it('says to keep the computer awake while it runs, only where fillfree can’t', async () => {
    show(
      [queued('1', 'Fleet Planner', { state: 'running' })],
      switching({ on: true, awake: false }).control,
    );
    await expect
      .element(page.getByText('Keep your computer from going to sleep until fillfree is done.'))
      .toBeVisible();
    root?.unmount();
    document.body.replaceChildren();

    show([queued('1', 'Fleet Planner', { state: 'running' })], switching({ on: true }).control);
    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await expect.element(page.getByText(/Keep your computer/)).not.toBeInTheDocument();
  });

  it('offers a way on with each application that needs the person or is ready to submit', async () => {
    const { actions, asked } = goingOn();
    show(
      [
        queued('1', 'Route Analyst', { state: 'paused', why: 'bot-check', tabId: 41, windowId: 7 }),
        queued('2', 'Harbour Pilot', { state: 'paused', why: 'site-access' }),
        queued('3', 'Dock Scheduler', {
          state: 'paused',
          why: 'ready-to-submit',
          tabId: 42,
          windowId: 7,
        }),
        queued('4', 'Fleet Planner', { state: 'running', tabId: 43, windowId: 7 }),
        queued('5', 'Cargo Lead', {}),
      ],
      undefined,
      actions,
    );

    await page.getByRole('button', { name: 'Go to it: Route Analyst' }).click();
    await page.getByRole('button', { name: 'Go to it: Dock Scheduler' }).click();
    // Skipping can't be undone, so it's asked first, saying what goes.
    await page.getByRole('button', { name: 'Skip it: Harbour Pilot' }).click();
    const asking = page.getByRole('dialog', { name: 'Skip this job?' });
    await expect
      .element(asking)
      .toMatchTextContent(
        /fillfree stops applying to Harbour Pilot\. You can still apply yourself from the Jobs page\./,
      );
    await asking.getByRole('button', { name: 'Skip it' }).click();

    expect(asked).toEqual(['go to Route Analyst', 'go to Dock Scheduler', 'skip Harbour Pilot']);
    // With no tab of its own there's nowhere to go; under way or up next, nothing to do.
    await expect
      .element(page.getByRole('button', { name: 'Go to it: Harbour Pilot' }))
      .not.toBeInTheDocument();
    for (const title of ['Fleet Planner', 'Cargo Lead']) {
      await expect
        .element(page.getByRole('button', { name: `Skip it: ${title}` }))
        .not.toBeInTheDocument();
    }
  });

  it('carries an application on once the person has done their part, and tries again after a failure', async () => {
    const { actions, asked } = goingOn();
    show(
      [
        queued('1', 'Route Analyst', { state: 'paused', why: 'bot-check', tabId: 41, windowId: 7 }),
        queued('2', 'Harbour Pilot', {
          state: 'paused',
          why: 'ai-network',
          tabId: 42,
          windowId: 7,
        }),
        queued('3', 'Dock Scheduler', {
          state: 'paused',
          why: 'ready-to-submit',
          tabId: 43,
          windowId: 7,
        }),
        // Stopped for a test that's theirs: carried on, done or left (DESIGN 6).
        queued('4', 'Deck Officer', {
          state: 'paused',
          why: 'assessment',
          assessments: ['timed', 'recorded'],
          tabId: 44,
          windowId: 7,
        }),
      ],
      undefined,
      actions,
    );

    await page.getByRole('button', { name: 'Carry on: Route Analyst' }).click();
    await page.getByRole('button', { name: 'Try again: Harbour Pilot' }).click();
    await expect
      .element(
        page.getByText('It has a timed test and an answer to record, which are yours to do.'),
      )
      .toBeVisible();
    for (const way of ['Go to it', 'Skip it']) {
      await expect
        .element(page.getByRole('button', { name: `${way}: Deck Officer` }))
        .toBeVisible();
    }
    await page.getByRole('button', { name: 'Carry on: Deck Officer' }).click();

    expect(asked).toEqual([
      'carry on Route Analyst',
      'carry on Harbour Pilot',
      'carry on Deck Officer',
    ]);
    // Pressed, it's off until the row moves on, so a second press asks nothing more.
    await expect
      .element(page.getByRole('button', { name: 'Carry on: Route Analyst' }))
      .toBeDisabled();
    // Ready for the person's own submit, it has nothing to carry on.
    for (const way of ['Carry on', 'Try again']) {
      await expect
        .element(page.getByRole('button', { name: `${way}: Dock Scheduler` }))
        .not.toBeInTheDocument();
    }
  });

  it('offers its way on again where it pauses again for the same reason before the page sees it move', async () => {
    let lined = [
      queued('1', 'Route Analyst', { state: 'paused', why: 'bot-check', tabId: 41, windowId: 7 }),
    ];
    const told = new Set<() => void>();
    const queue: Live<readonly Lined[] | undefined> = {
      subscribe: (tell) => {
        told.add(tell);
        return () => told.delete(tell);
      },
      value: () => lined,
    };
    const host = document.createElement('main');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(ApplicationsPage, {
          queue,
          board: fixed<readonly Card[]>([]),
          application: () => fixed<Reading>(undefined),
          moving: unmoved,
          changes: unchanged,
          control: switching({ on: true }).control,
          actions: goingOn().actions,
          asking: askingOf().asking,
          now: () => NOW,
        }),
      );
    });
    const carryOn = page.getByRole('button', { name: 'Carry on: Route Analyst' });
    await carryOn.click();
    await expect.element(carryOn).toBeDisabled();

    // Run again and paused again, the check still on its page, with the page reading only that.
    lined = [
      queued('1', 'Route Analyst', {
        state: 'paused',
        why: 'bot-check',
        tabId: 41,
        windowId: 7,
        updatedAt: 2,
      }),
    ];
    for (const tell of told) tell();

    await expect.element(carryOn).toBeEnabled();
  });

  // SPEC 2.7: "If the user says no, fillfree skips that job and logs why in plain words."
  it('asks to allow the site an application paused at by its name, and shows it skipped under Done, naming it, where the person says no', async () => {
    const { actions, asked } = goingOn({ allowed: false });
    const site = 'https://apply.harbourworks.example/form';
    let lined = [queued('1', 'Harbour Pilot', { state: 'paused', why: 'site-access', site })];
    const told = new Set<() => void>();
    const queue: Live<readonly Lined[] | undefined> = {
      subscribe: (tell) => {
        told.add(tell);
        return () => told.delete(tell);
      },
      value: () => lined,
    };
    const host = document.createElement('main');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(ApplicationsPage, {
          queue,
          board: fixed<readonly Card[]>([]),
          application: () => fixed<Reading>(undefined),
          moving: unmoved,
          changes: unchanged,
          control: switching({ on: true }).control,
          actions,
          asking: askingOf().asking,
          now: () => NOW,
        }),
      );
    });
    await expect
      .element(page.getByText('Allow fillfree on apply.harbourworks.example?'))
      .toBeVisible();

    await page.getByRole('button', { name: 'Allow it: Harbour Pilot' }).click();
    expect(asked).toEqual(['allow Harbour Pilot']);

    // The queue, read again, has it skipped there.
    lined = [
      queued('1', 'Harbour Pilot', { state: 'ended', why: 'not-allowed', site, updatedAt: 2 }),
    ];
    for (const tell of told) tell();
    const done = page.getByRole('region', { name: /^Done/ });
    await expect
      .element(done.getByText('Skipped. You didn’t allow fillfree on apply.harbourworks.example.'))
      .toBeVisible();
    expect(page.getByRole('button', { name: 'Allow it: Harbour Pilot' }).elements()).toHaveLength(
      0,
    );
  });

  it('says the skip didn’t take where the person says no to a site and it couldn’t be kept, asking again', async () => {
    show(
      [
        queued('1', 'Harbour Pilot', {
          state: 'paused',
          why: 'site-access',
          site: 'https://apply.harbourworks.example/form',
        }),
      ],
      undefined,
      goingOn({ allowed: 'skip-fails' }).actions,
    );

    await page.getByRole('button', { name: 'Allow it: Harbour Pilot' }).click();

    await expect.element(page.getByRole('alert')).toHaveTextContent('Couldn’t skip it. Try again.');
    await expectReportIt('E123', 'applications');
    await expect
      .element(page.getByRole('button', { name: 'Allow it: Harbour Pilot' }))
      .toBeEnabled();
  });

  it('lets the person say they sent one that was ready for them, and offers it on no other', async () => {
    const { actions, asked } = goingOn();
    show(
      [
        queued('1', 'Dock Scheduler', {
          state: 'paused',
          why: 'ready-to-submit',
          tabId: 41,
          windowId: 7,
        }),
        queued('2', 'Harbour Pilot', { state: 'paused', why: 'daily-cap', tabId: 42, windowId: 7 }),
        queued('3', 'Route Analyst', { state: 'paused', why: 'bot-check', tabId: 43, windowId: 7 }),
      ],
      undefined,
      actions,
    );

    await page.getByRole('button', { name: 'I sent it: Dock Scheduler' }).click();
    await page.getByRole('button', { name: 'I sent it: Harbour Pilot' }).click();

    expect(asked).toEqual(['sent Dock Scheduler', 'sent Harbour Pilot']);
    await expect
      .element(page.getByRole('button', { name: 'I sent it: Route Analyst' }))
      .not.toBeInTheDocument();
  });

  it('asks what the person chooses where an employer asks for no AI, promising it for a company it knows', async () => {
    const { actions, asked } = goingOn();
    const said = 'Please do not use AI tools to write your answers.';
    const at = (company?: string) => ({
      noAi: { said, ...(company === undefined ? {} : { company }) },
      tabId: 41,
      windowId: 7,
    });
    show(
      [
        queued('1', 'Route Analyst', { state: 'paused', why: 'asks-no-ai', ...at('Northwind') }),
        queued('2', 'Harbour Pilot', { state: 'paused', why: 'asks-no-ai', ...at() }),
        queued('3', 'Dock Scheduler', { state: 'paused', why: 'own-answers', ...at('Northwind') }),
      ],
      undefined,
      actions,
    );

    const rows = page.getByRole('region', { name: /^Needs you/ }).getByRole('listitem');
    await expect
      .element(rows.nth(0))
      .toMatchTextContent(
        /Northwind asks you not to use AI, so fillfree stopped before asking yours\. “Please do not use AI tools to write your answers\.”/,
      );
    await expect
      .element(rows.nth(0).getByText('fillfree remembers this for Northwind.'))
      .toBeVisible();
    // Where the company isn't known, nothing is promised for it.
    await expect.element(rows.nth(1).getByText(/fillfree remembers/)).not.toBeInTheDocument();

    await page.getByRole('button', { name: 'Use my AI anyway: Route Analyst' }).click();
    await page.getByRole('button', { name: 'Write my own answers: Harbour Pilot' }).click();

    expect(asked).toEqual(['their-ai at Route Analyst', 'myself at Harbour Pilot']);
    // Pressed, both are off until the row moves on, so a second press asks nothing more.
    for (const way of ['Use my AI anyway', 'Write my own answers']) {
      await expect
        .element(page.getByRole('button', { name: `${way}: Route Analyst` }))
        .toBeDisabled();
    }
    // Theirs to finish: nothing to choose, and they say when they've sent it.
    await expect
      .element(page.getByRole('button', { name: 'Use my AI anyway: Dock Scheduler' }))
      .not.toBeInTheDocument();
    await page.getByRole('button', { name: 'I sent it: Dock Scheduler' }).click();
    expect(asked).toContain('sent Dock Scheduler');
  });

  it('offers the choices again where their choice couldn’t be kept, saying so', async () => {
    show(
      [
        queued('1', 'Route Analyst', {
          state: 'paused',
          why: 'asks-no-ai',
          noAi: { said: 'Please do not use AI.' },
          tabId: 41,
          windowId: 7,
        }),
      ],
      undefined,
      goingOn({ choosing: 'fails' }).actions,
    );

    await page.getByRole('button', { name: 'Write my own answers: Route Analyst' }).click();

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('Couldn’t keep your choice. Try again.');
    await expectReportIt('E124', 'applications');
    await expect
      .element(page.getByRole('button', { name: 'Write my own answers: Route Analyst' }))
      .toBeEnabled();
  });

  it('shows the code a run stopped on under its row, as the side panel showed it', async () => {
    show([
      queued('1', 'Route Analyst', { state: 'paused', why: 'ai-unknown', code: 'E308' }),
      queued('2', 'Fleet Planner', { state: 'paused', why: 'bot-check' }),
    ]);

    await expect
      .element(page.getByText('fillfree couldn’t carry on here, so it stopped. Try again.'))
      .toBeVisible();
    // One code, the stopped run's: a check only the person can do is no error.
    await expectReportIt('E308', 'applications');
  });

  it('skips nothing where the person says not to, and says its tab closes where it has one', async () => {
    const { actions, asked } = goingOn();
    show(
      [queued('1', 'Route Analyst', { state: 'paused', why: 'bot-check', tabId: 41, windowId: 7 })],
      undefined,
      actions,
    );

    await page.getByRole('button', { name: 'Skip it: Route Analyst' }).click();
    const asking = page.getByRole('dialog', { name: 'Skip this job?' });
    await expect
      .element(asking)
      .toMatchTextContent(/fillfree stops applying to Route Analyst and closes its tab\./);
    await asking.getByRole('button', { name: 'Don’t skip' }).click();

    await expect.element(asking).not.toBeInTheDocument();
    expect(asked).toEqual([]);
  });

  it('says nothing of its tab where a skip would leave it open', async () => {
    show(
      [queued('1', 'Route Analyst', { state: 'paused', why: 'bot-check', tabId: 41, windowId: 7 })],
      undefined,
      goingOn({ tabCloses: false }).actions,
    );

    await page.getByRole('button', { name: 'Skip it: Route Analyst' }).click();

    await expect
      .element(page.getByRole('dialog', { name: 'Skip this job?' }))
      .toMatchTextContent(
        /fillfree stops applying to Route Analyst\. You can still apply yourself from the Jobs page\./,
      );
  });

  it('says where an application’s tab is gone, and still offers to skip it', async () => {
    show(
      [queued('1', 'Route Analyst', { state: 'paused', why: 'bot-check', tabId: 41, windowId: 7 })],
      undefined,
      goingOn({ tabThere: false }).actions,
    );

    await page.getByRole('button', { name: 'Go to it: Route Analyst' }).click();

    await expect.element(page.getByText('Its tab is gone.')).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Go to it: Route Analyst' }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole('button', { name: 'Skip it: Route Analyst' }))
      .toBeVisible();
  });

  it('says its tab is gone where going to it fails, as where it closes just then', async () => {
    show(
      [queued('1', 'Route Analyst', { state: 'paused', why: 'bot-check', tabId: 41, windowId: 7 })],
      undefined,
      goingOn({ tabThere: 'fails' }).actions,
    );

    await page.getByRole('button', { name: 'Go to it: Route Analyst' }).click();

    await expect.element(page.getByText('Its tab is gone.')).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Go to it: Route Analyst' }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByRole('button', { name: 'Skip it: Route Analyst' }))
      .toBeVisible();
  });

  it('asks what the waiting applications ask before it starts, a card at a time, until each is answered or left', async () => {
    const { asking, saved, reads } = askingOf([
      { topic: 'start', from: ['1', '2'] },
      { topic: 'salary', from: ['2'] },
    ]);
    show(
      [
        queued('1', 'Fleet Planner', {}),
        queued('2', 'Dock Scheduler', {}),
        queued('3', 'Route Analyst', { state: 'paused', why: 'bot-check' }),
      ],
      undefined,
      undefined,
      asking,
    );
    const before = page.getByRole('region', { name: /^Before fillfree starts/ });
    await expect
      .element(before.getByRole('heading', { level: 4, name: 'When could you start?' }))
      .toBeVisible();
    await expect.element(before).toMatchTextContent(/Asked by Fleet Planner and Dock Scheduler\./);
    // Only what's waiting is read: a paused application has its own question, on its row.
    expect(reads[0]).toEqual(['Fleet Planner', 'Dock Scheduler']);

    await before.getByRole('button', { name: 'Right away' }).click();

    expect(saved).toEqual([{ topic: 'start', choice: 'now', date: null }]);
    const salary = before.getByRole('heading', { level: 4, name: 'What salary are you after?' });
    await expect.element(salary).toBeVisible();
    await expect.element(salary).toHaveFocus();
    await expect.element(before).toMatchTextContent(/Asked by Dock Scheduler\./);

    await before.getByRole('button', { name: 'Ask me when it comes up' }).click();

    await expect.element(before).not.toBeInTheDocument();
    await expect.element(page.getByRole('button', { name: 'Start applying' })).toBeVisible();
  });

  it('asks what a form asks in its own words, from its choices or as words, and keeps each answer', async () => {
    const yesNo = [
      { label: 'Yes', value: 'yes', chosen: false },
      { label: 'No', value: 'no', chosen: false },
    ];
    const { asking, kept } = askingOf(
      [],
      [
        own(
          'Have you ever been convicted of a criminal offence?',
          { with: 'buttons', choices: yesNo },
          'select',
        ),
        own(
          'What is your notice period, in weeks?',
          { with: 'words', lines: 'one', type: 'number' },
          'number',
        ),
      ],
    );
    show([queued('1', 'Harbour Pilot', {})], undefined, undefined, asking);
    const before = page.getByRole('region', { name: /^Before fillfree starts/ });
    await expect.element(before).toMatchTextContent(/Your answer is saved for next time\./);

    await before.getByRole('button', { name: 'No' }).click();

    const notice = before.getByRole('heading', {
      level: 4,
      name: 'What is your notice period, in weeks?',
    });
    await expect.element(notice).toHaveFocus();
    // Saved with nothing in the box, it says to write first, and keeps nothing.
    await before.getByRole('button', { name: 'Save' }).click();
    await expect.element(before.getByRole('textbox')).toHaveAccessibleDescription(ANSWER_FIRST);
    await expect.element(before.getByRole('textbox')).toHaveFocus();
    expect(kept).toEqual([
      { question: 'Have you ever been convicted of a criminal offence?', words: 'No' },
    ]);
    // A number box takes a number: the form's field is the judge, as on the panel's card.
    await before.getByRole('textbox').fill('a month');
    await before.getByRole('button', { name: 'Save' }).click();
    await expect.element(before.getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');
    await before.getByRole('textbox').fill('4');
    await before.getByRole('button', { name: 'Save' }).click();

    expect(kept).toEqual([
      { question: 'Have you ever been convicted of a criminal offence?', words: 'No' },
      { question: 'What is your notice period, in weeks?', words: '4' },
    ]);
    await expect.element(before).not.toBeInTheDocument();
  });

  it('says to pick one first where a form’s long list is saved with nothing picked', async () => {
    const ports = [
      'Aberdeen',
      'Belfast',
      'Bristol',
      'Cardiff',
      'Dover',
      'Hull',
      'Leith',
      'Oban',
      'Poole',
    ].map((label) => ({ label, value: label, chosen: false }));
    const { asking, kept } = askingOf(
      [],
      [own('Which port are you nearest?', { with: 'list', choices: ports }, 'select')],
    );
    show([queued('1', 'Harbour Pilot', {})], undefined, undefined, asking);
    const before = page.getByRole('region', { name: /^Before fillfree starts/ });
    const list = before.getByRole('button', { name: /Which port are you nearest\?/ });
    await expect.element(list).toBeVisible();

    await before.getByRole('button', { name: 'Save' }).click();
    await expect.element(before.getByText(PICK_FIRST)).toBeVisible();
    await expect.element(list).toHaveFocus();
    expect(kept).toEqual([]);

    await list.click();
    await page.getByRole('option', { name: 'Dover' }).click();
    await expect.element(before.getByText(PICK_FIRST)).not.toBeInTheDocument();
    await before.getByRole('button', { name: 'Save' }).click();
    expect(kept).toEqual([{ question: 'Which port are you nearest?', words: 'Dover' }]);
  });

  it('asks no question again once it’s answered, though a form whose choices it doesn’t fit still asks it', async () => {
    const yesNo = [
      { label: 'Yes', value: 'yes', chosen: false },
      { label: 'No', value: 'no', chosen: false },
    ];
    const record = own(
      'Have you ever been convicted of a criminal offence?',
      { with: 'buttons', choices: yesNo },
      'select',
    );
    const kept: string[] = [];
    // Another form asks it in the same words with choices of its own, which "No" doesn't fit:
    // that form still lists it, however often it's read again.
    const asking: StartAsking = {
      asks: () => Promise.resolve({ cards: [], asked: [record], pieces: [], captures: [] }),
      save: () => Promise.resolve(),
      keep: ({ words }) => Promise.resolve(kept.push(words)),
      settle: () => Promise.resolve(),
    };
    show([queued('1', 'Harbour Pilot', {})], undefined, undefined, asking);
    const before = page.getByRole('region', { name: /^Before fillfree starts/ });

    await before.getByRole('button', { name: 'No' }).click();

    await expect.element(before).not.toBeInTheDocument();
    expect(kept).toEqual(['No']);
  });

  it('says it’s checking while it reads, and asks nothing once the queue is on', async () => {
    const reading: StartAsking = {
      asks: () => new Promise(() => undefined),
      save: () => Promise.resolve(),
      keep: () => Promise.resolve(),
      settle: () => Promise.resolve(),
    };
    show([queued('1', 'Fleet Planner', {})], undefined, undefined, reading);

    // Only once it's taken a while, as most are read before it could be.
    await expect
      .element(page.getByRole('region', { name: 'Applying for you' }))
      .toHaveAttribute('aria-busy', 'true');
    expect(page.getByText('Checking what these applications ask').elements()).toEqual([]);
    await expect.element(page.getByText('Checking what these applications ask')).toBeVisible();

    root?.unmount();
    document.body.replaceChildren();
    show(
      [queued('1', 'Fleet Planner', {}), queued('2', 'Dock Scheduler', { state: 'running' })],
      switching({ on: true }).control,
      undefined,
      askingOf([{ topic: 'start', from: ['1'] }]).asking,
    );

    await expect.element(page.getByRole('button', { name: 'Stop' })).toBeVisible();
    await expect
      .element(page.getByRole('region', { name: /^Before fillfree starts/ }))
      .not.toBeInTheDocument();
    await expect
      .element(page.getByText('Checking what these applications ask'))
      .not.toBeInTheDocument();
  });

  it('keeps “Start applying” where it is as the reading of what the forms ask ends, so a press can’t miss it', async () => {
    const read = Promise.withResolvers<StartAsks>();
    const reading: StartAsking = {
      asks: () => read.promise,
      save: () => Promise.resolve(),
      keep: () => Promise.resolve(),
      settle: () => Promise.resolve(),
    };
    show([queued('1', 'Fleet Planner', {})], undefined, undefined, reading);
    const start = page.getByRole('button', { name: 'Start applying' });
    await expect.element(page.getByText('Checking what these applications ask')).toBeVisible();
    const before = start.element().getBoundingClientRect().top;

    read.resolve({ cards: [], asked: [], pieces: [], captures: [] });

    await expect
      .element(page.getByText('Checking what these applications ask'))
      .not.toBeInTheDocument();
    expect(start.element().getBoundingClientRect().top).toBe(before);
  });

  it('shows a ready application’s new answers on the highlighter, and folds what’s the same as approved before under where it came from (SPEC 2.4)', async () => {
    const said = 'Northwind’s night crossings are the routes I grew up beside.';
    const bring = 'I’d bring the rota I built for a small harbour line,\nand its crew.';
    show([
      {
        ...queued('1', 'Harbour Pilot', { state: 'paused', why: 'ready-to-submit' }),
        answers: [
          { question: 'First name', answer: 'Alex', came: { from: 'profile' } },
          { question: 'Why Northwind?', answer: `${said}\n\n${bring}`, came: { from: 'new' } },
          { question: 'Legally authorised to work here?', answer: 'Yes', came: { from: 'saved' } },
          {
            question: 'Why ferries?',
            answer: 'The tides.',
            came: { from: 'kept', company: 'Harbour Ferries' },
          },
          { question: 'Preferred name', answer: 'Alex' },
          { question: 'Notice period', answer: 'Two weeks', came: { from: 'kept' } },
          { question: 'How did you hear about us?', answer: 'Remote OK', came: { from: 'job' } },
          { question: 'Anything else?', answer: 'The crew.', came: { from: 'new' } },
          { question: 'Last name', answer: 'Rivera', came: { from: 'profile' } },
        ],
      },
    ]);

    const row = page.getByRole('region', { name: /^Ready to submit/ }).getByRole('listitem');
    // Under its sentence and above its ways, and an answer with no source is in neither part.
    await expect
      .element(row)
      .toHaveTextContent(
        `Harbour PilotNorthwind FreightEvery answer is in. Check it, then submit it yourself.2 new answersWhy Northwind?${said}${bring}Anything else?The crew.6 answers the same as you approved beforeShow themI sent itSkip it`,
        { normalizeWhitespace: false },
      );
    const fresh = row.getByRole('group', { name: '2 new answers' });
    expect(
      fresh
        .getByRole('term')
        .elements()
        .map((each) => each.textContent),
    ).toEqual(['Why Northwind?', 'Anything else?']);
    // Each paragraph its own highlight, so the blank line between them is left unmarked.
    expect(
      Array.from(fresh.element().querySelectorAll('mark'), (each) => each.textContent),
    ).toEqual([said, bring, 'The crew.']);

    const same = row.getByRole('group', { name: '6 answers the same as you approved before' });
    const fold = same.getByRole('button', { name: 'Show them' });
    await expect.element(fold).toHaveAttribute('aria-expanded', 'false');
    expect(same.getByRole('definition').elements()).toEqual([]);
    await fold.click();
    const hide = same.getByRole('button', { name: 'Hide them' });
    await expect.element(hide).toHaveAttribute('aria-expanded', 'true');
    const sources = same.getByRole('group');
    await expect
      .element(hide)
      .toHaveAttribute('aria-controls', sources.first().element().parentElement?.id ?? 'none');
    expect(sources.elements().map((each) => each.textContent)).toEqual([
      'From your profileFirst nameAlexLast nameRivera',
      'From your saved answersLegally authorised to work here?Yes',
      'From your answer for Harbour FerriesWhy ferries?The tides.',
      'From your answer on an earlier formNotice periodTwo weeks',
      'From where fillfree found the jobHow did you hear about us?Remote OK',
    ]);
    await expect
      .element(same.getByRole('group', { name: 'From your answer for Harbour Ferries' }))
      .toHaveTextContent('From your answer for Harbour FerriesWhy ferries?The tides.');
    expect(same.element().querySelector('mark')).toBeNull();

    await hide.click();
    await expect.element(same.getByRole('button', { name: 'Show them' })).toBeVisible();
    expect(same.getByRole('definition').elements()).toEqual([]);
  });

  it('shows only what there is: nothing new, nothing reused, nothing known of where they came from, or a row not ready', async () => {
    const reused = [{ question: 'First name', answer: 'Alex', came: { from: 'profile' as const } }];
    const drafted = [
      { question: 'Why Northwind?', answer: 'The routes.', came: { from: 'new' as const } },
    ];
    const ready = { state: 'paused', why: 'ready-to-submit' } as const;
    show([
      { ...queued('1', 'Harbour Pilot', ready), answers: reused },
      { ...queued('2', 'Dock Scheduler', ready), answers: drafted },
      {
        ...queued('3', 'Fleet Planner', ready),
        answers: [{ question: 'First name', answer: 'Alex' }],
      },
      { ...queued('4', 'Route Analyst', { state: 'paused', why: 'bot-check' }), answers: drafted },
    ]);

    const rows = page.getByRole('listitem');
    await expect
      .element(rows.nth(0))
      .toHaveTextContent(
        'Route AnalystNorthwind FreightThere’s a check on the page only you can do.Carry onSkip it',
      );
    await expect
      .element(rows.nth(1))
      .toHaveTextContent(
        'Harbour PilotNorthwind FreightEvery answer is in. Check it, then submit it yourself.1 answer the same as you approved beforeShow themI sent itSkip it',
      );
    await expect
      .element(rows.nth(2))
      .toHaveTextContent(
        'Dock SchedulerNorthwind FreightEvery answer is in. Check it, then submit it yourself.1 new answerWhy Northwind?The routes.I sent itSkip it',
      );
    await expect
      .element(rows.nth(3))
      .toHaveTextContent(
        'Fleet PlannerNorthwind FreightEvery answer is in. Check it, then submit it yourself.I sent itSkip it',
      );
  });

  it('shows the files a ready application’s form holds, each by what it is, before its answers', async () => {
    const ready = { state: 'paused', why: 'ready-to-submit' } as const;
    const letter = 'Alex Rivera, cover letter, Northwind Freight.pdf';
    show([
      {
        ...queued('1', 'Harbour Pilot', ready),
        answers: [{ question: 'Why Northwind?', answer: 'The routes.', came: { from: 'new' } }],
        documents: [
          { kind: 'resume', name: 'alex-rivera.pdf' },
          { kind: 'cover-letter', name: letter },
        ],
      },
      { ...queued('2', 'Dock Scheduler', ready), answers: [], documents: [] },
    ]);

    const rows = page.getByRole('listitem');
    await expect
      .element(rows.nth(0))
      .toHaveTextContent(
        `Harbour PilotNorthwind FreightEvery answer is in. Check it, then submit it yourself.Resume: alex-rivera.pdfCover letter: ${letter}1 new answerWhy Northwind?The routes.I sent itSkip it`,
      );
    await expect
      .element(rows.nth(1))
      .toHaveTextContent(
        'Dock SchedulerNorthwind FreightEvery answer is in. Check it, then submit it yourself.I sent itSkip it',
      );
  });

  it('sets a ready row’s files apart from answers under them, and adds no room where none follow', async () => {
    const ready = { state: 'paused', why: 'ready-to-submit' } as const;
    const resume = [{ kind: 'resume' as const, name: 'alex-rivera.pdf' }];
    show([
      {
        ...queued('1', 'Harbour Pilot', ready),
        answers: [{ question: 'Why Northwind?', answer: 'The routes.', came: { from: 'new' } }],
        documents: resume,
      },
      { ...queued('2', 'Dock Scheduler', ready), answers: [], documents: resume },
    ]);

    const rows = page.getByRole('listitem');
    await expect
      .element(rows.nth(1))
      .toHaveTextContent(
        'Dock SchedulerNorthwind FreightEvery answer is in. Check it, then submit it yourself.Resume: alex-rivera.pdfI sent itSkip it',
      );
    const roomUnder = (row: number) => {
      const line = rows.nth(row).getByText('Resume: alex-rivera.pdf').element();
      return getComputedStyle(line.parentElement ?? line).marginBottom;
    };
    expect(roomUnder(0)).not.toBe('0px');
    expect(roomUnder(1)).toBe('0px');
  });

  it('offers no Start with nothing up next', async () => {
    show([queued('1', 'Fleet Planner', { state: 'paused', why: 'bot-check' })]);
    await expect.element(page.getByRole('region', { name: 'Applying for you' })).toBeVisible();
    await expect
      .element(page.getByRole('button', { name: 'Start applying' }))
      .not.toBeInTheDocument();
  });

  it('shows its empty state with no queue, and a skeleton until it’s read', async () => {
    show([]);
    await expect.element(page.getByText('no applications yet.')).toBeVisible();
    root?.unmount();
    document.body.replaceChildren();

    show(undefined);
    await expect.element(page.getByText('Loading your applications')).toBeInTheDocument();
  });
});
