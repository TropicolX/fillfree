import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { Profile } from '../../profiles/profile';
import type { Unsure } from '../../resume/parse';
import type { ResumeSummary } from '../../resume/summary';
import { withMotion } from '../../ui/browser-test-motion';
import { saidOnceUndone } from '../../ui/components/undone.fixture';
import { CheckProfile, ProfileStep } from './ProfileStep';

/*
 * Setup's "check your profile" on its own, as a person changes a line in place.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

const profile = Profile.parse({
  id: 'profile-1',
  createdAt: 0,
  updatedAt: 0,
  name: 'Linnea Haverkamp',
  contact: { fullName: 'Linnea Haverkamp', email: 'linnea@example.com' },
});

const ROLE = { id: 'experience-1', company: 'Harbour Ferries', title: 'Deck officer' };

/** What the import left behind, unsure of where they live. */
const SUMMARY: ResumeSummary = {
  profileId: 'profile-1',
  fileName: 'resume.pdf',
  size: 1,
  readAt: 0,
  counts: { roles: 0, degrees: 0, skills: 0 },
  unsure: [{ field: 'contact', reason: 'No phone number was found' }],
};

function show(
  onFix: (field: string, values: Record<string, string>) => Promise<void>,
  shown: Profile = profile,
  unsure: readonly Unsure[] = [],
) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  // As setup's page gives it, so a report says it came from setting up.
  root.render(
    createElement(
      ShownAt.Provider,
      { value: { step: 'onboarding' } },
      createElement(ProfileStep, {
        profile: shown,
        unsure,
        onLooksRight: vi.fn(),
        onLater: vi.fn(),
        onFix,
        onRemove: vi.fn(),
        onTyping: vi.fn(),
      }),
    ),
  );
}

/** Opens all of what was read, where only what's doubted is shown to begin with. */
const openAll = () => page.getByRole('button', { name: /^Change something/u }).click();

