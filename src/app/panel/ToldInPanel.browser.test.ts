import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Sent } from '../../tracker/told';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';

/*
 * What they told a company before, in the side panel (SPEC 2.4; DESIGN 6, "What you told them"):
 * one line over the card, and what each application sent held, opened from it. A made-up
 * company's form, and made-up applications sent to it.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ADDRESS = 'https://jobs.example/harbourline/deck-officer';
// Days as the browser's language says them: the test browser's is American English.
const NBSP = ' ';
const YEAR = new Date().getFullYear();
const WHY = 'Harbour Ferries runs the routes I grew up on.\n\nI’d like to keep them running.';

/** Applications sent to Harbour Ferries: one this year, one the year before. */
const LATEST: Sent = {
  title: 'Fleet Planner',
  company: 'Harbour Ferries',
  sentAt: new Date(YEAR, 0, 3, 9, 30).getTime(),
  answers: [
    { question: 'First name', answer: 'Alex' },
    { question: 'Why Harbour Ferries?', answer: WHY },
  ],
};
const EARLIER: Sent = {
  title: 'Deck Officer',
  company: 'Harbour Ferries Ltd',
  sentAt: new Date(YEAR - 1, 2, 14, 9, 30).getTime(),
  answers: [{ question: 'Notice period', answer: 'Two weeks' }],
};

/** The agent, ready to apply where the panel offers it: one state, as a store gives it. */
const READY = { state: { is: 'ready' }, title: TITLE } as const;
const agent: AgentPanel = {
  shown: () => READY,
  subscribe: () => () => undefined,
  apply: () => undefined,
  again: () => undefined,
  carryOn: () => undefined,
  stop: () => undefined,
  notAllowed: () => undefined,
  back: () => undefined,
  asked: () => undefined,
  show: () => Promise.resolve(false),
  put: () => undefined,
  tookOut: () => undefined,
};

/** The side panel beside a made-up form at Harbour Ferries, with what was sent there before. */
async function beside(sent: Sent[] | 'fails', { company = true } = {}) {
  const form = [
    field('e1', 'First name'),
    field('e6', 'What would you change about our timetable?', {
      kind: 'longText',
      limits: { maxLength: 600 },
    }),
  ];
  const made = panel(form);
  made.world.beside = {
    is: 'application',
    tabId: 7,
    frame: 'board',
    title: TITLE,
    fields: form,
    address: ADDRESS,
  };
  if (company)
    made.world.companies[ADDRESS] = { name: 'Harbour Ferries', names: ['Harbour Ferries'] };
  made.world.sentBefore = sent;
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, { application: made.app, agent, onAddResume: () => undefined }),
    );
  });
  await settled();
  await made.app.fill();
  await settled();
  return made;
}

const card = () => page.getByRole('region', { name: /^One for you/ });
const told = () => page.getByText(/^You applied to /);
const see = () => page.getByRole('button', { name: 'See what you told them' });
const hide = () => page.getByRole('button', { name: 'Hide what you told them' });

