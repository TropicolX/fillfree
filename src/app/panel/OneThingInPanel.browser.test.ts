import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { BankEntry } from '../../bank/entry';
import { Profile } from '../../profiles/profile';
import { SidePanel } from '../SidePanel';
import { field, panel, PERSON, settled } from './application-world';

/*
 * Ask only what's missing (SPEC 4.14), in the side panel beside a made-up employer's form: one
 * question against a full bank, a bank missing one piece and an empty bank gets a draft, one tap
 * question and the capture card.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const DISAGREED = 'Tell us about a time you disagreed with a teammate.';

/** A made-up deck officer, with one job on the resume. */
const DECK_OFFICER = (): typeof PERSON => ({
  ...PERSON,
  profile: Profile.parse({
    ...PERSON.profile,
    experience: [
      {
        id: 'j2',
        company: 'Harbour Ferries',
        title: 'Deck officer',
        start: '2019-09',
        current: true,
      },
    ],
  }),
});

/** Their story of a disagreement, kept with where it happened, or without as `where` says. */
const story = (where: BankEntry['where']) =>
  BankEntry.parse({
    id: 'story-7',
    createdAt: 1,
    updatedAt: 1,
    shelf: 'stories',
    profileId: null,
    label: 'Swapped the ferry rota',
    where,
    words: 'The skipper wanted the night rota kept, I wanted it swapped, and we tried mine.',
    questionKinds: ['a-time-when', 'disagreement'],
  });

const WRITTEN =
  'At Harbour Ferries the skipper and I disagreed on the night rota, so we tried mine.';

const FULL = [story({ kind: 'job', name: 'Harbour Ferries' })];
const MISSING_ONE = [story(null)];

/** The side panel beside a form whose one open question the form requires, run, with the bank. */
async function asked(bank: BankEntry[]) {
  const made = panel(
    [field('e1', 'First name'), field('e5', DISAGREED, { kind: 'longText', required: true })],
    DECK_OFFICER(),
  );
  made.world.bank = bank;
  // They have an AI, and its draft of the story is this.
  made.world.hasAi = true;
  made.world.written = { ok: true, words: WRITTEN, broken: [] };
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(SidePanel, { application: made.app, onAddResume: () => undefined }));
  });
  await settled();
  await made.app.fill();
  await expect.element(page.getByRole('heading', { level: 2, name: DISAGREED })).toBeVisible();
  return made;
}

const DRAFTED = 'Your AI wrote this. Change anything before you fill it in.';
const box = () => page.getByRole('textbox');

describe('asking only what’s missing', () => {
  it('drafts the answer from a full bank, for them to approve, with no card', async () => {
    await asked(FULL);
    await expect.element(page.getByText(DRAFTED)).toBeVisible();
    await expect.element(box()).toHaveValue(WRITTEN);
    await expect.element(page.getByText('Which comes to mind?')).not.toBeInTheDocument();
    await expect.element(page.getByText('Where was it?')).not.toBeInTheDocument();
  });

  it('asks one tap question where the bank is missing one piece, then drafts the answer', async () => {
    const made = await asked(MISSING_ONE);
    await expect
      .element(page.getByText('I can write this from your story “Swapped the ferry rota”.'))
      .toBeVisible();
    await expect.element(page.getByRole('group', { name: 'Where was it?' })).toBeVisible();
    await expect.element(box()).not.toBeInTheDocument();

    await userEvent.click(page.getByRole('button', { name: 'Harbour Ferries', exact: true }));
    expect(made.world.settled).toEqual([
      ['story-7', { where: { kind: 'job', name: 'Harbour Ferries' } }],
    ]);
    await expect.element(page.getByText(DRAFTED)).toBeVisible();
    await expect.element(box()).toHaveValue(WRITTEN);
    await expect.element(box()).toHaveFocus();
  });

  it('opens the capture card for its kind where the bank has nothing', async () => {
    await asked([]);
    await expect.element(page.getByText('Which comes to mind?')).toBeVisible();
    await expect.element(page.getByText('Where was it?')).not.toBeInTheDocument();
    await expect.element(page.getByText(DRAFTED)).not.toBeInTheDocument();
  });
});
