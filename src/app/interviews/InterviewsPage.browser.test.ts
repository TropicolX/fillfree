import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { KeptInterview } from '../../calendars/kept-interviews';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import { contrast } from '../../ui/browser-test-contrast';
import { saidOnceUndone } from '../../ui/components/undone.fixture';
import { ApplicationRecord, type Contact } from '../../tracker/record';
import type { ByHand } from '../../tracker/records-repository';
import type { Adding } from '../applications/AddApplication';
import { timeWords } from '../applications/interview-words';
import { KEEP_AFTER } from '../applications/use-kept-as-typed';
import type { Live } from '../live';
import shell from '../shell.module.css';
import type { InterviewsRead, Listed, Named } from './interviews-read';
import { type ByHandChanges, type InterviewChanges, InterviewsPage } from './InterviewsPage';

/* The Interviews page, over made-up interviews. */

/** What's logged as each test runs, with the cause's words as the logger passes an error on. */
let logged: { level: LogLevel; message: string; cause?: unknown }[] = [];
const restoreLog = setLogSink((level, message, details) => {
  const [cause] = details;
  logged.push({
    level,
    message,
    ...(typeof cause === 'object' && cause !== null && 'message' in cause
      ? { cause: cause.message }
      : {}),
  });
});
afterAll(restoreLog);

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  logged = [];
  document.body.replaceChildren();
});

const NOW = new Date(2026, 11, 12, 14, 0).getTime();
const DAY = 24 * 60 * 60 * 1000;
const at = (day: number, hour: number, minute = 0) =>
  new Date(2026, 11, day, hour, minute).getTime();

type Read = InterviewsRead | 'unread' | undefined;

const fixed = (value: Read): Live<Read> => ({
  subscribe: () => () => undefined,
  value: () => value,
});

/** A value that changes as the test says, telling whoever's showing it. */
function changing(first: Read) {
  let value = first;
  const listeners = new Set<() => void>();
  return {
    live: {
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      value: () => value,
    } satisfies Live<Read>,
    set: (next: Read) => {
      value = next;
      for (const each of listeners) each();
    },
  };
}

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

const AMA: Contact = { id: 'c1', name: 'Ama Mensah', email: 'ama.mensah@northwind.example' };
const PLANNER = { id: 'a1', title: 'Fleet Planner', company: 'Northwind Freight' };
const PILOT = { id: 'a2', title: 'Harbour Pilot' };

const TOMORROW: Listed = {
  interview: interview('tomorrow', {
    title: 'Northwind Freight: Fleet Planner interview',
    call: 'https://meet.example/abc-defg-hij',
    people: ['ama.mensah@northwind.example'],
  }),
  application: PLANNER,
  contacts: [AMA],
};
const LATER: Listed = {
  interview: interview('later', {
    recordId: 'a2',
    title: 'Pilotage assessment',
    start: at(16, 9),
    end: at(16, 11),
    place: 'Brightwater pilot station',
  }),
  application: PILOT,
  contacts: [],
};
const LAST_WEEK: Listed = {
  interview: interview('last-week', {
    title: 'Phone screen',
    start: at(5, 9),
    end: at(5, 9, 30),
    call: 'https://meet.example/last-week',
  }),
  application: PLANNER,
  contacts: [AMA],
};
const YESTERDAY: Listed = {
  interview: interview('yesterday', {
    recordId: 'a2',
    title: 'Intro call',
    start: at(11, 16),
    end: at(11, 16, 30),
  }),
  application: PILOT,
  contacts: [],
};
/** Ended 31 days ago, past what "Past" shows. */
const LONG_AGO: Listed = {
  interview: interview('long-ago', {
    title: 'Coffee with the team',
    start: NOW - 31 * DAY - 30 * 60_000,
    end: NOW - 31 * DAY,
  }),
  application: PLANNER,
  contacts: [AMA],
};

/** What every record holds, under what one says. */
const RECORD = {
  createdAt: NOW,
  updatedAt: NOW,
  moves: [],
  documents: [],
  answers: [],
  notes: '',
  steps: [],
  contacts: [],
};

/** Changes that keep nothing, for the tests that change nothing off the board. */
const UNUSED: InterviewChanges = {
  choose: () => Promise.resolve(true),
  unchoose: () => Promise.resolve(),
  dismiss: () => Promise.resolve(true),
  undismiss: () => Promise.resolve(),
  tick: () => Promise.resolve(true),
  addStep: () => Promise.resolve('own-unused'),
  editStep: () => Promise.resolve(true),
  deleteStep: () => Promise.resolve(undefined),
  restoreStep: () => Promise.resolve(true),
  rate: () => Promise.resolve(true),
  remember: () => Promise.resolve(true),
};

/** Adding an application, for the tests that add none. */
const NONE_ADDED: Adding = {
  add: () => Promise.reject(new Error('Nothing is added here.')),
  undo: () => Promise.reject(new Error('Nothing is added here.')),
};

const noneByHand = () => Promise.reject(new Error('No interview is changed by hand here.'));
/** What changes interviews added by hand, for the tests that have none. */
const NONE_BY_HAND: ByHandChanges = {
  add: noneByHand,
  edit: noneByHand,
  delete: noneByHand,
  putBack: noneByHand,
};

/** The page over a read, or over what makes one for each visit. */
function show(
  interviews: Live<Read> | (() => Live<Read>),
  {
    readCalendars,
    changes = UNUSED,
    adding = NONE_ADDED,
    byHand = NONE_BY_HAND,
  }: {
    readCalendars?: () => void;
    changes?: InterviewChanges;
    adding?: Adding;
    byHand?: ByHandChanges;
  } = {},
) {
  const host = document.createElement('main');
  host.className = shell['headed'] ?? '';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(InterviewsPage, {
        interviews: typeof interviews === 'function' ? interviews : () => interviews,
        changes,
        adding,
        byHand,
        now: () => NOW,
        ...(readCalendars !== undefined && { readCalendars }),
      }),
    );
  });
}

const part = (name: string) => page.getByRole('region', { name });
/** The head's words, its heading's first. */
const headText = () => document.querySelector('header')?.textContent;
const EMPTY = 'no interviews yet.';
/** The head's way to add one by hand. */
const addOne = () => page.getByRole('button', { name: 'Add an interview' });
/** What each card in a part says, a step in its "Get ready" being no card. */
const cards = (name: string) =>
  [...part(name).element().querySelectorAll('[data-interview]')].map((each) => each.textContent);

