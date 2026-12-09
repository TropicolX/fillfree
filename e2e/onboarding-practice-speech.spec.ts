import type { Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { giveResume } from './onboarding-steps';

/*
 * The why card's spoken line (SPEC 4.1, step 7: "an optional spoken line"), with a stand-in for the
 * browser's speech recognition that the test makes hear: what's said goes into the line, and on
 * into the draft. No test can speak into a real microphone, so the page's recognition is the
 * stand-in, answering as Chrome does.
 */

/** A stand-in recognition on every page, which says its speech pack is `here`. */
async function standIn(page: Page, here: 'available' | 'downloadable' | 'unavailable') {
  await page.addInitScript((pack) => {
    class StandIn {
      lang = '';
      interimResults = false;
      continuous = true;
      processLocally = false;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      static available = () => Promise.resolve(pack);
      static install = () => Promise.resolve(true);
      start() {
        Object.assign(window, { heard: this });
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    Object.assign(window, { SpeechRecognition: StandIn });
  }, here);
}

/** The stand-in hears `words`, then the person stops talking. */
const says = (page: Page, words: string) =>
  page.evaluate((said) => {
    const heard = (
      window as unknown as {
        heard: { onresult: (event: unknown) => void; onend: () => void; processLocally: boolean };
      }
    ).heard;
    heard.onresult({ results: [Object.assign([{ transcript: said }], { isFinal: true })] });
    heard.onend();
    return heard.processLocally;
  }, words);

async function atTheCard(page: Page, extensionId: string) {
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
  await giveResume(page, 'alex-rivera.pdf');
  await page.goto(`chrome-extension://${extensionId}/onboarding.html#/practice`);
  const panel = page.getByRole('region', { name: 'fillfree’s side panel' });
  await panel.getByRole('button', { name: 'Fill it' }).click();
  return panel.getByRole('region', { name: 'One for you' });
}

test('the line can be said: heard on the device, it goes into the line and on into the draft', async ({
  page,
  extensionId,
}) => {
  await standIn(page, 'available');
  const card = await atTheCard(page, extensionId);
  await card.getByRole('button', { name: 'Growth' }).click();
  await card.getByRole('button', { name: 'Say it' }).click();
  await expect(card.getByRole('status')).toHaveText(
    'Listening on this device… fillfree keeps your words, never the sound.',
  );
  // Heard on the device, and only there.
  expect(await says(page, 'somewhere I can mentor new hires')).toBe(true);
  await expect(card.getByLabel('In your own words (optional)')).toHaveValue(
    'somewhere I can mentor new hires',
  );
  await card.getByRole('button', { name: 'Write it' }).click();
  await expect(card.getByLabel('The answer')).toHaveValue(
    'I’m looking for room to grow. Somewhere I can mentor new hires.',
  );
});

test('where Chrome needs its speech pack, it asks before it listens', async ({
  page,
  extensionId,
}) => {
  await standIn(page, 'downloadable');
  const card = await atTheCard(page, extensionId);
  await card.getByRole('button', { name: 'Say it' }).click();
  await expect(
    card.getByText('Chrome can hear you on this device, after a one-time download of about 60 MB.'),
  ).toBeVisible();
  await card.getByRole('button', { name: 'Download, then talk' }).click();
  await expect(card.getByRole('status')).toHaveText(
    'Listening on this device… fillfree keeps your words, never the sound.',
  );
  expect(await says(page, 'a team that ships weekly')).toBe(true);
  await expect(card.getByLabel('In your own words (optional)')).toHaveValue(
    'a team that ships weekly',
  );
});

for (const [pack, yes, listening] of [
  [
    'downloadable',
    'Download, then talk',
    'Listening on this device… fillfree keeps your words, never the sound.',
  ],
  [
    'unavailable',
    'Talk',
    'Listening on Google’s servers… fillfree keeps your words, never the sound.',
  ],
] as const) {
  test(`the yes holds for the visit: the card asking again listens without asking (${pack})`, async ({
    page,
    extensionId,
  }) => {
    await standIn(page, pack);
    const card = await atTheCard(page, extensionId);
    await card.getByRole('button', { name: 'Say it' }).click();
    await card.getByRole('button', { name: yes, exact: true }).click();
    await expect(card.getByRole('status')).toHaveText(listening);
    await says(page, 'a team that ships weekly');
    await card.getByRole('button', { name: 'Write it' }).click();
    await card.getByRole('button', { name: 'Use this' }).click();
    await expect(card.getByRole('status')).toHaveText(
      'Saved. fillfree will use this when a form asks what you want.',
    );
    // Taken out of the form, the card asks again, afresh, and hears them without asking again.
    await page.getByRole('form').getByLabel('What are you looking for in your next role?').fill('');
    await card.getByRole('button', { name: 'Say it' }).click();
    await expect(card.getByRole('status')).toHaveText(listening);
    await expect(card.getByRole('group', { name: 'Where you’d be heard' })).toHaveCount(0);
  });
}
