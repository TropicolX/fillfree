import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { SidePanel } from '../SidePanel';
import { field, panel, settled } from './application-world';
import { fromMenu } from './more-menu.fixture';

/* The story card in the side panel, beside a made-up employer's form (SPEC 4.14). */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const TOLD =
  'Three of the crew were off sick, so I rewrote the rota and in the end every crossing ran.';

/** The side panel beside a form whose one question for the person is a "time when", run. */
async function besideAForm(
  fields = [
    field('e1', 'First name'),
    field('e5', DISAGREED, { kind: 'longText', required: true }),
  ],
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

describe('the story card in the side panel', () => {
  it('asks for a story first, keeps it, then offers it on the question’s own card to put in', async () => {
    const { world, fields } = await besideAForm();

    await expect.element(page.getByText('Which comes to mind?')).toBeVisible();
    // The question is the card's heading, as on the question's own card, which takes its place.
    const heading = page.getByRole('heading', { level: 2, name: DISAGREED });
    await expect.element(heading).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      TOLD,
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));

    // The story has every piece, so there are no gaps to ask about, and the card closes.
    await expect
      .element(page.getByText('Your story is in the box. Change it, or fill it in as it is.'))
      .toBeVisible();
    await expect.element(page.getByRole('textbox', { name: DISAGREED })).toHaveValue(TOLD);
    await expect.element(heading).toBeVisible();
    expect(world.stories.map(([story]) => story.words)).toEqual([TOLD]);

    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));
    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(TOLD);
  });

  it('asks the question as it always has where every step was skipped', async () => {
    const { world } = await besideAForm();

    for (let step = 1; step <= 3; step += 1) {
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    }

    await expect.element(page.getByRole('textbox', { name: DISAGREED })).toHaveValue('');
    expect(document.body.textContent).not.toContain('Your story is in the box.');
    expect(world.stories).toEqual([]);
  });

  it('puts what they told in the question’s box, writing nothing from it, where they’d rather type it', async () => {
    const told = 'The rota was short in the busy season and the crossings were at risk.';
    const { world } = await besideAForm(undefined, (made) => {
      // They have an AI, which would write the question from the story at the card's end.
      made.hasAi = true;
      made.storiesInBank = true;
    });
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      told,
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    // It says nothing of their part, so the card asks: they leave it there.
    await expect.element(page.getByLabelText('What was your part?')).toBeVisible();
    await fromMenu('I’ll type it myself');

    await expect
      .element(page.getByText('Your story is in the box. Change it, or fill it in as it is.'))
      .toBeVisible();
    await expect.element(page.getByRole('textbox', { name: DISAGREED })).toHaveValue(told);
    await expect.element(page.getByRole('heading', { level: 2, name: DISAGREED })).toHaveFocus();
    expect(world.stories.map(([story]) => story.words)).toEqual([told]);
    expect(world.writings).toEqual([]);
  });

  it('takes the keyboard where it follows a question just answered, as each card does', async () => {
    const choice = (label: string) => ({ label, value: label, chosen: false });
    await besideAForm([
      field('e1', 'First name'),
      field('e3', 'Will you now or in the future require visa sponsorship?', {
        kind: 'choice',
        options: [choice('Yes'), choice('No')],
      }),
      field('e5', DISAGREED, { kind: 'longText', required: true }),
    ]);

    await userEvent.click(page.getByRole('button', { name: /No/ }));

    await expect.element(page.getByRole('heading', { level: 2, name: DISAGREED })).toHaveFocus();
    await expect.element(page.getByText('Which comes to mind?')).toBeVisible();
  });

  it('checks the facts their AI heard, and keeps what they keep as confirmed', async () => {
    const { world } = await besideAForm(undefined, (each) => {
      each.hasAi = true;
      each.heard = ['3 of the crew off sick', 'rewrote the rota'];
    });

    await expect.element(page.getByText('Step 1 of 6', { exact: true })).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      TOLD,
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    await expect.element(page.getByText('Step 6 of 6', { exact: true })).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Remove rewrote the rota' }));
    await userEvent.click(page.getByRole('button', { name: 'These are right' }));

    await expect.element(page.getByRole('textbox', { name: DISAGREED })).toHaveValue(TOLD);
    expect(world.hearings).toEqual([TOLD]);
    expect(world.stories.at(-1)?.[0].facts).toEqual([
      { id: 'heard-1', text: '3 of the crew off sick', confirmed: true },
    ]);
  });
});
