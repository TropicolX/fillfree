import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import { field, panel, settled } from './application-world';

/* The story card's payoff in the side panel, beside a made-up employer's form (SPEC 4.14, DESIGN 6). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const LED = 'Tell us about a time you took the lead on a project.';
const TOLD =
  'Three of the crew were off sick, so I rewrote the rota and in the end every crossing ran.';
const WRITTEN = 'When three of the crew were off sick, I rewrote the rota, and every crossing ran.';

/** The side panel beside a form whose one question for the person is a "time when", run. */
async function besideAForm(before: (world: ReturnType<typeof panel>['world']) => void) {
  const made = panel([
    field('e1', 'First name'),
    field('e5', LED, { kind: 'longText', required: true }),
  ]);
  // The bank keeps what the card is told, as the real one does.
  made.world.storiesInBank = true;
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

/** Tells the story card the whole story in their own words. */
async function tell() {
  await userEvent.fill(
    page.getByRole('textbox', { name: 'What was it about? In your own words' }),
    TOLD,
  );
  await userEvent.click(page.getByRole('button', { name: 'Next' }));
}

describe('the story card’s payoff in the side panel', () => {
  it('drafts the question from the story just told, names it, and fills it in', async () => {
    const { world, fields } = await besideAForm((each) => {
      each.hasAi = true;
      each.writingsHeld = [];
      each.written = { ok: true, words: WRITTEN, broken: [] };
    });

    await tell();
    await expect
      .element(page.getByRole('status').getByText('Writing it from your story…'))
      .toBeVisible();
    // The box waits empty: their words aren't put there to be swapped as they read.
    const box = page.getByRole('textbox', { name: LED });
    await expect.element(box).toHaveAttribute('readonly');
    await expect.element(box).toHaveValue('');
    await expect
      .poll(() => world.writings.map(({ answering }) => answering.question))
      .toEqual([LED]);

    for (const go of world.writingsHeld ?? []) go();
    await expect.element(box).toHaveValue(WRITTEN);
    await expect
      .element(page.getByText('From your story: Three of the crew were off sick.'))
      .toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));
    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(WRITTEN);
    expect(world.writings).toHaveLength(1);
  });

  it('offers the story as they told it without an AI, and its opening said once', async () => {
    const { world } = await besideAForm((each) => {
      each.hasAi = false;
    });

    await tell();
    await expect
      .element(page.getByText('Your story is in the box. Change it, or fill it in as it is.'))
      .toBeVisible();
    await expect.element(page.getByRole('textbox', { name: LED })).toHaveValue(TOLD);
    // Named by its first clause, the story has no line under the box to say it again: the one
    // over the box says it's theirs.
    await expect.element(page.getByText(/^From your story/)).not.toBeInTheDocument();
    expect(world.writings).toEqual([]);
  });
});
