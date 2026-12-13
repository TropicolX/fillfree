import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { KeptInterview } from '../../calendars/kept-interviews';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import type { Contact } from '../../tracker/record';
import { timeWords } from '../applications/interview-words';
import type { Live } from '../live';
import shell from '../shell.module.css';
import type { InterviewsRead, Listed, Named } from './interviews-read';
import { type InterviewChanges, InterviewsPage } from './InterviewsPage';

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

/** Changes that keep nothing, for the tests that change nothing off the board. */
const UNUSED: InterviewChanges = {
  choose: () => Promise.resolve(true),
  unchoose: () => Promise.resolve(),
  dismiss: () => Promise.resolve(true),
  undismiss: () => Promise.resolve(),
};

function show(
  interviews: Live<Read>,
  {
    readCalendars,
    changes = UNUSED,
  }: { readCalendars?: () => void; changes?: InterviewChanges } = {},
) {
  const host = document.createElement('main');
  host.className = shell['page'] ?? '';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(InterviewsPage, {
        interviews,
        changes,
        now: () => NOW,
        ...(readCalendars !== undefined && { readCalendars }),
      }),
    );
  });
}

const part = (name: string) => page.getByRole('region', { name });
const cards = (name: string) =>
  part(name)
    .getByRole('listitem')
    .elements()
    .map((each) => each.textContent);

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
      `Tomorrow · ${timeWords(TOMORROW.interview.start, TOMORROW.interview.end, NOW)}` +
        'Fleet Planner · Northwind Freight' +
        'Northwind Freight: Fleet Planner interview' +
        'With Ama Mensah' +
        'Join the call',
      `In 4 days · ${timeWords(LATER.interview.start, LATER.interview.end, NOW)}` +
        'Harbour Pilot' +
        'Pilotage assessment' +
        'Brightwater pilot station',
    ]);
    expect(cards('Past')).toEqual([
      `${timeWords(YESTERDAY.interview.start, YESTERDAY.interview.end, NOW)}Harbour Pilot` +
        'Intro call',
      `${timeWords(LAST_WEEK.interview.start, LAST_WEEK.interview.end, NOW)}Fleet Planner` +
        ' · Northwind Freight' +
        'Phone screen',
    ]);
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

    await expect
      .element(page.getByRole('region', { name: 'no interviews yet.' }))
      .toHaveTextContent(
        'no interviews yet.' +
          'add your calendar’s private link, and interviews show up here.' +
          'add a calendar',
      );
    const add = page.getByRole('link', { name: 'add a calendar' });
    await expect.element(add).toHaveAttribute('href', '#/settings?focus=calendars');
    expect(add.element().getAttribute('target')).toBeNull();
  });

  it('with a calendar and none in the last 30 days, says how they come, with nothing to press', async () => {
    show(fixed({ listed: [LONG_AGO], unplaced: [], applications: [], calendars: 2 }));

    await expect
      .element(page.getByRole('region', { name: 'no interviews yet.' }))
      .toHaveTextContent(
        'no interviews yet.' +
          'fillfree reads your calendar every hour. interviews with companies on your board show ' +
          'up here.',
      );
    expect(page.getByRole('link').elements()).toHaveLength(0);
    expect(page.getByRole('button').elements()).toHaveLength(0);
  });

  it('shows them as a calendar’s read finds them, after their first read', async () => {
    const found = changing(undefined);
    show(found.live);

    await expect.element(page.getByLabelText('Loading your interviews')).toBeVisible();
    found.set({ listed: [], unplaced: [], applications: [], calendars: 1 });
    await expect.element(page.getByRole('region', { name: 'no interviews yet.' })).toBeVisible();
    found.set({ listed: [TOMORROW], unplaced: [], applications: [], calendars: 1 });

    await expect.element(part('Coming up').getByText('With Ama Mensah')).toBeVisible();
    expect(page.getByRole('region', { name: 'no interviews yet.' }).elements()).toHaveLength(0);
  });

  it('reads their calendars once as it opens, not again as what it finds shows', async () => {
    const found = changing({ listed: [], unplaced: [], applications: [], calendars: 1 });
    const readCalendars = vi.fn();
    show(found.live, { readCalendars });

    await expect.element(page.getByRole('region', { name: 'no interviews yet.' })).toBeVisible();
    expect(readCalendars).toHaveBeenCalledTimes(1);
    found.set({ listed: [TOMORROW], unplaced: [], applications: [], calendars: 1 });

    await expect.element(part('Coming up')).toBeVisible();
    expect(readCalendars).toHaveBeenCalledTimes(1);
  });

  it('says when they can’t be read, with the way to report it', async () => {
    show(fixed('unread'));

    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read your interviews. Reload the page to try again.');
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
    fail?: Partial<Record<keyof InterviewChanges, number>>;
  } = {},
) {
  const failing = { ...fail };
  const gone = new Set<string>();
  const on = new Map<string, Named>();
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
    applications: [...applications],
    calendars: 1,
  });
  const found = changing(read());
  const done: string[] = [];
  /** Fails where it's to, else makes the change, notes it, and shows the store's read again. */
  const change = <T>(name: keyof InterviewChanges, uid: string, make: () => T) => {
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
        const application = applications.find(({ id }) => id === recordId);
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
  };
  /** A read that takes one off, as one cancelled in their calendar. */
  const cancel = (uid: string) => {
    gone.add(uid);
    found.set(read());
  };
  return { live: found.live, changes, done, cancel };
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
      `In 2 days · ${timeWords(SCREEN.start, SCREEN.end, NOW)}` +
        'Phone screen' +
        'With 2 people' +
        'Join the call' +
        'Not an interview',
      `In 6 days · ${timeWords(PANEL.start, PANEL.end, NOW)}` +
        'Panel interview' +
        'Harbourline offices' +
        'Not an interview',
      `${timeWords(ONSITE.start, ONSITE.end, NOW)}Onsite day` +
        'With 1 person' +
        'Not an interview',
    ]);
    expect(
      part('Not on your board').getByRole('link', { name: 'Join the call' }).elements(),
    ).toHaveLength(1);
  });

  it('shows them where nothing on the board was found, in the place of the empty state', async () => {
    show(fixed({ listed: [], unplaced: [PANEL], applications: [], calendars: 1 }));

    await expect.element(part('Not on your board')).toBeVisible();
    expect(page.getByRole('region', { name: 'no interviews yet.' }).elements()).toHaveLength(0);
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
    await expect.element(toasts()).not.toBeInTheDocument();
    await expect.element(notOne('Panel interview')).toHaveFocus();
  });

  it('moves focus to the card before where the last is dismissed, then to the page’s first heading', async () => {
    const store = offTheBoard([SCREEN, PANEL], { listed: [YESTERDAY] });
    show(store.live, { changes: store.changes });

    await notOne('Panel interview').click();
    await expect.element(notOne('Phone screen')).toHaveFocus();
    await notOne('Phone screen').click();

    await expect.element(part('Not on your board')).not.toBeInTheDocument();
    await expect.element(page.getByRole('heading', { name: 'Past' })).toHaveFocus();
  });

  it('gives the focus to the empty state where the last thing on the page is dismissed, and only then', async () => {
    const store = offTheBoard([PANEL]);
    show(store.live, { changes: store.changes });

    await notOne('Panel interview').click();

    await expect.element(page.getByRole('heading', { name: 'no interviews yet.' })).toHaveFocus();
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect.element(notOne('Panel interview')).toHaveFocus();

    // Put back, then gone by a read while they're elsewhere: the empty state leaves them there.
    const elsewhere = document.createElement('button');
    elsewhere.textContent = 'Elsewhere';
    document.body.append(elsewhere);
    elsewhere.focus();
    store.cancel('panel');
    await expect.element(page.getByRole('heading', { name: 'no interviews yet.' })).toBeVisible();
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
const whichOf = (title: string) =>
  offCard(title).getByRole('button', { name: /Which application\?/ });

describe('“Which application?”', () => {
  it('offers the applications past Saved in the order read, and isn’t there with none to offer', async () => {
    const found = changing({
      listed: [],
      unplaced: [SCREEN],
      applications: [HARBOUR, FLEET],
      calendars: 1,
    });
    show(found.live);

    await whichOf('Phone screen').click();
    expect(
      page
        .getByRole('option')
        .elements()
        .map((each) => each.textContent),
    ).toEqual(['Harbour Pilot', 'Fleet Planner · Northwind Freight']);
    await userEvent.keyboard('{Escape}');
    found.set({ listed: [], unplaced: [SCREEN], applications: [], calendars: 1 });

    await expect.element(whichOf('Phone screen')).not.toBeInTheDocument();
    await expect.element(notOne('Phone screen')).toBeVisible();
  });

  it('puts it on the one chosen, where it moves with focus on its application’s link, and “Undo” takes it off', async () => {
    const store = offTheBoard([SCREEN, PANEL], { applications: [HARBOUR, FLEET] });
    show(store.live, { changes: store.changes });

    await whichOf('Phone screen').click();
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
    await expect.element(toasts()).not.toBeInTheDocument();
    await expect.element(whichOf('Phone screen')).toHaveFocus();
    expect(part('Coming up').elements()).toHaveLength(0);
  });

  it('says so under the part where it can’t be put on one, the card staying, and logs why', async () => {
    const store = offTheBoard([SCREEN, PANEL], { applications: [FLEET], fail: { choose: 1 } });
    show(store.live, { changes: store.changes });

    await whichOf('Phone screen').click();
    await page.getByRole('option', { name: 'Fleet Planner · Northwind Freight' }).click();
    await expect
      .element(part('Not on your board').getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t add it to that application. Try again.');
    await expectReportIt('E176', 'interviews');
    // Nothing shows as chosen, as nothing was.
    await expect.element(whichOf('Phone screen')).toHaveTextContent('Choose one');
    expect(store.done).toEqual([]);
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: an event couldn’t be put on an application',
      cause: 'The database closed (choose).',
    });

    await whichOf('Phone screen').click();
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

    await whichOf('Phone screen').click();
    await page.getByRole('option', { name: 'Fleet Planner · Northwind Freight' }).click();

    await expect.element(whichOf('Panel interview')).toHaveFocus();
    expect(choose).toHaveBeenCalledWith('screen', 'a1');
    expect(toasts().elements()).toHaveLength(0);
  });

  it('says so in a toast where “Undo” can’t take it off, and “Undo” tries again', async () => {
    const store = offTheBoard([SCREEN], { applications: [FLEET], fail: { unchoose: 1 } });
    show(store.live, { changes: store.changes });

    await whichOf('Phone screen').click();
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
    await expect.element(whichOf('Phone screen')).toHaveFocus();
  });
});
