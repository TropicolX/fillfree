import type { BrowserContext } from '@playwright/test';

/*
 * AI turned off, for a test: no model in the browser, and every AI's own address watched. A test
 * that watches them is given the browser's leave for them too (`grantedSites` set to
 * `Object.values(API_SITES)`), so a request made would be seen, not refused.
 */

/** Takes the browser's built-in AI away in every page, as on a computer with no model. */
export const noBuiltInModel = (context: BrowserContext) =>
  context.addInitScript(() => {
    Reflect.deleteProperty(globalThis, 'LanguageModel');
  });

/** Every request to an AI's own address, held back. With AI turned off, there are none. */
export async function watchAi(context: BrowserContext): Promise<string[]> {
  const asked: string[] = [];
  await context.route(
    /^https:\/\/(generativelanguage\.googleapis\.com|api\.openai\.com|auth\.openai\.com|api\.anthropic\.com|openrouter\.ai)\//,
    async (route) => {
      asked.push(route.request().url());
      await route.abort();
    },
  );
  return asked;
}