describe('the Interviews page', () => {
  it('lists those coming up, the soonest first, then the last 30 days’, the latest first, each naming its application', async () => {
    show(
      fixed({
        listed: [LAST_WEEK, LATER, LONG_AGO, TOMORROW, YESTERDAY],
        unplaced: [],
        applications: [],
        calendars: 1,
      }),
    );

    await expect.element(part('Coming up')).toBeVisible();
    expect(
      page
        .getByRole('region')
        .elements()
        .map((each) => each.querySelector('h2')?.textContent),
    ).toEqual(['Coming up', 'Past']);
    expect(cards('Coming up')).toEqual([
      `Tomorrow ${timeWords(TOMORROW.interview.start, TOMORROW.interview.end, NOW)}` +
        // Its title says nothing its application's name doesn't.
        'Fleet Planner\u00a0· Northwind Freight' +
        'With Ama Mensah' +
        'Join the call' +
        'Get ready, 0 of 6 done' +
        // The next one's steps show by themselves.
        'Read the posting again' +
        'Reread what you sent themWhat you told them' +
        'Look up who you’re meeting' +
        'Pick two stories that fitStories' +
        'Write two questions to ask them' +
        'Test the call link' +
        'Add a stepAdd',
      `In\u00a04\u00a0days ${timeWords(LATER.interview.start, LATER.interview.end, NOW)}` +
        'Harbour Pilot' +
        'Pilotage assessment' +
        'Brightwater pilot station' +
        'Get ready, 0 of 5 done',
    ]);
    // Over, there's nothing to get ready for: it asks how it went, and what to remember.
    expect(cards('Past')).toEqual([
      `${timeWords(YESTERDAY.interview.start, YESTERDAY.interview.end, NOW)}Harbour Pilot` +
        'Intro call' +
        'How did it go?Went wellNot sureWent badly' +
        'What to remember (optional)Saved as you type.',
      `${timeWords(LAST_WEEK.interview.start, LAST_WEEK.interview.end, NOW)}Fleet Planner` +
        '\u00a0· Northwind Freight' +
        'Phone screen' +
        'How did it go?Went wellNot sureWent badly' +
        'What to remember (optional)Saved as you type.',
    ]);
  });

  it('fills a card’s width with what’s in it, on the widest list there is', async () => {
    await page.viewport(1200, 900);
    onTestFinished(() => page.viewport(414, 896));
    show(
      fixed({
        listed: [TOMORROW, YESTERDAY],
        unplaced: [SCREEN],
        applications: [PLANNER, PILOT],
        calendars: 1,
      }),
    );
    await expect.element(part('Coming up')).toBeVisible();
    const right = (each: Element | null) => each?.getBoundingClientRect().right ?? 0;
    const inside = (uid: string) => {
      const card = document.querySelector(`[data-interview="${uid}"]`);
      if (card === null) throw new Error(`No ${uid}.`);
      expect(card.getBoundingClientRect().width).toBeCloseTo(720, 0);
      const { paddingRight, borderRightWidth } = getComputedStyle(card);
      const edge = Number.parseFloat(paddingRight) + Number.parseFloat(borderRightWidth);
      return { card, room: right(card) - edge };
    };
    // A step's link, the application to choose, and what to remember, each to the card's edge.
    const next = inside('tomorrow');
    const link = next.card.querySelector('a[href="#/stories"]');
    expect(right(link)).toBeCloseTo(next.room, 0);
    await chooseFor('Phone screen').click();
    const off = inside(SCREEN.uid);
    const choice = off.card.querySelector('button[aria-haspopup="listbox"]');
    expect(right(choice)).toBeCloseTo(off.room, 0);
    const past = inside('yesterday');
    expect(right(past.card.querySelector('textarea'))).toBeCloseTo(past.room, 0);
  });

  it('keeps the outlined “Add it to your applications” inside its card’s padding, and apart from the lines above it', async () => {
    show(fixed({ listed: [], unplaced: [SCREEN], applications: [PLANNER], calendars: 1 }));
    await expect.element(addFor('Phone screen')).toBeVisible();
    const card = document.querySelector(`[data-interview="${SCREEN.uid}"]`);
    const button = addFor('Phone screen').element().getBoundingClientRect();
    if (card === null) throw new Error('No card.');
    const lines = [...card.querySelectorAll('p')].map((each) => each.getBoundingClientRect());
    const last = chooseFor('Phone screen').element().getBoundingClientRect();
    const foot = notOne('Phone screen').element().getBoundingClientRect();
    const { paddingBottom, borderBottomWidth } = getComputedStyle(card);
    const inner =
      card.getBoundingClientRect().bottom -
      Number.parseFloat(paddingBottom) -
      Number.parseFloat(borderBottomWidth);
    // On a narrow card its links wrap under it, theirs the last row.
    expect(Math.max(button.bottom, last.bottom, foot.bottom)).toBeCloseTo(inner, 0);
    expect(button.top - Math.max(...lines.map((each) => each.bottom))).toBeGreaterThanOrEqual(8);
  });

  it('puts today’s and tomorrow’s day on the highlighter, later ones quiet, and counts no part', async () => {
    show(
      fixed({
        listed: [LAST_WEEK, LATER, TOMORROW, YESTERDAY],
        unplaced: [],
        applications: [],
        calendars: 1,
      }),
    );

    const coming = part('Coming up');
    await expect.element(coming).toBeVisible();
    const clear = 'rgba(0, 0, 0, 0)';
    const tomorrow = coming.getByText('Tomorrow', { exact: true });
    expect(getComputedStyle(tomorrow.element()).backgroundColor).not.toBe(clear);
    const later = coming.getByText('In 4 days', { exact: true });
    expect(getComputedStyle(later.element()).backgroundColor).toBe(clear);
    // Quieter than the day and time after it.
    const when = later.element().parentElement;
    if (when === null) throw new Error('no line');
    expect(getComputedStyle(later.element()).color).not.toBe(getComputedStyle(when).color);
    // Each part is its title alone: the head's count is the page's one, as the parts' counts
    // can't add up to it (it counts those not on the board too, and none of the past).
    expect(coming.getByRole('heading').element().textContent).toBe('Coming up');
    expect(part('Past').getByRole('heading').element().textContent).toBe('Past');
  });

  it('opens each application’s page from its name, and each call in a new tab', async () => {
    show(fixed({ listed: [TOMORROW, LATER], unplaced: [], applications: [], calendars: 1 }));

    const named = part('Coming up').getByRole('link', {
      name: 'Fleet Planner · Northwind Freight',
    });
    await expect.element(named).toHaveAttribute('href', '#/applications/a1');
    expect(named.element().getAttribute('target')).toBeNull();
    await expect
      .element(part('Coming up').getByRole('link', { name: 'Harbour Pilot' }))
      .toHaveAttribute('href', '#/applications/a2');
    const join = part('Coming up').getByRole('link', { name: 'Join the call' });
    await expect.element(join).toHaveAttribute('href', 'https://meet.example/abc-defg-hij');
    await expect.element(join).toHaveAttribute('target', '_blank');
  });

  it('keeps the slots off a page with an interview on it', async () => {
    show(fixed({ listed: [YESTERDAY], unplaced: [], applications: [], calendars: 1 }));

    await expect.element(part('Past')).toBeVisible();
    expect(document.querySelectorAll('[data-blank]')).toHaveLength(0);
    expect(page.getByText(/lands here/u).elements()).toHaveLength(0);
  });

  it('has no heading with nothing under it', async () => {
    const found = changing({ listed: [YESTERDAY], unplaced: [], applications: [], calendars: 1 });
    show(found.live);

    await expect.element(part('Past')).toBeVisible();
    expect(part('Coming up').elements()).toHaveLength(0);
    found.set({ listed: [TOMORROW], unplaced: [], applications: [], calendars: 1 });

    await expect.element(part('Coming up')).toBeVisible();
    expect(part('Past').elements()).toHaveLength(0);
  });

  it('with no calendar, asks for one, its link opening Settings at “Calendars”', async () => {
    show(fixed({ listed: [], unplaced: [], applications: [], calendars: 0 }));

    // The head is the empty state, and under it "Coming up" as it will be, with what lands there.
    await expect.element(page.getByText(EMPTY)).toBeVisible();
    expect(headText()).toBe(
      `Interviews${EMPTY}` +
        'Add your calendar’s private link to see its interviews here, or add one yourself.' +
        'Add a calendarorAdd an interview',
    );
    expect(page.getByRole('region').elements()).toHaveLength(1);
    await expect
      .element(part('Coming up'))
      .toHaveTextContent(
        'Coming up' +
          'An interview you add, or one in your calendar with a company on your board, lands here ' +
          'with a way to get ready for it.',
      );
    // A card's slot, its five lines in it, hidden from screen readers.
    const slots = part('Coming up').element().querySelectorAll('[aria-hidden="true"][data-blank]');
    expect(slots).toHaveLength(6);
    const add = page.getByRole('link', { name: 'Add a calendar' });
    await expect.element(add).toHaveAttribute('href', '#/settings/jobs?focus=calendars');
    expect(add.element().getAttribute('target')).toBeNull();
  });

  it('with a calendar and none in the last 30 days, says how they come, with “Add an interview” to press', async () => {
    show(fixed({ listed: [LONG_AGO], unplaced: [], applications: [], calendars: 2 }));

    await expect.element(page.getByText(EMPTY)).toBeVisible();
    expect(headText()).toBe(
      `Interviews${EMPTY}` +
        'Every hour, fillfree reads your calendar. Interviews with companies on your board show ' +
        'up here.' +
        'Add an interview',
    );
    expect(page.getByRole('link').elements()).toHaveLength(0);
    expect(page.getByRole('button').elements()).toEqual([addOne().element()]);
    // The one thing to press there, so it's no quiet link.
    expect(addOne().element().querySelector('[data-words]')).toBeNull();
  });

  it('shows them as a calendar’s read finds them, after their first read', async () => {
    const found = changing(undefined);
    show(found.live);

    await expect.element(page.getByText('Loading your interviews')).toBeInTheDocument();
    found.set({ listed: [], unplaced: [], applications: [], calendars: 1 });
    await expect.element(page.getByText(EMPTY)).toBeVisible();
    found.set({ listed: [TOMORROW], unplaced: [], applications: [], calendars: 1 });

    await expect.element(part('Coming up').getByText('With Ama Mensah')).toBeVisible();
    expect(page.getByText(EMPTY).elements()).toHaveLength(0);
  });

  it('reads them afresh for each visit, showing nothing from the visit before', async () => {
    const reads: ReturnType<typeof changing>[] = [];
    const visit = () => {
      const read = changing(undefined);
      reads.push(read);
      return read.live;
    };
    show(visit);
    reads[0]?.set({ listed: [TOMORROW], unplaced: [], applications: [], calendars: 1 });
    await expect.element(part('Coming up')).toBeVisible();
    reads[0]?.set({ listed: [TOMORROW, YESTERDAY], unplaced: [], applications: [], calendars: 1 });
    await expect.element(part('Past')).toBeVisible();
    expect(reads).toHaveLength(1);

    root?.unmount();
    document.body.replaceChildren();
    show(visit);
    expect(reads).toHaveLength(2);
    await expect.element(page.getByText('Loading your interviews')).toBeInTheDocument();
    expect(page.getByRole('region').elements()).toHaveLength(0);
    reads[1]?.set({ listed: [YESTERDAY], unplaced: [], applications: [], calendars: 1 });
    await expect.element(part('Past')).toBeVisible();
    expect(page.getByRole('region').elements()).toHaveLength(1);
  });

  it('reads their calendars once as it opens, not again as what it finds shows', async () => {
    const found = changing({ listed: [], unplaced: [], applications: [], calendars: 1 });
    const readCalendars = vi.fn();
    show(found.live, { readCalendars });

    await expect.element(page.getByText(EMPTY)).toBeVisible();
    expect(readCalendars).toHaveBeenCalledTimes(1);
    found.set({ listed: [TOMORROW], unplaced: [], applications: [], calendars: 1 });

    await expect.element(part('Coming up')).toBeVisible();
    expect(readCalendars).toHaveBeenCalledTimes(1);
  });

  it('says when they can’t be read, with the way to report it', async () => {
    show(fixed('unread'));

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent(
        'fillfree couldn’t read your interviews.fillfree hasn’t deleted anything.',
      );
    await expectReportIt('E173', 'interviews');
  });
});

/** Events whose titles say they're interviews, with no application on the board. */
const off = (uid: string, over: Partial<KeptInterview>): KeptInterview => {
  const { recordId: _none, ...rest } = interview(uid, over);
  return rest;
};
const SCREEN = off('screen', {
  title: 'Phone screen',
  start: at(14, 11),
  end: at(14, 11, 30),
  call: 'https://meet.example/screen',
  // A contact on an application, counted all the same: no application names them here.
  people: ['ama.mensah@northwind.example', 'recruiter@island-lines.example'],
});
const PANEL = off('panel', {
  title: 'Panel interview',
  start: at(18, 15),
  end: at(18, 16),
  place: 'Harbourline offices',
});
const ONSITE = off('onsite', {
  title: 'Onsite day',
  start: at(9, 9),
  end: at(9, 17),
  call: 'https://meet.example/onsite',
  people: ['host@practice-studio.example'],
});
/** Ended 31 days ago, past what the page shows. */
const OLD_SCREEN = off('old-screen', {
  title: 'Screening call',
  start: NOW - 31 * DAY - 30 * 60_000,
  end: NOW - 31 * DAY,
});

/**
 * The events off the board as a store keeps them: "Which application?" moves one to its place and
 * "Not an interview" takes one off the page, as the store's read would, and "Undo" puts it back.
 * Each change kept is noted in `done`; `fail` says how many of each fail first.
 */
function offTheBoard(
  unplaced: readonly KeptInterview[],
  {
    listed = [],
    applications = [],
    fail = {},
  }: {
    listed?: readonly Listed[];
    applications?: readonly Named[];
    fail?: Partial<Record<keyof InterviewChanges | keyof Adding, number>>;
  } = {},
) {
  const failing = { ...fail };
  const gone = new Set<string>();
  const on = new Map<string, Named>();
  const board = [...applications];
  const read = (): InterviewsRead => ({
    listed: [
      ...listed,
      ...unplaced.flatMap((interview) => {
        const application = on.get(interview.uid);
        return application === undefined
          ? []
          : [{ interview: { ...interview, recordId: application.id }, application, contacts: [] }];
      }),
    ],
    unplaced: unplaced.filter(({ uid }) => !gone.has(uid) && !on.has(uid)),
    applications: [...board],
    calendars: 1,
  });
  const found = changing(read());
  const done: string[] = [];
  /** Fails where it's to, else makes the change, notes it, and shows the store's read again. */
  const change = <T>(name: keyof InterviewChanges | keyof Adding, uid: string, make: () => T) => {
    const left = failing[name] ?? 0;
    if (left > 0) {
      failing[name] = left - 1;
      return Promise.reject(new Error(`The database closed (${name}).`));
    }
    const made = make();
    done.push(`${name} ${uid}`);
    found.set(read());
    return Promise.resolve(made);
  };
  const changes: InterviewChanges = {
    choose: (uid, recordId) =>
      change('choose', uid, () => {
        const application = board.find(({ id }) => id === recordId);
        if (application !== undefined) on.set(uid, application);
        return true;
      }),
    unchoose: (uid) =>
      change('unchoose', uid, () => {
        on.delete(uid);
      }),
    dismiss: (uid) =>
      change('dismiss', uid, () => {
        gone.add(uid);
        return true;
      }),
    undismiss: (uid) =>
      change('undismiss', uid, () => {
        gone.delete(uid);
      }),
    tick: UNUSED.tick,
    addStep: UNUSED.addStep,
    editStep: UNUSED.editStep,
    deleteStep: UNUSED.deleteStep,
    restoreStep: UNUSED.restoreStep,
    rate: UNUSED.rate,
    remember: UNUSED.remember,
  };
  /** A read that takes one off, as one cancelled in their calendar. */
  const cancel = (uid: string) => {
    gone.add(uid);
    found.set(read());
  };
  /** What was given to add one, as the record keeps it. */
  const given: ByHand[] = [];
  const adding: Adding = {
    add: (byHand) =>
      change('add', byHand.title, () => {
        given.push(byHand);
        const { title, company } = byHand;
        const named = { id: 'added', title, ...(company === undefined ? {} : { company }) };
        board.unshift(named);
        return { added: ApplicationRecord.parse({ ...RECORD, ...byHand, ...named }) };
      }),
    undo: (id) =>
      change('undo', id, () => {
        board.splice(
          board.findIndex((each) => each.id === id),
          1,
        );
      }),
  };
  return { live: found.live, changes, adding, given, done, cancel };
}

const toasts = () => page.getByRole('region', { name: 'notifications' });
const notOne = (title: string) =>
  page.getByRole('button', { name: `Not an interview: ${title}`, exact: true });

