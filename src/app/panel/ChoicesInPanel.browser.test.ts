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
 * The "one for you" card's choices by the question's kind (SPEC 4.14; DESIGN 6, "Other ways to
 * answer"), in the side panel beside a made-up employer's form: the bank's draft in the box, one
 * tap to another story, and the links to a capture card and to a draft from the resume.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** A made-up deck officer, whose resume speaks of rotas, crews and crossings. */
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
        highlights: [
          'Rebuilt the crew rota for 14 night crossings, cutting overtime by a third.',
          'Ran the monthly safety drills for a crew of 12.',
        ],
      },
    ],
  }),
});

const story = (id: string, label: string, words: string) =>
  BankEntry.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    shelf: 'stories',
    profileId: null,
    label,
    where: { kind: 'job', name: 'Harbour Ferries' },
    words,
    questionKinds: ['a-time-when', 'disagreement'],
  });

/** Two stories of theirs on a disagreement, both ready to use. */
const STORIES = [
  story(
    'story-7',
    'Swapped the ferry rota',
    'The skipper wanted the night rota kept, I wanted it swapped, and we tried mine for a month.',
  ),
  story(
    'story-8',
    'Split the holiday week',
    'Two of the crew disagreed over the same week off, so I talked it through and split it.',
  ),
];

/** A note of theirs on how they run a drill. */
const NOTE = BankEntry.parse({
  id: 'how-2',
  createdAt: 2,
  updatedAt: 2,
  shelf: 'how-i-work',
  profileId: 'p1',
  words: 'I walk the new crew through each drill before we run one for real.',
  questionKinds: ['how-you-work'],
});

/** The side panel beside a form with one open question, run, with the bank as given. */
async function asked(
  question: string,
  bank: BankEntry[] = [],
  before: (world: ReturnType<typeof panel>['world']) => void = (world) => {
    // They have an AI.
    world.heard = [];
  },
) {
  const made = panel(
    [field('e1', 'First name'), field('e5', question, { kind: 'longText', required: false })],
    DECK_OFFICER(),
  );
  made.world.bank = bank;
  made.world.storiesInBank = bank.some(({ shelf }) => shelf === 'stories');
  before(made.world);
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(SidePanel, { application: made.app, onAddResume: () => undefined }));
  });
  await settled();
  await made.app.fill();
  await expect.element(page.getByRole('heading', { level: 2, name: question })).toBeVisible();
  return made;
}

const link = (name: string) => page.getByRole('button', { name, exact: true });
/** The links in the card's foot, in order. */
const links = () =>
  [...(link('Skip').element().parentElement?.children ?? [])].map((each) => each.textContent);
/** The card's main button, over its links. */
const main = () => link('Skip').element().parentElement?.previousElementSibling?.textContent;

describe('the one-for-you card’s choices', () => {
  it('a time when, with stories that fit: the best one’s draft, another in one tap, or a new one', async () => {
    await asked('Tell us about a time you disagreed with a teammate.', STORIES);
    const from = page.getByText(/^From your story: /);
    await expect.element(from).toBeVisible();
    const told = [
      'From your story: Swapped the ferry rota.',
      'From your story: Split the holiday week.',
    ];
    const first = from.element().textContent;
    expect(told).toContain(first);
    expect(links()).toEqual(['Use another story', 'Tell a new story', 'Skip']);

    await userEvent.click(link('Use another story'));

    // The other story's draft, from one tap.
    await expect.poll(() => from.query()?.textContent).toBe(told.find((one) => one !== first));
  });

  it('a time when, with nothing that fits: a story, or the resume for now', async () => {
    await asked('Tell us about a time you changed how a rota worked.');
    // Over the empty box, telling one is the main button.
    expect(main()).toBe('Tell a story');
    expect(links()).toEqual(['Draft from my resume for now', 'Skip']);
    // "I'll write it" is the box itself.
    await expect.element(page.getByRole('textbox')).toBeEnabled();
  });

  it('how you work, with something they told before: its draft, or a few questions', async () => {
    await asked('How do you approach a safety drill?', [NOTE]);
    await expect
      .element(page.getByText(/^From what you told me: I walk the new crew/))
      .toBeVisible();
    expect(links()).toEqual(['Ask me a few questions', 'Skip']);
  });

  it('how you work and a skill check, with nothing: a few questions, or the resume for now', async () => {
    await asked('How do you approach a safety drill?');
    expect(main()).toBe('Ask me a few questions');
    expect(links()).toEqual(['Draft from my resume for now', 'Skip']);

    root?.unmount();
    document.body.replaceChildren();
    await asked('How proficient are you with crew rota software?');
    expect(main()).toBe('Ask me a few questions');
    expect(links()).toEqual(['Draft from my resume for now', 'Skip']);
  });

  it('why, an opinion and about you: a few questions, never the resume', async () => {
    for (const question of [
      'Why do you want to work on our night crossings?',
      'What do you think about night crossings in winter?',
      'Tell us about yourself and your crew work.',
    ]) {
      await asked(question);
      expect(main()).toBe('Ask me a few questions');
      expect(links()).toEqual(['Skip']);
      root?.unmount();
      document.body.replaceChildren();
    }
  });

  it('without an AI, never the resume', async () => {
    await asked('Tell us about a time you changed how a rota worked.', [], (world) => {
      world.heard = undefined;
    });
    expect(main()).toBe('Tell a story');
    expect(links()).toEqual(['Skip']);
  });
});
