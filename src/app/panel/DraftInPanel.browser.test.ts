import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { BankEntry } from '../../bank/entry';
import { SidePanel } from '../SidePanel';
import { field, panel, settled } from './application-world';

/* A question the bank covers, drafted on its own card in the side panel (SPEC 4.14, DESIGN 6). */

let root: Root | undefined;

afterEach(() => {
  vi.restoreAllMocks();
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';
const TOLD = 'The ferry rota left the harbour short, so I swapped the shifts round.';
const WRITTEN = 'I asked the skipper to swap the night shifts, and we sailed on time.';

const STORY = BankEntry.parse({
  id: 'story-7',
  createdAt: 1,
  updatedAt: 1,
  shelf: 'stories',
  profileId: null,
  label: 'swapped the ferry rota',
  where: { kind: 'job', name: 'Harbour Ferries' },
  words: TOLD,
  questionKinds: ['a-time-when', 'disagreement'],
});

/** The side panel beside a form whose one question for the person the bank covers, run. */
async function besideAForm(before: (world: ReturnType<typeof panel>['world']) => void) {
  const made = panel([
    field('e1', 'First name'),
    field('e5', DISAGREED, { kind: 'longText', required: true }),
  ]);
  made.world.bank = [STORY];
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

describe('the draft on a question’s card in the side panel', () => {
  it('writes it from their story as the card shows, then fills in what they leave in the box', async () => {
    const { world, fields } = await besideAForm((each) => {
      each.heard = [];
      each.writingsHeld = [];
      each.written = { ok: true, words: WRITTEN, broken: [] };
    });

    await expect
      .element(page.getByRole('status').getByText('Writing it from your story…'))
      .toBeVisible();
    const box = page.getByRole('textbox', { name: DISAGREED });
    await expect.element(box).toHaveAttribute('readonly');
    // Its request goes once the bank is read again.
    await expect
      .poll(() => world.writings.map(({ answering }) => answering.entry.id))
      .toEqual(['story-7']);

    for (const go of world.writingsHeld ?? []) go();
    await expect.element(box).toHaveValue(WRITTEN);
    await expect
      .element(page.getByText('Your AI wrote this. Change anything before you fill it in.'))
      .toBeVisible();
    // Named as the Stories page names it.
    await expect.element(page.getByText('From your story: Swapped the ferry rota.')).toBeVisible();

    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));
    await expect.poll(() => fields.find(({ id }) => id === 'e5')?.value).toBe(WRITTEN);
    expect(world.writings).toHaveLength(1);
  });

  it('offers a first draft as two versions, and the one they pick is the draft, kept as their choice', async () => {
    // The short end first.
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    const { world } = await besideAForm((each) => {
      each.heard = [];
      each.twoShown = 0;
    });

    await expect.element(page.getByText('Which sounds more like you?')).toBeVisible();
    const short = 'Short sentences, 12 words or fewer.';
    const long = 'Long sentences, more than 20 words.';
    expect(world.twoWritings.map(({ versions }) => versions)).toEqual([[short, long]]);
    await expect
      .element(page.getByRole('group', { name: 'First version' }))
      .toMatchTextContent(`I ran the handover. (${short})`);
    await userEvent.click(
      page
        .getByRole('group', { name: 'Second version' })
        .getByRole('button', { name: 'Use this one' }),
    );

    const box = page.getByRole('textbox', { name: DISAGREED });
    await expect.element(box).toHaveValue(`I ran the handover. (${long})`);
    await expect.element(box).toHaveFocus();
    await expect
      .poll(() => [...document.querySelectorAll('[role="status"]')].map((each) => each.textContent))
      .toContain('I’ll write in longer sentences from now on.');
    expect(world.versionPicks).toEqual([{ sentences: 'long' }]);
    expect(world.twoShown).toBe(1);
    expect(world.writings).toEqual([]);
  });

  it('offers their story as they told it without an AI, asking nothing', async () => {
    const { world } = await besideAForm((each) => {
      each.heard = undefined;
    });

    await expect
      .element(page.getByText('Your story is in the box. Change it, or fill it in as it is.'))
      .toBeVisible();
    await expect.element(page.getByRole('textbox', { name: DISAGREED })).toHaveValue(TOLD);
    await expect.element(page.getByText('From your story: Swapped the ferry rota.')).toBeVisible();
    expect(world.writings).toEqual([]);
  });

  it('fills in a draft left as it was without offering its words to keep as a new story', async () => {
    const { fields } = await besideAForm((each) => {
      each.heard = [];
      each.written = { ok: true, words: 'I trained 3 deckhands that winter.', broken: [] };
    });

    const box = page.getByRole('textbox', { name: DISAGREED });
    await expect.element(box).toHaveValue('I trained 3 deckhands that winter.');
    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));
    await expect
      .poll(() => fields.find(({ id }) => id === 'e5')?.value)
      .toBe('I trained 3 deckhands that winter.');
    await expect.element(page.getByText('Keep this as a story?')).not.toBeInTheDocument();
  });

  it('offers an earlier form’s answer “Fill it” couldn’t put in word for word, and writes nothing', async () => {
    const { world } = await besideAForm((each) => {
      each.heard = [];
      // It names the company it was for, and this form's company has no name fillfree knows.
      each.earlier = [
        [
          DISAGREED,
          'At Harbour Ferries I asked for the night shifts to be swapped.',
          'Harbour Ferries',
        ],
      ];
    });

    await expect
      .element(
        page.getByText(
          'What you answered last time is in the box. Change it, or fill it in as it is.',
        ),
      )
      .toBeVisible();
    await settled();
    expect(world.writings).toEqual([]);
  });

  it('keeps the story as told on the story card’s question, once the bank covers it too', async () => {
    const made = await besideAForm((each) => {
      each.heard = [];
      // Nothing covers the question yet, so it gets the story card.
      each.bank = [];
    });
    await expect.element(page.getByText('Which comes to mind?')).toBeVisible();
    await made.app.keepStory({ words: TOLD });
    await made.app.closeStory();
    // The story is in the bank now, ready: a fresh look finds it covers the question.
    made.world.bank = [STORY];
    made.world.changed();
    await settled();

    await expect
      .element(page.getByText('Your story is in the box. Change it, or fill it in as it is.'))
      .toBeVisible();
    await expect.element(page.getByRole('textbox', { name: DISAGREED })).toHaveValue(TOLD);
    expect(made.world.writings).toEqual([]);
  });
});