describe('“Not on your board”', () => {
  it('comes last, those coming up soonest first, then the last 30 days’, latest first, who’s in each counted', async () => {
    show(
      fixed({
        listed: [TOMORROW, YESTERDAY],
        unplaced: [ONSITE, OLD_SCREEN, PANEL, SCREEN],
        applications: [],
        calendars: 1,
      }),
    );

    await expect.element(part('Not on your board')).toBeVisible();
    expect(
      page
        .getByRole('region')
        .elements()
        .map((each) => each.querySelector('h2')?.textContent),
    ).toEqual(['Coming up', 'Past', 'Not on your board']);
    expect(cards('Not on your board')).toEqual([
      `In\u00a02\u00a0days ${timeWords(SCREEN.start, SCREEN.end, NOW)}` +
        'Phone screen' +
        'With 2 people' +
        'Join the call' +
        'Add it to your applicationsNot an interview',
      `In\u00a06\u00a0days ${timeWords(PANEL.start, PANEL.end, NOW)}` +
        'Panel interview' +
        'Harbourline offices' +
        'Add it to your applicationsNot an interview',
      `${timeWords(ONSITE.start, ONSITE.end, NOW)}Onsite day` +
        'With 1 person' +
        'Add it to your applicationsNot an interview',
    ]);
    expect(
      part('Not on your board').getByRole('link', { name: 'Join the call' }).elements(),
    ).toHaveLength(1);
  });

  it('shows them where nothing on the board was found, in the place of the empty state', async () => {
    show(fixed({ listed: [], unplaced: [PANEL], applications: [], calendars: 1 }));

    await expect.element(part('Not on your board')).toBeVisible();
    expect(page.getByText(EMPTY).elements()).toHaveLength(0);
    expect(part('Coming up').elements()).toHaveLength(0);
  });

  it('“Not an interview” takes it off, says “Dismissed.”, and “Undo” puts it back with focus on it', async () => {
    const store = offTheBoard([SCREEN, PANEL, ONSITE]);
    show(store.live, { changes: store.changes });

    await notOne('Panel interview').click();
    await expect.element(toasts()).toHaveTextContent('Dismissed.Undo');
    expect(store.done).toEqual(['dismiss panel']);
    await expect.element(notOne('Panel interview')).not.toBeInTheDocument();
    // The card that took its place, the one after it, has the focus.
    await expect.element(notOne('Onsite day')).toHaveFocus();

    await toasts().getByRole('button', { name: 'Undo' }).click();
    expect(store.done).toEqual(['dismiss panel', 'undismiss panel']);
    await expect.element(toasts()).toHaveTextContent('It’s back.');
    await expect.element(notOne('Panel interview')).toHaveFocus();
  });

  it('moves focus to the card before where the last is dismissed, then to the page’s first heading', async () => {
    const store = offTheBoard([SCREEN, PANEL], { listed: [YESTERDAY] });
    show(store.live, { changes: store.changes });

    await notOne('Panel interview').click();
    await expect.element(notOne('Phone screen')).toHaveFocus();
    await notOne('Phone screen').click();

    await expect.element(part('Not on your board')).not.toBeInTheDocument();
    await expect.element(part('Past').getByRole('heading')).toHaveFocus();
  });

  it('gives the focus to the head’s heading where the last thing on the page is dismissed, and only then', async () => {
    const store = offTheBoard([PANEL]);
    show(store.live, { changes: store.changes });

    await notOne('Panel interview').click();

    // The head is the empty state now.
    await expect.element(page.getByRole('heading', { name: 'Interviews', level: 1 })).toHaveFocus();
    await expect.element(page.getByText(EMPTY)).toBeVisible();
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect.element(notOne('Panel interview')).toHaveFocus();

    // Put back, then gone by a read while they're elsewhere: the empty state leaves them there.
    const elsewhere = document.createElement('button');
    elsewhere.textContent = 'Elsewhere';
    document.body.append(elsewhere);
    elsewhere.focus();
    store.cancel('panel');
    await expect.element(page.getByText(EMPTY)).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Elsewhere' })).toHaveFocus();
  });

  it('says so under the part where it can’t be dismissed, the card staying, and logs why', async () => {
    const store = offTheBoard([SCREEN, PANEL], { fail: { dismiss: 1 } });
    show(store.live, { changes: store.changes });

    await notOne('Phone screen').click();
    await expect
      .element(part('Not on your board').getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t dismiss it. Try again.');
    await expectReportIt('E174', 'interviews');
    await expect.element(notOne('Phone screen')).toBeVisible();
    expect(toasts().elements()).toHaveLength(0);
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: an event couldn’t be dismissed',
      cause: 'The database closed (dismiss).',
    });

    // Pressed again, it goes, and what was said goes with it.
    await notOne('Phone screen').click();
    await expect.element(toasts()).toHaveTextContent('Dismissed.Undo');
    expect(part('Not on your board').getByRole('alert').elements()).toHaveLength(0);
  });

  it('says so in a toast where “Undo” can’t put it back, and “Undo” tries again', async () => {
    const store = offTheBoard([SCREEN, PANEL], { fail: { undismiss: 1 } });
    show(store.live, { changes: store.changes });

    await notOne('Phone screen').click();
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect
      .element(toasts())
      .toHaveTextContent('fillfree couldn’t put that event back. Try again. Code E175.Undo');
    expect(store.done).toEqual(['dismiss screen']);
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: a dismissed event couldn’t be put back',
      cause: 'The database closed (undismiss).',
    });

    await toasts().getByRole('button', { name: 'Undo' }).click();
    expect(store.done).toEqual(['dismiss screen', 'undismiss screen']);
    await expect.element(notOne('Phone screen')).toHaveFocus();
  });

  it('says nothing where it was gone already, as a read took it off', async () => {
    const found = changing({
      listed: [],
      unplaced: [SCREEN, PANEL],
      applications: [],
      calendars: 1,
    });
    const dismiss = vi.fn<InterviewChanges['dismiss']>(() => {
      found.set({ listed: [], unplaced: [PANEL], applications: [], calendars: 1 });
      return Promise.resolve(false);
    });
    show(found.live, { changes: { ...UNUSED, dismiss } });

    await notOne('Phone screen').click();

    await expect.element(notOne('Panel interview')).toHaveFocus();
    expect(dismiss).toHaveBeenCalledWith('screen');
    expect(toasts().elements()).toHaveLength(0);
  });
});

const FLEET: Named = PLANNER;
const HARBOUR: Named = PILOT;
/** A card off the board, by its event's title. */
const offCard = (title: string) =>
  part('Not on your board').getByRole('listitem').filter({ hasText: title });
const which = () => page.getByRole('button', { name: /Which application\?/ });
const chooseFor = (title: string) =>
  page.getByRole('button', { name: `Choose an application: ${title}`, exact: true });
const addFor = (title: string) =>
  page.getByRole('button', { name: `Add it to your applications: ${title}`, exact: true });

describe('“Add it to your applications”', () => {
  const PORTS = off('ports', {
    title: 'Deck Officer interview, Brightwater Ports',
    start: at(15, 11),
    end: at(15, 11, 30),
  });
  const dialog = () => page.getByRole('dialog', { name: 'Add an application' });
  const field = (name: string) => dialog().getByRole('textbox', { name });
  const addIt = () => dialog().getByRole('button', { name: 'Add application' }).click();

  it('opens “Add an application” for the interview at Interviewing, with what its title names, on an empty board too', async () => {
    const store = offTheBoard([PORTS, SCREEN]);
    show(store.live, { changes: store.changes, adding: store.adding });

    await addFor('Deck Officer interview, Brightwater Ports').click();
    await expect.element(field('Job title')).toHaveFocus();
    await expect.element(field('Job title')).toHaveValue('Deck Officer');
    await expect.element(field('Company (optional)')).toHaveValue('Brightwater Ports');
    await expect
      .element(dialog().getByRole('button', { name: /Stage/ }))
      .toMatchTextContent(/Interviewing/u);
    await expect
      .element(
        dialog().getByText(`For the interview on ${timeWords(PORTS.start, PORTS.end, NOW)}.`),
      )
      .toBeVisible();
    await expect.element(dialog().getByLabelText('Applied on (optional)')).toHaveValue('');

    // Closed, nothing's added, focus back on what opened it; and the next starts from its own.
    await userEvent.keyboard('{Escape}');
    await expect.element(dialog()).not.toBeInTheDocument();
    await expect.element(addFor('Deck Officer interview, Brightwater Ports')).toHaveFocus();
    expect(store.done).toEqual([]);
    await addFor('Phone screen').click();
    await expect.element(field('Job title')).toHaveValue('');
    await expect.element(field('Company (optional)')).toHaveValue('');
  });

  it('adds it and puts the interview on it, focus on its link, and “Undo” takes both back', async () => {
    const store = offTheBoard([PORTS, SCREEN]);
    show(store.live, { changes: store.changes, adding: store.adding });

    await addFor('Deck Officer interview, Brightwater Ports').click();
    await userEvent.fill(field('Job title'), 'Second Officer');
    await addIt();
    await expect
      .element(toasts())
      .toHaveTextContent('Added Second Officer · Brightwater Ports to your applications.Undo');
    // With no day given, none's said: they applied some day before it.
    expect(store.given).toEqual([
      { title: 'Second Officer', company: 'Brightwater Ports', stage: 'interviewing' },
    ]);
    expect(store.done).toEqual(['add Second Officer', 'choose ports']);
    await expect.element(dialog()).not.toBeInTheDocument();
    await expect
      .element(part('Coming up').getByRole('link', { name: 'Second Officer · Brightwater Ports' }))
      .toHaveFocus();
    await expect
      .element(offCard('Deck Officer interview, Brightwater Ports'))
      .not.toBeInTheDocument();

    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect.element(addFor('Deck Officer interview, Brightwater Ports')).toHaveFocus();
    // Off it before it goes, so it's never on an application that isn't there.
    expect(store.done.slice(2)).toEqual(['unchoose ports', 'undo added']);
    expect(part('Coming up').elements()).toHaveLength(0);
  });

  it('says so in the dialog where it can’t be added, what’s given staying', async () => {
    const store = offTheBoard([PORTS], { fail: { add: 1 } });
    show(store.live, { changes: store.changes, adding: store.adding });

    await addFor('Deck Officer interview, Brightwater Ports').click();
    await addIt();
    await expect
      .element(dialog().getByRole('alert'))
      .toMatchTextContent(/fillfree couldn’t add it/u);
    await expect.element(field('Job title')).toHaveValue('Deck Officer');
    expect(store.done).toEqual([]);
    await addIt();
    await expect.element(dialog()).not.toBeInTheDocument();
    expect(store.done).toEqual(['add Deck Officer', 'choose ports']);
  });

  it('added, and not put on it, says so under the part, where it can be chosen now', async () => {
    const store = offTheBoard([PORTS], { fail: { choose: 1 } });
    show(store.live, { changes: store.changes, adding: store.adding });

    await addFor('Deck Officer interview, Brightwater Ports').click();
    await addIt();
    await expect
      .element(part('Not on your board').getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t add it to that application. Try again.');
    await expect
      .element(toasts())
      .toHaveTextContent('Added Deck Officer · Brightwater Ports to your applications.Undo');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: an event couldn’t be put on the application added for it',
      cause: 'The database closed (choose).',
    });
    await expect.element(dialog()).not.toBeInTheDocument();
    await chooseFor('Deck Officer interview, Brightwater Ports').click();
    await page.getByRole('option', { name: 'Deck Officer · Brightwater Ports' }).click();
    await expect
      .element(part('Coming up').getByRole('link', { name: 'Deck Officer · Brightwater Ports' }))
      .toHaveFocus();
    expect(part('Not on your board').elements()).toHaveLength(0);
  });

  it('says so in a toast where “Undo” can’t take it off, and “Undo” tries again', async () => {
    const store = offTheBoard([PORTS], { fail: { undo: 1 } });
    show(store.live, { changes: store.changes, adding: store.adding });

    await addFor('Deck Officer interview, Brightwater Ports').click();
    await addIt();
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect
      .element(toasts())
      .toHaveTextContent('fillfree couldn’t undo adding it. Try again. Code E168.Undo');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: an application added for an event couldn’t be taken off',
      cause: 'The database closed (undo).',
    });
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => store.done.at(-1)).toBe('undo added');
    await expect
      .element(chooseFor('Deck Officer interview, Brightwater Ports'))
      .not.toBeInTheDocument();
    await expect.element(addFor('Deck Officer interview, Brightwater Ports')).toHaveFocus();
  });
});

