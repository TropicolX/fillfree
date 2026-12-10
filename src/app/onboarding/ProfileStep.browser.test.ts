import { createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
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

function show(onFix: (field: string, values: Record<string, string>) => Promise<void>) {
  const host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
  root.render(
    createElement(ProfileStep, {
      profile,
      unsure: [],
      onLooksRight: vi.fn(),
      onLater: vi.fn(),
      onFix,
    }),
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
      .toHaveTextContent('fillfree couldn’t save that. Try again, or fix it later.');
    await expectReportIt('E127', 'onboarding');
    await expect
      .element(page.getByRole('textbox', { name: 'Phone' }))
      .toHaveValue('+44 20 7946 0000');
    expect(onFix).toHaveBeenCalledOnce();
  });
});
