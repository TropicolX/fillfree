import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { onTestFinished } from 'vitest';
import type { GivenInterview } from '../../calendars/interviews-by-hand';
import type { KeptInterview } from '../../calendars/kept-interviews';
import { ShownAt } from '../../errors/Failure';
import { ApplicationRecord } from '../../tracker/record';
import type { AddedByHand } from '../../tracker/records-repository';
import type { Adding } from '../applications/AddApplication';
import type { Live } from '../live';
import shell from '../shell.module.css';
import type { InterviewsRead, Listed, Named } from './interviews-read';
import { type ByHandChanges, type InterviewChanges, InterviewsPage } from './InterviewsPage';

/* The Interviews page over a made-up board, for the tests of interviews added by hand. */

/** Saturday 12 December 2026, at 2 PM. */
export const NOW = new Date(2026, 11, 12, 14, 0).getTime();
export const PLANNER: Named = { id: 'a1', title: 'Fleet Planner', company: 'Northwind Freight' };
export const PILOT: Named = { id: 'a2', title: 'Harbour Pilot' };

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

/** One they added themselves, on an application. */
export const added = (
  uid: string,
  application: Named,
  over: Partial<KeptInterview> = {},
): Listed => ({
  interview: {
    uid,
    calendarId: 'by-hand',
    recordId: application.id,
    title: '',
    start: new Date(2026, 11, 15, 10, 0).getTime(),
    end: new Date(2026, 11, 15, 11, 0).getTime(),
    place: '',
    people: [],
    foundAt: NOW,
    ...over,
  },
  application,
  contacts: [],
});

/**
 * The page over a board that keeps what's changed of the interviews added by hand, each change
 * failing as many times first as `fail` says; `kept` answers an add of an application with one
 * already on the board.
 */
export function showByHand(
  applications: readonly Named[],
  {
    listed = [],
    fail = {},
    kept,
  }: {
    listed?: readonly Listed[];
    fail?: Partial<
      Record<'add' | 'edit' | 'delete' | 'putBack' | 'addApplication' | 'undo', number>
    >;
    kept?: Named;
  } = {},
) {
  const failing = { ...fail };
  /** What the next change waits for, where the test holds it. */
  let held = Promise.resolve();
  const board = [...applications];
  let interviews: readonly Listed[] = listed;
  const done: string[] = [];
  const given: GivenInterview[] = [];
  const read = (): InterviewsRead => ({
    listed: interviews,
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
  /** Whether what's changed is read only once the test says so. */
  let later = false;
  const tell = () => {
    value = read();
    for (const each of listeners) each();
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
    if (!later) tell();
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
  /** What was given of one, on its application. */
  const as = (one: GivenInterview, uid: string, was?: Listed): Listed => {
    const application = board.find(({ id }) => id === one.recordId);
    if (application === undefined) throw new Error('No such application.');
    given.push(one);
    return added(uid, application, { ...was?.interview, ...one });
  };
  const byHand: ByHandChanges = {
    add: (one) =>
      change('add', one.recordId, () => {
        interviews = [...interviews, as(one, 'by-hand-1')];
        return 'by-hand-1';
      }),
    edit: (uid, one) =>
      change('edit', uid, () => {
        const was = interviews.find(({ interview }) => interview.uid === uid);
        if (was === undefined) return false;
        interviews = interviews.map((each) => (each === was ? as(one, uid, was) : each));
        return true;
      }),
    delete: (uid) =>
      change('delete', uid, () => {
        const was = interviews.find(({ interview }) => interview.uid === uid);
        interviews = interviews.filter((each) => each !== was);
        return was?.interview;
      }),
    putBack: (interview) =>
      change('putBack', interview.uid, () => {
        const application = board.find(({ id }) => id === interview.recordId);
        if (application === undefined) throw new Error('No such application.');
        interviews = [...interviews, { interview, application, contacts: [] }];
      }),
  };
  const host = document.createElement('main');
  host.className = shell['headed'] ?? '';
  document.body.append(host);
  const root = createRoot(host);
  onTestFinished(() => {
    root.unmount();
    document.body.replaceChildren();
  });
  flushSync(() => {
    root.render(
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
  /** Takes one off as another tab does; `quiet`, before this page has read it. */
  const gone = (uid: string, { quiet = false } = {}) => {
    interviews = interviews.filter(({ interview }) => interview.uid !== uid);
    if (!quiet) tell();
  };
  /** Holds every change from here until the way given back is called. */
  const hold = () => {
    let release: () => void = () => undefined;
    held = new Promise((resolve) => {
      release = resolve;
    });
    return release;
  };
  /** Has the page read what's changed from here only as the way given back is called. */
  const readLater = () => {
    later = true;
    return () => {
      later = false;
      tell();
    };
  };
  return { done, given, gone, hold, readLater };
}