describe('“Choose an application”', () => {
  it('opens “Which application?” on its card, its list open with the applications past Saved in the order read, and isn’t there with none to offer', async () => {
    const found = changing({
      listed: [],
      unplaced: [SCREEN],
      applications: [HARBOUR, FLEET],
      calendars: 1,
    });
    show(found.live);

    await chooseFor('Phone screen').click();
    expect(
      page
        .getByRole('option')
        .elements()
        .map((each) => each.textContent),
    ).toEqual(['Harbour Pilot', 'Fleet Planner\u00a0· Northwind Freight']);
    // Closed without one chosen, the field goes, and focus is back on what opened it.
    await userEvent.keyboard('{Escape}');
    await expect.element(which()).not.toBeInTheDocument();
    await expect.element(chooseFor('Phone screen')).toHaveFocus();
    // With none left to offer while it's open, it goes with its link, and doesn't open by itself
    // where there's one again.
    await chooseFor('Phone screen').click();
    found.set({ listed: [], unplaced: [SCREEN], applications: [], calendars: 1 });
    await expect.element(chooseFor('Phone screen')).not.toBeInTheDocument();
    await expect.element(which()).not.toBeInTheDocument();
    await expect.element(notOne('Phone screen')).toBeVisible();
    found.set({ listed: [], unplaced: [SCREEN], applications: [FLEET], calendars: 1 });
    await expect.element(chooseFor('Phone screen')).toBeVisible();
    await expect.element(which()).not.toBeInTheDocument();
  });

  it('puts it on the one chosen, where it moves with focus on its application’s link, and “Undo” takes it off', async () => {
    const store = offTheBoard([SCREEN, PANEL], { applications: [HARBOUR, FLEET] });
    show(store.live, { changes: store.changes });

    await chooseFor('Phone screen').click();
    await page.getByRole('option', { name: 'Fleet Planner · Northwind Freight' }).click();
    expect(store.done).toEqual(['choose screen']);
    await expect
      .element(toasts())
      .toHaveTextContent('Added to Fleet Planner · Northwind Freight.Undo');
    await expect.element(offCard('Phone screen')).not.toBeInTheDocument();
    const moved = part('Coming up').getByRole('listitem').filter({ hasText: 'Phone screen' });
    await expect
      .element(moved.getByRole('link', { name: 'Fleet Planner · Northwind Freight' }))
      .toHaveFocus();

    await toasts().getByRole('button', { name: 'Undo' }).click();
    expect(store.done).toEqual(['choose screen', 'unchoose screen']);
    await expect.element(toasts()).toHaveTextContent('Undone.');
    await expect.element(chooseFor('Phone screen')).toHaveFocus();
    expect(part('Coming up').elements()).toHaveLength(0);
  });

  it('says so under the part where it can’t be put on one, the card staying, and logs why', async () => {
    const store = offTheBoard([SCREEN, PANEL], { applications: [FLEET], fail: { choose: 1 } });
    show(store.live, { changes: store.changes });

    await chooseFor('Phone screen').click();
    await page.getByRole('option', { name: 'Fleet Planner · Northwind Freight' }).click();
    await expect
      .element(part('Not on your board').getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t add it to that application. Try again.');
    await expectReportIt('E176', 'interviews');
    expect(store.done).toEqual([]);
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: an event couldn’t be put on an application',
      cause: 'The database closed (choose).',
    });

    await chooseFor('Phone screen').click();
    await page.getByRole('option', { name: 'Fleet Planner · Northwind Freight' }).click();
    await expect
      .element(toasts())
      .toHaveTextContent('Added to Fleet Planner · Northwind Freight.Undo');
    // Kept, and what was said goes with it.
    expect(part('Not on your board').getByRole('alert').elements()).toHaveLength(0);
  });

  it('says nothing where it was gone already, as a read took it off', async () => {
    const found = changing({
      listed: [],
      unplaced: [SCREEN, PANEL],
      applications: [FLEET],
      calendars: 1,
    });
    const choose = vi.fn<InterviewChanges['choose']>(() => {
      found.set({ listed: [], unplaced: [PANEL], applications: [FLEET], calendars: 1 });
      return Promise.resolve(false);
    });
    show(found.live, { changes: { ...UNUSED, choose } });

    await chooseFor('Phone screen').click();
    await page.getByRole('option', { name: 'Fleet Planner · Northwind Freight' }).click();

    await expect.element(chooseFor('Panel interview')).toHaveFocus();
    expect(choose).toHaveBeenCalledWith('screen', 'a1');
    expect(toasts().elements()).toHaveLength(0);
  });

  it('says so in a toast where “Undo” can’t take it off, and “Undo” tries again', async () => {
    const store = offTheBoard([SCREEN], { applications: [FLEET], fail: { unchoose: 1 } });
    show(store.live, { changes: store.changes });

    await chooseFor('Phone screen').click();
    await page.getByRole('option', { name: 'Fleet Planner · Northwind Freight' }).click();
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect
      .element(toasts())
      .toHaveTextContent(
        'fillfree couldn’t take it off that application. Try again. Code E177.Undo',
      );
    expect(store.done).toEqual(['choose screen']);
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: an event put on an application couldn’t be taken off',
      cause: 'The database closed (unchoose).',
    });

    await toasts().getByRole('button', { name: 'Undo' }).click();
    expect(store.done).toEqual(['choose screen', 'unchoose screen']);
    await expect.element(chooseFor('Phone screen')).toHaveFocus();
  });
});

/**
 * Interviews on the board as a store keeps them: another chosen in "Which application?" moves one
 * there, as the store's read would, and "Undo" puts it back where it was. Each change kept is
 * noted in `done` with the application it's on after; `fail` says how many of each fail first.
 */
function onTheBoard(
  listed: readonly Listed[],
  {
    applications = [],
    fail = {},
  }: {
    applications?: readonly Named[];
    fail?: Partial<Record<keyof InterviewChanges, number>>;
  } = {},
) {
  const failing = { ...fail };
  const known = [...applications, ...listed.map(({ application }) => application)];
  const on = new Map(listed.map(({ interview, application }) => [interview.uid, application]));
  const gone = new Set<string>();
  const read = (): InterviewsRead => ({
    listed: listed.flatMap((each) => {
      const application = on.get(each.interview.uid);
      return application === undefined || gone.has(each.interview.uid)
        ? []
        : [{ ...each, interview: { ...each.interview, recordId: application.id }, application }];
    }),
    unplaced: [],
    applications: [...applications],
    calendars: 1,
  });
  const found = changing(read());
  const done: string[] = [];
  const move = (name: keyof InterviewChanges, uid: string, recordId: string | undefined) => {
    const left = failing[name] ?? 0;
    if (left > 0) {
      failing[name] = left - 1;
      return Promise.reject(new Error(`The database closed (${name}).`));
    }
    const application = known.find(({ id }) => id === recordId);
    if (application !== undefined) on.set(uid, application);
    done.push(`${name} ${uid} ${String(recordId)}`);
    found.set(read());
    return Promise.resolve();
  };
  const changes: InterviewChanges = {
    ...UNUSED,
    choose: (uid, recordId) => move('choose', uid, recordId).then(() => true),
    unchoose: (uid, was) => move('unchoose', uid, was?.recordId),
  };
  /** A read that takes one off, as one cancelled in their calendar. */
  const cancel = (uid: string) => {
    gone.add(uid);
    found.set(read());
  };
  /** A read that has it again. */
  const restore = (uid: string) => {
    gone.delete(uid);
    found.set(read());
  };
  return { live: found.live, changes, done, cancel, restore };
}

const changeOf = (title: string) =>
  page.getByRole('button', { name: `Change application: ${title}`, exact: true });
const options = () =>
  page
    .getByRole('option')
    .elements()
    .map((each) => each.textContent);

describe('“Change application”', () => {
  it('opens “Which application?” on its card, its list open, set to the one it’s on, and isn’t there with nowhere else to go', async () => {
    const found = changing({
      listed: [TOMORROW, YESTERDAY],
      unplaced: [],
      applications: [HARBOUR, FLEET],
      calendars: 1,
    });
    show(found.live);

    expect(which().elements()).toHaveLength(0);
    await changeOf('Northwind Freight: Fleet Planner interview').click();
    expect(options()).toEqual(['Harbour Pilot', 'Fleet Planner\u00a0· Northwind Freight']);
    await expect
      .element(page.getByRole('option', { name: 'Fleet Planner · Northwind Freight' }))
      .toHaveAttribute('aria-selected', 'true');
    expect(
      part('Coming up')
        .getByRole('listitem')
        .getByRole('button', { name: /Which application\?/ })
        .elements(),
    ).toHaveLength(1);
    await userEvent.keyboard('{Escape}');

    // Only Fleet Planner offered: the card on it has nowhere to go, and the one on Harbour
    // Pilot, as one in Saved, is offered its own first.
    found.set({ listed: [TOMORROW, YESTERDAY], unplaced: [], applications: [FLEET], calendars: 1 });
    await expect
      .element(changeOf('Northwind Freight: Fleet Planner interview'))
      .not.toBeInTheDocument();
    await changeOf('Intro call').click();
    expect(options()).toEqual(['Harbour Pilot', 'Fleet Planner\u00a0· Northwind Freight']);
  });

  it('moves it to another chosen, the card naming it with focus on its link, and “Undo” puts it back with focus on “Change application”', async () => {
    const store = onTheBoard([TOMORROW, YESTERDAY], { applications: [HARBOUR, FLEET] });
    show(store.live, { changes: store.changes });

    await changeOf('Northwind Freight: Fleet Planner interview').click();
    await page.getByRole('option', { name: 'Harbour Pilot' }).click();
    expect(store.done).toEqual(['choose tomorrow a2']);
    await expect.element(toasts()).toHaveTextContent('Moved to Harbour Pilot.Undo');
    const card = part('Coming up').getByRole('listitem');
    await expect.element(card.getByRole('link', { name: 'Harbour Pilot' })).toHaveFocus();
    expect(which().elements()).toHaveLength(0);

    await toasts().getByRole('button', { name: 'Undo' }).click();
    expect(store.done).toEqual(['choose tomorrow a2', 'unchoose tomorrow a1']);
    await expect
      .element(card.getByRole('link', { name: 'Fleet Planner · Northwind Freight' }))
      .toBeVisible();
    await expect.element(changeOf('Northwind Freight: Fleet Planner interview')).toHaveFocus();
  });

  it('takes the field away where the list closes without another chosen, focus back on “Change application”', async () => {
    const store = onTheBoard([TOMORROW, YESTERDAY], { applications: [HARBOUR, FLEET] });
    show(store.live, { changes: store.changes });

    await changeOf('Northwind Freight: Fleet Planner interview').click();
    await userEvent.keyboard('{Escape}');
    await expect.element(which()).not.toBeInTheDocument();
    await expect.element(changeOf('Northwind Freight: Fleet Planner interview')).toHaveFocus();

    await changeOf('Intro call').click();
    await page.getByRole('option', { name: 'Harbour Pilot' }).click();
    await expect.element(which()).not.toBeInTheDocument();
    await expect.element(changeOf('Intro call')).toHaveFocus();
    expect(store.done).toEqual([]);
    expect(toasts().elements()).toHaveLength(0);
  });

  it('says so under its part where it can’t be moved, the card staying, and logs why', async () => {
    const store = onTheBoard([TOMORROW, YESTERDAY], {
      applications: [HARBOUR, FLEET],
      fail: { choose: 1 },
    });
    show(store.live, { changes: store.changes });

    await changeOf('Northwind Freight: Fleet Planner interview').click();
    await page.getByRole('option', { name: 'Harbour Pilot' }).click();
    await expect
      .element(part('Coming up').getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t move it to that application. Try again.');
    await expectReportIt('E178', 'interviews');
    expect(part('Past').getByRole('alert').elements()).toHaveLength(0);
    await expect.element(changeOf('Northwind Freight: Fleet Planner interview')).toHaveFocus();
    await expect
      .element(part('Coming up').getByRole('link', { name: 'Fleet Planner · Northwind Freight' }))
      .toBeVisible();
    expect(toasts().elements()).toHaveLength(0);
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: an interview couldn’t be moved to another application',
      cause: 'The database closed (choose).',
    });

    await changeOf('Northwind Freight: Fleet Planner interview').click();
    await page.getByRole('option', { name: 'Harbour Pilot' }).click();
    await expect.element(toasts()).toHaveTextContent('Moved to Harbour Pilot.Undo');
    // Kept, and what was said goes with it.
    expect(part('Coming up').getByRole('alert').elements()).toHaveLength(0);
  });

  it('says so in a toast where “Undo” can’t move it back, and “Undo” tries again', async () => {
    const store = onTheBoard([YESTERDAY], {
      applications: [HARBOUR, FLEET],
      fail: { unchoose: 1 },
    });
    show(store.live, { changes: store.changes });

    await changeOf('Intro call').click();
    await page.getByRole('option', { name: 'Fleet Planner · Northwind Freight' }).click();
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect
      .element(toasts())
      .toHaveTextContent('fillfree couldn’t move it back. Try again. Code E179.Undo');
    expect(store.done).toEqual(['choose yesterday a1']);
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: a moved interview couldn’t be moved back',
      cause: 'The database closed (unchoose).',
    });

    await toasts().getByRole('button', { name: 'Undo' }).click();
    expect(store.done).toEqual(['choose yesterday a1', 'unchoose yesterday a2']);
    await expect.element(changeOf('Intro call')).toHaveFocus();
  });

  it('says nothing where it was gone already, as a read took it off, focus on the page’s first heading', async () => {
    const found = changing({
      listed: [TOMORROW, YESTERDAY],
      unplaced: [],
      applications: [HARBOUR, FLEET],
      calendars: 1,
    });
    const choose = vi.fn<InterviewChanges['choose']>(() => {
      found.set({
        listed: [YESTERDAY],
        unplaced: [],
        applications: [HARBOUR, FLEET],
        calendars: 1,
      });
      return Promise.resolve(false);
    });
    show(found.live, { changes: { ...UNUSED, choose } });

    await changeOf('Northwind Freight: Fleet Planner interview').click();
    await page.getByRole('option', { name: 'Harbour Pilot' }).click();

    await expect.element(part('Past').getByRole('heading')).toHaveFocus();
    expect(choose).toHaveBeenCalledWith('tomorrow', 'a2');
    expect(toasts().elements()).toHaveLength(0);
  });

  it('closes where a read takes its card off while it’s open, and doesn’t open again by itself', async () => {
    const store = onTheBoard([TOMORROW, YESTERDAY], { applications: [HARBOUR, FLEET] });
    show(store.live, { changes: store.changes });

    await changeOf('Intro call').click();
    await expect.element(page.getByRole('listbox')).toBeVisible();
    store.cancel('yesterday');
    await expect.element(part('Past')).not.toBeInTheDocument();
    store.restore('yesterday');

    await expect.element(changeOf('Intro call')).toBeVisible();
    expect(which().elements()).toHaveLength(0);
    expect(page.getByRole('listbox').elements()).toHaveLength(0);
  });
});

