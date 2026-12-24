import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import type { AddingPeople, Opened } from './adding-people';
import type { Application, Seen } from './application';
import type { LinkedInUse, UsedOn } from './linkedin-use';
import type { Saving } from './saving';

/*
 * The panel's LinkedIn states explain themselves until the person has used them once: the job
 * page's sentence until they've read a form or saved a job there, the person page's until they've
 * added someone. Each use is kept, and shows on their next visit, not under them.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const JOB_PAGE = 'https://www.linkedin.com/jobs/view/4100000000/';
const OTHER_JOB = 'https://www.linkedin.com/jobs/view/4100000001/';
const AMA = 'https://www.linkedin.com/in/ama-mensah/';

/** The panel's side of the page, seeing what it's given until `see` says otherwise. */
function beside(first: Seen) {
  let seen = first;
  const listeners = new Set<() => void>();
  const application = {
    seen: () => seen,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    start: () => () => undefined,
    stop: () => undefined,
    readHere: () => Promise.resolve(),
  } as unknown as Application;
  const see = (next: Seen) => {
    flushSync(() => {
      seen = next;
      for (const listener of listeners) listener();
    });
  };
  return { application, see };
}

/** Nothing kept, and each save left waiting. */
const saving: Saving = {
  keptAt: () => Promise.resolve(undefined),
  keepWhy: () => Promise.resolve(true),
  whyAt: () => Promise.resolve(undefined),
  save: () => new Promise(() => undefined),
};

/** Two applications to add Ama to, and each add answered at once. */
const FERRY = { id: 'a1', named: 'Deck Officer at Island Lines', contacts: 0 };
const FREIGHT = { id: 'a2', named: 'Cargo Planner at Northwind Freight', contacts: 0 };
const OPENED: Extract<Opened, { is: 'card' }> = {
  is: 'card',
  person: { name: 'Ama Mensah', headline: 'Second Officer at Island Lines' },
  address: AMA,
  to: [FERRY, FREIGHT],
  chosen: FERRY,
};
const peopleOf = (to = OPENED.to): AddingPeople => ({
  beside: () => Promise.resolve({ to }),
  open: () => Promise.resolve(OPENED),
  add: () => Promise.resolve({ is: 'added', contactId: 'c1' }),
  takeOff: () => Promise.resolve(true),
});

/** Their use as it's kept, each read answered when `answer` says where it's held. */
function useOf(used: readonly UsedOn[], { held = false } = {}) {
  const kept = new Set(used);
  const waiting: (() => void)[] = [];
  const use: LinkedInUse = {
    used: (on) =>
      held
        ? new Promise((answer) => {
            waiting.push(() => {
              answer(kept.has(on));
            });
          })
        : Promise.resolve(kept.has(on)),
    use: (on) => {
      kept.add(on);
      return Promise.resolve();
    },
  };
  return {
    use,
    kept,
    answer: () => {
      for (const each of waiting.splice(0)) each();
    },
  };
}

const draw = (at: string, linkedIn: LinkedInUse, people: AddingPeople = peopleOf()) => {
  const { application, see } = beside({ is: 'ask', tabId: 7, page: at });
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, {
        application,
        saving,
        people,
        linkedIn,
        onAddResume: () => undefined,
      }),
    );
  });
  return { see };
};

const state = () => page.getByRole('region', { name: /^on LinkedIn, you/ });
const sentence = () => state().element().querySelector('p');
/** The card for a job not kept, once they've used it: what they can do with it, and no sentence. */
const onceUsed = () => page.getByRole('region', { name: 'fill it, or save it.' });
/** On someone's page, the state's head is its own (DESIGN, "On someone's LinkedIn page"). */
const person = () => page.getByRole('region', { name: 'add this person.' });
const settled = () =>
  new Promise((resolve) => {
    setTimeout(resolve, 0);
  });

