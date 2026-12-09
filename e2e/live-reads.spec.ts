import { writeFile } from 'node:fs/promises';
import { BOARD_APIS, expect, test } from './fixtures';
import { askShowingTab } from './sites';

/*
 * Live reads on real postings, read only: what fillfree's script would show the auto-apply agent
 * there, before anything is done. Nothing is typed, pressed or sent; the page is opened and read,
 * as a person opening it would see it. Runs only when LIVE_SITES lists the postings, one address
 * a line, and LIVE_OUT names a folder for what it read; neither is kept in the repo, so no
 * employer is named here.
 */

const SITES = (process.env['LIVE_SITES'] ?? '').split(/\s+/).filter((line) => line !== '');
const OUT = process.env['LIVE_OUT'];

/** Where a bot check's frames come from, by host alone: their addresses carry the site's key. */
const CHECKS = /(google\.com|recaptcha\.net)\/recaptcha|hcaptcha\.com|challenges\.cloudflare\.com/;

for (const [index, address] of SITES.entries()) {
  test(`live posting ${String(index + 1)}: what the agent would be shown, read only`, async ({
    context,
    page,
    serviceWorker,
  }) => {
    test.skip(OUT === undefined, 'Only with LIVE_OUT naming a folder.');
    test.setTimeout(120_000);
    await context.unroute(BOARD_APIS);
    await page.setViewportSize({ width: 1280, height: 1600 });
    await page.goto(address, { waitUntil: 'domcontentloaded' });
    const ask = (type: string) =>
      askShowingTab(serviceWorker, type) as Promise<{ value: unknown } | undefined>;
    // Until the form is drawn, up to a minute: one posting showed only its loading spinner for
    // over 16 seconds, and an 8-second wait read nothing there; a page whose script hasn't
    // started yet answers nothing at all. A page that never draws one (a bot check, a sign-in, a
    // closed posting) is still read and written, to say what's in the way. Then
    // a few seconds more for the page's own checks to load, as they do for a person.
    const fields = async () =>
      ((await ask('readPage')) as { value: { fields: unknown[] } } | undefined)?.value.fields ?? [];
    for (let waited = 0; waited < 60_000 && (await fields()).length === 0; waited += 1000) {
      await page.waitForTimeout(1000);
    }
    await page.waitForTimeout(3000);

    const blocker = await ask('readBlocker');
    const actions =
      (
        (await ask('readActions')) as
          { value: { actions: { label: string; role: string; submits: boolean }[] } } | undefined
      )?.value.actions ?? [];
    const sent = await ask('readSent');
    const checks = page
      .frames()
      .map((frame) => frame.url())
      .filter((url) => CHECKS.test(url))
      .map((url) => {
        const { host, pathname } = new URL(url);
        return `${host}${pathname}${url.includes('size=invisible') ? ' (invisible)' : ''}`;
      });
    await writeFile(
      `${String(OUT)}/read-${String(index + 1)}.json`,
      JSON.stringify({ blocker, sent, checks, actions }, null, 2),
    );

    // Each of these pages carries a check that waits for the submit and asks a person
    // nothing: none is read as in the way, and nothing has gone.
    // A page with no script of fillfree's answering says nothing, and fails here too.
    expect(blocker?.value).toEqual({});
    expect(sent?.value).toEqual({ sent: 'unknown' });
    expect(actions.filter(({ submits }) => submits).length).toBeGreaterThan(0);
  });
}
