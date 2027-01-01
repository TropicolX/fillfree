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

const LED = 'Tell us about a time you took the lead on a project.';
const REFIT = BankEntry.parse({
  ...STORY,
  id: 'story-9',
  label: 'led the winter refit',
  words: 'The refit had nobody running it, so I drew up the list and we finished in March.',
  questionKinds: ['a-time-when', 'lead'],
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
      each.hasAi = true;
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

  it('is there as its card comes, written while they answered the card before', async () => {
    const made = panel([
      field('e1', 'First name'),
      field('e2', 'What is your notice period?', { required: true }),
      field('e5', DISAGREED, { kind: 'longText', required: true }),
      field('e6', LED, { kind: 'longText', required: true }),
    ]);
    made.world.bank = [STORY, REFIT];
    made.world.hasAi = true;
    made.world.written = { ok: true, words: WRITTEN, broken: [] };
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    flushSync(() => {
      root?.render(
        createElement(SidePanel, { application: made.app, onAddResume: () => undefined }),
      );
    });
    const asked = () => made.world.writings.map(({ answering }) => answering.question);
    // As the form is read, before anything's pressed.
    await expect.poll(asked).toEqual([DISAGREED]);

    await made.app.fill();
    await userEvent.fill(
      page.getByRole('textbox', { name: 'What is your notice period?' }),
      '1 month',
    );
    await userEvent.click(page.getByRole('button', { name: 'Fill it in' }));
    await expect.element(page.getByRole('textbox', { name: DISAGREED })).toHaveValue(WRITTEN);
    // The one after it is written with this one up.
    await expect.poll(asked).toEqual([DISAGREED, LED]);
  });

  it('offers their story as they told it without an AI, asking nothing', async () => {
    const { world } = await besideAForm((each) => {
      each.hasAi = false;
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
      each.hasAi = true;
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
      each.hasAi = true;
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
      each.hasAi = true;
      // Nothing covers the question yet, so it gets the story card.
      each.bank = [];
    });
    await expect.element(page.getByText('What was it about?')).toBeVisible();
    const started = { words: TOLD, by: 'them' } as const;
    await made.app.typeStory({ started, did: null, ended: null }, undefined);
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
