import { writeFile } from 'node:fs/promises';
import type { Page } from '@playwright/test';
import { BOARD_APIS, expect, test } from './fixtures';
import { giveResume, saveAnswers } from './onboarding-steps';
import { cardIn, skipCard } from './sites';

/*
 * Live checks on real postings: fillfree with a made-up person, beside a real
 * application page, up to its submit button. It types and attaches only: nothing is sent, no
 * account is made, and a bot check or sign-in is where it stops (SPEC 2). Runs only when
 * LIVE_SITES lists the postings, one address a line, and LIVE_OUT names a folder for what it
 * saw; neither is kept in the repo, so no employer is named here.
 */

const SITES = (process.env['LIVE_SITES'] ?? '').split(/\s+/).filter((line) => line !== '');
const OUT = process.env['LIVE_OUT'];

/** What the panel shows: its status, what goes in, and what's left once each card is skipped. */
async function panelSays(panel: Page) {
  const status = (await panel.getByRole('status').first().textContent()) ?? '';
  const goes = await panel
    .getByRole('region', { name: 'What goes in' })
    .getByRole('listitem')
    .allTextContents()
    .catch(() => []);
  return { status, goes };
}

async function leftFor(panel: Page) {
  const asked: string[] = [];
  for (let each = 0; each < 40 && (await cardIn(panel).count()) > 0; each += 1) {
    asked.push((await cardIn(panel).getByRole('heading').first().textContent()) ?? '');
    const skip = cardIn(panel).getByRole('button', { name: /^(Skip|I’ll type it myself)$/ });
    if ((await skip.count()) === 0) break;
    await skipCard(panel);
    await panel.waitForTimeout(200);
  }
  const left = await panel
    .getByRole('region', { name: 'Still to do on the page' })
    .getByRole('listitem')
    .allTextContents()
    .catch(() => []);
  return { asked, left };
}

/**
 * The bare divs at the top of each frame's page, empty and with their roots closed, as
 * fillfree's layer is: counted before a run and after, since a page may have its own, and may
 * append others after the layer (a captcha badge, a chat widget).
 */
async function bareDivs(job: Page): Promise<number> {
  let count = 0;
  for (const frame of job.frames()) {
    count += await frame
      .evaluate(
        () =>
          [...document.body.children].filter(
            (child) =>
              child.tagName === 'DIV' &&
              child.attributes.length === 0 &&
              child.childNodes.length === 0 &&
              child.shadowRoot === null,
          ).length,
      )
      .catch(() => 0);
  }
  return count;
}

/**
 * Whether a request from the page looks like sending the application: a path or a GraphQL
 * operation that says so, or a POST to the application's own address, as Lever's form sends.
 */
function looksSent(url: string, body: string | null, address: string): boolean {
  const path = new URL(url).pathname;
  const operation = /"operationName"\s*:\s*"([^"]*)"/.exec(body ?? '')?.[1] ?? '';
  return (
    /submit/i.test(path) ||
    /submit/i.test(operation) ||
    path.replace(/\/$/, '') === new URL(address).pathname.replace(/\/$/, '')
  );
}

for (const [index, address] of SITES.entries()) {
  test(`live posting ${String(index + 1)}: up to its submit button, nothing sent`, async ({
    context,
    page,
    extensionId,
  }) => {
    test.skip(OUT === undefined, 'Only with LIVE_OUT naming a folder.');
    test.setTimeout(180_000);
    // The real boards answer where a job is posted, as they would for a person.
    await context.unroute(BOARD_APIS);
    await page.goto(`chrome-extension://${extensionId}/onboarding.html#/resume`);
    await giveResume(page, 'alex-rivera.pdf');
    await saveAnswers(
      page,
      ['US'],
      [
        { topic: 'work', country: 'US', choice: 'yes' },
        { topic: 'elsewhere', choice: 'sponsor' },
        { topic: 'moving', choice: 'no' },
        { topic: 'start', choice: 'month', date: null },
        { topic: 'salary', choice: 'per-job', range: null },
        { topic: 'gender', choice: 'not-say' },
        { topic: 'ethnicity', choice: 'not-say' },
        { topic: 'disability', choice: 'not-say' },
        { topic: 'veteran', choice: 'not-say' },
      ],
    );
    const panel = await context.newPage();
    await panel.setViewportSize({ width: 380, height: 900 });
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    const job = await context.newPage();
    await job.setViewportSize({ width: 1280, height: 1600 });
    await job.goto(address, { waitUntil: 'domcontentloaded' });
    const seen: Record<string, unknown> = { address: 'kept out of the repo' };
    // Every POST from the page, from any of its frames, to say what it was.
    const posts: { path: string; sending: boolean }[] = [];
    job.on('request', (request) => {
      if (request.method() !== 'POST') return;
      posts.push({
        path: new URL(request.url()).pathname,
        sending: looksSent(request.url(), request.postData(), address),
      });
    });

    await expect(panel.getByRole('status').first()).toHaveText(/./, { timeout: 45_000 });
    await job.waitForTimeout(3000);
    seen['before'] = await panelSays(panel);
    const divsBefore = await bareDivs(job);
    const fill = panel.getByRole('button', { name: 'Fill it' });
    if ((await fill.count()) > 0) {
      await fill.click();
      await expect(panel.getByRole('status').first()).toHaveText(/^(Filled|Stopped)/, {
        timeout: 90_000,
      });
    }
    seen['after'] = await panelSays(panel);
    await job.screenshot({
      path: `${String(OUT)}/live-${String(index + 1)}-page.png`,
      fullPage: true,
    });
    await panel.screenshot({ path: `${String(OUT)}/live-${String(index + 1)}-panel.png` });
    seen['cards'] = await leftFor(panel);
    seen['ringed'] = (await bareDivs(job)) > divsBefore;
    seen['posts'] = posts;
    await writeFile(`${String(OUT)}/live-${String(index + 1)}.json`, JSON.stringify(seen, null, 2));
    // Nothing went toward sending: no request said so, and the page is where it was.
    expect(posts.filter((post) => post.sending)).toEqual([]);
    expect(new URL(job.url()).pathname).toBe(new URL(address).pathname);
  });
}
