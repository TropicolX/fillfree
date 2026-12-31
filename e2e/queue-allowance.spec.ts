import type { Page } from '@playwright/test';
import { dayBegan } from '../src/ai/allowance';
import type { ProviderKind } from '../src/ai/providers';
import { API_SITES } from '../src/ai/sites';
import { OPENROUTER_SITES } from '../src/ai/openrouter/connect';
import { FREE_CONNECTION_ID } from '../src/ai/openrouter/free-connection';
import { expect } from './fixtures';
import { setUp } from './agent-setup';
import { putSetting, storedSetting } from './onboarding-steps';
import { lineUpOnly, test } from './queue-steps';
import { clearStore, putRecord } from './storage';
import { connectAis } from './your-ais';

/*
 * What's left of today's free allowance, beside "Start applying" (SPEC 4.9's "Show what's left"):
 * with a provider that reports what's left, with one that doesn't but has a known limit, and with
 * one whose limit isn't known. The real extension, its usage log written as runs write it, and
 * the stand-in for OpenRouter.
 */

test.use({ grantedSites: [...OPENROUTER_SITES, API_SITES.gemini] });

/** Requests the agent made for an application yesterday, as its runs log them. */
async function workedOn(page: Page, address: string, requests: number) {
  const at = Date.now() - 26 * 60 * 60 * 1000;
  for (let each = 0; each < requests; each++) {
    await putRecord(page, 'fillfree', 'usage', {
      at,
      connectionId: FREE_CONNECTION_ID,
      kind: 'openrouter',
      model: 'heron/lark-70b:free',
      task: 'apply',
      inputTokens: 900,
      outputTokens: 40,
      outcome: 'ok',
      application: { address, title: 'Deckhand' },
    });
  }
}

/**
 * Requests a connection took today, as the log keeps them: stamped as they're written, and after
 * its provider's day turns where it would turn before the page reads them.
 */
async function askedToday(page: Page, connectionId: string, kind: ProviderKind, requests: number) {
  const now = Date.now();
  const nextDay = dayBegan({ kind }, now + 30_000);
  if (nextDay !== dayBegan({ kind }, now)) {
    // The test's own time is lengthened by the wait, so the wait never runs it out.
    const wait = nextDay - now + 1_000;
    test.info().setTimeout(test.info().timeout + wait);
    await page.waitForTimeout(wait);
  }
  const at = Date.now();
  for (let each = 0; each < requests; each++) {
    await putRecord(page, 'fillfree', 'usage', {
      at,
      connectionId,
      kind,
      model: 'a-model',
      task: 'fill resume gaps',
      inputTokens: 0,
      outputTokens: 0,
      outcome: 'ok',
    });
  }
}

const line = (page: Page) =>
  page
    .getByRole('region', { name: 'Applying for you' })
    .getByText(/left on your free AIs|daily limit/);

test('with a provider that reports what’s left, the estimate is what’s left divided by the requests an application takes', async ({
  page,
  extensionId,
  openRouter,
}) => {
  await setUp(page, extensionId);
  // Onboarding's own requests aside: each case's log is only what it writes.
  await clearStore(page, 'fillfree', 'usage');
  // Two applications worked on: 9 and 11 requests, 10 on average.
  await workedOn(page, 'https://jobs.lever.co/harbour/1', 9);
  await workedOn(page, 'https://jobs.lever.co/harbour/2', 11);
  openRouter.keyRecord = { used: 25, limit: 50, remaining: 25 };
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);

  await lineUpOnly(page, [1, 2, 3]);

  await expect(line(page)).toHaveText(
    '25 requests left on your free AIs today, enough for about 2 of the 3 up next.',
  );
});

test('with one that doesn’t say but named its limit as it refused, it’s that limit less fillfree’s own count today', async ({
  page,
  extensionId,
}) => {
  await setUp(page, extensionId);
  // Onboarding's own requests aside: each case's log is only what it writes.
  await clearStore(page, 'fillfree', 'usage');
  await workedOn(page, 'https://jobs.lever.co/harbour/1', 10);
  // OpenRouter's record can't be read; it named 60 a day when it last refused.
  await putSetting(page, 'aiLimits', { [FREE_CONNECTION_ID]: 60 });
  await askedToday(page, FREE_CONNECTION_ID, 'openrouter', 30);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);

  await lineUpOnly(page, [1, 2, 3, 4]);

  await expect(line(page)).toHaveText(
    '30 requests left on your free AIs today, enough for about 3 of the 4 up next.',
  );
});

test('with one whose limit isn’t known, it shows today’s count and says so, with no estimate', async ({
  page,
  extensionId,
}) => {
  await setUp(page, extensionId);
  // Onboarding's own requests aside: each case's log is only what it writes.
  await clearStore(page, 'fillfree', 'usage');
  await workedOn(page, 'https://jobs.lever.co/harbour/1', 10);
  // Only a Gemini key, which hasn't refused yet: its limit isn't known.
  await connectAis(page, [
    {
      id: 'gemini',
      kind: 'gemini',
      model: 'gemini-stand-in',
      capabilities: { strong: true, structured: true, streaming: true, contextTokens: 128_000 },
    },
  ]);
  expect(await storedSetting(page, 'aiConnections')).toHaveLength(1);
  await askedToday(page, 'gemini', 'gemini', 3);
  await page.goto(`chrome-extension://${extensionId}/dashboard.html`);

  await lineUpOnly(page, [1, 2]);

  await expect(line(page)).toHaveText(
    'Your Gemini key’s daily limit isn’t known yet: 3 requests today.',
  );
});
