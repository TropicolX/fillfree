import { REQUIRED_HOSTS } from '../src/permissions/hosts';
import { expect, test } from './fixtures';

test('Chromium grants the required job boards and ATS sites at install, and no other site', async ({
  serviceWorker,
}) => {
  const granted = await serviceWorker.evaluate(() => chrome.permissions.getAll());
  const asked = (origin: string) =>
    serviceWorker.evaluate((origins) => chrome.permissions.contains({ origins }), [origin]);

  expect([...(granted.origins ?? [])].sort()).toEqual(
    REQUIRED_HOSTS.map((host) => host.pattern).sort(),
  );
  expect(await asked('https://acme.wd5.myworkdayjobs.com/*')).toBe(true);
  expect(await asked('https://careers.example.com/*')).toBe(false);
  expect(await asked('https://linkedin.com/*')).toBe(false);
});
