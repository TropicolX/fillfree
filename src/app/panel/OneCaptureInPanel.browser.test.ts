import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Field } from '../../page/snapshot/fields';
import { SidePanel } from '../SidePanel';
import { field, panel, settled } from './application-world';
import { fromMenu } from './more-menu.fixture';

/*
 * At most one new capture an application (SPEC 4.14), in the side panel beside a made-up
 * employer's form: three questions the bank has nothing for open one capture card; a card left
 * half done still feeds a draft; a kind they turned off isn't asked about again.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const DRILL = 'How do you approach a safety drill?';
const WINTER = 'What do you think about night crossings in winter?';

const open = (id: string, question: string) =>
  field(id, question, { kind: 'longText', required: true });

/** The side panel beside `fields`, run, with the world as `before` sets it. */
async function beside(
  fields: Field[],
  before: (world: ReturnType<typeof panel>['world']) => void = () => undefined,
) {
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

const button = (name: string) => page.getByRole('button', { name, exact: true });
const box = (question: string) => page.getByRole('textbox', { name: question });
const heading = (question: string) => page.getByRole('heading', { level: 2, name: question });

describe('one new capture an application', () => {
  it('opens one capture card for three questions the bank has nothing for', async () => {
    await beside([
      field('e1', 'First name'),
      open('e5', DISAGREED),
      open('e6', DRILL),
      open('e7', WINTER),
    ]);

    // The first gets the story card.
    await expect.element(heading(DISAGREED)).toBeVisible();
    await expect.element(page.getByText('Which comes to mind?')).toBeVisible();
    for (let step = 1; step <= 3; step += 1) await userEvent.click(button('Skip'));
    await expect.element(box(DISAGREED)).toBeVisible();
    await userEvent.click(button('Skip'));

    // The others get their own card, each with its capture card a press away.
    for (const question of [DRILL, WINTER]) {
      await expect.element(heading(question)).toBeVisible();
      await expect.element(box(question)).toHaveValue('');
      await expect.element(button('Ask me a few questions')).toBeVisible();
      await userEvent.click(button('Skip'));
    }
  });

  it('drafts the question from a story card left half done', async () => {
    const told = 'The rota was short in the busy season and the crossings were at risk.';
    const { world } = await beside([field('e1', 'First name'), open('e5', DISAGREED)], (each) => {
      // They have an AI, and the story told goes into the bank.
      each.hasAi = true;
      each.storiesInBank = true;
    });
    // No moment picked and no place, and what they tell says nothing of their part.
    await userEvent.click(button('Skip'));
    await userEvent.click(button('Skip'));
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      told,
    );
    await userEvent.click(button('Next'));
    await expect.element(page.getByLabelText('What was your part?')).toBeVisible();
    await userEvent.click(button('Skip'));
    await expect.element(page.getByLabelText('How did it end?')).toBeVisible();
    await userEvent.click(button('Skip'));

    await expect
      .element(page.getByText('Your AI wrote this. Change anything before you fill it in.'))
      .toBeVisible();
    await expect.element(box(DISAGREED)).toHaveValue('I swapped the ferry rota round.');
    expect(world.writings.map(({ answering }) => answering.entry.words)).toEqual([told]);
  });

  it('asks nothing of a kind they turned off, after a restart too', async () => {
    const first = await beside([field('e1', 'First name'), open('e5', DISAGREED)]);
    await fromMenu('Don’t ask me for stories again');
    expect(first.world.turnedOff).toEqual(['a-time-when']);
    await expect.element(box(DISAGREED)).toBeVisible();

    // Started again, with the kind as Settings keeps it (`settings.test.ts`).
    root?.unmount();
    document.body.replaceChildren();
    await beside([field('e1', 'First name'), open('e5', DISAGREED)], (each) => {
      each.notAsked = [...first.world.turnedOff];
    });
    await expect.element(heading(DISAGREED)).toBeVisible();
    await expect.element(box(DISAGREED)).toHaveValue('');
    await expect.element(page.getByText('Which comes to mind?')).not.toBeInTheDocument();
    // Still theirs to ask for.
    await expect.element(button('Tell a story')).toBeVisible();
  });
});
