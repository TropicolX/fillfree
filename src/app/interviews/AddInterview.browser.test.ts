import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterAll, afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import type { GivenInterview } from '../../calendars/interviews-by-hand';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { setLogSink } from '../../lib/logger';
import { ApplicationRecord } from '../../tracker/record';
import type { AddedByHand } from '../../tracker/records-repository';
import type { Adding } from '../applications/AddApplication';
import type { Live } from '../live';
import shell from '../shell.module.css';
import type { AddingInterview } from './AddInterview';
import type { InterviewsRead, Listed, Named } from './interviews-read';
import { type InterviewChanges, InterviewsPage } from './InterviewsPage';

/* "Add an interview", over a made-up board: the dialog, and what the page does with what's added. */

const logged: string[] = [];
const restoreLog = setLogSink((_level, message) => {
  logged.push(message);
});
afterAll(restoreLog);

let root: Root | undefined;
afterEach(() => {
  root?.unmount();
  root = undefined;
  logged.length = 0;
  document.body.replaceChildren();
});

/** Saturday 12 December 2026, at 2 PM. */
const NOW = new Date(2026, 11, 12, 14, 0).getTime();
const PLANNER: Named = { id: 'a1', title: 'Fleet Planner', company: 'Northwind Freight' };
const PILOT: Named = { id: 'a2', title: 'Harbour Pilot' };

const unused = () => Promise.reject(new Error('Nothing else is changed here.'));
const UNUSED: InterviewChanges = {
  choose: unused,
  unchoose: unused,
  dismiss: unused,
  undismiss: unused,
  tick: unused,
  addStep: unused,
  editStep: unused,
  deleteStep: unused,
  restoreStep: unused,
  rate: unused,
  remember: unused,
};

/**
 * The page over a board that keeps what's added, each change failing as many times first as `fail`
 * says; `kept` answers an add of an application with one already on the board.
 */
function show(
  applications: readonly Named[],
  {
    fail = {},
    kept,
  }: {
    fail?: Partial<Record<'add' | 'delete' | 'addApplication' | 'undo', number>>;
    kept?: Named;
  } = {},
) {
  const failing = { ...fail };
  /** What the next change waits for, where the test holds it. */
  let held = Promise.resolve();
  const board = [...applications];
  const interviews: Listed[] = [];
  const done: string[] = [];
  const given: GivenInterview[] = [];
  const read = (): InterviewsRead => ({
    listed: [...interviews],
    unplaced: [],
    applications: [...board],
    calendars: 0,
  });
  let value = read();
  const listeners = new Set<() => void>();
  const live: Live<InterviewsRead> = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    value: () => value,
  };
  const change = async <T>(name: keyof typeof fail, of: string, make: () => T) => {
    await held;
    const left = failing[name] ?? 0;
    if (left > 0) {
      failing[name] = left - 1;
      throw new Error(`The database closed (${name}).`);
    }
    const made = make();
    done.push(`${name} ${of}`);
    value = read();
    for (const each of listeners) each();
    return made;
  };
  const record = (named: Named, stage: string) =>
    ApplicationRecord.parse({
      ...named,
      stage,
      createdAt: NOW,
      updatedAt: NOW,
      moves: [],
      documents: [],
      answers: [],
      notes: '',
      steps: [],
      contacts: [],
    });
  const adding: Adding = {
    add: ({ title, company, stage }) =>
      change(
        'addApplication',
        `${title}, ${company ?? 'no company'}, ${stage}`,
        (): AddedByHand => {
          if (kept !== undefined) return { already: record(kept, stage) };
          const named = { id: 'made', title, ...(company === undefined ? {} : { company }) };
          board.unshift(named);
          return { added: record(named, stage) };
        },
      ),
    undo: (id) =>
      change('undo', id, () => {
        board.splice(
          board.findIndex((each) => each.id === id),
          1,
        );
      }),
  };
  const byHand: AddingInterview = {
    add: (one) =>
      change('add', one.recordId, () => {
        const application = board.find(({ id }) => id === one.recordId);
        if (application === undefined) throw new Error('No such application.');
        given.push(one);
        interviews.push({
          interview: {
            ...one,
            uid: 'by-hand-1',
            calendarId: 'by-hand',
            title: '',
            people: [],
            foundAt: NOW,
          },
          application,
          contacts: [],
        });
        return 'by-hand-1';
      }),
    delete: (uid) =>
      change('delete', uid, () => {
        interviews.length = 0;
      }),
  };
  const host = document.createElement('main');
  host.className = shell['headed'] ?? '';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(
        ShownAt.Provider,
        { value: { step: 'interviews' } },
        createElement(InterviewsPage, {
          interviews: () => live,
          changes: UNUSED,
          adding,
          byHand,
          now: () => NOW,
        }),
      ),
    );
  });
  /** Holds every change from here until the way given back is called. */
  const hold = () => {
    let release: () => void = () => undefined;
    held = new Promise((resolve) => {
      release = resolve;
    });
    return release;
  };
  return { done, given, hold };
}