describe('the profile step', () => {
  it('keeps the change open and says so, with its code, where it can’t be saved', async () => {
    const onFix = vi.fn(() => Promise.reject(new Error('The profile is locked')));
    show(onFix);
    await openAll();
    await userEvent.click(page.getByRole('button', { name: 'Edit contact details' }));
    await userEvent.fill(page.getByRole('textbox', { name: 'Phone' }), '+44 20 7946 0000');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that to your profile. Try again.');
    await expectReportIt('E127', 'onboarding');
    await expect
      .element(page.getByRole('textbox', { name: 'Phone' }))
      .toHaveValue('+44 20 7946 0000');
    expect(onFix).toHaveBeenCalledOnce();
  });

  it('only removes skills in their editor, with no way to add one', async () => {
    show(vi.fn(), Profile.parse({ ...profile, skills: [{ id: 'skill-0', name: 'Radar' }] }));
    await openAll();
    await userEvent.click(page.getByRole('button', { name: 'Edit skills' }));
    await expect.element(page.getByRole('button', { name: 'Remove Radar' })).toBeVisible();
    expect(page.getByRole('textbox', { name: 'Add a skill' }).elements()).toHaveLength(0);
  });

  it('folds a list to its first entry, with no way to add one more', async () => {
    const roles = Profile.parse({
      ...profile,
      experience: [
        { id: 'experience-1', company: 'Harbour Ferries', title: 'Deck officer' },
        { id: 'experience-2', company: 'Northwind', title: 'Deckhand' },
      ],
    });
    show(vi.fn(), roles);
    await openAll();
    await expect.element(page.getByRole('button', { name: '1 more' })).toBeVisible();
    expect(page.getByRole('button', { name: 'Add a role' }).elements()).toHaveLength(0);
  });

  it('keeps a list’s first entry in view, then the ones in doubt, and folds the rest', async () => {
    const roles = Profile.parse({
      ...profile,
      experience: [
        { id: 'experience-1', company: 'Harbour Ferries', title: 'Deck officer', current: true },
        { id: 'experience-2', company: 'Northwind', title: 'Deckhand' },
        { id: 'experience-3', company: 'Saltmarsh Ferries', title: 'Ticket clerk' },
      ],
    });
    show(vi.fn(), roles, [
      { field: 'experience.experience-2.dates', reason: 'No dates were given' },
    ]);
    await openAll();
    await expect.element(page.getByRole('button', { name: '1 more' })).toBeVisible();
    // The current role leads, as on the resume, though it's the older one that needs a look.
    expect(
      page
        .getByText(/^(Deck officer|Deckhand|Ticket clerk), /u)
        .elements()
        .map((line) => line.textContent),
    ).toEqual(['Deck officer, Harbour Ferries', 'Deckhand, Northwind']);
  });

  it('opens the card’s own edge with a line, the way on riding under it', async () => {
    show(vi.fn());
    await openAll();
    await withMotion();
    const { style } = document.documentElement;
    // Slow enough to be read on the way.
    style.setProperty('--duration-slow', '20000ms');
    onTestFinished(() => {
      style.removeProperty('--duration-slow');
    });
    const card = page.getByRole('region', { name: 'What fillfree read' });
    await expect.element(card).toBeVisible();
    const height = () => card.element().getBoundingClientRect().height;
    const before = height();
    /** What moves on an element itself, or on its edge, as its first and last frames have it. */
    const moves = (element: Element, edge?: string) =>
      element
        .getAnimations({ subtree: true })
        .map(({ effect }) => effect as KeyframeEffect)
        .filter(
          ({ target, pseudoElement }) => target === element && pseudoElement === (edge ?? null),
        )
        .map((each) => each.getKeyframes().map(({ transform, bottom }) => transform ?? bottom));

    await userEvent.click(page.getByRole('button', { name: 'Edit contact details' }));
    await expect.element(page.getByRole('textbox', { name: 'Name' })).toHaveFocus();
    const by = height() - before;
    expect(by).toBeGreaterThan(50);
    expect(moves(card.element(), '::before')).toEqual([[`${String(by)}px`, '0px']]);
    const actions = page.getByRole('button', { name: 'Continue' }).element().parentElement;
    // The growth is one height less another and the ride one place less another, so in Firefox the
    // two differ by a few thousandths of a pixel, and never the same few.
    const ride = moves(actions ?? document.body)
      .map((each) => each.map(String))
      .find(([from]) => from?.startsWith('translate(0px, '));
    expect(ride?.[1]).toBe('none');
    expect(Number.parseFloat(ride?.[0]?.split(', ')[1] ?? '')).toBeCloseTo(-by, 1);
  });

  it('draws “1 more” as quiet as the “Edit” on the line before it', async () => {
    const roles = Profile.parse({
      ...profile,
      experience: [
        { id: 'experience-1', company: 'Harbour Ferries', title: 'Deck officer' },
        { id: 'experience-2', company: 'Northwind', title: 'Deckhand' },
      ],
    });
    show(vi.fn(), roles);
    await openAll();
    const more = page.getByRole('button', { name: '1 more' });
    await expect.element(more).toBeVisible();
    const colour = (element: Element) => getComputedStyle(element).color;
    const edit = page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' });
    expect(colour(more.element())).toBe(colour(edit.element()));
    const accent = document.createElement('span');
    accent.style.color = 'var(--accent)';
    document.body.append(accent);
    expect(colour(more.element())).not.toBe(colour(accent));
  });
});

