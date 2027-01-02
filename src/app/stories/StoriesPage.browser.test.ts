import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import { BankEntry } from '../../bank/entry';
import { Job } from '../../jobs/job';
import { ApplicationRecord } from '../../tracker/record';
import '../../ui/tokens.css';
import '../../ui/base.css';
import buttons from '../../ui/components/button.module.css';
import { withMotion } from '../../ui/browser-test-motion';
import type { Live } from '../live';
import type { Stocking } from './WayIn';
import { StoriesPage } from './StoriesPage';
import type { StoryChanges } from './changes';
import { edited, FACTS_MOST, type StoryEdit } from './edited';
import { shortDay } from '../short-day';
import type { Applications } from './used-in';
import { Profile } from '../../profiles/profile';
import { expectReportIt } from '../../errors/report-it.fixture';
/** A day as the text matcher reads it, which takes its no-break spaces for spaces. */
const spaced = (day: string) => day.replace(/\u00a0/g, ' ');

/* The Stories page, over a made-up deck officer's bank as the dashboard reads it. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  history.replaceState(null, '', location.pathname + location.search);
});

const story = (id: string, over: Partial<BankEntry>) =>
  BankEntry.parse({
    id,
    createdAt: 1,
    updatedAt: 1,
    profileId: null,
    shelf: 'stories',
    ...over,
  });

/** The stories as the page reads them, changed by `set` as the bank would change them. */
function stories(first: readonly BankEntry[] | undefined) {
  let value = first;
  const listeners = new Set<() => void>();
  const read: Live<readonly BankEntry[] | undefined> = {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    value: () => value,
  };
  return {
    read,
    set: (next: readonly BankEntry[]) => {
      value = next;
      flushSync(() => {
        for (const each of listeners) each();
      });
    },
  };
}

/** Stocking up with no resume read: the list is what these tests look at. */
const NO_RESUME: Stocking = {
  profile: () => Promise.resolve(undefined),
  find: () => Promise.resolve([]),
  hear: () => Promise.resolve([]),
  keep: () => Promise.resolve(),
};

/** No applications known, as before any story is used. */
const NONE_KNOWN: Applications = {
  record: () => Promise.resolve(undefined),
  job: () => Promise.resolve(undefined),
};

/** Changes that save. */
const SAVED: StoryChanges = {
  themes: () => Promise.resolve(),
  private: () => Promise.resolve(),
  people: () => Promise.resolve(),
  exactFigures: () => Promise.resolve(),
  edit: () => Promise.resolve(),
  delete: () => Promise.resolve(),
  merge: () => Promise.resolve([]),
  restore: () => Promise.resolve(),
};

function show(
  read: Live<readonly BankEntry[] | 'unread' | undefined>,
  applications = NONE_KNOWN,
  changes = SAVED,
  stocking = NO_RESUME,
) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  flushSync(() => {
    root?.render(createElement(StoriesPage, { stories: read, stocking, applications, changes }));
  });
  return host;
}

