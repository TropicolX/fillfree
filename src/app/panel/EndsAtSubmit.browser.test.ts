import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { AgentElement } from '../../agent/action';
import type { AgentPage } from '../../agent/loop';
import { elementOf } from '../../agent/view';
import { scriptedProvider } from '../../ai/scripted-provider';
import type { Field } from '../../page/snapshot/fields';
import { SidePanel } from '../SidePanel';
import { agentPanel, holdWhenAsked, lookWhenOver } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';
import { endAtSubmit } from './at-the-submit';

/*
 * The agent's stop for the person's answers, dealt with to the last on the panel's cards: the run
 * is over at the form's submit, with nothing more to press (DESIGN 6, "The end, read from the
 * form"). The panel's own run, form and cards, on a made-up form with a scripted model.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const SAY = 'How do you say your name?';
const LAST = 'What did you do on your last ship?';
const FACT = 'I mentored two juniors on the night watch';
const SUBMIT: AgentElement = {
  id: 'e9',
  role: 'button',
  label: 'Submit application',
  submits: true,
};
const TWO = 'It needs you for 2 questions.';

/** The side panel beside the form, with the run stopped on both its questions at the submit. */
async function stopped(submit: AgentElement = SUBMIT) {
  const fields: Field[] = [
    field('e1', 'First name', { value: 'Linnea' }),
    field('e4', SAY),
    field('e5', LAST, { kind: 'longText' }),
  ];
  const made = panel(fields);
  made.world.answersInBank = true;
  const onPage: AgentPage = {
    read: () =>
      Promise.resolve({
        address: 'https://jobs.lever.co/practice-studio/1/apply',
        elements: [...made.fields.map((each) => elementOf(each)), submit],
      }),
    codeFirst: () => Promise.resolve(0),
    click: () => Promise.resolve({ done: true }),
    fill: () => Promise.resolve({ done: true }),
    scroll: () => Promise.resolve({ done: true }),
    goTo: () => Promise.resolve({ done: true }),
    sent: () => Promise.resolve('unknown'),
  };
  const asks = { action: 'ask_user', ids: ['e4', 'e5'], question: 'What do you say?' };
  const agent = agentPanel(() => ({
    route: () =>
      Promise.resolve({ ok: true, provider: scriptedProvider([{ value: { step: asks } }]) }),
    answers: () => Promise.resolve({ profile: undefined, saved: [], workIn: null }),
    page: () => onPage,
    mayUse: () => Promise.resolve(true),
    frame: () => 'board',
  }));
  lookWhenOver(agent, () => void made.app.again());
  holdWhenAsked(agent, made.app.hold);
  endAtSubmit(agent, made.app);
  const host = document.createElement('div');
  host.style.width = '380px';
  document.body.append(host);
  root = createRoot(host);
  // Everything the panel says as the run goes, so nothing shown for a moment is missed.
  const said: string[] = [];
  new MutationObserver(() => {
    said.push(host.textContent);
  }).observe(host, { childList: true, subtree: true, characterData: true });
  flushSync(() => {
    root?.render(
      createElement(SidePanel, { application: made.app, agent, onAddResume: () => undefined }),
    );
  });
  await settled();
  agent.apply(7, TITLE);
  await expect.element(page.getByText(TWO)).toBeVisible();
  return { ...made, agent, said };
}

const card = () => page.getByRole('region', { name: /^One for you/ });
const finish = () => page.getByRole('status').first();

describe('the last question the agent’s run stopped on, dealt with', () => {
  it('goes to the finish once each is answered or skipped, never asking whether to go on', async () => {
    const { fields, said } = await stopped();

    await userEvent.fill(card().getByLabelText(SAY), 'lin-NAY-ah');
    await userEvent.click(card().getByRole('button', { name: 'Fill it in' }));
    await expect.poll(() => fields.find(({ id }) => id === 'e4')?.value).toBe('lin-NAY-ah');
    await expect.element(card().getByRole('heading', { name: LAST })).toBeVisible();
    await userEvent.click(card().getByRole('button', { name: 'Skip' }));

    await expect.element(finish()).toMatchTextContent(/^Ready to submit\./);
    await expect
      .element(finish())
      .toMatchTextContent(new RegExp(`You left “${LAST.replace('?', '\\?')}” empty\\.`));
    await expect.element(card()).not.toBeInTheDocument();
    // The keyboard goes to the page's name, over how it ended.
    await expect.element(page.getByRole('heading', { level: 1 })).toHaveFocus();
    await expect.element(page.getByRole('button', { name: 'Back to the form' })).toBeVisible();
    for (const words of ['Go on with the application?', 'Answered it on the page?', 'Carry on']) {
      expect(said.filter((each) => each.includes(words))).toEqual([]);
    }
  });

  it('still offers to keep what their last answer told, at the finish', async () => {
    const { world } = await stopped();
    await userEvent.click(card().getByRole('button', { name: 'Skip' }));

    await userEvent.fill(card().getByLabelText(LAST), `I like the sea. ${FACT}.`);
    await userEvent.click(card().getByRole('button', { name: 'Fill it in' }));

    await expect.element(finish()).toMatchTextContent(/^Ready to submit\./);
    const offer = page.getByRole('region', { name: 'Keep this as a story?' });
    await expect.element(offer.getByRole('listitem')).toHaveTextContent(`“${FACT}”`);
    await userEvent.click(offer.getByRole('button', { name: 'Keep it' }));
    await expect.poll(() => world.stories).toHaveLength(1);
  });

  it('asks whether to go on where the page has more to come after it', async () => {
    await stopped({ id: 'e8', role: 'button', label: 'Next' });
    await userEvent.click(card().getByRole('button', { name: 'Skip' }));
    await userEvent.click(card().getByRole('button', { name: 'Skip' }));

    await expect.element(card().getByRole('button', { name: 'Carry on' })).toBeVisible();
    await expect.element(page.getByText('It needs you for 2 questions on the page.')).toBeVisible();
  });
});