describe('“check your profile” on setup’s page', () => {
  /** The page with the profile read, and each press of "Looks right" answered by `keep`. */
  async function check(keep: () => Promise<unknown>) {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    root.render(
      createElement(CheckProfile, {
        profiles: { get: () => Promise.resolve(profile) },
        own: profile,
        summary: SUMMARY,
        bar: null,
        onLooksRight: keep,
        onLater: vi.fn(),
        missing: null,
        onFix: () => Promise.resolve(profile),
        onRemove: () => Promise.resolve(undefined),
        onRestore: () => Promise.resolve(profile),
      }),
    );
    await expect.element(looksRight()).toBeVisible();
  }
  const looksRight = () => page.getByRole('button', { name: 'Looks right' });

  it('says under “Looks right” where it can’t be kept, and keeps it at the next press', async () => {
    const keep = vi
      .fn<() => Promise<unknown>>()
      .mockRejectedValueOnce(new Error('The disk is full.'))
      .mockResolvedValue(undefined);
    await check(keep);
    await userEvent.click(looksRight());
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that to your profile. Try again.');
    await expectReportIt('E127', 'onboarding');
    await expect.element(looksRight()).toHaveFocus();
    await userEvent.click(looksRight());
    await expect.element(page.getByRole('alert')).not.toBeInTheDocument();
    expect(keep).toHaveBeenCalledTimes(2);
  });

  it('is saved once, whatever’s pressed while it’s on its way', async () => {
    const keep = vi.fn(() => new Promise(() => undefined));
    await check(keep);
    (document.activeElement as HTMLElement | null)?.blur();
    await userEvent.keyboard('{Enter}');
    await expect.element(page.getByRole('button', { name: 'Saving' })).toBeVisible();
    await userEvent.keyboard('{Enter}');
    expect(keep).toHaveBeenCalledOnce();
  });

  /** The page over `profiles`, with a role to take out and `restore` as putting it back. */
  function over(
    get: () => Promise<Profile>,
    restore: () => Promise<Profile>,
    { unsure = SUMMARY.unsure, fixed = profile, own = undefined as Profile | undefined } = {},
  ) {
    const host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
    root.render(
      createElement(CheckProfile, {
        profiles: { get },
        own,
        summary: { ...SUMMARY, unsure },
        bar: null,
        onLooksRight: () => Promise.resolve(),
        onLater: vi.fn(),
        missing: null,
        onFix: () => Promise.resolve(fixed),
        onRemove: () =>
          Promise.resolve({
            profile,
            removed: { list: 'experience' as const, entry: ROLE, index: 0 },
          }),
        onRestore: restore,
      }),
    );
  }

  it('says so where the profile can’t be read, rather than stay empty', async () => {
    over(() => Promise.reject(new Error('Closed.')), vi.fn());
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read your profile.');
    await expectReportIt('E128', 'onboarding');
    expect(looksRight().elements()).toEqual([]);
  });

  it('says so where Undo can’t put a line back, its own Undo tries again, and then it’s back', async () => {
    const whole = Profile.parse({ ...profile, experience: [ROLE] });
    const restore = vi
      .fn<() => Promise<Profile>>()
      .mockRejectedValueOnce(new Error('The disk is full.'))
      .mockResolvedValue(whole);
    over(() => Promise.resolve(whole), restore);
    await openAll();
    const edit = page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' });
    await userEvent.click(edit);
    await userEvent.click(page.getByRole('button', { name: 'Remove this role' }));
    await expect.element(page.getByText('Removed Deck officer, Harbour Ferries.')).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect
      .element(page.getByText('fillfree couldn’t put that line back. Try again. Code E717.'))
      .toBeVisible();
    expect(edit.elements()).toEqual([]);
    expect(await saidOnceUndone()).toContain('It’s back.');
    await expect.element(edit).toHaveFocus();
  });

  const title = () => page.getByRole('heading', { level: 1 });
  /** Their paper, which a screen reader skips: its words are the card's and the profile's. */
  const paper = () =>
    [...document.querySelectorAll('[data-theme="light"][aria-hidden="true"]')]
      .map((sheet) => sheet.textContent)
      .join(' ');

  it('counts what to check, shows only that, and has all of it a press away', async () => {
    const whole = Profile.parse({
      ...profile,
      experience: [ROLE, { id: 'experience-2', company: 'Northwind', title: 'Deckhand' }],
    });
    over(() => Promise.resolve(whole), vi.fn(), {
      unsure: [{ field: 'experience.experience-2.dates', reason: 'No dates were given' }],
    });
    await expect.element(title()).toHaveTextContent('check this 1.');
    const card = page.getByRole('region', { name: 'What fillfree read' });
    await expect.element(card.getByText('Deckhand, Northwind')).toBeVisible();
    expect(card.getByText('Deck officer, Harbour Ferries').elements()).toEqual([]);

    await openAll();
    await expect.element(card.getByText('Deck officer, Harbour Ferries')).toBeVisible();
    await page.getByRole('button', { name: 'Show less' }).click();
    await expect.element(card.getByText('Deck officer, Harbour Ferries')).not.toBeInTheDocument();
  });

  it('with nothing to check says so, draws no card, and asks for nothing to be vouched for', async () => {
    over(() => Promise.resolve(profile), vi.fn(), { unsure: [] });
    await expect.element(title()).toHaveTextContent('nothing to check.');
    await expect.element(page.getByRole('button', { name: 'Continue' })).toBeVisible();
    expect(looksRight().elements()).toEqual([]);
    expect(page.getByRole('region', { name: 'What fillfree read' }).elements()).toEqual([]);
  });

  it('writes on their paper as they type, and keeps what was fixed there', async () => {
    await page.viewport(1_280, 900);
    onTestFinished(() => page.viewport(414, 896));
    const fixed = Profile.parse({
      ...profile,
      contact: { ...profile.contact, phone: '+44 20 7946 0000' },
    });
    over(() => Promise.resolve(profile), vi.fn(), { fixed });
    await openAll();
    await userEvent.click(page.getByRole('button', { name: /contact details/u }));
    const phone = page.getByRole('textbox', { name: 'Phone' });
    await userEvent.fill(phone, '+44 20');
    await expect.poll(paper).toContain('+44 20');
    await userEvent.fill(phone, '+44 20 7946 0000');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect.element(phone).not.toBeInTheDocument();
    expect(paper()).toContain('+44 20 7946 0000');
  });
});
