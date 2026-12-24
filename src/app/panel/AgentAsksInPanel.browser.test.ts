import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { FieldOption } from '../../page/snapshot/fields';
import { SidePanel } from '../SidePanel';
import type { AgentPanel, AgentShown } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';

/*
 * The agent's stop for the person's answers, asked on the panel's own cards where the panel holds
 * the form it stopped on (DESIGN 6, "The agent's stop for the person's answers"). A made-up form.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const choice = (label: string): FieldOption => ({ label, value: label, chosen: false });
const SPONSORSHIP = 'Will you now or in the future require visa sponsorship?';
const SAY = 'How do you say your name?';
const LICENCE = 'Do you hold a boat licence?';
const CALLED = 'What should we call you?';

/** The run stopped for these questions, in the tab beside the panel. */
const stoppedFor = (...fields: { id: string; words: string }[]): AgentShown => {
  const [first, ...rest] = fields;
  if (first === undefined) throw new Error('A stop names a field.');
  return {
    title: TITLE,
    tabId: 7,
    state: { is: 'ended', lines: [], ending: { why: 'asked', ask: { fields: [first, ...rest] } } },
  };
};

/** The agent as the panel follows it, stopped so in the form's frame, with what was pressed kept. */
function agentAt(shown: AgentShown, pressed: string[]): AgentPanel {
  const { state } = shown;
  const ask = state.is === 'ended' && state.ending.why === 'asked' ? state.ending.ask : undefined;
  const ids = ask !== undefined && 'fields' in ask ? ask.fields.map(({ id }) => id) : [];
  return {
    shown: () => shown,
    subscribe: () => () => undefined,
    apply: () => undefined,
    again: () => undefined,
    carryOn: () => pressed.push('carry on'),
    stop: () => undefined,
    notAllowed: () => undefined,
    back: () => pressed.push('back'),
    asked: () => ({ tabId: 7, frame: 'board', ids }),
    show: (id) => {
      pressed.push(`show ${id}`);
      return Promise.resolve(true);
    },
    put: () => undefined,
    tookOut: () => undefined,
  };
}

/** The side panel beside a form the run stopped on, before the panel holds it. */
async function beside(shown: AgentShown) {
  const made = panel([
    field('e1', 'First name'),
    field('e2', 'Email', { kind: 'email' }),
    field('e3', SPONSORSHIP, { kind: 'choice', options: [choice('Yes'), choice('No')] }),
    field('e4', SAY),
    field('e5', LICENCE, { kind: 'choice', options: [choice('Yes'), choice('No')] }),
    // Something is in it already, so the panel has no card for it.
    field('e6', CALLED, { value: 'Tem' }),
  ]);
  const pressed: string[] = [];
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(
      createElement(SidePanel, {
        application: made.app,
        agent: agentAt(shown, pressed),
        onAddResume: () => undefined,
      }),
    );
  });
  await settled();
  return { ...made, pressed };
}

const card = () => page.getByRole('region', { name: /^One for you/ });

describe('the agent’s stop for the person’s answers, on the panel’s cards', () => {
  it('asks each question it stopped on, on the form’s own cards, puts each answer in, then asks to go on', async () => {
    const shown = stoppedFor({ id: 'e4', words: SAY }, { id: 'e5', words: LICENCE });
    const { app, fields, pressed } = await beside(shown);
    // Until the panel has read the form as the run left it, nothing to press.
    await expect.element(page.getByText('It needs you for 2 questions.')).toBeVisible();
    await expect.element(card()).not.toBeInTheDocument();

    app.hold({ tabId: 7, frame: 'board', ids: ['e4', 'e5'] });
    await settled();

    await expect.element(page.getByText('It needs you for 2 questions.')).toBeVisible();
    await expect.element(page.getByRole('button', { name: 'Show me' })).not.toBeInTheDocument();
    // The line is only heard, so the bar is as near the head's line as in the form's view.
    const line = page.getByRole('heading', { level: 1 }).element().closest('header');
    const bar = page.getByRole('list', { name: 'The form’s sections' }).element();
    expect(
      bar.getBoundingClientRect().top - (line?.getBoundingClientRect().bottom ?? Number.NaN),
    ).toBeCloseTo(8, 0);
    await userEvent.fill(card().getByLabelText(SAY), 'AY-oh-mee-deh');
    await userEvent.click(card().getByRole('button', { name: 'Fill it in' }));
    await expect.poll(() => fields.find(({ id }) => id === 'e4')?.value).toBe('AY-oh-mee-deh');

    // A few choices, each a button to press, as a fill's card has them.
    await userEvent.click(card().getByRole('button', { name: 'No', exact: true }));
    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe('No');

    // Never the question it didn't stop on.
    await expect.element(card().getByText('Go on with the application?')).toBeVisible();
    // Its own card asks now, so the head stays folded, and the line says what the card is for.
    const said = page.getByText('Your answers are in.').element();
    expect(said.parentElement?.getBoundingClientRect().height).toBeGreaterThan(10);
    const name = page.getByRole('heading', { level: 1 }).element();
    expect(getComputedStyle(name).fontSize).toBe('14px');
    await expect.element(page.getByText(SPONSORSHIP)).not.toBeInTheDocument();
    await userEvent.click(card().getByRole('button', { name: 'Carry on' }));
    expect(pressed).toEqual(['carry on']);
  });

  it('names a question skipped for the page on its card to go on, with “Show me”', async () => {
    const { app, pressed } = await beside(stoppedFor({ id: 'e4', words: SAY }));
    app.hold({ tabId: 7, frame: 'board', ids: ['e4'] });
    await settled();

    await expect.element(page.getByText('It needs you for a question.')).toBeVisible();
    await userEvent.click(card().getByRole('button', { name: 'Skip' }));

    await expect.element(card().getByText('Answered it on the page?')).toBeVisible();
    await expect.element(page.getByText('It needs you for a question on the page.')).toBeVisible();
    await expect.element(card().getByRole('listitem').getByText(`“${SAY}”`)).toBeVisible();
    await userEvent.click(card().getByRole('button', { name: 'Show me' }));
    expect(pressed).toEqual(['show e4']);
  });

  it('names a question it stopped on that no card asks, as its field already holds something', async () => {
    const { app, fields, pressed } = await beside(
      stoppedFor({ id: 'e4', words: SAY }, { id: 'e6', words: CALLED }),
    );
    app.hold({ tabId: 7, frame: 'board', ids: ['e4', 'e6'] });
    await settled();

    await expect.element(page.getByText('It needs you for 2 questions.')).toBeVisible();
    await userEvent.fill(card().getByLabelText(SAY), 'AY-oh-mee-deh');
    await userEvent.click(card().getByRole('button', { name: 'Fill it in' }));
    await expect.poll(() => fields.find(({ id }) => id === 'e4')?.value).toBe('AY-oh-mee-deh');

    await expect.element(card().getByText('Answered it on the page?')).toBeVisible();
    await expect.element(page.getByText('It needs you for a question on the page.')).toBeVisible();
    await expect.element(card().getByRole('listitem').getByText(`“${CALLED}”`)).toBeVisible();
    await userEvent.click(card().getByRole('button', { name: 'Show me' }));
    expect(pressed).toEqual(['show e6']);
  });
});
