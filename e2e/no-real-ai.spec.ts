import { expect, test } from './fixtures';

/* What keeps every other spec off a real AI: its API answers 404 where a spec routes nothing. */

test.skip(process.env['LIVE_CHECKS'] === '1', 'A live check asks a real one');

for (const address of [
  'https://api.anthropic.com/v1/messages',
  'https://api.openai.com/v1/responses',
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-lark:generateContent',
  'https://openrouter.ai/api/v1/chat/completions',
])
  test(`reaches no real AI at ${new URL(address).host}`, async ({ page }) => {
    const answer = await page.goto(address);
    expect(answer?.status()).toBe(404);
    expect(await answer?.text()).toBe('Not Found');
  });