describe('what they told a company before, in the side panel', () => {
  it('says they applied there, over the card, and opens what each application held, the latest first', async () => {
    const made = await beside([LATEST, EARLIER]);

    await expect.element(told()).toHaveTextContent('You applied to Harbour Ferries twice before.');
    expect(made.world.toldAsked).toEqual([['Harbour Ferries', ADDRESS]]);
    await expect.element(card()).toBeVisible();
    const before = told().element().compareDocumentPosition(card().element());
    expect(before & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect.element(see()).toHaveAttribute('aria-expanded', 'false');
    await expect
      .element(page.getByRole('region', { name: /^Fleet Planner/ }))
      .not.toBeInTheDocument();

    const filled = [...made.world.fills];
    await see().click();

    await expect.element(hide()).toHaveAttribute('aria-expanded', 'true');
    const sent = page.getByRole('region', { name: `Fleet Planner, January${NBSP}3` });
    await expect
      .element(hide())
      .toHaveAttribute('aria-controls', sent.element().parentElement?.id ?? 'none');
    const opened = sent.element().parentElement;
    expect([...(opened?.querySelectorAll('h2') ?? [])].map((each) => each.textContent)).toEqual([
      `Fleet Planner, January${NBSP}3`,
      `Deck Officer, March${NBSP}14,${NBSP}${String(YEAR - 1)}`,
    ]);
    expect(
      sent
        .getByRole('term')
        .elements()
        .map((each) => each.textContent),
    ).toEqual(['First name', 'Why Harbour Ferries?']);
    expect(
      sent
        .getByRole('definition')
        .elements()
        .map((each) => [...each.querySelectorAll('p')].map((words) => words.textContent)),
    ).toEqual([['Alex'], WHY.split('\n\n')]);
    await expect
      .element(page.getByRole('region', { name: /^Deck Officer/ }))
      .toHaveTextContent(`Deck Officer, March 14, ${String(YEAR - 1)}Notice periodTwo weeks`);
    // Nothing here is new, and nothing goes in the form.
    expect(document.querySelector('mark')).toBeNull();
    expect(made.world.fills).toEqual(filled);

    await hide().click();
    await expect.element(see()).toHaveAttribute('aria-expanded', 'false');
    await expect.element(sent).not.toBeInTheDocument();
  });

  it('stays open as the panel looks again, and starts closed at another application', async () => {
    const made = await beside([LATEST]);
    await see().click();
    await expect.element(hide()).toBeVisible();

    made.world.changed();
    await settled();
    await expect.element(hide()).toBeVisible();

    if (made.world.beside.is === 'application') {
      made.world.beside = { ...made.world.beside, title: 'Deck Officer at Harbour Ferries' };
    }
    made.world.changed();
    await settled();
    await expect.element(see()).toBeVisible();
    await expect.element(hide()).not.toBeInTheDocument();
  });

  it('names the profile one went with, where it isn’t the one this form fills from', async () => {
    // This form fills from "Harbour work" (p1); the latest went with another.
    await beside([
      { ...LATEST, profile: { id: 'p2', name: 'Pilotage roles' } },
      { ...EARLIER, profile: { id: 'p1', name: 'Harbour work' } },
    ]);

    await expect
      .element(told())
      .toHaveTextContent(
        'You applied to Harbour Ferries twice before, once with your Pilotage roles profile.',
      );
    await see().click();
    const opened = page.getByRole('region', { name: /^Fleet Planner/ }).element().parentElement;
    expect([...(opened?.querySelectorAll('h2') ?? [])].map((each) => each.textContent)).toEqual([
      `Fleet Planner, January${NBSP}3, with your Pilotage roles profile`,
      `Deck Officer, March${NBSP}14,${NBSP}${String(YEAR - 1)}`,
    ]);
  });

  it('says the day of the one sent before, and offers nothing to open where fillfree saw no answer', async () => {
    // The record kept the board's spelling; the line says the company as this page names it.
    await beside([{ ...LATEST, company: 'harbourferries', answers: [] }]);

    await expect.element(told()).toBeVisible();
    // The matcher folds a no-break space into a space, so the line's own text is read.
    expect(told().element().textContent).toBe(`You applied to Harbour Ferries on January${NBSP}3.`);
    await expect.element(see()).not.toBeInTheDocument();
  });

  it('says nothing where none was sent there, the company isn’t known, or what was sent can’t be read', async () => {
    await beside([]);
    await expect.element(card()).toBeVisible();
    await expect.element(told()).not.toBeInTheDocument();
    root?.unmount();
    document.body.replaceChildren();

    const unknown = await beside([LATEST], { company: false });
    await expect.element(card()).toBeVisible();
    await expect.element(told()).not.toBeInTheDocument();
    expect(unknown.world.toldAsked).toEqual([]);
    root?.unmount();
    document.body.replaceChildren();

    await beside('fails');
    await expect.element(card()).toBeVisible();
    await expect.element(told()).not.toBeInTheDocument();
  });
});
