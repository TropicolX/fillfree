import type { Request } from '@playwright/test';
import { expect, test } from './fixtures';

/* Report a problem from Settings (SPEC 4.15): the report shown whole, and sent by the person, with
   every request the browser makes watched. */

const ISSUES = 'https://github.com/TropicolX/fillfree/issues/new';

test('Settings opens the report, and sending it makes no request of fillfree’s', async ({
  page,
  context,
  extensionId,
  serviceWorker,
}) => {
  const version = await serviceWorker.evaluate(() => chrome.runtime.getManifest().version);
  // The issue page opens in a tab of its own, answered here, so nothing reaches GitHub.
  await context.route(`${ISSUES}?*`, (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>New issue</title>' }),
  );
  const away: Request[] = [];
  context.on('request', (request) => {
    if (!request.url().startsWith('chrome-extension://')) away.push(request);
  });

  await page.goto(`chrome-extension://${extensionId}/dashboard.html#/settings/look`);
  const section = page.getByRole('region', { name: 'Report a problem' });
  await expect(
    section.getByText('Something not working? Tell the person who makes fillfree.'),
  ).toBeVisible();
  await section.getByRole('link', { name: 'Report a problem' }).click();

  // One of Settings' parts: Settings is the page heard first, the report's title where focus lands.
  const report = page.getByRole('article', { name: 'Report a problem' });
  await expect(report).toBeVisible();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Settings');
  const heading = report.getByRole('heading', { level: 2 });
  await expect(heading).toHaveText('Report a problem');
  await expect(heading).toBeFocused();
  const preview = page.getByRole('region', { name: 'What goes' }).getByRole('paragraph');
  await expect(preview).toHaveText(
    new RegExp(`^Where: Settings\\s+fillfree: ${version}\\s+Browser: Chrome \\d+ on \\w+$`, 'u'),
  );

  await page
    .getByRole('textbox', { name: 'Anything to add? (optional)' })
    .fill('The feed stopped filling.');
  await expect(preview).toContainText('Note: The feed stopped filling.');
  const shown = await preview.innerText();

  // Email opens the person's own email app: the page stays as it was, with the other way there.
  const email = page.getByRole('link', { name: 'Email it' });
  const mail = new URL((await email.getAttribute('href')) ?? '');
  expect(`${mail.protocol}${mail.pathname}`).toBe('mailto:hello@fillfree.app');
  expect(mail.searchParams.get('subject')).toBe('fillfree problem');
  expect(mail.searchParams.get('body')).toBe(shown);
  await email.click();
  await expect(heading).toHaveText('Report a problem');

  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    page.getByRole('link', { name: 'Open a GitHub issue' }).click(),
  ]);
  await tab.waitForLoadState();
  const issue = new URL(tab.url());
  expect(`${issue.origin}${issue.pathname}`).toBe(ISSUES);
  expect(Object.fromEntries(issue.searchParams)).toEqual({
    template: 'bug-report.yml',
    title: 'fillfree problem',
    version,
    browser: expect.stringMatching(/^Chrome \d+ on \w+$/u) as unknown as string,
    step: 'Settings',
    note: 'The feed stopped filling.',
  });

  // All that left fillfree is what the person pressed: their email app opening the email, and a
  // tab of their own opening the issue. Neither page asked anything of a server itself.
  expect(
    away.map((request) => [
      request.url(),
      request.isNavigationRequest(),
      request.frame().page() === tab,
    ]),
  ).toEqual([
    [mail.href, true, false],
    [tab.url(), true, true],
  ]);
  await expect(heading).toHaveText('Report a problem');
});
