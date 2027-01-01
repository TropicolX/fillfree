import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { NoAiChoice } from '../../companies/no-ai-choice';
import { SidePanel } from '../SidePanel';
import type { AgentPanel } from './agent-panel';
import { field, panel, settled, TITLE } from './application-world';

/*
 * An employer that asks for no AI, in the side panel (SPEC 2.4; DESIGN 6): the warning over the
 * card until they choose, then one line with "Change". A made-up employer's form and posting.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const ADDRESS = 'https://jobs.example/harbourline/deck-officer';
const RULE = 'Please do not use AI tools to write your answers.';
const GAP = 'Please explain any gaps in your employment history.';
const UNTIL = 'Until you choose, fillfree asks your AI nothing here.';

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

/** The side panel beside a form at a posting that asks for no AI, with an AI connected. */
async function beside({ company = true, chose }: { company?: boolean; chose?: NoAiChoice } = {}) {
  const form = [
    field('e1', 'First name'),
    field('e6', GAP, { kind: 'longText', limits: { maxLength: 600 } }),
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
  made.world.noAiSaid[ADDRESS] = RULE;
  if (chose !== undefined) made.world.noAiChosen['Harbour Ferries'] = chose;
  made.world.hasAi = true;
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

const warning = (name = 'Harbour Ferries asks you not to use AI') =>
  page.getByRole('region', { name });
const card = () => page.getByRole('region', { name: /^One for you/ });
const apply = () => page.getByRole('button', { name: 'Fill and answer with my AI' });

describe('an employer that asks for no AI, in the side panel', () => {
  it('quotes the employer over the card, offers both choices, and asks their AI nothing meanwhile', async () => {
    await beside();

    await expect.element(warning().getByRole('blockquote')).toHaveTextContent(`“${RULE}”`);
    await expect.element(warning().getByText(UNTIL)).toBeVisible();
    await expect
      .element(warning().getByText('fillfree remembers this for Harbour Ferries.'))
      .toBeVisible();
    await expect
      .element(warning().getByRole('button', { name: 'Write my own answers' }))
      .toBeVisible();
    await expect.element(warning().getByRole('button', { name: 'Use my AI anyway' })).toBeVisible();
    const after = warning().element().compareDocumentPosition(card().element());
    expect(after & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // It doesn't take the keyboard as it shows: nothing was pressed.
    await expect.element(warning().getByRole('heading')).not.toHaveFocus();
    // The card keeps the keyboard, and offers no tone while their AI is held.
    await expect
      .element(card().getByRole('button', { name: 'Make it brief and positive' }))
      .not.toBeInTheDocument();
  });

  it('says what they chose in one line once they write their own, which takes the keyboard', async () => {
    const { world } = await beside();

    await warning().getByRole('button', { name: 'Write my own answers' }).click();

    const line = page.getByText(
      'Harbour Ferries asks you not to use AI, so fillfree asks yours nothing here.',
    );
    await expect.element(line).toHaveFocus();
    await expect.element(warning()).not.toBeInTheDocument();
    expect(world.noAiKept).toEqual([['Harbour Ferries', 'myself']]);
  });

  it('lets their AI write once they choose it, and brings both choices back at “Change”', async () => {
    const { world } = await beside();

    await warning().getByRole('button', { name: 'Use my AI anyway' }).click();
    const line = page.getByText(
      'Harbour Ferries asks you not to use AI. You chose to use yours here.',
    );
    await expect.element(line).toHaveFocus();
    await expect
      .element(card().getByRole('button', { name: 'Make it brief and positive' }))
      .toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Change' }));
    await expect.element(warning().getByRole('heading')).toHaveFocus();
    // Their AI is as it was until they press one, so fillfree doesn't say it's asking it nothing.
    await expect.element(warning().getByText(UNTIL)).not.toBeInTheDocument();
    await warning().getByRole('button', { name: 'Write my own answers' }).click();
    await expect
      .element(
        page.getByText(
          'Harbour Ferries asks you not to use AI, so fillfree asks yours nothing here.',
        ),
      )
      .toHaveFocus();
    expect(world.noAiKept).toEqual([
      ['Harbour Ferries', 'their-ai'],
      ['Harbour Ferries', 'myself'],
    ]);
  });

  it('says only the line where they chose at the company before', async () => {
    await beside({ chose: 'myself' });

    const line = page.getByText(
      'Harbour Ferries asks you not to use AI, so fillfree asks yours nothing here.',
    );
    await expect.element(line).toBeVisible();
    await expect.element(warning()).not.toBeInTheDocument();
    // The line didn't take the keyboard: nothing was pressed.
    await expect.element(line).not.toHaveFocus();
  });

  it('offers “Fill and answer with my AI” only once they choose their AI, as the agent is their AI at work', async () => {
    await beside();
    await expect.element(warning()).toBeVisible();
    await expect.element(apply()).not.toBeInTheDocument();

    await warning().getByRole('button', { name: 'Use my AI anyway' }).click();
    await expect.element(apply()).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Change' }));
    // Their AI is as it was until they press one.
    await expect.element(apply()).toBeVisible();
    await warning().getByRole('button', { name: 'Write my own answers' }).click();
    await expect
      .element(
        page.getByText(
          'Harbour Ferries asks you not to use AI, so fillfree asks yours nothing here.',
        ),
      )
      .toBeVisible();
    await expect.element(apply()).not.toBeInTheDocument();
  });

  it('names no company, and promises to remember nothing, where the company isn’t known', async () => {
    await beside({ company: false });

    const block = warning('This employer asks you not to use AI');
    await expect.element(block).toBeVisible();
    await expect.element(block.getByText(/fillfree remembers this/)).not.toBeInTheDocument();
  });
});