/**
 * The page's interviews as a store keeps them, each tick and step of their own kept and shown
 * again as the store's read would. `fail` says how many ticks and adds fail first, `refuse` how
 * many adds after them keep nothing, and `breaks` how many edits, deletes and restores fail; an
 * add waits for `held` where it's given. Each change kept is noted in `done`.
 */
function readying(
  listed: readonly Listed[],
  {
    unplaced = [],
    fail = 0,
    refuse = 0,
    held,
    breaks = {},
    gone = [],
    full = false,
  }: {
    unplaced?: readonly KeptInterview[];
    fail?: number;
    refuse?: number;
    held?: Promise<unknown>;
    /** How many times each of an edit, a delete and a restore fails first. */
    breaks?: Partial<Record<'edit' | 'delete' | 'restore', number>>;
    /** Steps of their own taken off meanwhile, as in another tab, as they're deleted here. */
    gone?: readonly string[];
    /** It keeps as many steps as it can again by the time one is put back. */
    full?: boolean;
  } = {},
) {
  let failing = fail;
  let refusing = refuse;
  const ticked = new Map(listed.map(({ interview }) => [interview.uid, interview.ready ?? []]));
  const owned = new Map(listed.map(({ interview }) => [interview.uid, interview.own ?? []]));
  const read = (): InterviewsRead => ({
    listed: listed.map((each) => ({
      ...each,
      interview: {
        ...each.interview,
        ready: ticked.get(each.interview.uid) ?? [],
        own: owned.get(each.interview.uid) ?? [],
      },
    })),
    unplaced: [...unplaced],
    applications: [],
    calendars: 1,
  });
  const found = changing(read());
  const done: string[] = [];
  const tick: InterviewChanges['tick'] = (uid, step, on) => {
    if (failing > 0) {
      failing -= 1;
      return Promise.reject(new Error('The database closed (tick).'));
    }
    const others = (ticked.get(uid) ?? []).filter((each) => each !== step);
    ticked.set(uid, on ? [...others, step] : others);
    done.push(`${on ? 'tick' : 'untick'} ${uid} ${step}`);
    found.set(read());
    return Promise.resolve(true);
  };
  const addStep: InterviewChanges['addStep'] = async (uid, words) => {
    await held;
    if (failing > 0) {
      failing -= 1;
      throw new Error('The database closed (add).');
    }
    if (refusing > 0) {
      refusing -= 1;
      return undefined;
    }
    const own = owned.get(uid) ?? [];
    const id = `own-${String(own.length + 1)}`;
    owned.set(uid, [...own, { id, words }]);
    done.push(`add ${uid} ${words}`);
    found.set(read());
    return id;
  };
  const left = { ...breaks };
  const failNow = (name: 'edit' | 'delete' | 'restore') => {
    const times = left[name] ?? 0;
    if (times === 0) return;
    left[name] = times - 1;
    throw new Error(`The database closed (${name}).`);
  };
  const editStep: InterviewChanges['editStep'] = async (uid, step, words) => {
    await Promise.resolve();
    failNow('edit');
    const own = owned.get(uid) ?? [];
    if (!own.some(({ id }) => id === step)) return false;
    owned.set(
      uid,
      own.map((each) => (each.id === step ? { id: step, words } : each)),
    );
    done.push(`edit ${uid} ${step} ${words}`);
    found.set(read());
    return true;
  };
  const deleteStep: InterviewChanges['deleteStep'] = async (uid, step) => {
    await Promise.resolve();
    failNow('delete');
    const own = owned.get(uid) ?? [];
    const at = own.findIndex(({ id }) => id === step);
    const taken = own[at];
    if (gone.includes(step)) {
      owned.set(
        uid,
        own.filter(({ id }) => id !== step),
      );
      found.set(read());
      return undefined;
    }
    if (taken === undefined) return undefined;
    const wasTicked = (ticked.get(uid) ?? []).includes(step);
    owned.set(
      uid,
      own.filter(({ id }) => id !== step),
    );
    ticked.set(
      uid,
      (ticked.get(uid) ?? []).filter((each) => each !== step),
    );
    done.push(`delete ${uid} ${step}`);
    found.set(read());
    return { uid, step: taken, at, ticked: wasTicked };
  };
  const restoreStep: InterviewChanges['restoreStep'] = async (taken) => {
    await Promise.resolve();
    failNow('restore');
    if (full) return false;
    const own = owned.get(taken.uid) ?? [];
    owned.set(taken.uid, [...own.slice(0, taken.at), taken.step, ...own.slice(taken.at)]);
    if (taken.ticked) ticked.set(taken.uid, [...(ticked.get(taken.uid) ?? []), taken.step.id]);
    done.push(`restore ${taken.uid} ${taken.step.id}`);
    found.set(read());
    return true;
  };
  return {
    live: found.live,
    changes: { ...UNUSED, tick, addStep, editStep, deleteStep, restoreStep },
    done,
  };
}

/** A card on the board, by its event's title. */
const onCard = (name: string, title: string) =>
  part(name).getByRole('listitem').filter({ hasText: title });
const readyOf = (name: string, title: string) =>
  onCard(name, title).getByRole('button', { name: /^Get ready/ });