describe('the panel’s LinkedIn states, once used', () => {
  it('on a job’s page, explains itself until they’ve read a form there, and keeps that they have', async () => {
    const { use, kept } = useOf([]);
    draw(JOB_PAGE, use);
    await expect.element(state()).toMatchTextContent(/Open Easy.Apply on the job, then press/);

    await userEvent.click(page.getByRole('button', { name: 'Read Easy Apply' }));
    expect([...kept]).toEqual(['job']);
    // Not under them: the sentence stays on this page.
    expect(sentence()).not.toBeNull();
  });

  it('on the next job’s page after a use, no sentence, not even while it’s read again', async () => {
    const { use, answer } = useOf([], { held: true });
    const { see } = draw(JOB_PAGE, use);
    answer();
    await expect.element(state()).toMatchTextContent(/Open Easy.Apply on the job, then press/);
    await userEvent.click(page.getByRole('button', { name: 'Save this job' }));
    expect(sentence()).not.toBeNull();

    // The next page's read is left waiting: the use made here is known without it.
    see({ is: 'ask', tabId: 7, page: OTHER_JOB });
    await expect
      .element(onceUsed())
      .toMatchTextContent(/^fill it, or save it\.Read Easy ApplySave this job$/);
  });

  it('on the next job’s page after a use in another window, no sentence', async () => {
    const { use, kept } = useOf([]);
    const { see } = draw(JOB_PAGE, use);
    await expect.element(state()).toMatchTextContent(/Open Easy.Apply on the job, then press/);

    kept.add('job');
    see({ is: 'ask', tabId: 7, page: OTHER_JOB });
    await expect
      .element(onceUsed())
      .toMatchTextContent(/^fill it, or save it\.Read Easy ApplySave this job$/);
  });

  it('on a job’s page, keeps a save as a use too', async () => {
    const { use, kept } = useOf([]);
    draw(JOB_PAGE, use);
    await userEvent.click(page.getByRole('button', { name: 'Save this job' }));
    expect([...kept]).toEqual(['job']);
  });

  it('on a job’s page once used: the line and its buttons, no sentence', async () => {
    const { use } = useOf(['job']);
    const { see } = draw(JOB_PAGE, use);
    await expect
      .element(onceUsed())
      .toMatchTextContent(/^fill it, or save it\.Read Easy ApplySave this job$/);

    // With no job open there's nothing to save, so it doesn't say so.
    see({ is: 'ask', tabId: 7, page: 'https://www.linkedin.com/feed/' });
    await expect
      .element(state())
      .toMatchTextContent(/^on LinkedIn, you start it\.Read Easy Apply$/);
  });

  it('shows nothing until it knows, so the sentence never shows and goes', async () => {
    const { use, answer } = useOf(['job'], { held: true });
    draw(JOB_PAGE, use);
    await settled();
    expect(document.body.textContent).not.toContain('on LinkedIn');
    expect(onceUsed().elements()).toHaveLength(0);
    answer();
    await expect.element(onceUsed()).toBeVisible();
  });

  it('on someone’s page, explains itself until they’ve added someone, and keeps that they have', async () => {
    const { use, kept } = useOf(['job']);
    draw(AMA, use);
    await expect
      .element(person())
      .toMatchTextContent(/Their name and headline are read only when you press/);

    await userEvent.click(page.getByRole('button', { name: 'Add to an application' }));
    await userEvent.click(page.getByRole('button', { name: 'Add them' }));
    await expect.element(page.getByText(/^Added\. That’s your first contact on/)).toBeVisible();
    expect([...kept].sort()).toEqual(['job', 'person']);
  });

  it('on someone’s page once used: the line and its button, no sentence, unless there’s nothing to add them to', async () => {
    const { use } = useOf(['person']);
    draw(AMA, use);
    await expect.element(page.getByRole('button', { name: 'Add to an application' })).toBeVisible();
    expect(person().element().querySelector('p')).toBeNull();

    // With nothing to add them to, it still says why, however often they've added someone.
    root?.unmount();
    document.body.replaceChildren();
    draw(AMA, use, peopleOf([]));
    await expect
      .element(person())
      .toMatchTextContent(/Save a job, and you can add the people you find here to it\./);
  });

  it('on someone’s page once used, with one application, says which the press adds them to', async () => {
    const { use } = useOf(['person']);
    draw(AMA, use, peopleOf([FERRY]));
    await expect
      .element(person())
      .toMatchTextContent(
        /^add this person\.They’d be a contact on Deck Officer at Island Lines\.Add them$/,
      );
  });
});
