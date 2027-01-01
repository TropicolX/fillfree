import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ownChoices } from '../../questions/choices/choices';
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

/** The line for their own words, at the first step. */
const line = () => page.getByRole('textbox', { name: 'What was it about? In your own words' });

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

    await expect.element(page.getByText('What was it about?')).toBeVisible();
    // The question is the card's heading, as on the question's own card, which takes its place.
    const heading = page.getByRole('heading', { level: 2, name: DISAGREED });
    await expect.element(heading).toBeVisible();
    await userEvent.fill(line(), TOLD);
    await userEvent.click(page.getByRole('button', { name: 'Next' }));

    // It's all told, so nothing more is asked, and the card closes.
    await expect
      .element(page.getByText('Your story is in the box. Change it, or fill it in as it is.'))
      .toBeVisible();
    await expect.element(page.getByRole('textbox', { name: DISAGREED })).toHaveValue(TOLD);
    await expect.element(heading).toBeVisible();
    expect(world.stories.map(([story]) => story.words)).toEqual([TOLD]);

    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));
    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(TOLD);
  });

  it('is answered with three taps', async () => {
    const { world, fields } = await besideAForm();
    const { about, did, ended } = ownChoices(DISAGREED);
    await userEvent.click(page.getByRole('button', { name: 'Say where it was' }));
    await userEvent.click(page.getByRole('button', { name: 'Volunteering' }));

    for (const words of [about.first[0], did.first[0], ended.first[0]])
      await userEvent.click(page.getByRole('button', { name: words }));

    const told = `${about.first[0]}. ${did.first[0]}. ${ended.first[0]}.`;
    await expect.element(page.getByRole('textbox', { name: DISAGREED })).toHaveValue(told);
    expect(world.stories.map(([story]) => [story.words, story.where?.name])).toEqual([
      [told, 'Volunteering'],
    ]);
    // The question's own card takes the keyboard from the card just done.
    await expect.element(page.getByRole('heading', { level: 2, name: DISAGREED })).toHaveFocus();
    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));
    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(told);
  });

  it('offers what their AI suggests among the first four', async () => {
    const about = 'The mate wanted to sail early and I didn’t';
    await besideAForm(undefined, (made) => {
      made.hasAi = true;
      made.moments = [
        {
          about,
          did: ['I rang the bridge', 'I asked the mate why', 'I checked the tide', 'I let it go'],
          ended: ['We sailed on time', 'We sailed late', 'The mate was right', 'We never sailed'],
        },
      ];
    });
    await userEvent.click(page.getByRole('button', { name: about }));
    await userEvent.click(page.getByRole('button', { name: 'I asked the mate why' }));
    await expect.element(page.getByRole('button', { name: 'The mate was right' })).toBeVisible();
  });

  it('says what comes of the taps, with an AI to write from them and without', async () => {
    await besideAForm();
    await expect.element(page.getByText('Three taps, and there’s your answer.')).toBeVisible();
    root?.unmount();
    document.body.replaceChildren();

    await besideAForm(undefined, (made) => {
      made.hasAi = true;
    });
    await expect.element(page.getByText('Three taps, then I’ll write it.')).toBeVisible();
  });

  it('is as they left it when they’re back from another tab', async () => {
    const { world } = await besideAForm();
    const here = world.beside;
    const { about, did } = ownChoices(DISAGREED);
    await userEvent.click(page.getByRole('button', { name: 'Say where it was' }));
    await userEvent.click(page.getByRole('button', { name: 'Volunteering' }));
    await userEvent.click(page.getByRole('button', { name: about.first[0] }));
    await userEvent.fill(page.getByRole('textbox', { name: /^What did you do/ }), 'I rang');

    world.beside = {
      is: 'application',
      tabId: 8,
      frame: 'board',
      title: 'Purser at Kelp Ferries',
      fields: [field('e5', DISAGREED, { kind: 'longText', required: true })],
    };
    world.changed();
    // The same question on another application is another story.
    await expect.element(line()).toHaveValue('');
    await expect.element(page.getByText('1 of 3')).toBeVisible();

    world.beside = here;
    world.changed();
    await expect.element(page.getByText('2 of 3')).toBeVisible();
    await expect.element(page.getByRole('textbox')).toHaveValue('I rang');
    await userEvent.click(page.getByRole('button', { name: new RegExp(about.first[0]) }));
    await expect.element(page.getByText('Volunteering')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: about.first[0] }));
    await userEvent.click(page.getByRole('button', { name: did.first[0] }));
    await expect.element(page.getByText('3 of 3')).toBeVisible();
  });

  it('is as they left it once they’ve looked back at the answer before it', async () => {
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
    await userEvent.click(page.getByRole('button', { name: ownChoices(DISAGREED).about.first[0] }));
    await userEvent.fill(page.getByRole('textbox', { name: /^What did you do/ }), 'I rang');

    await userEvent.click(page.getByRole('button', { name: 'Change my last answer' }));
    await expect.element(page.getByText('2 of 3')).not.toBeInTheDocument();
    await userEvent.click(page.getByRole('button', { name: 'Keep it' }));

    await expect.element(page.getByText('2 of 3')).toBeVisible();
    await expect.element(page.getByRole('textbox')).toHaveValue('I rang');
  });

  it('puts what they’d said in the question’s box where they say never to ask again', async () => {
    const { world } = await besideAForm();
    await userEvent.fill(line(), 'The rota was short.');
    await fromMenu('Don’t ask me for stories again');

    await expect
      .element(page.getByRole('textbox', { name: DISAGREED }))
      .toHaveValue('The rota was short.');
    expect(world.turnedOff).toEqual(['a-time-when']);
    expect(world.stories.map(([story]) => story.words)).toEqual(['The rota was short.']);
  });

  it('asks the question as it always has where it’s skipped', async () => {
    const { world } = await besideAForm();

    await userEvent.click(page.getByRole('button', { name: 'Skip' }));

    await expect.element(page.getByRole('textbox', { name: DISAGREED })).toHaveValue('');
    await expect.element(page.getByRole('heading', { level: 2, name: DISAGREED })).toHaveFocus();
    expect(document.body.textContent).not.toContain('Your story is in the box.');
    expect(world.stories).toEqual([]);
  });

  it('puts what they told in the question’s box, writing nothing from it, where they’d rather write it', async () => {
    const told = 'The rota was short in the busy season and the crossings were at risk.';
    const { world } = await besideAForm(undefined, (made) => {
      // They have an AI, which would write the question from the story at the card's end.
      made.hasAi = true;
      made.storiesInBank = true;
    });
    await userEvent.fill(line(), told);
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    // It says nothing of what they did, so the card asks: they leave it there.
    await expect.element(page.getByText('What did you do?')).toBeVisible();
    await fromMenu('I’ll write the answer myself');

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
    await expect.element(page.getByText('What was it about?')).toBeVisible();
  });
});