describe('“Get ready”', () => {
  it('is on a card coming up on an application, the next one’s steps open under it and a later one’s as it’s pressed, and not on one past or off the board', async () => {
    const store = readying([TOMORROW, LATER, YESTERDAY], { unplaced: [SCREEN] });
    show(store.live, { changes: store.changes });

    const tomorrow = onCard('Coming up', 'Fleet Planner');
    const toggle = readyOf('Coming up', 'Fleet Planner');
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
    // Open, but focus stays where it was: the page opened them, not the person.
    expect(document.activeElement).toBe(document.body);
    expect(
      tomorrow
        .getByRole('checkbox')
        .elements()
        .map((each) => each.closest('label')?.textContent),
    ).toEqual([
      'Read the posting again',
      'Reread what you sent them',
      'Look up who you’re meeting',
      'Pick two stories that fit',
      'Write two questions to ask them',
      'Test the call link',
    ]);
    const steps = document.getElementById(toggle.element().getAttribute('aria-controls') ?? '');
    expect(steps?.contains(tomorrow.getByRole('checkbox').first().element())).toBe(true);
    await expect
      .element(tomorrow.getByRole('link', { name: 'What you told them' }))
      .toHaveAttribute('href', '#/applications/a1?focus=told');
    await expect
      .element(tomorrow.getByRole('link', { name: 'Stories' }))
      .toHaveAttribute('href', '#/stories');
    // Each opens on its own; with no call, no "Test the call link".
    const later = readyOf('Coming up', 'Pilotage assessment');
    await expect.element(later).toHaveAttribute('aria-expanded', 'false');
    expect(
      onCard('Coming up', 'Pilotage assessment').getByRole('checkbox').elements(),
    ).toHaveLength(0);
    await later.click();
    expect(
      onCard('Coming up', 'Pilotage assessment').getByRole('checkbox').elements(),
    ).toHaveLength(5);
    await toggle.click();
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(tomorrow.getByRole('checkbox').elements()).toHaveLength(0);
    expect(
      part('Past')
        .getByRole('button', { name: /^Get ready/ })
        .elements(),
    ).toHaveLength(0);
    expect(
      part('Not on your board')
        .getByRole('button', { name: /^Get ready/ })
        .elements(),
    ).toHaveLength(0);
  });

  it('opens the next one’s once: closed, or with its last step ticked, it stays as it is while more is read', async () => {
    const store = readying([TOMORROW, LATER]);
    show(store.live, { changes: store.changes });
    const toggle = readyOf('Coming up', 'Fleet Planner');
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
    await toggle.click();
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
    // Read again, as a tick from another tab is.
    await store.changes.tick('tomorrow', 'posting', true);
    await expect.element(toggle).toHaveTextContent('Get ready, 1 of 6 done');
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');

    await toggle.click();
    for (const step of ['sent', 'people', 'stories', 'questions', 'call'])
      await store.changes.tick('tomorrow', step, true);
    await expect.element(toggle).toHaveTextContent('Get ready, 6 of 6 done');
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
  });

  it('opens nothing where the next one’s steps are all done, and opens the next one’s where a read finds one sooner', async () => {
    const all = ['posting', 'sent', 'people', 'stories', 'questions', 'call'];
    const ready = { ...TOMORROW, interview: { ...TOMORROW.interview, ready: all } };
    const read = (listed: readonly Listed[]): InterviewsRead => ({
      listed,
      unplaced: [],
      applications: [],
      calendars: 1,
    });
    const found = changing(read([ready, LATER]));
    show(found.live);
    await expect
      .element(readyOf('Coming up', 'Fleet Planner'))
      .toHaveAttribute('aria-expanded', 'false');
    expect(page.getByRole('checkbox').elements()).toHaveLength(0);

    const tonight: Listed = {
      ...LATER,
      interview: interview('tonight', {
        recordId: 'a2',
        title: 'Harbour tour',
        start: at(12, 19),
        end: at(12, 20),
      }),
    };
    found.set(read([ready, LATER, tonight]));
    await expect
      .element(readyOf('Coming up', 'Harbour tour'))
      .toHaveAttribute('aria-expanded', 'true');
    await expect
      .element(readyOf('Coming up', 'Pilotage assessment'))
      .toHaveAttribute('aria-expanded', 'false');
  });

  it('folds the one it opened by itself as a sooner one is found, but not one they’ve started on, opened or put away', async () => {
    const tonight: Listed = {
      ...LATER,
      interview: interview('tonight', {
        recordId: 'a2',
        title: 'Harbour tour',
        start: at(12, 19),
        end: at(12, 20),
      }),
    };
    const read = (listed: readonly Listed[]): InterviewsRead => ({
      listed,
      unplaced: [],
      applications: [],
      calendars: 1,
    });
    const tomorrow = () => readyOf('Coming up', 'Fleet Planner');
    const later = () => readyOf('Coming up', 'Pilotage assessment');
    const sooner = () => readyOf('Coming up', 'Harbour tour');
    const start = async () => {
      root?.unmount();
      document.body.replaceChildren();
      const found = changing(read([TOMORROW, LATER]));
      show(found.live);
      await expect.element(tomorrow()).toHaveAttribute('aria-expanded', 'true');
      return (also = [tonight]) => {
        found.set(read([TOMORROW, LATER, ...also]));
      };
    };

    // Nothing done with it: only the next one's steps show, its own again once it's next again.
    let find = await start();
    find();
    await expect.element(sooner()).toHaveAttribute('aria-expanded', 'true');
    await expect.element(tomorrow()).toHaveAttribute('aria-expanded', 'false');
    find([]);
    await expect.element(tomorrow()).toHaveAttribute('aria-expanded', 'true');
    find();
    await expect.element(sooner()).toHaveAttribute('aria-expanded', 'true');
    await expect.element(tomorrow()).toHaveAttribute('aria-expanded', 'false');

    // A step being written on it stays, with what's written.
    find = await start();
    const own = onCard('Coming up', 'Fleet Planner').getByRole('textbox', { name: 'Add a step' });
    await own.fill('Iron a shirt');
    find();
    await expect.element(sooner()).toHaveAttribute('aria-expanded', 'true');
    await expect.element(tomorrow()).toHaveAttribute('aria-expanded', 'true');
    await expect.element(own).toHaveValue('Iron a shirt');
    await expect.element(own).toHaveFocus();

    // One they opened stays too, though the one that opened by itself still makes way.
    find = await start();
    await later().click();
    find();
    await expect.element(sooner()).toHaveAttribute('aria-expanded', 'true');
    await expect.element(tomorrow()).toHaveAttribute('aria-expanded', 'false');
    await expect.element(later()).toHaveAttribute('aria-expanded', 'true');

    // One they put away stays away, next again or not.
    find = await start();
    await tomorrow().click();
    find();
    await expect.element(sooner()).toHaveAttribute('aria-expanded', 'true');
    find([]);
    await expect.element(sooner()).not.toBeInTheDocument();
    await expect.element(tomorrow()).toHaveAttribute('aria-expanded', 'false');

    // Put away and opened again, it's theirs.
    find = await start();
    await tomorrow().click();
    await tomorrow().click();
    find();
    await expect.element(sooner()).toHaveAttribute('aria-expanded', 'true');
    await expect.element(tomorrow()).toHaveAttribute('aria-expanded', 'true');
  });

  it('ticks a step as it’s kept, the toggle counting it, and unticks it', async () => {
    const store = readying([TOMORROW]);
    show(store.live, { changes: store.changes });
    const posting = page.getByRole('checkbox', { name: 'Read the posting again' });

    await page.getByText('Read the posting again').click();
    expect(store.done).toEqual(['tick tomorrow posting']);
    await expect.element(posting).toBeChecked();
    await expect
      .element(readyOf('Coming up', 'Fleet Planner'))
      .toHaveTextContent('Get ready, 1 of 6 done');
    await page.getByText('Pick two stories that fit').click();
    await expect
      .element(readyOf('Coming up', 'Fleet Planner'))
      .toHaveTextContent('Get ready, 2 of 6 done');

    await page.getByText('Read the posting again').click();
    expect(store.done).toEqual([
      'tick tomorrow posting',
      'tick tomorrow stories',
      'untick tomorrow posting',
    ]);
    await expect.element(posting).not.toBeChecked();
    await expect.element(posting).toHaveFocus();
    await expect
      .element(readyOf('Coming up', 'Fleet Planner'))
      .toHaveTextContent('Get ready, 1 of 6 done');
  });

  it('says so under the steps where a tick isn’t kept, the box as it was, and logs why', async () => {
    const store = readying([TOMORROW], { fail: 1 });
    show(store.live, { changes: store.changes });
    const posting = page.getByRole('checkbox', { name: 'Read the posting again' });

    await page.getByText('Read the posting again').click();
    const tomorrow = onCard('Coming up', 'Fleet Planner');
    await expect
      .element(tomorrow.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save your checklist. Try again.');
    await expectReportIt('E180', 'interviews');
    await expect.element(posting).not.toBeChecked();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: a step of “Get ready” couldn’t be saved',
      cause: 'The database closed (tick).',
    });

    await page.getByText('Read the posting again').click();
    await expect.element(posting).toBeChecked();
    expect(tomorrow.getByRole('alert').elements()).toHaveLength(0);
  });

  it('adds a step of their own after the steps it gives, Enter keeping focus in the field, counted and ticked as the others', async () => {
    const store = readying([TOMORROW]);
    show(store.live, { changes: store.changes });
    const tomorrow = onCard('Coming up', 'Fleet Planner');
    const field = tomorrow.getByRole('textbox', { name: 'Add a step' });

    // Nothing written, nothing added.
    await userEvent.fill(field, '   ');
    await tomorrow.getByRole('button', { name: 'Add' }).click();
    expect(store.done).toEqual([]);

    await userEvent.fill(field, '  Print the portfolio ');
    await userEvent.keyboard('{Enter}');
    expect(store.done).toEqual(['add tomorrow Print the portfolio']);
    await expect.element(field).toHaveValue('');
    await expect.element(field).toHaveFocus();
    await userEvent.fill(field, 'Iron a shirt');
    await tomorrow.getByRole('button', { name: 'Add' }).click();

    await expect
      .poll(() =>
        tomorrow
          .getByRole('checkbox')
          .elements()
          .map((each) => each.closest('label')?.textContent),
      )
      .toEqual([
        'Read the posting again',
        'Reread what you sent them',
        'Look up who you’re meeting',
        'Pick two stories that fit',
        'Write two questions to ask them',
        'Test the call link',
        'Print the portfolio',
        'Iron a shirt',
      ]);
    await expect
      .element(readyOf('Coming up', 'Fleet Planner'))
      .toHaveTextContent('Get ready, 0 of 8 done');
    await tomorrow.getByText('Iron a shirt').click();
    expect(store.done).toContain('tick tomorrow own-2');
    await expect
      .element(readyOf('Coming up', 'Fleet Planner'))
      .toHaveTextContent('Get ready, 1 of 8 done');
  });

  it('keeps 20 of their own, saying so in the field’s place, focus going to the step that filled it', async () => {
    const own = Array.from({ length: 19 }, (_, at) => ({
      id: `own-${String(at + 1)}`,
      words: `Step ${String(at + 1)}`,
    }));
    const store = readying([{ ...TOMORROW, interview: { ...TOMORROW.interview, own } }]);
    show(store.live, { changes: store.changes });
    const tomorrow = onCard('Coming up', 'Fleet Planner');

    await userEvent.fill(tomorrow.getByRole('textbox', { name: 'Add a step' }), 'Step 20');
    await userEvent.keyboard('{Enter}');

    await expect
      .element(tomorrow.getByText('An interview keeps up to 20 steps of your own.'))
      .toBeVisible();
    expect(tomorrow.getByRole('textbox').elements()).toHaveLength(0);
    await expect.element(tomorrow.getByRole('checkbox', { name: 'Step 20' })).toHaveFocus();
  });

  it('says so under the steps where an add isn’t kept, its words put back but for what’s been typed since, and logs why', async () => {
    const held = Promise.withResolvers<undefined>();
    const store = readying([TOMORROW], { fail: 1, refuse: 1, held: held.promise });
    show(store.live, { changes: store.changes });
    const tomorrow = onCard('Coming up', 'Fleet Planner');
    const field = tomorrow.getByRole('textbox', { name: 'Add a step' });

    await userEvent.fill(field, 'Print the portfolio');
    await userEvent.keyboard('{Enter}');
    // Typed while it's added, what's typed stays.
    await expect.element(field).toHaveValue('');
    await userEvent.fill(field, 'Iron a shirt');
    held.resolve(undefined);
    await expect
      .element(tomorrow.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t add your step. Try again.');
    await expectReportIt('E181', 'interviews');
    await expect.element(field).toHaveValue('Iron a shirt');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: a step of their own couldn’t be added to “Get ready”',
      cause: 'The database closed (add).',
    });

    // Kept nothing, as where it's gone: its words come back, and it's logged.
    await userEvent.keyboard('{Enter}');
    await expect.element(field).toHaveValue('Iron a shirt');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: a step of their own couldn’t be added to “Get ready”',
      cause: 'The interview is gone, or keeps as many steps of its own as it can.',
    });

    await userEvent.keyboard('{Enter}');
    await expect.element(tomorrow.getByRole('checkbox', { name: 'Iron a shirt' })).toBeVisible();
    expect(tomorrow.getByRole('alert').elements()).toHaveLength(0);
    expect(store.done).toEqual(['add tomorrow Iron a shirt']);
  });

  describe('their own, edited and deleted', () => {
    const OWN: Listed = {
      ...TOMORROW,
      interview: {
        ...TOMORROW.interview,
        own: [
          { id: 'own-1', words: 'Print the portfolio' },
          { id: 'own-2', words: 'Iron a shirt' },
          { id: 'own-3', words: 'Book a taxi' },
        ],
        ready: ['own-2'],
      },
    };
    const card = () => onCard('Coming up', 'Fleet Planner');
    const box = (name: string) => card().getByRole('checkbox', { name });
    const menu = async (words: string, item: 'Edit' | 'Delete') => {
      await card()
        .getByRole('button', { name: `More: ${words}` })
        .click();
      await page.getByRole('menuitem', { name: item }).click();
    };
    const theirs = () =>
      card()
        .getByRole('checkbox')
        .elements()
        .slice(6)
        .map((each) => each.closest('label')?.textContent);
    const open = (store: ReturnType<typeof readying>) => {
      show(store.live, { changes: store.changes });
    };

    it('has a menu on each of theirs and none on the steps it gives', () => {
      open(readying([OWN]));

      expect(
        card()
          .getByRole('button', { name: /^More: / })
          .elements()
          .map((each) => each.getAttribute('aria-label')),
      ).toEqual(['More: Print the portfolio', 'More: Iron a shirt', 'More: Book a taxi']);
    });

    it('edits one in its place, Enter saving it as it’s kept with focus back on its box', async () => {
      const store = readying([OWN]);
      open(store);

      await menu('Print the portfolio', 'Edit');
      const field = card().getByRole('textbox', { name: 'Step' });
      await expect.element(field).toHaveFocus();
      await expect.element(field).toHaveValue('Print the portfolio');
      await userEvent.fill(field, '  Print two portfolios ');
      await userEvent.keyboard('{Enter}');

      expect(store.done).toEqual(['edit tomorrow own-1 Print two portfolios']);
      await expect.element(box('Print two portfolios')).toHaveFocus();
      expect(theirs()).toEqual(['Print two portfolios', 'Iron a shirt', 'Book a taxi']);
    });

    it('leaves one as it was with Escape, Cancel, or Save with nothing changed, focus back on its box, and asks for words where there are none', async () => {
      const store = readying([OWN]);
      open(store);
      const field = card().getByRole('textbox', { name: 'Step' });

      await menu('Iron a shirt', 'Edit');
      await userEvent.fill(field, 'Iron two shirts');
      await userEvent.keyboard('{Escape}');
      await expect.element(box('Iron a shirt')).toHaveFocus();

      await menu('Iron a shirt', 'Edit');
      await userEvent.fill(field, 'Iron two shirts');
      await card().getByRole('button', { name: 'Cancel' }).click();
      await expect.element(box('Iron a shirt')).toHaveFocus();

      await menu('Iron a shirt', 'Edit');
      await card().getByRole('button', { name: 'Save' }).click();
      await expect.element(box('Iron a shirt')).toHaveFocus();

      await menu('Iron a shirt', 'Edit');
      await userEvent.fill(field, '   ');
      await userEvent.keyboard('{Enter}');
      await expect.element(card().getByText('Write the step.')).toBeVisible();
      await expect.element(field).toHaveAttribute('aria-invalid', 'true');
      expect(store.done).toEqual([]);
    });

    it('says what goes in the field where “Add” is pressed with nothing in it, and puts them there', async () => {
      const store = readying([OWN]);
      open(store);
      const adding = card().getByRole('textbox', { name: 'Add a step' });

      await card().getByRole('button', { name: 'Add', exact: true }).click();
      await expect.element(adding).toHaveFocus();
      await expect.element(adding).toHaveAccessibleDescription('Write the step.');
      expect(store.done).toEqual([]);

      await userEvent.type(adding, 'Iron');
      await expect.element(card().getByText('Write the step.').first()).not.toBeInTheDocument();
    });

    it('deletes one, focus going to the one after it, “Undo” putting it back where it stood, ticked as it was, with focus on it', async () => {
      const store = readying([OWN]);
      open(store);

      await menu('Iron a shirt', 'Delete');
      await expect.element(toasts()).toHaveTextContent('Step deleted.Undo');
      expect(store.done).toEqual(['delete tomorrow own-2']);
      await expect.element(box('Book a taxi')).toHaveFocus();
      expect(theirs()).toEqual(['Print the portfolio', 'Book a taxi']);
      await expect
        .element(readyOf('Coming up', 'Fleet Planner'))
        .toHaveTextContent('Get ready, 0 of 8 done');

      await toasts().getByRole('button', { name: 'Undo' }).click();
      expect(store.done).toEqual(['delete tomorrow own-2', 'restore tomorrow own-2']);
      await expect.element(box('Iron a shirt')).toHaveFocus();
      await expect.element(box('Iron a shirt')).toBeChecked();
      expect(theirs()).toEqual(['Print the portfolio', 'Iron a shirt', 'Book a taxi']);
      await expect
        .element(readyOf('Coming up', 'Fleet Planner'))
        .toHaveTextContent('Get ready, 1 of 9 done');
    });

    it('says nothing is back where there’s no room for it any more', async () => {
      open(readying([OWN], { full: true }));

      await menu('Iron a shirt', 'Delete');
      await expect.element(toasts()).toHaveTextContent('Step deleted.Undo');
      expect(await saidOnceUndone()).toBe('');
      expect(theirs()).toEqual(['Print the portfolio', 'Book a taxi']);
    });

    it('sends focus to the one before where the last is deleted, then to “Add a step”', async () => {
      open(readying([OWN]));

      await menu('Book a taxi', 'Delete');
      await expect.element(box('Iron a shirt')).toHaveFocus();
      await menu('Iron a shirt', 'Delete');
      await expect.element(box('Print the portfolio')).toHaveFocus();
      await menu('Print the portfolio', 'Delete');
      await expect.element(card().getByRole('textbox', { name: 'Add a step' })).toHaveFocus();
    });

    it('says nothing and offers no “Undo” where one is gone already as it’s deleted', async () => {
      const store = readying([OWN], { gone: ['own-2'] });
      open(store);

      await menu('Iron a shirt', 'Delete');
      await expect.element(box('Book a taxi')).toHaveFocus();
      expect(theirs()).toEqual(['Print the portfolio', 'Book a taxi']);
      expect(toasts().elements()).toHaveLength(0);
      expect(card().getByRole('alert').elements()).toHaveLength(0);
    });

    it('says so where an edit isn’t kept, opening it again with what was written, and logs why', async () => {
      const store = readying([OWN], { breaks: { edit: 1 } });
      open(store);

      await menu('Print the portfolio', 'Edit');
      const field = card().getByRole('textbox', { name: 'Step' });
      await userEvent.fill(field, 'Print two portfolios');
      await userEvent.keyboard('{Enter}');

      await expect
        .element(card().getByRole('alert'))
        .toHaveTextContent('fillfree couldn’t change your step. Try again.');
      await expectReportIt('E182', 'interviews');
      await expect.element(field).toHaveValue('Print two portfolios');
      expect(logged).toContainEqual({
        level: 'error',
        message: 'Interviews: a step of their own in “Get ready” couldn’t be changed',
        cause: 'The database closed (edit).',
      });

      await userEvent.keyboard('{Enter}');
      await expect.element(box('Print two portfolios')).toHaveFocus();
      expect(card().getByRole('alert').elements()).toHaveLength(0);
    });

    it('says so where a delete isn’t kept, the step staying, and logs why', async () => {
      const store = readying([OWN], { breaks: { delete: 1 } });
      open(store);

      await menu('Iron a shirt', 'Delete');
      await expect
        .element(card().getByRole('alert'))
        .toHaveTextContent('fillfree couldn’t delete your step. Try again.');
      await expectReportIt('E183', 'interviews');
      expect(theirs()).toEqual(['Print the portfolio', 'Iron a shirt', 'Book a taxi']);
      expect(toasts().elements()).toHaveLength(0);
      expect(logged).toContainEqual({
        level: 'error',
        message: 'Interviews: a step of their own in “Get ready” couldn’t be deleted',
        cause: 'The database closed (delete).',
      });
    });

    it('says so in a toast where “Undo” can’t put one back, and “Undo” tries again', async () => {
      const store = readying([OWN], { breaks: { restore: 1 } });
      open(store);

      await menu('Iron a shirt', 'Delete');
      await toasts().getByRole('button', { name: 'Undo' }).click();
      await expect
        .element(toasts())
        .toHaveTextContent('fillfree couldn’t put your step back. Try again. Code E184.Undo');
      expect(logged).toContainEqual({
        level: 'error',
        message: 'Interviews: a deleted step of their own in “Get ready” couldn’t be put back',
        cause: 'The database closed (restore).',
      });

      await toasts().getByRole('button', { name: 'Undo' }).click();
      await expect.element(box('Iron a shirt')).toHaveFocus();
      expect(theirs()).toEqual(['Print the portfolio', 'Iron a shirt', 'Book a taxi']);
    });
  });
});

