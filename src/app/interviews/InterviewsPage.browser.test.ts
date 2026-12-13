import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import type { KeptInterview } from '../../calendars/kept-interviews';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink, type LogLevel } from '../../lib/logger';
import type { Contact } from '../../tracker/record';
import { timeWords } from '../applications/interview-words';
import type { Live } from '../live';
import shell from '../shell.module.css';
import type { InterviewsRead, Listed } from './interviews-read';
import { type Dismissals, InterviewsPage } from './InterviewsPage';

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

/** Dismissals that keep nothing, for the tests that don't press "Not an interview". */
const UNUSED: Dismissals = {
  dismiss: () => Promise.resolve(true),
  undismiss: () => Promise.resolve(),
};

function show(
  interviews: Live<Read>,
  {
    readCalendars,
    dismissals = UNUSED,
  }: { readCalendars?: () => void; dismissals?: Dismissals } = {},
) {
  const host = document.createElement('main');
  host.className = shell['page'] ?? '';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(InterviewsPage, {
        interviews,
        dismissals,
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
    show(fixed({ listed: [TOMORROW, LATER], unplaced: [], calendars: 1 }));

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
    const found = changing({ listed: [YESTERDAY], unplaced: [], calendars: 1 });
    show(found.live);

    await expect.element(part('Past')).toBeVisible();
    expect(part('Coming up').elements()).toHaveLength(0);
    found.set({ listed: [TOMORROW], unplaced: [], calendars: 1 });

    await expect.element(part('Coming up')).toBeVisible();
    expect(part('Past').elements()).toHaveLength(0);
  });

  it('with no calendar, asks for one, its link opening Settings at “Calendars”', async () => {
    show(fixed({ listed: [], unplaced: [], calendars: 0 }));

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
    show(fixed({ listed: [LONG_AGO], unplaced: [], calendars: 2 }));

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
    found.set({ listed: [], unplaced: [], calendars: 1 });
    await expect.element(page.getByRole('region', { name: 'no interviews yet.' })).toBeVisible();
    found.set({ listed: [TOMORROW], unplaced: [], calendars: 1 });

    await expect.element(part('Coming up').getByText('With Ama Mensah')).toBeVisible();
    expect(page.getByRole('region', { name: 'no interviews yet.' }).elements()).toHaveLength(0);
  });

  it('reads their calendars once as it opens, not again as what it finds shows', async () => {
    const found = changing({ listed: [], unplaced: [], calendars: 1 });
    const readCalendars = vi.fn();
    show(found.live, { readCalendars });

    await expect.element(page.getByRole('region', { name: 'no interviews yet.' })).toBeVisible();
    expect(readCalendars).toHaveBeenCalledTimes(1);
    found.set({ listed: [TOMORROW], unplaced: [], calendars: 1 });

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
 * The events off the board as a store keeps them: "Not an interview" takes one off the page as
 * the store's read would, and "Undo" brings it back.
 */
function offTheBoard(
  unplaced: readonly KeptInterview[],
  listed: readonly Listed[] = [],
  fail: { dismiss?: number; undismiss?: number } = {},
) {
  let dismissFails = fail.dismiss ?? 0;
  let undismissFails = fail.undismiss ?? 0;
  const gone = new Set<string>();
  const read = (): InterviewsRead => ({
    listed: [...listed],
    unplaced: unplaced.filter(({ uid }) => !gone.has(uid)),
    calendars: 1,
  });
  const found = changing(read());
  const dismissed: string[] = [];
  const undismissed: string[] = [];
  const dismissals: Dismissals = {
    dismiss: (uid) => {
      if (dismissFails > 0) {
        dismissFails -= 1;
        return Promise.reject(new Error('The disk is full.'));
      }
      dismissed.push(uid);
      gone.add(uid);
      found.set(read());
      return Promise.resolve(true);
    },
    undismiss: (uid) => {
      if (undismissFails > 0) {
        undismissFails -= 1;
        return Promise.reject(new Error('The database closed.'));
      }
      undismissed.push(uid);
      gone.delete(uid);
      found.set(read());
      return Promise.resolve();
    },
  };
  /** A read that takes one off, as one cancelled in their calendar. */
  const cancel = (uid: string) => {
    gone.add(uid);
    found.set(read());
  };
  return { live: found.live, dismissals, dismissed, undismissed, cancel };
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
    show(fixed({ listed: [], unplaced: [PANEL], calendars: 1 }));

    await expect.element(part('Not on your board')).toBeVisible();
    expect(page.getByRole('region', { name: 'no interviews yet.' }).elements()).toHaveLength(0);
    expect(part('Coming up').elements()).toHaveLength(0);
  });

  it('“Not an interview” takes it off, says “Dismissed.”, and “Undo” puts it back with focus on it', async () => {
    const store = offTheBoard([SCREEN, PANEL, ONSITE]);
    show(store.live, { dismissals: store.dismissals });

    await notOne('Panel interview').click();
    await expect.element(toasts()).toHaveTextContent('Dismissed.Undo');
    expect(store.dismissed).toEqual(['panel']);
    await expect.element(notOne('Panel interview')).not.toBeInTheDocument();
    // The card that took its place, the one after it, has the focus.
    await expect.element(notOne('Onsite day')).toHaveFocus();

    await toasts().getByRole('button', { name: 'Undo' }).click();
    expect(store.undismissed).toEqual(['panel']);
    await expect.element(toasts()).not.toBeInTheDocument();
    await expect.element(notOne('Panel interview')).toHaveFocus();
  });

  it('moves focus to the card before where the last is dismissed, then to the page’s first heading', async () => {
    const store = offTheBoard([SCREEN, PANEL], [YESTERDAY]);
    show(store.live, { dismissals: store.dismissals });

    await notOne('Panel interview').click();
    await expect.element(notOne('Phone screen')).toHaveFocus();
    await notOne('Phone screen').click();

    await expect.element(part('Not on your board')).not.toBeInTheDocument();
    await expect.element(page.getByRole('heading', { name: 'Past' })).toHaveFocus();
  });

  it('gives the focus to the empty state where the last thing on the page is dismissed, and only then', async () => {
    const store = offTheBoard([PANEL]);
    show(store.live, { dismissals: store.dismissals });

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
    const store = offTheBoard([SCREEN, PANEL], [], { dismiss: 1 });
    show(store.live, { dismissals: store.dismissals });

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
      cause: 'The disk is full.',
    });

    // Pressed again, it goes, and what was said goes with it.
    await notOne('Phone screen').click();
    await expect.element(toasts()).toHaveTextContent('Dismissed.Undo');
    expect(part('Not on your board').getByRole('alert').elements()).toHaveLength(0);
  });

  it('says so in a toast where “Undo” can’t put it back, and “Undo” tries again', async () => {
    const store = offTheBoard([SCREEN, PANEL], [], { undismiss: 1 });
    show(store.live, { dismissals: store.dismissals });

    await notOne('Phone screen').click();
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect
      .element(toasts())
      .toHaveTextContent('fillfree couldn’t put that event back. Try again. Code E175.Undo');
    expect(store.undismissed).toEqual([]);
    expect(logged).toContainEqual({
      level: 'error',
      message: 'Interviews: a dismissed event couldn’t be put back',
      cause: 'The database closed.',
    });

    await toasts().getByRole('button', { name: 'Undo' }).click();
    expect(store.undismissed).toEqual(['screen']);
    await expect.element(notOne('Phone screen')).toHaveFocus();
  });

  it('says nothing where it was gone already, as a read took it off', async () => {
    const found = changing({ listed: [], unplaced: [SCREEN, PANEL], calendars: 1 });
    const dismiss = vi.fn<Dismissals['dismiss']>(() => {
      found.set({ listed: [], unplaced: [PANEL], calendars: 1 });
      return Promise.resolve(false);
    });
    show(found.live, { dismissals: { ...UNUSED, dismiss } });

    await notOne('Phone screen').click();

    await expect.element(notOne('Panel interview')).toHaveFocus();
    expect(dismiss).toHaveBeenCalledWith('screen');
    expect(toasts().elements()).toHaveLength(0);
  });
});
