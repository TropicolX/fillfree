import { createElement, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { expectReportIt } from '../../errors/report-it.fixture';
import { Profile } from '../../profiles/profile';
import type { Unsure } from '../../resume/parse';
import { ROUTES, type Route } from '../router';
import { Shell } from '../Shell';
import type { InUse } from './changes';
import { applyFix, removeEntry, restoreEntry, type Removed } from './fix-profile';
import { ProfilesPage, type ProfileServices } from './ProfilesPage';

/*
 * The Profiles page in the dashboard, as a person checks and changes what fillfree fills in for
 * them, with the profile kept in memory.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
  location.hash = '';
});

const linnea = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Linnea Haverkamp',
  contact: { fullName: 'Linnea Haverkamp', email: 'linnea@example.com' },
  experience: [
    { id: 'experience-1', company: 'Harbour Ferries', title: 'Deck officer', start: '2021' },
    { id: 'experience-2', company: 'Northwind', title: 'Deckhand', start: '2018', end: '2021' },
  ],
});

const DOUBTS: Unsure[] = [
  { field: 'experience.experience-1.dates', reason: 'The dates were unclear' },
  { field: 'experience.experience-2.dates', reason: 'The dates were unclear' },
];

/** The page's services over a profile kept in memory, each overridable. */
function services(
  start: InUse | null = { profile: linnea, unsure: DOUBTS },
  overrides: Partial<ProfileServices> = {},
): ProfileServices {
  let kept = start;
  return {
    read: vi.fn(() => Promise.resolve(kept)),
    fix: vi.fn((_id: string, field: string, values: Record<string, string>) => {
      if (kept === null) return Promise.reject(new Error('No profile'));
      kept = {
        profile: applyFix(kept.profile, field, values),
        unsure: kept.unsure.filter((each) => each.field !== field),
      };
      return Promise.resolve(kept);
    }),
    remove: vi.fn((_id: string, field: string) => {
      const taken = kept === null ? undefined : removeEntry(kept.profile, field);
      if (kept !== null && taken !== undefined) kept = { ...kept, profile: taken.profile };
      return Promise.resolve(taken);
    }),
    restore: vi.fn((_id: string, removed: Removed) => {
      if (kept === null) return Promise.reject(new Error('No profile'));
      kept = { ...kept, profile: restoreEntry(kept.profile, removed) };
      return Promise.resolve(kept.profile);
    }),
    addResume: vi.fn(),
    ...overrides,
  };
}

function show(profile: ProfileServices) {
  location.hash = '#/profiles';
  // Every other page is empty: only the route's own page is shown.
  const pages = Object.fromEntries(
    ROUTES.map((route) => [
      route,
      route === 'profiles' ? createElement(ProfilesPage, profile) : null,
    ]),
  ) as Record<Route, ReactNode>;
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(Shell, { pages }));
  });
}

const fixes = () => page.getByRole('button', { name: 'Fix', exact: true });

describe('the Profiles page', () => {
  it('shows the profile in use, says how much is left to check, and keeps a fix', async () => {
    const profile = services();
    show(profile);
    await expect
      .element(
        page.getByText('What fillfree fills in for you on application forms.', { exact: false }),
      )
      .toBeVisible();
    await expect
      .element(page.getByText('2 of these need a look. They’re on the highlighter.'))
      .toBeVisible();
    await expect.element(page.getByText('Linnea Haverkamp')).toBeVisible();

    await userEvent.click(fixes().first());
    await userEvent.fill(page.getByRole('textbox', { name: 'From' }), '2021');
    await userEvent.fill(page.getByRole('textbox', { name: 'To' }), '2023');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));

    await expect
      .element(page.getByText('1 of these needs a look. It’s on the highlighter.'))
      .toBeVisible();
    expect(profile.fix).toHaveBeenCalledWith('p1', 'experience.experience-1.dates', {
      start: '2021',
      end: '2023',
      current: '',
    });
  });

  it('has no line to check where setup’s doubts are all done', async () => {
    show(services({ profile: linnea, unsure: [] }));
    await expect.element(page.getByText('Linnea Haverkamp')).toBeVisible();
    expect(page.getByText('on the highlighter', { exact: false }).elements()).toHaveLength(0);
  });

  it('takes out an entry, and puts it back with Undo', async () => {
    const profile = services({ profile: linnea, unsure: [] });
    show(profile);
    await userEvent.click(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }));
    await userEvent.click(page.getByRole('button', { name: 'Remove this role' }));
    await expect.element(page.getByText('Removed Deck officer, Harbour Ferries.')).toBeVisible();
    expect(page.getByText('Deck officer, Harbour Ferries').elements()).toHaveLength(0);

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect
      .element(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }))
      .toHaveFocus();
    expect(profile.restore).toHaveBeenCalledOnce();
  });

  it('keeps a doubt fixed while Undo is offered fixed once the entry comes back', async () => {
    const doubt = { field: 'contact.fullName', reason: 'It was all in capitals' };
    show(services({ profile: linnea, unsure: [doubt] }));
    await userEvent.click(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }));
    await userEvent.click(page.getByRole('button', { name: 'Remove this role' }));
    await userEvent.click(fixes().first());
    await userEvent.fill(page.getByRole('textbox', { name: 'Name' }), 'Linnea M. Haverkamp');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect
      .element(page.getByText('on the highlighter', { exact: false }))
      .not.toBeInTheDocument();

    await userEvent.click(page.getByRole('button', { name: 'Undo' }));
    await expect
      .element(page.getByRole('button', { name: 'Edit Deck officer, Harbour Ferries' }))
      .toHaveFocus();
    expect(page.getByText('on the highlighter', { exact: false }).elements()).toHaveLength(0);
  });

  it('keeps a change open and says so, with its code, where it can’t be saved', async () => {
    show(
      services({ profile: linnea, unsure: [] }, { fix: () => Promise.reject(new Error('Locked')) }),
    );
    await userEvent.click(page.getByRole('button', { name: 'Edit contact details' }));
    await userEvent.fill(page.getByRole('textbox', { name: 'Phone' }), '+44 20 7946 0000');
    await userEvent.click(page.getByRole('button', { name: 'Done' }));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t save that to your profile. Try again.');
    await expectReportIt('E127', 'profiles');
    await expect
      .element(page.getByRole('textbox', { name: 'Phone' }))
      .toHaveValue('+44 20 7946 0000');
  });

  it('says so, with its code, where the profile can’t be read', async () => {
    show(services(null, { read: () => Promise.reject(new Error('Unreadable')) }));
    await expect
      .element(page.getByRole('alert'))
      .toHaveTextContent('fillfree couldn’t read your profile. Reload the page to try again.');
    await expectReportIt('E128', 'profiles');
  });

  it('shows a skeleton while the profile is read', async () => {
    show(services(null, { read: () => new Promise(() => undefined) }));
    await expect
      .element(page.getByLabelText('Loading your profile'))
      .toHaveAttribute('aria-busy', 'true');
  });

  it('offers to add a resume where there’s no profile yet', async () => {
    const profile = services(null);
    show(profile);
    await expect.element(page.getByRole('heading', { name: 'no profile yet.' })).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: 'add your resume' }));
    expect(profile.addResume).toHaveBeenCalledOnce();
  });
});