/**
 * Interviews as a store keeps them, "How did it go?" keeping how each went and "What to remember"
 * what they wrote, as the store's read then shows it. Each kept is noted in `done`; `fail` and
 * `failRemember` say how many of each fail first, and `gone` which were taken off meanwhile, as a
 * read would.
 */
function rating(
  listed: readonly Listed[],
  {
    unplaced = [],
    fail = 0,
    failRemember = 0,
    gone = [],
  }: {
    unplaced?: readonly KeptInterview[];
    fail?: number;
    failRemember?: number;
    gone?: readonly string[];
  } = {},
) {
  let failing = fail;
  let failingRemember = failRemember;
  const said = new Map(listed.map(({ interview }) => [interview.uid, interview.went]));
  const remembered = new Map(listed.map(({ interview }) => [interview.uid, interview.remember]));
  const read = (): InterviewsRead => ({
    listed: listed.map((each) => {
      const went = said.get(each.interview.uid);
      const remember = remembered.get(each.interview.uid);
      return {
        ...each,
        interview: {
          ...each.interview,
          ...(went !== undefined && { went }),
          ...(remember !== undefined && { remember }),
        },
      };
    }),
    unplaced: [...unplaced],
    applications: [],
    calendars: 1,
  });
  const found = changing(read());
  const asked: string[] = [];
  const done: string[] = [];
  const rate: InterviewChanges['rate'] = async (uid, went) => {
    asked.push(uid);
    await Promise.resolve();
    if (failing > 0) {
      failing -= 1;
      throw new Error('The database closed (rate).');
    }
    if (gone.includes(uid)) return false;
    said.set(uid, went);
    done.push(`rate ${uid} ${went}`);
    found.set(read());
    return true;
  };
  const remember: InterviewChanges['remember'] = async (uid, words) => {
    asked.push(uid);
    await Promise.resolve();
    if (failingRemember > 0) {
      failingRemember -= 1;
      throw new Error('The database closed (remember).');
    }
    if (gone.includes(uid)) return false;
    remembered.set(uid, words);
    done.push(`remember ${uid} ${words}`);
    found.set(read());
    return true;
  };
  return { live: found.live, changes: { ...UNUSED, rate, remember }, asked, done };
}

const pastCard = (title: string) => onCard('Past', title);
const pill = (title: string, words: string) =>
  pastCard(title).getByRole('radio', { name: words, exact: true });

describe('“How did it go?”', () => {
  it('is on a card past on an application, none lit, and not on one coming up or off the board', async () => {
    const store = rating([TOMORROW, LAST_WEEK, YESTERDAY], { unplaced: [ONSITE] });
    show(store.live, { changes: store.changes });

    const choice = pastCard('Intro call').getByRole('radiogroup', { name: 'How did it go?' });
    await expect.element(choice).toBeVisible();
    for (const words of ['Went well', 'Not sure', 'Went badly'])
      await expect.element(pill('Intro call', words)).not.toBeChecked();
    // Told from another card's by when it was.
    await expect
      .element(choice)
      .toHaveAccessibleDescription(
        timeWords(YESTERDAY.interview.start, YESTERDAY.interview.end, NOW),
      );
    await expect
      .element(pastCard('Fleet Planner').getByRole('radiogroup', { name: 'How did it go?' }))
      .toBeVisible();
    expect(part('Coming up').getByRole('radiogroup').elements()).toHaveLength(0);
    expect(part('Not on your board').getByRole('radiogroup').elements()).toHaveLength(0);
  });

  it('keeps a choice as it’s made, lit once it’s kept, staying with focus on its pill as arrow keys choose', async () => {
    const store = rating([YESTERDAY]);
    show(store.live, { changes: store.changes });

    await pastCard('Intro call').getByText('Went well').click();
    await expect.element(pill('Intro call', 'Went well')).toBeChecked();
    expect(store.done).toEqual(['rate yesterday well']);
    await expect.element(pill('Intro call', 'Went well')).toHaveFocus();

    await userEvent.keyboard('{ArrowRight}');
    await expect.element(pill('Intro call', 'Not sure')).toBeChecked();
    await expect.element(pill('Intro call', 'Not sure')).toHaveFocus();
    expect(store.done).toEqual(['rate yesterday well', 'rate yesterday unsure']);
    expect(
      pastCard('Intro call').getByRole('button', { name: 'Change how it went' }).elements(),
    ).toHaveLength(0);
  });

  it('says on a later visit what they chose, “Change” bringing the choice back with focus on the lit pill', async () => {
    const said: Listed = { ...YESTERDAY, interview: { ...YESTERDAY.interview, went: 'badly' } };
    const store = rating([said]);
    show(store.live, { changes: store.changes });

    const card = pastCard('Intro call');
    const change = card.getByRole('button', { name: 'Change how it went' });
    await expect.element(change).toBeVisible();
    expect(card.element().textContent).toContain('Went badlyChange');
    expect(card.getByRole('radiogroup').elements()).toHaveLength(0);
    await expect
      .element(change)
      .toHaveAccessibleDescription(timeWords(said.interview.start, said.interview.end, NOW));

    await change.click();
    await expect.element(pill('Intro call', 'Went badly')).toBeChecked();
    await expect.element(pill('Intro call', 'Went badly')).toHaveFocus();
    // Chosen again, it stays for the visit.
    await card.getByText('Went well').click();
    await expect.element(pill('Intro call', 'Went well')).toBeChecked();
    expect(store.done).toEqual(['rate yesterday well']);
    expect(card.getByRole('button', { name: 'Change how it went' }).elements()).toHaveLength(0);
  });

  it('says so under the choice where it isn’t kept, the pills as they were, and logs why', async () => {
    const store = rating([YESTERDAY], { fail: 1 });
    show(store.live, { changes: store.changes });

    const card = pastCard('Intro call');
    await card.getByText('Not sure').click();
    await expect
      .element(card.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save how it went. Try again.');
    await expectReportIt('E185', 'interviews');
    await expect.element(pill('Intro call', 'Not sure')).not.toBeChecked();
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: how an interview went couldn’t be saved',
      cause: 'The database closed (rate).',
    });

    await card.getByText('Not sure').click();
    await expect.element(pill('Intro call', 'Not sure')).toBeChecked();
    expect(card.getByRole('alert').elements()).toHaveLength(0);
  });

  it('says nothing where it was gone already, as a read took it off', async () => {
    const store = rating([YESTERDAY], { gone: ['yesterday'] });
    show(store.live, { changes: store.changes });

    await pastCard('Intro call').getByText('Went badly').click();
    await expect.poll(() => store.asked).toEqual(['yesterday']);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    expect(pastCard('Intro call').getByRole('alert').elements()).toHaveLength(0);
  });
});

const rememberIn = (title: string) =>
  pastCard(title).getByRole('textbox', { name: 'What to remember (optional)' });

describe('“What to remember”', () => {
  it('is under the choice on a card past on an application, kept a second after they stop typing and at once as they leave it', async () => {
    const said: Listed = {
      ...LAST_WEEK,
      interview: { ...LAST_WEEK.interview, went: 'well', remember: 'Bring the fleet plan.' },
    };
    const store = rating([TOMORROW, said, YESTERDAY]);
    show(store.live, { changes: store.changes });

    const box = rememberIn('Intro call');
    await expect.element(box).toHaveValue('');
    await expect.element(box).toHaveAccessibleDescription('Saved as you type.');
    await expect.element(box).toHaveAttribute('maxlength', '5000');
    // Under what they chose, on a later visit.
    await expect.element(rememberIn('Phone screen')).toHaveValue('Bring the fleet plan.');
    expect(pastCard('Phone screen').element().textContent).toMatch(/Went wellChange.*What to/u);
    // Not on one coming up, whose one box adds a step to get ready.
    await expect.element(part('Coming up').getByRole('textbox')).toHaveAccessibleName('Add a step');

    await userEvent.type(box, 'Ask about the rota');
    await expect
      .poll(() => store.done, { timeout: KEEP_AFTER * 3 })
      .toEqual(['remember yesterday Ask about the rota']);
    await userEvent.keyboard('. They plan in Excel.');
    await userEvent.tab();
    await expect
      .poll(() => store.done)
      .toEqual([
        'remember yesterday Ask about the rota',
        'remember yesterday Ask about the rota. They plan in Excel.',
      ]);
  });

  it('says so under the box where it isn’t kept, its words staying, and logs why; kept as they leave it again', async () => {
    const store = rating([YESTERDAY], { failRemember: 1 });
    show(store.live, { changes: store.changes });

    const box = rememberIn('Intro call');
    await box.fill('Ask about the rota');
    await userEvent.tab();
    const card = pastCard('Intro call');
    await expect
      .element(card.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save what to remember. Try again.');
    await expectReportIt('E186', 'interviews');
    await expect.element(box).toHaveValue('Ask about the rota');
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: what to remember about an interview couldn’t be saved',
      cause: 'The database closed (remember).',
    });

    await box.click();
    await userEvent.tab();
    await expect.poll(() => store.done).toEqual(['remember yesterday Ask about the rota']);
    await expect.element(card.getByRole('alert')).not.toBeInTheDocument();
    await expect.element(box).toHaveAccessibleDescription('Saved as you type.');
  });

  it('says nothing where it was gone already, as a read took it off, and logs it', async () => {
    const store = rating([YESTERDAY], { gone: ['yesterday'] });
    show(store.live, { changes: store.changes });

    await rememberIn('Intro call').fill('Ask about the rota');
    await userEvent.tab();
    await expect.poll(() => store.asked).toEqual(['yesterday']);
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    expect(pastCard('Intro call').getByRole('alert').elements()).toHaveLength(0);
    expect(logged).toContainEqual({
      level: 'warn',
      message: 'Interviews: what to remember wasn’t saved, as it’s gone',
    });
  });
});

