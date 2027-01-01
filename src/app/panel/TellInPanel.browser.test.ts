import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { BankEntry } from '../../bank/entry';
import type { Field } from '../../page/snapshot/fields';
import { SidePanel } from '../SidePanel';
import { field, panel, settled } from './application-world';

/*
 * A capture card asked for on a question's own card, in the side panel beside a made-up
 * employer's form (DESIGN 6, "Other ways to answer").
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const PRIORITISE = 'How do you prioritise when everything is urgent?';

/** A story of theirs on the disagreement question's theme, ready to use. */
const STORY = BankEntry.parse({
  id: 'story-7',
  createdAt: 1,
  updatedAt: 1,
  shelf: 'stories',
  profileId: null,
  label: 'Swapped the ferry rota',
  where: { kind: 'job', name: 'Harbour Ferries' },
  words: 'The ferry rota left the harbour short, so I swapped the shifts round.',
  questionKinds: ['a-time-when', 'disagreement'],
});

/** The side panel beside a form, run, after `before` sets the world. */
async function besideAForm(
  question: string,
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
) {
  const fields: Field[] = [
    field('e1', 'First name'),
    field('e5', question, { kind: 'longText', required: true }),
  ];
  const made = panel(fields);
  before(made.world);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(SidePanel, { application: made.app, onAddResume: () => undefined }));
  });
  await settled();
  await made.app.fill();
  return made;
}

describe('a capture card asked for on a question’s card', () => {
  it('opens the story card in place of a story’s draft, its question taking the keyboard', async () => {
    await besideAForm(DISAGREED, (world) => {
      world.bank = [STORY];
      world.storiesInBank = true;
      // They have an AI, which writes the draft.
      world.hasAi = true;
    });
    await expect.element(page.getByText('From your story: Swapped the ferry rota.')).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Tell a new story' }));

    await expect.element(page.getByText('Which comes to mind?')).toBeVisible();
    await expect.element(page.getByRole('heading', { level: 2, name: DISAGREED })).toHaveFocus();
  });

  it('opens the tap card again on its question after they chose to type it', async () => {
    await besideAForm(PRIORITISE);
    await expect.element(page.getByText('How do you treat it?')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'I’ll type it myself' }));
    await expect.element(page.getByRole('textbox', { name: PRIORITISE })).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Ask me a few questions' }));

    await expect.element(page.getByText('How do you treat it?')).toBeVisible();
    await expect.element(page.getByRole('heading', { level: 2, name: PRIORITISE })).toHaveFocus();
    expect(document.body.textContent).not.toContain('Tell a');
  });
});