const dialog = () => page.getByRole('dialog', { name: 'Add an interview' });
const opener = () => page.getByRole('button', { name: 'Add an interview' });
const which = () => dialog().getByRole('button', { name: /Which application\?/ });
const field = (name: string) => dialog().getByLabelText(name, { exact: true });
const submit = () => dialog().getByRole('button', { name: 'Add interview' });
const toasts = () => page.getByRole('region', { name: 'notifications' });
const option = (name: string) => page.getByRole('option', { name });
const said = (name: string) => field(name).element().getAttribute('aria-describedby');

/** Chooses which it's for, and says when it is. */
async function fill(application?: string, { day = '2026-12-15', time = '10:00' } = {}) {
  if (application !== undefined) {
    await which().click();
    await option(application).click();
  }
  await field('Day').fill(day);
  await field('Time').fill(time);
}
const ELSEWHERE = 'A job that’s not on your board';

describe('“Add an interview”', () => {
  it('keeps one on the application chosen, focus on its link, and “Undo” takes it off', async () => {
    const { given, done } = show([PLANNER, PILOT]);
    await opener().click();

    // Which it's for comes first, then when, an hour long unless they say.
    await expect.element(which()).toHaveFocus();
    await which().click();
    expect(
      page
        .getByRole('option')
        .elements()
        .map((each) => each.textContent),
    ).toEqual(['Fleet Planner\u00a0· Northwind Freight', 'Harbour Pilot', ELSEWHERE]);
    await userEvent.keyboard('{Escape}');
    await fill('Harbour Pilot', { time: '09:45' });
    await dialog()
      .getByRole('button', { name: /How long/ })
      .click();
    await option('1 hour 30 minutes').click();
    await field('Where (optional)').fill(' https://meet.example/quay ');
    await submit().click();

    await expect.element(toasts().getByText('Interview added.')).toBeVisible();
    await expect.poll(() => dialog().elements()).toHaveLength(0);
    expect(given).toEqual([
      {
        recordId: 'a2',
        start: new Date(2026, 11, 15, 9, 45).getTime(),
        end: new Date(2026, 11, 15, 11, 15).getTime(),
        place: 'https://meet.example/quay',
      },
    ]);
    const card = page.getByRole('region', { name: 'Coming up' });
    await expect.element(card.getByRole('link', { name: 'Harbour Pilot' })).toHaveFocus();
    await expect.element(card.getByText(/Get ready, 0 of/)).toBeVisible();

    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect.element(page.getByText('no interviews yet.')).toBeVisible();
    await expect.element(opener()).toHaveFocus();
    expect(done).toEqual(['add a2', 'delete by-hand-1']);
  });

  it('adds the application too for a job that’s not on the board, and “Undo” takes both off', async () => {
    const { done } = show([PLANNER]);
    await opener().click();
    expect(dialog().getByLabelText('Job title', { exact: true }).elements()).toHaveLength(0);
    await fill(ELSEWHERE);
    // Said before it's done.
    await expect
      .element(dialog().getByText('This job goes on your board too, at Interviewing.'))
      .toBeVisible();
    await field('Job title').fill('Deck Officer');
    await field('Company (optional)').fill('Island Lines');
    await userEvent.keyboard('{Enter}');

    await expect
      .element(toasts().getByText('Added the interview and Deck Officer\u00a0· Island Lines.'))
      .toBeVisible();
    await expect
      .element(page.getByRole('region', { name: 'Coming up' }).getByRole('link').first())
      .toHaveFocus();
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect.element(page.getByText('no interviews yet.')).toBeVisible();
    expect(done).toEqual([
      'addApplication Deck Officer, Island Lines, interviewing',
      'add made',
      'delete by-hand-1',
      'undo made',
    ]);
  });

  it('asks the job straight away with nothing on the board', async () => {
    const { done } = show([]);
    await opener().click();
    await expect.element(field('Job title')).toHaveFocus();
    expect(which().elements()).toHaveLength(0);
    await field('Job title').fill('Deck Officer');
    await fill();
    await submit().click();
    await expect.element(toasts().getByText('Added the interview and Deck Officer.')).toBeVisible();
    expect(done).toEqual(['addApplication Deck Officer, no company, interviewing', 'add made']);
  });

  it('says what’s missing under each, once it’s asked to add it, focus on the first; each goes as it’s put right', async () => {
    const { done } = show([PLANNER]);
    await opener().click();
    await field('Where (optional)').fill('12 Quay Street');
    expect(dialog().getByText('Choose an application.').elements()).toHaveLength(0);
    await submit().click();

    await expect.element(dialog().getByText('Choose an application.')).toBeVisible();
    await expect.element(which()).toHaveFocus();
    await expect.element(dialog().getByText('Enter the day it’s on.')).toBeVisible();
    await expect.element(dialog().getByText('Enter the time it starts.')).toBeVisible();
    for (const name of ['Day', 'Time']) {
      await expect.element(field(name)).toHaveAttribute('aria-invalid', 'true');
      expect(document.getElementById(said(name) ?? '')?.textContent).toMatch(/^Enter the /);
    }

    await fill(ELSEWHERE, { day: '2026-11-12' });
    await expect.element(dialog().getByText('Enter the job’s title.')).toBeVisible();
    await expect
      .element(dialog().getByText('Pick a day in the last 30 days, or later.'))
      .toBeVisible();
    expect(dialog().getByText('Enter the time it starts.').elements()).toHaveLength(0);
    await submit().click();
    await expect.element(field('Job title')).toHaveFocus();

    await field('Job title').fill('Deck Officer');
    await submit().click();
    await expect.element(field('Day')).toHaveFocus();
    await field('Day').fill('2026-12-15');
    await field('Time').fill('');
    await submit().click();
    await expect.element(field('Time')).toHaveFocus();
    expect(done).toEqual([]);
  });

  it('says so in the dialog where it can’t be kept, what’s given staying and nothing left on the board', async () => {
    const { done } = show([PLANNER], { fail: { add: 1 } });
    await opener().click();
    await fill(ELSEWHERE);
    await field('Job title').fill('Deck Officer');
    await submit().click();

    await expect
      .element(dialog().getByText('fillfree couldn’t add that interview. Try again.'))
      .toBeVisible();
    await expectReportIt('E194', 'interviews');
    expect(logged).toEqual(['Interviews: an interview added by hand wasn’t kept']);
    await expect.element(field('Job title')).toHaveValue('Deck Officer');
    // The application added for it went again, so there's none on the board without its interview.
    expect(done).toEqual(['addApplication Deck Officer, no company, interviewing', 'undo made']);

    await submit().click();
    await expect.element(toasts().getByText('Added the interview and Deck Officer.')).toBeVisible();
    expect(done.slice(2)).toEqual([
      'addApplication Deck Officer, no company, interviewing',
      'add made',
    ]);
  });

  it('adds the job once where its application couldn’t be taken off again: that goes before the next try', async () => {
    const { done } = show([PLANNER], { fail: { add: 1, undo: 2 } });
    await opener().click();
    await fill(ELSEWHERE);
    await field('Job title').fill('Deck Officer');
    await submit().click();
    const problem = dialog().getByText('fillfree couldn’t add that interview. Try again.');
    await expect.element(problem).toBeVisible();
    expect(logged).toEqual([
      'Interviews: an application added for one that wasn’t kept stays',
      'Interviews: an interview added by hand wasn’t kept',
    ]);
    const first = 'addApplication Deck Officer, no company, interviewing';
    expect(done).toEqual([first]);

    // It can't be yet, so nothing's added over it.
    await submit().click();
    await expect.poll(() => logged).toHaveLength(3);
    await expect.element(problem).toBeVisible();
    expect(done).toEqual([first]);

    await field('Job title').fill('Harbour Officer');
    await submit().click();
    await expect
      .element(toasts().getByText('Added the interview and Harbour Officer.'))
      .toBeVisible();
    expect(done.slice(1)).toEqual([
      'undo made',
      'addApplication Harbour Officer, no company, interviewing',
      'add made',
    ]);
  });

  it('keeps the application that couldn’t be taken off where they choose it for the next try', async () => {
    const { done } = show([PLANNER], { fail: { add: 1, undo: 1 } });
    await opener().click();
    await fill(ELSEWHERE);
    await field('Job title').fill('Deck Officer');
    await submit().click();
    await expect.poll(() => logged).toHaveLength(2);

    await fill('Deck Officer');
    await submit().click();
    await expect.element(toasts().getByText('Interview added.')).toBeVisible();
    expect(done.slice(1)).toEqual(['add made']);
  });

  it('is sent once however often it’s asked while it’s being added, what went wrong before gone', async () => {
    const { done, hold } = show([PLANNER], { fail: { add: 1 } });
    await opener().click();
    await fill('Fleet Planner\u00a0· Northwind Freight');
    await submit().click();
    const problem = dialog().getByText('fillfree couldn’t add that interview. Try again.');
    await expect.element(problem).toBeVisible();

    const release = hold();
    await submit().click();
    await expect.element(submit()).toBeDisabled();
    expect(problem.elements()).toHaveLength(0);
    await field('Where (optional)').click();
    await userEvent.keyboard('{Enter}');
    release();
    await expect.element(toasts().getByText('Interview added.')).toBeVisible();
    expect(done).toEqual(['add a1']);
  });

  it('is on the one on the board already where the job’s there, which “Undo” leaves', async () => {
    const { done } = show([PILOT], { kept: PILOT });
    await opener().click();
    await fill(ELSEWHERE);
    await field('Job title').fill('Harbour Pilot');
    await submit().click();
    await expect.element(toasts().getByText('Interview added.')).toBeVisible();
    await toasts().getByRole('button', { name: 'Undo' }).click();
    await expect.element(page.getByText('no interviews yet.')).toBeVisible();
    expect(done.slice(1)).toEqual(['add a2', 'delete by-hand-1']);
  });

  it('says so in a toast where “Undo” can’t take it off, and “Undo” tries again', async () => {
    show([PLANNER], { fail: { delete: 1 } });
    await opener().click();
    await fill('Fleet Planner\u00a0· Northwind Freight');
    await submit().click();
    await toasts().getByRole('button', { name: 'Undo' }).click();

    await expect.element(toasts().getByText(/E195/)).toBeVisible();
    expect(logged).toEqual(['Interviews: an interview added by hand couldn’t be taken off']);
    await expect.element(page.getByRole('region', { name: 'Coming up' })).toBeVisible();
    await toasts().getByRole('button', { name: 'Undo' }).last().click();
    await expect.element(page.getByText('no interviews yet.')).toBeVisible();
  });

  it('keeps nothing where it’s closed, with “Cancel” or Escape, and starts afresh; a press beside it leaves it open', async () => {
    const { done } = show([PLANNER]);
    for (const close of [
      () => dialog().getByRole('button', { name: 'Cancel' }).click(),
      () => userEvent.keyboard('{Escape}'),
    ]) {
      await opener().click();
      await expect.element(field('Where (optional)')).toHaveValue('');
      await field('Where (optional)').fill('12 Quay Street');
      const scrim = dialog().element().parentElement?.parentElement;
      if (!scrim) throw new Error('The dialog has no scrim.');
      await userEvent.click(scrim, { position: { x: 4, y: 4 } });
      // Focus goes back into it, a frame later in Firefox.
      await expect.element(field('Where (optional)')).toHaveFocus();
      await expect.element(field('Where (optional)')).toHaveValue('12 Quay Street');
      await close();
      await expect.poll(() => dialog().elements()).toHaveLength(0);
      await expect.element(opener()).toHaveFocus();
    }
    expect(done).toEqual([]);
  });

  it('has the day and the time side by side, each its half; in a narrow window, one under the other', async () => {
    onTestFinished(() => page.viewport(414, 896));
    show([PLANNER]);
    await opener().click();
    const boxes = () => {
      const [where, day, time] = ['Where (optional)', 'Day', 'Time'].map((name) =>
        field(name).element().getBoundingClientRect(),
      );
      if (where === undefined || day === undefined || time === undefined) throw new Error('None.');
      return { where, day, time };
    };
    const wide = boxes();
    expect(wide.time.top).toBeCloseTo(wide.day.top, 0);
    expect(wide.time.height).toBeCloseTo(wide.day.height, 0);
    expect(wide.time.width).toBeCloseTo(wide.day.width, 0);
    expect(wide.day.left).toBeCloseTo(wide.where.left, 0);
    expect(wide.time.right).toBeCloseTo(wide.where.right, 0);

    await page.viewport(320, 896);
    const narrow = boxes();
    expect(narrow.time.top).toBeGreaterThan(narrow.day.bottom);
    expect(narrow.day.width).toBeCloseTo(narrow.where.width, 0);
    expect(narrow.time.width).toBeCloseTo(narrow.where.width, 0);
  });
});
