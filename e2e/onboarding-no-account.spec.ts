import { readFile } from 'node:fs/promises';
import { expect, firstRunTab, test } from './fixtures';
import { MORE_ABOUT_YOU as MORE, storedSetting } from './onboarding-steps';

/*
 * SPEC 4.1's first box: a new user goes from install to a working AI and an imported resume in
 * one guided flow, without paying anything or making an account. The way with neither is Chrome's
 * built-in AI, on a computer that can run it: no key, no sign-in, free. Playwright's Chromium has
 * no model, so Chrome's `LanguageModel` is stood in for, ready on this computer; the toolbar's
 * answer for "pin it" is too, since no test can pin to it.
 */

test.use({ keepFirstRunTab: true });

test('from install to a working AI and an imported resume, with no payment and no account', async ({
  context,
}) => {
  await context.addInitScript(() => {
    const session = {
      prompt: () => Promise.resolve('I want room to grow on a strong team.'),
      promptStreaming: () =>
        new ReadableStream<string>({
          start(controller) {
            controller.enqueue('ready');
            controller.close();
          },
        }),
      destroy: () => undefined,
    };
    Object.assign(globalThis, {
      LanguageModel: {
        availability: () => Promise.resolve('available'),
        create: () => Promise.resolve(session),
      },
    });
    const toolbar = { pinned: false };
    Object.assign(globalThis, {
      pinNow: () => {
        toolbar.pinned = true;
      },
    });
    const chrome = (globalThis as unknown as { chrome?: { action?: Record<string, unknown> } })
      .chrome;
    if (chrome?.action) {
      chrome.action['getUserSettings'] = () => Promise.resolve({ isOnToolbar: toolbar.pinned });
    }
  });
  // Installed: onboarding opens by itself, at the welcome.
  const page = await firstRunTab(context);
  if (page === undefined) throw new Error('Onboarding never opened.');
  await page.reload();
  // Every tab that opens from here on: a sign-up or a payment page would be one.
  const opened: string[] = [];
  context.on('page', (tab) => {
    opened.push(tab.url());
  });
  const button = (name: string) => page.getByRole('button', { name, exact: true });
  const question = (name: string) => page.getByRole('heading', { level: 2, name });

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('never fill a job form again.');
  await button('start applying').click();

  // The resume, dropped and read on this device.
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
  await expect(page.getByRole('main').getByRole('status')).toContainText('Read.');
  await button('Continue').click();

  // A working AI: Chrome's built-in one, free and on this computer, with no key and no sign-in,
  // among the other ways.
  await button('Other ways to connect').click();
  const chromeAi = page.getByRole('group', { name: 'Chrome’s built-in AI' });
  await expect(chromeAi).toContainText('Free, on this computer, for small tasks.');
  await chromeAi.getByRole('button', { name: 'Use it' }).click();
  await expect(chromeAi).toContainText('Connected on this computer');
  await button('Continue').click();

  // The rest of the flow, on to "you're set".
  await button('Looks right').click();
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
  // The last question has a "Continue" of its own, which goes as its answer is saved.
  await expect(question('That’s all of them.')).toBeFocused();
  await button('Continue').click();
  await page.evaluate(() => {
    (globalThis as unknown as { pinNow: () => void }).pinNow();
  });
  await button('Try it on a practice form').click();
  const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  const card = panel.getByRole('region', { name: 'One for you' });
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Write it' }).click();
  await card.getByRole('button', { name: 'Use this' }).click();
  // The AI works: the answer that went in is the one it wrote.
  await expect(
    page.getByRole('form').getByLabel('What are you looking for in your next role?'),
  ).toHaveValue('I want room to grow on a strong team.');
  await page.getByRole('form').getByRole('button', { name: 'Submit application' }).click();
  await button('Finish setup').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('you’re set, Alex.');

  // What it set up: Chrome’s built-in AI as the AI, and the resume read into a profile.
  expect(await storedSetting(page, 'aiConnections')).toEqual([
    expect.objectContaining({ kind: 'chrome-ai' }),
  ]);
  expect(await storedSetting(page, 'resumeImport')).toMatchObject({ fileName: 'alex-rivera.pdf' });
  // No sign-up or payment page on the way: no other tab ever opened.
  expect(opened).toEqual([]);
});
