import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { bankShelf, MORE_ABOUT_YOU as MORE, storedSetting } from './onboarding-steps';
import { readStore } from './storage';

/*
 * The whole of onboarding with AI turned off (SPEC 4.1): no model on this computer, "Go on without
 * AI" on the AI step, and every step still works, with code writing the why card's draft. Each
 * number on the way is checked against what fillfree stored, the profile it read and the answers
 * the person saved, so no screen counts anything else.
 */

interface Stored {
  summary: {
    profileId: string;
    counts: { roles: number; degrees: number; skills: number };
    unsure: unknown[];
  };
  profile: {
    contact: { fullName: string; email: string; phone: string; location: { city: string } };
    links: { url: string }[];
    experience: { company: string; title: string; current: boolean }[];
    education: unknown[];
    skills: unknown[];
  };
}

/** What fillfree stored of the resume: its summary, and the profile it read. */
async function stored(page: Page): Promise<Stored> {
  const summary = (await storedSetting(page, 'resumeImport')) as Stored['summary'];
  const profile = (await readStore(
    page,
    'fillfree',
    'profiles',
    summary.profileId,
  )) as Stored['profile'];
  return { summary, profile };
}

/** A count as the screens write it: "1 degree", "2 roles". */
const counted = (count: number, one: string) => `${count} ${count === 1 ? one : `${one}s`}`;

