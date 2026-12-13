import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page } from 'vitest/browser';
import type { KeptInterview } from '../../calendars/kept-interviews';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import type { Contact } from '../../tracker/record';
import { timeWords } from '../applications/interview-words';
import type { Live } from '../live';
import shell from '../shell.module.css';
import type { InterviewsRead, Listed } from './interviews-read';
import { InterviewsPage } from './InterviewsPage';

/* The Interviews page, over made-up interviews. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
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

function show(interviews: Live<Read>, readCalendars?: () => void) {
  const host = document.createElement('main');
  host.className = shell['page'] ?? '';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(InterviewsPage, {
        interviews,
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
    show(fixed({ listed: [LAST_WEEK, LATER, LONG_AGO, TOMORROW, YESTERDAY], calendars: 1 }));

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
    show(fixed({ listed: [TOMORROW, LATER], calendars: 1 }));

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
    const found = changing({ listed: [YESTERDAY], calendars: 1 });
    show(found.live);

    await expect.element(part('Past')).toBeVisible();
    expect(part('Coming up').elements()).toHaveLength(0);
    found.set({ listed: [TOMORROW], calendars: 1 });

    await expect.element(part('Coming up')).toBeVisible();
    expect(part('Past').elements()).toHaveLength(0);
  });

  it('with no calendar, asks for one, its link opening Settings at “Calendars”', async () => {
    show(fixed({ listed: [], calendars: 0 }));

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
    show(fixed({ listed: [LONG_AGO], calendars: 2 }));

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
    found.set({ listed: [], calendars: 1 });
    await expect.element(page.getByRole('region', { name: 'no interviews yet.' })).toBeVisible();
    found.set({ listed: [TOMORROW], calendars: 1 });

    await expect.element(part('Coming up').getByText('With Ama Mensah')).toBeVisible();
    expect(page.getByRole('region', { name: 'no interviews yet.' }).elements()).toHaveLength(0);
  });

  it('reads their calendars once as it opens, not again as what it finds shows', async () => {
    const found = changing({ listed: [], calendars: 1 });
    const readCalendars = vi.fn();
    show(found.live, readCalendars);

    await expect.element(page.getByRole('region', { name: 'no interviews yet.' })).toBeVisible();
    expect(readCalendars).toHaveBeenCalledTimes(1);
    found.set({ listed: [TOMORROW], calendars: 1 });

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
