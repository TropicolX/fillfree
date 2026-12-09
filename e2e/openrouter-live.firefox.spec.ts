import { EXTENSION_ORIGIN, expect, test } from './firefox/fixtures';

/*
 * Connect with OpenRouter, live in Firefox (SPEC 2.3's "free AI in one click"), opt-in:
 * LIVE_CHECKS=1 runs it. As openrouter-live.spec.ts does in Chromium and Edge: as far as
 * OpenRouter's own page, then "stop", with nothing kept.
 */

test.skip(process.env['LIVE_CHECKS'] !== '1', 'a live check: LIVE_CHECKS=1 runs it');

const OPENROUTER_PAGE = /^https:\/\/openrouter\.ai\/sign-(up|in)\b/;

/** Waits up to `ms` for `find` to give something. */
async function until<T>(find: () => Promise<T | undefined>, ms = 30_000): Promise<T> {
  const deadline = Date.now() + ms;
  for (;;) {
    const found = await find();
    if (found !== undefined) return found;
    if (Date.now() > deadline) throw new Error('gave up waiting');
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

test("Connect OpenRouter reaches OpenRouter's own page in Firefox, and stop closes it", async ({
  extension: { firefox },
}) => {
  const step = await firefox.open(`${EXTENSION_ORIGIN}/onboarding.html#/ai`);
  await until(async () =>
    (await firefox.evaluate<boolean>(
      step,
      "document.body.innerText.includes('Connect OpenRouter')",
    ))
      ? true
      : undefined,
  );

  await firefox.press(step, 'Connect OpenRouter');

  const signIn = await until(async () =>
    (await firefox.tabs()).find(({ url }) => OPENROUTER_PAGE.test(url)),
  );
  // OpenRouter asks for an account first, and keeps fillfree's sign-in to come back to.
  const address = new URL(new URL(signIn.url).searchParams.get('redirect_url') ?? '');
  expect(`${address.origin}${address.pathname}`).toBe('https://openrouter.ai/auth');
  expect(address.searchParams.get('callback_url')).toMatch(/^http:\/\/localhost:\d+\/callback$/);
  expect(address.searchParams.get('code_challenge')).toMatch(/^[\w-]{43}$/);
  expect(address.searchParams.get('code_challenge_method')).toBe('S256');
  expect(address.searchParams.get('state')).toMatch(/^[\w-]{16,}$/);
  expect(address.searchParams.get('key_label')).toBe('fillfree');
  expect(
    await until(async () => {
      const title = await firefox.evaluate<string>(signIn.context, 'document.title');
      return title.includes('OpenRouter') ? title : undefined;
    }),
  ).toMatch(/OpenRouter/);

  await firefox.press(step, 'Stop');

  await until(async () =>
    (await firefox.tabs()).some(({ context }) => context === signIn.context) ? undefined : true,
  );
  expect(
    await until(async () =>
      (await firefox.evaluate<boolean>(
        step,
        "[...document.querySelectorAll('button')].some((each) => each.textContent.trim() === 'Connect OpenRouter')",
      ))
        ? true
        : undefined,
    ),
  ).toBe(true);
  // Nothing was kept: no connection in fillfree's settings.
  expect(
    await firefox.evaluate<unknown>(
      step,
      `new Promise((resolve, reject) => {
        const opening = indexedDB.open('fillfree');
        opening.onerror = () => reject(new Error(String(opening.error)));
        opening.onsuccess = () => {
          const db = opening.result;
          const getting = db.transaction('settings').objectStore('settings').get('aiConnections');
          getting.onerror = () => reject(new Error(String(getting.error)));
          getting.onsuccess = () => {
            resolve(getting.result?.value ?? null);
            db.close();
          };
        };
      })`,
    ),
  ).toBeNull();
});