describe('the Interviews head', () => {
  const CLEAR = 'rgba(0, 0, 0, 0)';

  it('counts those not over, on the board or not, as the rail does, and names the next on an application and how many more aren’t on the board', async () => {
    show(
      fixed({
        listed: [LAST_WEEK, LATER, TOMORROW],
        unplaced: [PANEL, SCREEN, ONSITE],
        applications: [],
        calendars: 1,
      }),
    );

    // Tomorrow's and the later one on the board, and two of the three off it; not last week's.
    const number = page.getByText('4 coming up.').getByText('4', { exact: true });
    await expect.element(number).toBeVisible();
    expect(headText()).toBe(
      'Interviews' +
        '4 coming up.' +
        'Next: Fleet Planner at Northwind Freight. ' +
        `Tomorrow\u00a0· ${timeWords(TOMORROW.interview.start, TOMORROW.interview.end, NOW)}. ` +
        // The two off the board that are still coming up, so "4" adds up with the two under
        // "Coming up".
        '2 more aren’t on your board yet.' +
        // The next one's "Get ready", from none of its six steps.
        '0 of 6 done to get ready' +
        'Get ready for it' +
        'or' +
        'Add an interview',
    );
    expect(getComputedStyle(number.element()).backgroundColor).not.toBe(CLEAR);
    // Quiet, as a link's words are.
    expect(addOne().element().querySelector('[data-words]')).not.toBeNull();
  });

  it('with none coming up, counts those done the page shows, and says what’s waiting off the board, “Add an interview” quiet beside it', async () => {
    show(fixed({ listed: [YESTERDAY], unplaced: [ONSITE], applications: [], calendars: 1 }));

    // Yesterday's on the board and the onsite off it, both over: two done, not none.
    const number = page.getByText('2 done.').getByText('2', { exact: true });
    await expect.element(number).toBeVisible();
    expect(headText()).toBe(
      'Interviews' +
        '2 done.' +
        'In the last 30 days. ' +
        '1 in your calendar isn’t on your board. Add it, or choose its application.' +
        'Add an interview',
    );
    expect(getComputedStyle(number.element()).backgroundColor).not.toBe(CLEAR);
    // Quiet, as a link's words are.
    expect(addOne().element().querySelector('[data-words]')).not.toBeNull();
  });

  it('with none coming up and no calendar, counts those done and asks for one', async () => {
    show(fixed({ listed: [YESTERDAY], unplaced: [], applications: [], calendars: 0 }));

    await expect.element(page.getByText('1 done.').getByText('1', { exact: true })).toBeVisible();
    expect(headText()).toBe(
      'Interviews' +
        '1 done.' +
        'In the last 30 days. Add your calendar’s private link to see its interviews here, or ' +
        'add one yourself.' +
        'Add a calendarorAdd an interview',
    );
  });

  it('“Get ready for it” takes focus to the next one’s first step left, opening its “Get ready” again once it’s closed', async () => {
    const store = readying([LATER, TOMORROW]);
    show(store.live, { changes: store.changes });

    const tomorrow = onCard('Coming up', 'Fleet Planner');
    const toggle = readyOf('Coming up', 'Fleet Planner');
    await page.getByRole('button', { name: 'Get ready for it' }).click();

    await expect.element(tomorrow.getByRole('checkbox').first()).toHaveFocus();
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'true');
    // Only the next one's opens.
    expect(
      onCard('Coming up', 'Pilotage assessment').getByRole('checkbox').elements(),
    ).toHaveLength(0);

    // The first two done, the third is where they are.
    await store.changes.tick('tomorrow', 'posting', true);
    await store.changes.tick('tomorrow', 'sent', true);
    await toggle.click();
    await expect.element(toggle).toHaveAttribute('aria-expanded', 'false');
    await page.getByRole('button', { name: 'Get ready for it' }).click();
    await expect
      .element(tomorrow.getByRole('checkbox', { name: 'Look up who you’re meeting' }))
      .toHaveFocus();
  });

  it('fills the next one’s bar a step at a time as they’re ticked, then: ready', async () => {
    const store = readying([LATER, TOMORROW]);
    show(store.live, { changes: store.changes });
    const segments = () =>
      [...(document.querySelector('header')?.querySelectorAll('[data-state]') ?? [])].map((each) =>
        each.getAttribute('data-state'),
      );
    await expect.poll(headText).toContain('0 of 6 done to get ready');
    expect(segments()).toEqual(Array<string>(6).fill('upcoming'));

    await page.getByRole('button', { name: 'Get ready for it' }).click();
    const tomorrow = onCard('Coming up', 'Fleet Planner');
    const box = (step: string) => tomorrow.getByRole('checkbox', { name: step });
    const tick = (step: string) => tomorrow.getByText(step, { exact: true }).click();
    await tick('Read the posting again');
    await expect.poll(headText).toContain('1 of 6 done to get ready');
    expect(segments()).toEqual(['done', ...Array<string>(5).fill('upcoming')]);

    for (const step of [
      'Reread what you sent them',
      'Look up who you’re meeting',
      'Pick two stories that fit',
      'Write two questions to ask them',
      'Test the call link',
    ]) {
      await tick(step);
      await expect.element(box(step)).toBeChecked();
    }
    await expect.poll(headText).toContain('Ready for it');
    expect(segments()).toEqual(Array<string>(6).fill('done'));
    // Ready, so the pill offers a look back over it, not getting ready again.
    await expect.element(page.getByRole('button', { name: 'Look it over' })).toBeVisible();
    expect(page.getByRole('button', { name: 'Get ready for it' }).elements()).toHaveLength(0);
  });

  it('“Look it over”, with every step ticked, opens the next one’s “Get ready” as before', async () => {
    const all = ['posting', 'sent', 'people', 'stories', 'questions', 'call'];
    const done = { ...TOMORROW, interview: { ...TOMORROW.interview, ready: all } };
    const store = readying([LATER, done]);
    show(store.live, { changes: store.changes });
    await expect.poll(headText).toContain('Ready for it');

    await page.getByRole('button', { name: 'Look it over' }).click();
    const tomorrow = onCard('Coming up', 'Fleet Planner');
    await expect.element(tomorrow.getByRole('checkbox').first()).toHaveFocus();
    await expect.element(tomorrow.getByRole('checkbox').first()).toBeChecked();
    await expect
      .element(readyOf('Coming up', 'Fleet Planner'))
      .toHaveAttribute('aria-expanded', 'true');
  });
});

describe('the weeks beside the list', () => {
  /** The weeks: their days' name, each day's square, and the key's words. */
  const weeks = () => {
    const today = document.querySelector('[data-today]');
    const grid = today?.parentElement;
    const box = grid?.parentElement;
    if (!today || !box) return undefined;
    // After the weekdays' letters.
    const days = [...grid.children].slice(7);
    return {
      box,
      name: box.querySelector('p')?.textContent,
      days,
      today,
      day: (words: string) => days.find((each) => each.textContent === words),
      marked: days
        .filter((each) => each.hasAttribute('data-mark'))
        .map((each) => [each.textContent, each.getAttribute('data-mark')]),
      key: [...box.querySelectorAll('li')].map((each) => each.textContent),
    };
  };
  const there = async () => {
    await expect.poll(weeks).toBeDefined();
    const shown = weeks();
    if (shown === undefined) throw new Error('No weeks.');
    return shown;
  };

  beforeEach(async () => {
    await page.viewport(1280, 900);
    return async () => {
      await page.viewport(414, 896);
    };
  });

  it('mark the days they fall on from this week to the last one’s, beside the list from 1280px, and aren’t there below it', async () => {
    show(
      fixed({
        listed: [LAST_WEEK, YESTERDAY, TOMORROW, LATER],
        unplaced: [PANEL, SCREEN],
        applications: [],
        calendars: 1,
      }),
    );
    const { box, name, days, today, day, marked, key } = await there();
    // Hidden from screen readers: the list says each one.
    expect(box.getAttribute('aria-hidden')).toBe('true');
    // The 12th is a Saturday, the last of its week, and the last one's is the week after's Friday.
    expect(name).toBe('Dec\u00a06\u00a0to\u00a0Dec\u00a019');
    expect(days).toHaveLength(14);
    expect(today.textContent).toBe('12');
    // Last week's is before them.
    expect(marked).toEqual([
      ['11', 'done'],
      ['13', 'coming'],
      ['14', 'needs'],
      ['16', 'coming'],
      ['18', 'needs'],
    ]);
    const fill = (words: string) => getComputedStyle(day(words) ?? box).backgroundColor;
    expect(fill('11')).toBe('rgb(43, 59, 255)');
    expect(fill('14')).toBe('rgb(255, 228, 92)');
    expect(fill('13')).toBe('rgba(0, 0, 0, 0)');
    expect(key).toEqual(['Done', 'Coming up', 'Not on your board']);

    // What's over is quiet, what's left isn't.
    const muted = getComputedStyle(box.querySelector('ul') ?? box).color;
    expect(getComputedStyle(day('10') ?? box).color).toBe(muted);
    expect(getComputedStyle(day('15') ?? box).color).not.toBe(muted);
    // One done is over too, in its own mark's colour.
    expect(day('11')?.hasAttribute('data-over')).toBe(true);
    expect(getComputedStyle(day('11') ?? box).color).toBe('rgb(255, 255, 255)');

    // Beside the list from its top, a clear space between them, the list the wider of the two.
    const list = part('Coming up').element().parentElement?.getBoundingClientRect();
    const at = box.getBoundingClientRect();
    expect(list && at.left - list.right).toBeCloseTo(32, 0);
    expect(at.top).toBeCloseTo(list?.top ?? 0, 0);
    expect(list?.width).toBeGreaterThan(at.width * 2);

    await page.viewport(1279, 900);
    await expect.poll(() => getComputedStyle(box).display).toBe('none');
  });

  it('have a key to the marks on them alone', async () => {
    show(fixed({ listed: [LAST_WEEK, TOMORROW], unplaced: [], applications: [], calendars: 1 }));
    expect((await there()).key).toEqual(['Coming up']);
  });

  it('aren’t there with nothing on their days, the list at its own measure', async () => {
    show(fixed({ listed: [LAST_WEEK], unplaced: [], applications: [], calendars: 1 }));
    await expect.element(part('Past')).toBeVisible();
    expect(weeks()).toBeUndefined();
    expect(part('Past').element().getBoundingClientRect().width).toBeCloseTo(720, 0);
  });

  it('marks today in the strong weight over a bar in its number’s colour, whatever else marks it, in both themes', async () => {
    const { dataset } = document.documentElement;
    try {
      // The 12th, with nothing on it, then with one on no application yet.
      for (const unplaced of [[], [off('today', { start: at(12, 16), end: at(12, 17) })]]) {
        show(fixed({ listed: [TOMORROW], unplaced, applications: [], calendars: 1 }));
        const { today } = await there();
        expect(today.getAttribute('data-mark')).toBe(unplaced.length === 0 ? null : 'needs');
        const panel = document.createElement('div');
        panel.style.background = 'var(--panel)';
        document.body.append(panel);
        for (const theme of ['light', 'dark'] as const) {
          dataset['theme'] = theme;
          const drawn = getComputedStyle(today);
          const bar = getComputedStyle(today, '::after');
          const ground =
            drawn.backgroundColor === 'rgba(0, 0, 0, 0)'
              ? getComputedStyle(panel).backgroundColor
              : drawn.backgroundColor;
          expect(drawn.fontWeight, theme).toBe('600');
          expect(bar.backgroundColor, theme).toBe(drawn.color);
          expect(contrast(bar.backgroundColor, ground), theme).toBeGreaterThanOrEqual(4.5);
        }
        delete dataset['theme'];
        root?.unmount();
        document.body.replaceChildren();
      }
    } finally {
      delete dataset['theme'];
    }
  });
});