test('the whole flow works with AI turned off, and every number on the way is what fillfree stored', async ({
  page,
  extensionId,
}) => {
  await page.addInitScript(() => {
    // No model on this computer: this browser has no built-in AI.
    Reflect.deleteProperty(globalThis, 'LanguageModel');
    // No test can pin to the browser's own toolbar, so the toolbar's answer is stood in for,
    // pinned when the person pins it.
    const toolbar = { pinned: false };
    Object.assign(globalThis, {
      pinNow: () => {
        toolbar.pinned = true;
      },
    });
    const { action } = (globalThis as unknown as { chrome: { action: Record<string, unknown> } })
      .chrome;
    action['getUserSettings'] = () => Promise.resolve({ isOnToolbar: toolbar.pinned });
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const question = (name: string) => page.getByRole('heading', { level: 2, name });

  // 1 and 2. Welcome, then the resume dropped and read on this device.
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/welcome`);
  await button('start applying').click();
  const bytes = [...(await readFile('src/resume/fixtures/alex-rivera.pdf'))];
  const dropped = await page.evaluateHandle((data) => {
    const transfer = new DataTransfer();
    transfer.items.add(
      new File([new Uint8Array(data)], 'alex-rivera.pdf', { type: 'application/pdf' }),
    );
    return transfer;
  }, bytes);
  await page.dispatchEvent('main', 'dragenter', { dataTransfer: dropped });
  await page.dispatchEvent('main', 'drop', { dataTransfer: dropped });
  const step = page.getByRole('main');
  await expect(step.getByRole('status')).toContainText('Read.');
  const { summary, profile } = await stored(page);
  // The counts kept with the resume are the profile's own.
  expect(summary.counts).toEqual({
    roles: profile.experience.length,
    degrees: profile.education.length,
    skills: profile.skills.length,
  });
  const found = `${counted(summary.counts.roles, 'role')}, ${counted(summary.counts.degrees, 'degree')} and ${counted(summary.counts.skills, 'skill')}`;
  await expect(step.getByRole('status')).toContainText(`Found ${found}.`);
  await button('Continue').click();

  // 3. Your AI: none. The bar says how the resume read went, in the same numbers.
  await expect(page.getByRole('banner').getByRole('status')).toHaveText(`Resume read: ${found}`);
  await button('Go on without AI').click();
  expect((await storedSetting(page, 'aiConnections')) ?? []).toEqual([]);

  // 4. Check your profile: the doubts and each group, counted as stored.
  const doubts = summary.unsure.length;
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(
    doubts === 0 ? 'nothing to check.' : `check ${doubts === 1 ? 'this' : 'these'} ${doubts}.`,
  );
  const read = page.getByRole('region', { name: 'What fillfree read' });
  await expect(read).toContainText(`Experience · ${profile.experience.length}`);
  await expect(read).toContainText(`Education · ${profile.education.length}`);
  await expect(read).toContainText(`Skills · ${profile.skills.length}`);
  await expect(read).not.toContainText('Your AI filled this in');
  await button('Looks right').click();

  // 5. Answer once: every question answered, and the list and its count are what the bank holds.
  await page
    .getByRole('radiogroup', { name: 'United States' })
    .getByText('No sponsorship needed')
    .click();
  await button('Save').click();
  for (const [asked, key] of [
    ['And everywhere else?', '1'],
    ['Would you move for a job?', '1'],
    ['When could you start?', '3'],
    ['What salary are you after?', '1'],
    ['How do you describe your gender?', '4'],
    ['Which of these describe you?', '8'],
    ['Do you have a disability?', '2'],
    ['Are you a veteran?', '2'],
    [MORE, '2'],
  ] as const) {
    await expect(question(asked)).toBeFocused();
    await page.keyboard.press(key);
  }
  await expect(question('That’s all of them.')).toBeFocused();
  const answers = (await bankShelf(page, 'answers')) as { words: string }[];
  const saved = page.getByRole('region', { name: /^Saved/ });
  await expect(saved.getByRole('heading')).toHaveText(
    `Saved · ${answers.length} of ${answers.length}`,
  );
  await expect(saved.getByRole('listitem')).toHaveCount(answers.length);
  for (const { words } of answers) await expect(saved).toContainText(words);
  await button('Continue').click();

  // 6. Pin it.
  await page.evaluate(() => {
    (globalThis as unknown as { pinNow: () => void }).pinNow();
  });
  await button('Try it on a practice form').click();

  // 7. The practice run: what goes in is the stored profile's, and sponsorship in the UK is
  // what they said for everywhere else.
  const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
  const form = page.getByRole('form');
  const [first = '', ...rest] = profile.contact.fullName.split(' ');
  const role = profile.experience.find(({ current }) => current);
  const fromProfile: Record<string, string> = {
    'First name': first,
    'Last name': rest.join(' '),
    Email: profile.contact.email,
    Phone: profile.contact.phone,
    City: profile.contact.location.city,
    'LinkedIn profile':
      profile.links
        .find(({ url }) => url.includes('linkedin.com'))
        ?.url.replace(/^https?:\/\//, '') ?? '',
    'Current company': role?.company ?? '',
    'Current title': role?.title ?? '',
  };
  const fields = Object.keys(fromProfile).length;
  await expect(panel.getByRole('status').first()).toHaveText(
    `Ready to fill ${fields + 1} of 10 fields.`,
  );
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = panel.getByRole('region', { name: 'One for you' });
  await expect(card.getByRole('button', { name: 'Growth' })).toBeVisible();
  for (const [label, value] of Object.entries(fromProfile)) {
    await expect(form.getByLabel(label, { exact: true })).toHaveValue(value);
  }
  await expect(
    form.getByLabel('Will you now or in the future need visa sponsorship to work in the UK?'),
  ).toHaveValue('Yes');

  // The why card's draft, written by code from the taps.
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await expect(card.getByLabel('The answer')).toHaveValue('I’m looking for room to grow.');
  await card.getByRole('button', { name: 'Use this' }).click();
  await expect(card.getByRole('status')).toHaveText(
    'Saved. fillfree will use this when a form asks what you want.',
  );
  await form.getByRole('button', { name: 'Submit application' }).click();

  // 8. Practice done, counted as the panel counts: the fields fillfree filled, the profile's and
  // sponsorship from the answer saved for everywhere else, and the answer they gave on the run, the
  // why card's, now in the bank.
  const why = await bankShelf(page, 'why');
  expect(why).toHaveLength(1);
  await expect(page.getByRole('listitem')).toHaveText([
    new RegExp(`${fields + 1} fields filled for you$`),
    new RegExp(`${why.length} answer from you, saved for next time$`),
    /0 sent anywhere: it was practice\.$/,
  ]);

  // 9. You're set: their name as stored, and every answer the bank holds, what they want next too.
  await button('Finish setup').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`you’re set, ${first}.`);
  await expect(page.locator('[class*="spoken"]')).toHaveText(
    `${answers.length + why.length} answers saved. you won’t type these again.`,
  );
});
