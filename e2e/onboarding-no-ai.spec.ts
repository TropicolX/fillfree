import { readFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { API_SITES } from '../src/ai/sites';
import { expect, test } from './fixtures';
import { noBuiltInModel, watchAi } from './no-ai';
import { bankShelf, MORE_ABOUT_YOU as MORE, storedSetting } from './onboarding-steps';
import { GREENHOUSE, panelBeside, runStatus, siteSaw, skipEvery } from './sites';
import { readStore } from './storage';

/*
 * The whole flow with AI turned off (SPEC 4.1, and 2.3's "AI is optional"): no model on this
 * computer, "Go on without AI" on the AI step, and every step of onboarding still works, with
 * code writing the why card's draft. Then a board's form is filled up to its send, what's left
 * comes as cards, and the application they send is in the tracker. No AI's address is asked
 * anything. Each number on the way is checked against what fillfree stored, the profile it read
 * and the answers the person saved, so no screen counts anything else.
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

// Every AI's address the browser may reach, so a request made would be seen, not refused.
test.use({ grantedSites: Object.values(API_SITES) });

test('the whole flow works with AI turned off, from onboarding to the tracker, and every number on the way is what fillfree stored', async ({
  context,
  page,
  extensionId,
}) => {
  // No model on this computer: this browser has no built-in AI, in any of fillfree's pages.
  await noBuiltInModel(context);
  const asked = await watchAi(context);
  await page.addInitScript(() => {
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

  // 3. Your AI: none. What setup has so far says how the resume read went, in the same numbers.
  await expect(page.getByRole('region', { name: 'So far' }).getByRole('status')).toHaveText(
    `Resume read: ${found}`,
  );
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

  // 10. A board's own form, beside the side panel: code fills what the profile, the resume and the
  // answers saved in 5 hold, and nothing is sent.
  const { panel: beside, job } = await panelBeside(context, extensionId, GREENHOUSE);
  await expect(runStatus(beside)).toHaveText('Ready to fill 11 of 16 fields.');
  await beside.getByRole('button', { name: 'Fill it' }).click();
  await expect(runStatus(beside)).toHaveText('Filled 11 of 16 fields. 5 left for you.');
  const saw = await siteSaw(job);
  expect(saw.submissions).toBe(0);
  expect(saw.state).toMatchObject({
    first_name: first,
    last_name: rest.join(' '),
    email: profile.contact.email,
    phone: profile.contact.phone,
    // The voluntary questions, from the answers saved in 5.
    gender: 'Decline To Self Identify',
    veteran_status: 'I am not a protected veteran',
  });

  // 11. The five left come to them as cards, one question each, then the list of what's still to
  // do on the page.
  expect(await skipEvery(beside)).toBe(5);

  // 12. They send it themselves, and the tracker keeps it at Applied, sent by them, with the
  // resume and what the form held.
  await job.evaluate(() => {
    // The site's own checks on the questions they skipped aren't what's tested here.
    (document.getElementById('application-form') as HTMLFormElement).noValidate = true;
  });
  await job.getByRole('button', { name: 'Submit application' }).click();
  await expect(
    job.getByRole('heading', { name: 'Your application has been submitted.' }),
  ).toBeVisible();
  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/applications`);
  const board = page.getByRole('region', { name: /^Your applications/ });
  await expect(board.getByRole('grid', { name: 'Applied 1' })).toContainText('Harbour Pilot');
  const [kept] = (await readStore(page, 'fillfree', 'records')) as string[];
  expect(await readStore(page, 'fillfree', 'records', kept ?? '')).toMatchObject({
    address: GREENHOUSE.address,
    stage: 'applied',
    sentBy: 'person',
    documents: [{ kind: 'resume', name: 'alex-rivera.pdf' }],
    answers: expect.arrayContaining([
      { question: 'First Name', answer: first },
      { question: 'Email', answer: profile.contact.email },
    ]),
  });
  // And no AI was asked anything, all the way.
  expect(asked).toEqual([]);
});