describe('stories that can’t be read', () => {
  const UNREAD: Live<'unread'> = { subscribe: () => () => undefined, value: () => 'unread' };

  it('are said to be, in their place, with the way to try again', async () => {
    const host = show(UNREAD);
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read your stories.fillfree hasn’t deleted anything.');
    await expect.element(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    await expect.element(page.getByRole('heading', { level: 1, name: 'Stories' })).toBeVisible();
    await expect.element(page.getByText('Loading your stories')).not.toBeInTheDocument();
    // The rows that were on their way stand still under it, and aren't read out.
    expect(host.querySelectorAll('[aria-hidden="true"][class*="stopped"] span')).toHaveLength(2);
  });

  it('are said to be over a story’s own page too, with the way back', async () => {
    location.hash = '#/stories/s1';
    show(UNREAD);
    await expect
      .element(page.getByRole('heading', { name: 'fillfree couldn’t read your stories.' }))
      .toBeVisible();
    await expect.element(page.getByText('That story isn’t here')).not.toBeInTheDocument();
    await page.getByRole('link', { name: 'Back to your stories' }).click();
    expect(location.hash).toBe('#/stories');
  });
});

describe('the Stories page', () => {
  it('lists each story kept, as read, with where it happened, its facts and uses counted, and the questions it’s on', async () => {
    show(
      stories([
        story('s2', {
          label: 'Crossed in fog',
          where: { kind: 'job', name: 'Harbour Ferries' },
          facts: [
            { id: 'f1', text: 'two engines down', confirmed: true },
            { id: 'f2', text: 'brought 40 people in', confirmed: true },
          ],
          questionKinds: ['a-time-when', 'helping', 'lead'],
          uses: [{ applicationId: 'a1', at: 1 }],
        }),
        story('s1', { facts: [{ id: 'f1', text: 'ran 4 night crossings', confirmed: true }] }),
      ]).read,
    );
    const kept = page.getByRole('region', { name: 'Your stories 2' });
    await expect.element(kept).toBeVisible();
    const rows = kept.getByRole('listitem');
    await expect
      .element(rows.nth(0))
      .toHaveTextContent(
        'Crossed in fogHarbour Ferries · 2 facts · Used in 1 applicationTaking the lead and 1 more',
      );
    await expect.element(rows.nth(1)).toHaveTextContent('Ran 4 night crossings1 fact');
    expect(rows.all()).toHaveLength(2);
  });

  it('says there are none yet, and lists one as soon as it’s kept', async () => {
    const bank = stories([]);
    show(bank.read);
    await expect
      .element(
        page.getByText('None yet. Stories you keep above, or in the side panel, show up here.'),
      )
      .toBeVisible();
    await expect.element(page.getByRole('region', { name: 'Your stories' })).toBeVisible();

    bank.set([story('s1', { label: 'Crossed in fog' })]);
    const yours = page.getByRole('region', { name: 'Your stories 1' });
    await expect.element(yours.getByRole('listitem')).toHaveTextContent('Crossed in fog');
    await expect.element(page.getByText(/None yet\. Stories you keep/)).not.toBeInTheDocument();
  });

  it('shows it’s loading until the bank is read', async () => {
    const bank = stories(undefined);
    show(bank.read);
    await expect.element(page.getByText('Loading your stories')).toHaveAttribute('role', 'status');
    bank.set([]);
    await expect.element(page.getByText('Loading your stories')).not.toBeInTheDocument();
    await expect.element(page.getByText(/None yet\. Stories you keep/)).toBeVisible();
  });
});

describe('a story seen whole', () => {
  const FOG = story('s2', {
    label: 'Crossed in fog',
    words: 'Two engines went down off the point.\nI brought her in on one.',
    where: { kind: 'job', name: 'Harbour Ferries' },
    taps: ['Everyone home safe'],
    facts: [
      { id: 'f1', text: 'two engines down', confirmed: true },
      { id: 'f2', text: 'a guess not checked', confirmed: false },
      { id: 'f3', text: 'brought 40 people in', confirmed: true },
    ],
  });
  const STARTED = story('s1', { label: 'A plan you pushed back on' });

  it('opens from its row at its own address, whole, and goes back to its row', async () => {
    show(stories([FOG, STARTED]).read);
    await page.getByRole('link', { name: 'Crossed in fog Harbour Ferries · 2 facts' }).click();

    expect(location.hash).toBe('#/stories/s2');
    const whole = page.getByRole('article', { name: 'Crossed in fog' });
    await expect.element(whole.getByRole('heading', { name: 'Crossed in fog' })).toHaveFocus();
    await expect.element(whole).toHaveTextContent(
      [
        'Back to your stories',
        'Crossed in fog',
        'Harbour Ferries',
        'All 4 parts.',
        'Edit story',
        'In your words',
        'Two engines went down off the point. I brought her in on one.',
        'Facts',
        'two engines downbrought 40 people in',
        'How it ended',
        'Everyone home safe',
        'Good for questions about',
        'Pick all that fit.',
        'A disagreementA mistakeTaking the leadLearning fastA tight deadlineSomething you’re proud ofHelping someone',
        // All four there, each ticked, and nothing to add.
        'Its four parts',
        'What was going on: it has itYour part: it has itHow it ended: it has itA number: it has it',
        'Keep private',
        'fillfree won’t use it in an answer or send it to your AI.',
        'Used in',
        'Not used yet. When fillfree uses it in an answer, the application shows here.',
        // There's another story to merge into it.
        'Told it twice?',
        'Merge another story into this one, so an answer can draw on both.',
        'Merge another story',
      ].join(''),
      { normalizeWhitespace: true },
    );
    // Only the facts they confirmed, as only they reach an answer.
    expect(whole.getByRole('region', { name: 'Facts' }).getByRole('listitem').all()).toHaveLength(
      2,
    );
    // The list and the ways in wait under it, out of sight.
    await expect
      .element(page.getByRole('region', { name: 'Your stories 2' }))
      .not.toBeInTheDocument();

    await whole.getByRole('link', { name: 'Back to your stories' }).click();
    expect(location.hash).toBe('#/stories');
    await expect.element(page.getByRole('region', { name: 'Your stories 2' })).toBeVisible();
    await expect
      .element(page.getByRole('link', { name: 'Crossed in fog Harbour Ferries · 2 facts' }))
      .toHaveFocus();
  });

  it('wraps the questions it’s good for at the width of their words, on a wide page', async () => {
    location.hash = '#/stories/s2';
    show(stories([FOG]).read).style.width = '1000px';
    const whole = page.getByRole('article', { name: 'Crossed in fog' });
    const words = whole.getByText(/^Two engines went down/);
    await expect.element(words).toBeVisible();
    const end = words.element().getBoundingClientRect().right;
    const chips = whole
      .getByRole('toolbar', { name: 'Good for questions about' })
      .getByRole('button');

    const rights = chips.elements().map((chip) => chip.getBoundingClientRect().right);
    expect(rights).toHaveLength(7);
    // Their full rows reach that width and no further (DESIGN 6, "Chips in even columns").
    expect(Math.max(...rights)).toBeCloseTo(end, 1);
  });

  it('sets who’s in it, what goes and where it went beside the rest from 1280px', async () => {
    const told = story('s3', {
      label: 'Covered the night rota',
      words: 'My manager, Priya, asked me to cover, and we saved £30k on fuel.',
    });
    location.hash = '#/stories/s3';
    await page.viewport(1_280, 900);
    try {
      show(stories([told, FOG]).read);
      const whole = page.getByRole('article', { name: 'Covered the night rota' });
      const words = whole.getByRole('heading', { name: 'In your words' });
      const pieces = whole.getByRole('heading', { name: 'Its four parts' });
      const people = whole.getByRole('heading', { name: 'People in it' });
      await expect.element(people).toBeVisible();
      const box = (found: typeof words) => found.element().getBoundingClientRect();
      // Beside the rest from its top, its four parts first, past the lead's measure and the
      // rule's room.
      expect(box(pieces).top).toBeCloseTo(box(words).top, 0);
      expect(box(pieces).left).toBeGreaterThanOrEqual(box(words).left + 540 + 2 * 32);
      expect(box(people).left).toBe(box(pieces).left);
      expect(box(people).top).toBeGreaterThan(box(pieces).bottom);
      for (const part of ['Send exact sums', 'Keep private']) {
        const { left } = box(whole.getByText(part, { exact: true }));
        expect(left).toBeGreaterThanOrEqual(box(people).left);
      }
      for (const part of ['Used in', 'Told it twice?']) {
        expect(box(whole.getByRole('heading', { name: part })).left).toBe(box(people).left);
      }

      // Under it below, in the same order.
      await page.viewport(1_279, 900);
      await expect.poll(() => box(people).left).toBe(box(words).left);
      const themes = whole.getByRole('toolbar', { name: 'Good for questions about' });
      expect(box(people).top).toBeGreaterThan(box(themes).bottom);
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('says what’s not there yet in a story only started', async () => {
    location.hash = '#/stories/s1';
    show(stories([FOG, STARTED]).read);
    const whole = page.getByRole('article', { name: 'A plan you pushed back on' });
    await expect
      .element(whole)
      .toHaveTextContent(
        'Back to your storiesA plan you pushed back on' +
          '0 of 4 parts. Tell it in your words to start.' +
          'Add to my storyorEdit story' +
          'In your wordsNot told yet.' +
          'FactsNone yet.' +
          'Good for questions aboutPick all that fit.' +
          'A disagreementA mistakeTaking the leadLearning fastA tight deadlineSomething you’re proud ofHelping someone' +
          'Its four parts' +
          'What was going on: not yetTell it in your words.' +
          'Your part: not yetSay what you did, with “I”.' +
          'How it ended: not yetSay how it turned out.' +
          'A number: not yetAdd a figure: how many, how much or how long. Rough is fine.' +
          'Keep privatefillfree won’t use it in an answer or send it to your AI.' +
          'Used inNot used yet. When fillfree uses it in an answer, the application shows here.' +
          'Told it twice?Merge another story into this one, so an answer can draw on both.' +
          'Merge another story',
      );
    // Opened at its address, not from the list: the dashboard's heading has focus, not this one.
    await new Promise(requestAnimationFrame);
    await new Promise(requestAnimationFrame);
    await expect.element(whole.getByRole('heading', { level: 2 })).not.toHaveFocus();
  });

  it('offers adding to it as its head’s white pill while it’s missing a part, then editing', async () => {
    location.hash = '#/stories/s1';
    show(stories([FOG, STARTED]).read);
    const add = page.getByRole('button', { name: 'Add to my story' });
    const edit = page.getByRole('button', { name: 'Edit story' });
    await expect.element(add).toBeVisible();
    expect(add.element().classList.contains(buttons['cta'] ?? '')).toBe(true);
    expect(edit.element().classList.contains(buttons['link'] ?? '')).toBe(true);
    // Both in its head, over its body, which starts with their words.
    expect(add.element().closest('header')).not.toBeNull();
    expect(edit.element().closest('header')).not.toBeNull();

    // A story with all four parts: nothing to add, so editing is the pill.
    location.hash = '#/stories/s2';
    await expect.element(page.getByRole('heading', { name: 'Crossed in fog' })).toBeVisible();
    await expect.element(add).not.toBeInTheDocument();
    expect(edit.element().classList.contains(buttons['cta'] ?? '')).toBe(true);
  });

  it('says how strong it is under where it happened, a segment a piece, as it changes', async () => {
    const WINTER = story('s3', {
      label: 'The winter timetable',
      words: 'The timetable slipped every winter, so I rebuilt it and we shipped it on time.',
      where: { kind: 'job', name: 'Harbour Ferries' },
    });
    const kept = stories([WINTER]);
    location.hash = '#/stories/s3';
    show(kept.read);
    const whole = page.getByRole('article', { name: 'The winter timetable' });
    const said = whole.getByText('3 of 4 parts. A number would make it stronger.');
    await expect.element(said).toBeVisible();
    // The words and the bar beside them, which stay as the story changes.
    const strength = said.element().parentElement;
    const segments = () =>
      [...(strength?.querySelectorAll('[data-state]') ?? [])].map((each) =>
        each.getAttribute('data-state'),
      );
    expect(segments()).toEqual(['done', 'done', 'done', 'upcoming']);
    // Under where it happened on the head's brand ground, as a list's head draws its progress:
    // done segments in the ground's text, how many parts in it too, the rest in its muted text.
    const where = whole.getByText('Harbour Ferries').element().getBoundingClientRect();
    expect(said.element().getBoundingClientRect().top).toBeGreaterThanOrEqual(where.bottom);
    const done = strength?.querySelector('[data-state="done"]');
    expect(done && getComputedStyle(done).backgroundColor).toBe('rgb(255, 255, 255)');
    const count = whole.getByText('3 of 4 parts.', { exact: true }).element();
    expect(getComputedStyle(count).color).toBe('rgb(255, 255, 255)');
    expect(getComputedStyle(said.element()).color).toBe('rgb(227, 230, 255)');

    // A figure they confirmed makes it whole.
    kept.set([
      { ...WINTER, facts: [{ id: 'f1', text: '12% fewer late sailings', confirmed: true }] },
    ]);
    await expect.element(whole.getByText('All 4 parts.')).toBeVisible();
    expect(segments()).toEqual(['done', 'done', 'done', 'done']);
  });

  it('keeps a way in as it was while a story is open over it', async () => {
    show(stories([FOG]).read);
    await page.getByRole('button', { name: 'Bring one in' }).click();
    await page.getByRole('menuitem', { name: 'From a letter or review' }).click();
    await page.getByRole('textbox', { name: 'Paste it here' }).fill('Dear crewing team,');

    location.hash = '#/stories/s2';
    await expect.element(page.getByRole('article', { name: 'Crossed in fog' })).toBeVisible();
    location.hash = '#/stories';
    await expect
      .element(page.getByRole('textbox', { name: 'Paste it here' }))
      .toHaveValue('Dear crewing team,');
  });

  it('shows it’s loading until the bank is read, then that a story gone isn’t there', async () => {
    location.hash = '#/stories/gone';
    const bank = stories(undefined);
    show(bank.read);
    const loading = page.getByRole('heading', { level: 2, name: 'Loading the story' });
    await expect.element(loading).toBeVisible();
    bank.set([FOG]);
    const whole = page.getByRole('article', { name: 'That story isn’t here' });
    await expect
      .element(whole)
      .toHaveTextContent('Back to your storiesThat story isn’t hereIt may have been deleted.');
    await expect.element(loading).not.toBeInTheDocument();
  });

  it('holds its title while it’s read, and keeps focus on it once it is', async () => {
    const bank = stories(undefined);
    show(bank.read);
    location.hash = '#/stories/s2';

    const loading = page.getByRole('heading', { level: 2, name: 'Loading the story' });
    await expect.element(loading).toHaveFocus();
    const held = loading.element();

    bank.set([FOG]);

    await expect
      .element(page.getByRole('heading', { level: 2, name: 'Crossed in fog' }))
      .toHaveFocus();
    expect(document.activeElement).toBe(held);
  });

  describe('the themes it’s good for', () => {
    const ON_ONE = story('s4', {
      label: 'Crossed in fog',
      questionKinds: ['a-time-when', 'disagreement'],
    });
    const chip = (name: string) =>
      page.getByRole('toolbar', { name: 'Good for questions about' }).getByRole('button', { name });

    it('shows the ones it’s on, and saves each one tapped, with the others it’s on', async () => {
      const given: [string, readonly string[]][] = [];
      location.hash = '#/stories/s4';
      show(stories([ON_ONE]).read, NONE_KNOWN, {
        ...SAVED,
        themes: (id, themes) => {
          given.push([id, themes]);
          return Promise.resolve();
        },
      });
      await expect.element(chip('A disagreement')).toHaveAttribute('aria-pressed', 'true');
      await expect.element(chip('Taking the lead')).toHaveAttribute('aria-pressed', 'false');

      await chip('Taking the lead').click();
      await expect.element(chip('Taking the lead')).toHaveAttribute('aria-pressed', 'true');
      await chip('A disagreement').click();
      await expect.element(chip('A disagreement')).toHaveAttribute('aria-pressed', 'false');
      expect(given).toEqual([
        ['s4', ['disagreement', 'lead']],
        ['s4', ['lead']],
      ]);
    });

    it('opens another story with its themes drawn still, none popping in untapped', async () => {
      await withMotion();
      const LEAD = story('s6', { label: 'Kept the timetable', questionKinds: ['lead'] });
      location.hash = '#/stories/s4';
      show(stories([ON_ONE, LEAD]).read);
      await expect.element(chip('Taking the lead')).toHaveAttribute('aria-pressed', 'false');

      location.hash = '#/stories/s6';
      const next = page.getByRole('heading', { name: 'Kept the timetable' });
      await expect.element(next).toBeVisible();
      const lead = chip('Taking the lead').element();
      expect(lead.getAttribute('aria-pressed')).toBe('true');
      const check = lead.querySelector('svg');
      expect([...lead.getAnimations(), ...(check?.getAnimations() ?? [])]).toEqual([]);
    });

    it('puts a theme back as it was, and says so, where it can’t be saved', async () => {
      location.hash = '#/stories/s4';
      show(stories([ON_ONE]).read, NONE_KNOWN, {
        ...SAVED,
        themes: () => Promise.reject(new Error('The database closed')),
      });
      await chip('A mistake').click();
      await expect
        .element(page.getByRole('alert'))
        .toHaveTextContent('fillfree couldn’t save that. Try again.');
      await expectReportIt('E101', 'stories');
      await expect.element(chip('A mistake')).toHaveAttribute('aria-pressed', 'false');
      await expect.element(chip('A disagreement')).toHaveAttribute('aria-pressed', 'true');
    });

    it('shows a change made elsewhere after a tap has saved', async () => {
      let saved = 0;
      location.hash = '#/stories/s4';
      const bank = stories([ON_ONE]);
      show(bank.read, NONE_KNOWN, {
        ...SAVED,
        themes: () => {
          saved += 1;
          return Promise.resolve();
        },
      });
      await chip('Taking the lead').click();
      await expect.poll(() => saved).toBe(1);
      // The side panel, say, gives the story another theme in place of these.
      bank.set([{ ...ON_ONE, questionKinds: ['a-time-when', 'mistake'] }]);
      await expect.element(chip('A mistake')).toHaveAttribute('aria-pressed', 'true');
      await expect.element(chip('Taking the lead')).toHaveAttribute('aria-pressed', 'false');
      await expect.element(chip('A disagreement')).toHaveAttribute('aria-pressed', 'false');
    });

    it('lets a tap that saved stand where an earlier one fails after it', async () => {
      let failFirst: (reason: Error) => void = () => undefined;
      const first = new Promise<void>((_, reject) => {
        failFirst = reject;
      });
      let calls = 0;
      location.hash = '#/stories/s4';
      show(stories([ON_ONE]).read, NONE_KNOWN, {
        ...SAVED,
        themes: () => {
          calls += 1;
          return calls === 1 ? first : Promise.resolve();
        },
      });
      await chip('Taking the lead').click();
      await chip('A mistake').click();
      await expect.poll(() => calls).toBe(2);
      failFirst(new Error('The database was busy'));
      // The second save had both taps in it, so both stay on, and nothing says it failed: checked
      // once the failure has had two frames to show.
      await expect.poll(() => first.catch(() => 'failed')).toBe('failed');
      await new Promise(requestAnimationFrame);
      await new Promise(requestAnimationFrame);
      await expect.element(chip('A mistake')).toHaveAttribute('aria-pressed', 'true');
      await expect.element(chip('Taking the lead')).toHaveAttribute('aria-pressed', 'true');
      await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    });
  });

  describe('its people and its sums', () => {
    const NAMED = story('s8', {
      label: 'Covered the night rota',
      words: 'My manager, Priya, asked me to cover. I sailed with Kemi, and we saved £30k on fuel.',
    });

    it('says who each person is, and saves each choice', async () => {
      const given: [string, unknown][] = [];
      location.hash = '#/stories/s8';
      show(stories([NAMED]).read, NONE_KNOWN, {
        ...SAVED,
        people: (id, people) => {
          given.push([id, people]);
          return Promise.resolve();
        },
      });
      await expect.element(page.getByRole('heading', { name: 'People in it' })).toBeVisible();
      await expect
        .element(
          page.getByText('fillfree says who they are in answers and to your AI, not their name.'),
        )
        .toBeVisible();
      // Their words say who Priya is; nothing says who Kemi is yet.
      await expect
        .element(page.getByRole('button', { name: /^My manager\b.*Priya/ }))
        .toBeVisible();
      await expect.element(page.getByText('It goes by their name until you choose.')).toBeVisible();
      await page.getByRole('button', { name: /Not said yet.*Kemi/ }).click();
      await page.getByRole('option', { name: 'A colleague', exact: true }).click();
      await expect.element(page.getByRole('listbox')).not.toBeInTheDocument();
      await page.getByRole('button', { name: /^My manager\b.*Priya/ }).click();
      await page.getByRole('option', { name: 'Use their name', exact: true }).click();
      expect(given).toEqual([
        ['s8', [{ name: 'Kemi', as: 'a colleague' }]],
        [
          's8',
          [
            { name: 'Kemi', as: 'a colleague' },
            { name: 'Priya', as: 'Priya' },
          ],
        ],
      ]);
    });

    it('never lists what the profile in use names, or where it happened, as a person', async () => {
      location.hash = '#/stories/s10';
      const profile = Profile.parse({
        id: 'p1',
        createdAt: 1,
        updatedAt: 1,
        name: 'Harbour work',
        contact: { fullName: 'Jo Ferris', email: 'jo.ferris@example.com' },
        experience: [{ id: 'j1', company: 'Harbour Ferries', title: 'Deckhand' }],
      });
      show(
        stories([
          story('s10', {
            label: 'Stayed on',
            words: 'I spoke to Harbour Ferries and Coastal Crossings about it.',
            where: { kind: 'job', name: 'Coastal Crossings' },
          }),
        ]).read,
        NONE_KNOWN,
        SAVED,
        { ...NO_RESUME, profile: () => Promise.resolve(profile) },
      );
      await expect.element(page.getByRole('heading', { name: 'Stayed on' })).toBeVisible();
      await expect
        .element(page.getByRole('heading', { name: 'People in it' }))
        .not.toBeInTheDocument();
    });

    it('sends its sums as told only where switched on, on a story that has one', async () => {
      const given: [string, boolean][] = [];
      location.hash = '#/stories/s8';
      show(
        stories([NAMED, story('s9', { label: 'Ran the drill', words: 'I ran the drill.' })]).read,
        NONE_KNOWN,
        {
          ...SAVED,
          exactFigures: (id, on) => {
            given.push([id, on]);
            return Promise.resolve();
          },
        },
      );
      const exact = page.getByRole('switch', { name: 'Send exact sums' });
      await expect.element(exact).not.toBeChecked();
      await expect
        .element(exact)
        .toHaveAccessibleDescription(
          'Off, fillfree tells your AI how big each sum was, as “a six-figure saving”, not the sum.',
        );
      await page.getByText('Send exact sums', { exact: true }).click();
      await expect.element(exact).toBeChecked();
      expect(given).toEqual([['s8', true]]);

      // A story with no sum, and no one named, has neither.
      location.hash = '#/stories/s9';
      await expect.element(page.getByRole('heading', { name: 'Ran the drill' })).toBeVisible();
      await expect.element(exact).not.toBeInTheDocument();
      await expect
        .element(page.getByRole('heading', { name: 'People in it' }))
        .not.toBeInTheDocument();
    });
  });

  describe('keeping it private', () => {
    const OPEN = story('s6', { label: 'Crossed in fog' });
    const keep = () => page.getByRole('switch', { name: 'Keep private' });
    // Pressed on its words, as a person does: the switch itself is drawn, its input hidden.
    const flip = () => page.getByText('Keep private', { exact: true }).click();

    it('is off for a story answers may use, and saves each flip', async () => {
      const given: [string, boolean][] = [];
      location.hash = '#/stories/s6';
      show(stories([OPEN]).read, NONE_KNOWN, {
        ...SAVED,
        private: (id, on) => {
          given.push([id, on]);
          return Promise.resolve();
        },
      });
      await expect.element(keep()).not.toBeChecked();
      await expect
        .element(keep())
        .toHaveAccessibleDescription('fillfree won’t use it in an answer or send it to your AI.');
      await flip();
      await expect.element(keep()).toBeChecked();
      await flip();
      await expect.element(keep()).not.toBeChecked();
      expect(given).toEqual([
        ['s6', true],
        ['s6', false],
      ]);
    });

    it('is on for a private one, and goes back as it was, saying so, where it can’t be saved', async () => {
      location.hash = '#/stories/s6';
      show(stories([{ ...OPEN, private: true }]).read, NONE_KNOWN, {
        ...SAVED,
        private: () => Promise.reject(new Error('The database closed')),
      });
      await expect.element(keep()).toBeChecked();
      await flip();
      await expect
        .element(page.getByRole('alert'))
        .toHaveTextContent('fillfree couldn’t save that. Try again.');
      await expect.element(keep()).toBeChecked();
    });
  });

  describe('its four parts', () => {
    // What was going on and their part, in their words: how it ended and a number to come.
    const HELM = story('s6', {
      label: 'Took the helm',
      words: 'I took the helm when the fog came in.',
    });
    const parts = () => page.getByRole('region', { name: 'Its four parts' });

    it('ticks those it has beside it, marks the first it’s missing, and says how to add each', async () => {
      location.hash = '#/stories/s6';
      show(stories([HELM]).read);
      await expect
        .element(parts())
        .toHaveTextContent(
          'Its four parts' +
            'What was going on: it has itYour part: it has it' +
            'How it ended: not yetSay how it turned out.' +
            'A number: not yetAdd a figure: how many, how much or how long. Rough is fine.',
        );
      const markers = parts()
        .getByRole('listitem')
        .elements()
        .map((line) => line.querySelector('[data-mark]'));
      expect(markers.map((marker) => marker?.getAttribute('data-mark'))).toEqual([
        'covered',
        'covered',
        'next',
        'open',
      ]);
      // The brand's code: done in its blue, the one it needs in the highlighter's yellow.
      const fill = (at: number) => {
        const marker = markers[at];
        return marker ? getComputedStyle(marker).backgroundColor : undefined;
      };
      expect(fill(0)).toBe('rgb(43, 59, 255)');
      expect(fill(2)).toBe('rgb(255, 228, 92)');
      expect(fill(3)).toBe('rgba(0, 0, 0, 0)');
    });

    it('adds to it from the end of their words, and goes back to where they were', async () => {
      const given: string[] = [];
      let now = HELM;
      const bank = stories([now]);
      location.hash = '#/stories/s6';
      show(bank.read, NONE_KNOWN, {
        ...SAVED,
        edit: (_, edit) => {
          given.push(edit.words ?? '');
          now = { ...now, ...edited(now, edit) };
          bank.set([now]);
          return Promise.resolve();
        },
      });
      const add = page.getByRole('button', { name: 'Add to my story' });
      const words = page.getByRole('textbox', { name: 'In your words', exact: true });
      await add.click();
      // In their words, at their end, to go on from.
      await expect.element(words).toHaveFocus();
      const box = words.element();
      expect(box instanceof HTMLTextAreaElement && box.selectionStart === box.value.length).toBe(
        true,
      );
      await page.getByRole('button', { name: 'Cancel' }).click();
      await expect.element(add).toHaveFocus();

      await add.click();
      await userEvent.keyboard(' We docked on time.');
      await page.getByRole('button', { name: 'Save' }).click();
      expect(given).toEqual(['I took the helm when the fog came in. We docked on time.']);
      // A number still to come: back on "Add to my story".
      await expect.element(add).toHaveFocus();
      await expect
        .poll(() => parts().element().textContent)
        .toContain('How it ended: it has itA number: not yet');

      await add.click();
      await userEvent.keyboard(' 80 aboard.');
      await page.getByRole('button', { name: 'Save' }).click();
      // All four: the button's gone, so back on "Edit story".
      await expect.element(add).not.toBeInTheDocument();
      await expect.element(page.getByRole('button', { name: 'Edit story' })).toHaveFocus();
      await expect.element(page.getByText('All 4 parts.')).toBeVisible();
    });
  });

  describe('changing it', () => {
    const FOG = story('s5', {
      label: 'Crossed in fog',
      words: 'We lost the radar halfway over.',
      facts: [
        { id: 'heard-1', text: 'two engines down', confirmed: true },
        { id: 'heard-2', text: '80 passengers aboard', confirmed: true },
      ],
    });
    const editing = (given: [string, StoryEdit][] = [], saves = true): StoryChanges => ({
      ...SAVED,
      edit: (id, edit) => {
        given.push([id, edit]);
        return saves ? Promise.resolve() : Promise.reject(new Error('The database closed'));
      },
    });
    const field = (name: string) => page.getByRole('textbox', { name, exact: true });

    it('opens on its name, and saves the name, words and facts they changed', async () => {
      const given: [string, StoryEdit][] = [];
      location.hash = '#/stories/s5';
      show(stories([FOG]).read, NONE_KNOWN, editing(given));
      await page.getByRole('button', { name: 'Edit story' }).click();
      await expect.element(field('Name')).toHaveFocus();
      await expect.element(field('Name')).toHaveValue('Crossed in fog');
      await expect.element(field('In your words')).toHaveValue('We lost the radar halfway over.');

      await field('Name').fill('Brought her in on one engine');
      await field('In your words').fill('We lost the radar, then an engine.');
      await page.getByRole('button', { name: 'Remove “two engines down”' }).click();
      // Focus goes on to the next fact's button, where it was.
      await expect
        .element(page.getByRole('button', { name: 'Remove “80 passengers aboard”' }))
        .toHaveFocus();
      await field('Add a fact').fill('a pilot boat met us');
      await userEvent.keyboard('{Enter}');
      await expect.element(field('Add a fact')).toHaveValue('');
      await expect
        .element(page.getByRole('group', { name: 'Facts' }).getByRole('list'))
        .toHaveTextContent('80 passengers aboardRemovea pilot boat met usRemove');
      // One typed and not yet added is saved too.
      await field('Add a fact').fill('docked 20 minutes late');
      await page.getByRole('button', { name: 'Save' }).click();

      expect(given).toEqual([
        [
          's5',
          {
            name: 'Brought her in on one engine',
            words: 'We lost the radar, then an engine.',
            removed: ['heard-1'],
            added: ['a pilot boat met us', 'docked 20 minutes late'],
          },
        ],
      ]);
      await expect.element(field('Name')).not.toBeInTheDocument();
      await expect.element(page.getByRole('button', { name: 'Edit story' })).toHaveFocus();
    });

    it('keeps the name it showed for one with none of its own, once the fact it’s named by goes', async () => {
      const UNNAMED = { ...FOG, label: '' };
      location.hash = '#/stories/s5';
      const bank = stories([UNNAMED]);
      show(bank.read, NONE_KNOWN, {
        ...SAVED,
        edit: (_, edit) => {
          bank.set([{ ...UNNAMED, ...edited(UNNAMED, edit) }]);
          return Promise.resolve();
        },
      });
      await page.getByRole('button', { name: 'Edit story' }).click();
      await expect.element(field('Name')).toHaveValue('Two engines down');
      await page.getByRole('button', { name: 'Remove “two engines down”' }).click();
      await page.getByRole('button', { name: 'Save' }).click();
      await expect
        .element(page.getByRole('heading', { level: 2 }))
        .toHaveTextContent('Two engines down');
      await expect
        .element(page.getByRole('region', { name: 'Facts' }))
        .toHaveTextContent('Facts80 passengers aboard');
    });

    it('leaves it as it was on Cancel or Escape, saving nothing', async () => {
      const given: [string, StoryEdit][] = [];
      location.hash = '#/stories/s5';
      show(stories([FOG]).read, NONE_KNOWN, editing(given));
      await page.getByRole('button', { name: 'Edit story' }).click();
      await field('Name').fill('Something else');
      await page.getByRole('button', { name: 'Cancel' }).click();
      await expect
        .element(page.getByRole('heading', { level: 2 }))
        .toHaveTextContent('Crossed in fog');
      await expect.element(page.getByRole('button', { name: 'Edit story' })).toHaveFocus();

      await page.getByRole('button', { name: 'Edit story' }).click();
      await expect.element(field('Name')).toHaveValue('Crossed in fog');
      await page.getByRole('button', { name: 'Remove “two engines down”' }).click();
      await userEvent.keyboard('{Escape}');
      await expect.element(field('Name')).not.toBeInTheDocument();
      await expect
        .element(page.getByRole('region', { name: 'Facts' }))
        .toHaveTextContent('Factstwo engines down80 passengers aboard');
      expect(given).toEqual([]);
    });

    it('asks for a name before saving, and saves nothing where nothing changed', async () => {
      const given: [string, StoryEdit][] = [];
      location.hash = '#/stories/s5';
      show(stories([FOG]).read, NONE_KNOWN, editing(given));
      await page.getByRole('button', { name: 'Edit story' }).click();
      await field('Name').fill('  ');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect.element(page.getByText('Give it a name.')).toBeInTheDocument();
      await expect.element(field('Name')).toHaveFocus();
      await expect.element(field('Name')).toHaveAttribute('aria-invalid', 'true');

      await field('Name').fill('Crossed in fog');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect.element(field('Name')).not.toBeInTheDocument();
      expect(given).toEqual([]);
    });

    it('saves a change once, whatever’s pressed while it’s on its way', async () => {
      const given: [string, StoryEdit][] = [];
      const kept = Promise.withResolvers<undefined>();
      location.hash = '#/stories/s5';
      show(stories([FOG]).read, NONE_KNOWN, {
        ...SAVED,
        edit: (id, edit) => {
          given.push([id, edit]);
          return kept.promise;
        },
      });
      await page.getByRole('button', { name: 'Edit story' }).click();
      await field('Name').fill('Brought her in on one engine');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect.element(page.getByRole('button', { name: 'Saving' })).toBeVisible();
      await page.getByRole('button', { name: 'Saving' }).click({ force: true });
      (field('Name').element() as HTMLTextAreaElement).form?.requestSubmit();
      expect(given).toHaveLength(1);
      kept.resolve(undefined);
      await expect.element(field('Name')).not.toBeInTheDocument();
    });

    it('keeps what they changed where it can’t be saved, and says so', async () => {
      location.hash = '#/stories/s5';
      show(stories([FOG]).read, NONE_KNOWN, editing([], false));
      await page.getByRole('button', { name: 'Edit story' }).click();
      await field('Name').fill('Brought her in on one engine');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect
        .element(page.getByRole('alert'))
        .toHaveTextContent('fillfree couldn’t save that. Try again.');
      await expectReportIt('E101', 'stories');
      await expect.element(field('Name')).toHaveValue('Brought her in on one engine');
    });

    it('stops adding facts at the most a story keeps', async () => {
      location.hash = '#/stories/s5';
      show(
        stories([
          {
            ...FOG,
            facts: Array.from({ length: FACTS_MOST }, (_, at) => ({
              id: `f${String(at)}`,
              text: `buoy ${String(at)} passed`,
              confirmed: true,
            })),
          },
        ]).read,
        NONE_KNOWN,
        editing(),
      );
      await page.getByRole('button', { name: 'Edit story' }).click();
      await expect.element(field('Add a fact')).toBeDisabled();
      await expect
        .element(page.getByText('A story keeps up to 40 facts. Remove one to add another.'))
        .toBeInTheDocument();
      await page.getByRole('button', { name: 'Remove “buoy 0 passed”' }).click();
      await expect.element(field('Add a fact')).toBeEnabled();
    });
  });

  describe('deleting it', () => {
    const FOG = story('s5', {
      label: 'Crossed in fog',
      where: { kind: 'job', name: 'Harbour Ferries' },
      facts: [{ id: 'heard-1', text: 'two engines down', confirmed: true }],
    });
    const DRILL = story('s7', {
      label: 'Ran the winter lifeboat drill',
      where: { kind: 'job', name: 'Island Lines' },
    });
    const fog = () => page.getByRole('link', { name: 'Crossed in fog Harbour Ferries · 1 fact' });
    const toasts = () => page.getByRole('region', { name: 'notifications' });

    it('deletes it from the editor, back on the list, and “Undo” puts it back with focus on it', async () => {
      const deleted: string[] = [];
      const restored: BankEntry[] = [];
      location.hash = '#/stories/s5';
      const bank = stories([FOG, DRILL]);
      show(bank.read, NONE_KNOWN, {
        ...SAVED,
        delete: (id) => {
          deleted.push(id);
          // The bank's live read leaves it out as the delete starts, as Dexie's does.
          bank.set([DRILL]);
          return Promise.resolve();
        },
        restore: (entry) => {
          restored.push(entry);
          return Promise.resolve();
        },
      });
      await page.getByRole('button', { name: 'Edit story' }).click();
      const gone: string[] = [];
      const watch = new MutationObserver(() => {
        if (document.body.textContent.includes('That story isn’t here')) gone.push('shown');
      });
      watch.observe(document.body, { childList: true, subtree: true, characterData: true });
      await page.getByRole('button', { name: 'Delete story' }).click();

      // Back on the list, on its heading, as the row it came from has gone, and never "That
      // story isn't here" on the way.
      await expect.poll(() => location.hash).toBe('#/stories');
      watch.disconnect();
      expect(gone).toEqual([]);
      expect(deleted).toEqual(['s5']);
      await expect.element(page.getByRole('heading', { name: 'Your stories 1' })).toHaveFocus();
      await expect.element(fog()).not.toBeInTheDocument();
      await expect.element(toasts()).toHaveTextContent('Story deleted.Undo');

      // "Undo" puts back the story as the bank had it, and its row takes focus once it's back.
      await toasts().getByRole('button', { name: 'Undo' }).click();
      expect(restored).toEqual([FOG]);
      await expect.element(toasts()).toHaveTextContent('It’s back.');
      bank.set([FOG, DRILL]);
      await expect.element(fog()).toHaveFocus();

      // Opened and left again, it's a story like any other: focus goes back to its row.
      await fog().click();
      await expect.poll(() => location.hash).toBe('#/stories/s5');
      await page.getByRole('link', { name: 'Back to your stories' }).click();
      await expect.element(fog()).toHaveFocus();
    });

    it('says so where “Undo” can’t put it back, and “Undo” tries again', async () => {
      const restored: BankEntry[] = [];
      let fails = true;
      location.hash = '#/stories/s5';
      const bank = stories([FOG, DRILL]);
      show(bank.read, NONE_KNOWN, {
        ...SAVED,
        delete: () => {
          bank.set([DRILL]);
          return Promise.resolve();
        },
        restore: (entry) => {
          if (fails) {
            fails = false;
            return Promise.reject(new Error('The database closed'));
          }
          restored.push(entry);
          bank.set([FOG, DRILL]);
          return Promise.resolve();
        },
      });
      await page.getByRole('button', { name: 'Edit story' }).click();
      await page.getByRole('button', { name: 'Delete story' }).click();
      await toasts().getByRole('button', { name: 'Undo' }).click();
      await expect
        .element(toasts())
        .toHaveTextContent('fillfree couldn’t put the story back. Try again. Code E105.Undo');
      expect(restored).toEqual([]);
      await expect.element(fog()).not.toBeInTheDocument();

      await toasts().getByRole('button', { name: 'Undo' }).click();
      expect(restored).toEqual([FOG]);
      await expect.element(toasts()).toHaveTextContent('It’s back.');
      await expect.element(fog()).toHaveFocus();
    });

    it('stays in the editor as it was, and says so, where it can’t be deleted', async () => {
      location.hash = '#/stories/s5';
      show(stories([FOG, DRILL]).read, NONE_KNOWN, {
        ...SAVED,
        delete: () => Promise.reject(new Error('The database closed')),
      });
      await page.getByRole('button', { name: 'Edit story' }).click();
      await page.getByRole('textbox', { name: 'Name', exact: true }).fill('Brought her in');
      await page.getByRole('button', { name: 'Delete story' }).click();
      await expect
        .element(page.getByRole('alert'))
        .toHaveTextContent('fillfree couldn’t delete it. Try again.');
      await expectReportIt('E102', 'stories');
      expect(location.hash).toBe('#/stories/s5');
      await expect
        .element(page.getByRole('textbox', { name: 'Name', exact: true }))
        .toHaveValue('Brought her in');
      await expect.element(page.getByRole('button', { name: 'Delete story' })).toBeEnabled();
      await expect.element(toasts()).not.toBeInTheDocument();
    });
  });

  describe('where it was used', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const earlier = Date.now() - 3 * DAY;
    const later = Date.now() - DAY;
    const USED = story('s3', {
      label: 'Crossed in fog',
      uses: [
        { applicationId: 'a1', at: earlier },
        { applicationId: 'a2', at: later },
      ],
    });
    const record = (id: string, over: Partial<ApplicationRecord>) =>
      ApplicationRecord.parse({
        id,
        createdAt: 1,
        updatedAt: 1,
        address: `https://jobs.example.com/apply/${id}`,
        title: '',
        by: 'panel',
        ...over,
      });
    const TRACKED = [
      record('a1', { jobId: 'j1' }),
      record('a2', { title: 'Second officer, Island Lines' }),
    ];
    const DECK = Job.parse({
      id: 'j1',
      createdAt: 1,
      updatedAt: 1,
      source: 'example',
      sourceId: 'j1',
      title: 'Deck officer',
      company: 'Harbour Ferries',
      listing: 'https://jobs.example.com/j1',
    });

    it('lists the applications it was used in once read, the latest first, each with its day', async () => {
      let read = (): void => undefined;
      const records = new Promise<void>((resolve) => {
        read = resolve;
      });
      location.hash = '#/stories/s3';
      show(stories([USED]).read, {
        record: async (id) => {
          await records;
          return TRACKED.find((each) => each.id === id);
        },
        job: (id) => Promise.resolve(id === 'j1' ? DECK : undefined),
      });
      const used = page.getByRole('region', { name: 'Used in' });
      await expect
        .element(used.getByText('Loading where it was used'))
        .toHaveAttribute('role', 'status');

      read();
      await expect
        .element(used.getByRole('list'))
        .toHaveTextContent(
          `Second officer, Island Lines${spaced(shortDay(later, Date.now()))}` +
            `Deck officer at Harbour Ferries${spaced(shortDay(earlier, Date.now()))}`,
        );
      expect(used.getByRole('listitem').all()).toHaveLength(2);
    });

    it('says when where it was used can’t be read', async () => {
      location.hash = '#/stories/s3';
      show(stories([USED]).read, {
        record: () => Promise.reject(new Error('The database closed')),
        job: () => Promise.resolve(undefined),
      });
      await expect
        .element(page.getByRole('region', { name: 'Used in' }))
        .toHaveTextContent(
          'Used infillfree couldn’t read where it was used.Try againE107 · Report it',
        );
      await expectReportIt('E107', 'stories');
    });
  });
});
