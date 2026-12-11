import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';

/*
 * Plain words only on onboarding's screens (SPEC 4.1, "How it feels"): no "API", "OAuth" or
 * "token" on screen, on the steps or on the pages that connect an AI another way. The details may
 * sit behind "how this works", folded away until asked for.
 */

const SCREENS = [
  'welcome',
  'resume',
  'ai',
  'profile',
  'answers',
  'pin',
  'practice',
  'practice-done',
  'set',
  ...['gemini', 'openai', 'anthropic', 'openrouter'].map((kind) => `connect/${kind}`),
  ...['ollama', 'lm-studio', 'local', 'compatible'].map((kind) => `connect/${kind}`),
];

test('no screen says API, OAuth or token', async ({ page, extensionId }) => {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  for (const screen of SCREENS) {
    // A whole new page for each screen, so what's read is that screen and not the one before it,
    // as a change of address alone would leave until it draws again.
    await page.goto('about:blank');
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/${screen}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    const words = await page.locator('body').innerText();
    expect(words.match(/\b(?:apis?|oauth|tokens?)\b/gi) ?? [], screen).toEqual([]);
  }
});

test('the resume, AI and answer once steps each say where the data goes, in one line', async ({
  page,
  extensionId,
}) => {
  for (const [screen, line] of [
    ['resume', 'It stays on this device unless you connect an AI.'],
    ['ai', 'Your AI reads your resume once, then only what each question needs.'],
    // The step that takes the questions fillfree never guesses, self-ID among them.
    [
      'answers',
      'Your answers stay on this device, and each is used only where a form asks for it.',
    ],
  ] as const) {
    await page.goto('about:blank');
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/${screen}`);
    await expect(page.getByRole('heading', { level: 1 })).toBeFocused();
    await expect(page.getByText(line, { exact: true })).toBeVisible();
  }
});
