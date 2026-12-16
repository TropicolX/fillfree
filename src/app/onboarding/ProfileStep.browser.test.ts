import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { ShownAt } from '../../errors/Failure';
import { expectReportIt } from '../../errors/report-it.fixture';
import { Profile } from '../../profiles/profile';
import { ProfileStep } from './ProfileStep';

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

function show(
  onFix: (field: string, values: Record<string, string>) => Promise<void>,
  shown: Profile = profile,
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
        unsure: [],
        onLooksRight: vi.fn(),
        onLater: vi.fn(),
        onFix,
      }),
    ),
  );
}

describe('the profile step', () => {
  it('keeps the change open and says so, with its code, where it can’t be saved', async () => {
    const onFix = vi.fn(() => Promise.reject(new Error('The profile is locked')));
    show(onFix);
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
    await expect.element(page.getByRole('button', { name: '1 more' })).toBeVisible();
    expect(page.getByRole('button', { name: 'Add a role' }).elements()).toHaveLength(0);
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
