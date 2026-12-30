import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createSiteAccess, sitePattern, type PermissionsApi } from './access';
import { allowedSites } from './allowed-sites';
import { REQUIRED_HOSTS } from './hosts';

beforeEach(() => {
  fakeBrowser.reset();
});

/** What a browser's own setting for every site lets an extension into. */
const EVERY_SITE = 'https://*/*';

/** Whether what a browser granted has a site in it, as `contains` reads it. */
const holds = (granted: string, site: string) =>
  granted === site ||
  (granted === EVERY_SITE && site.startsWith('https:')) ||
  (granted.startsWith('https://*.') &&
    (site === granted.replace('*.', '') || site.endsWith(granted.slice('https://*'.length))));

/** A browser's permissions, as far as site access sees them. */
function fakePermissions(granted: string[], answer = true) {
  const origins = new Set(granted);
  const listeners = new Set<(permissions: { origins?: string[] }) => void>();
  const request = vi.fn(({ origins: asked }: { origins: string[] }) => {
    // One it's let into already it says yes to, and keeps as it was.
    const isNew = (site: string) => ![...origins].some((origin) => holds(origin, site));
    if (answer) for (const site of asked.filter(isNew)) origins.add(site);
    return Promise.resolve(answer);
  });
  const remove = vi.fn(({ origins: removed }: { origins: string[] }) => {
    for (const origin of removed) origins.delete(origin);
    for (const listener of listeners) listener({ origins: removed });
    return Promise.resolve(true);
  });
  const api: PermissionsApi = {
    contains: ({ origins: asked }) =>
      Promise.resolve(asked.every((site) => [...origins].some((origin) => holds(origin, site)))),
    request,
    remove,
    getAll: () => Promise.resolve({ origins: [...origins] }),
    onRemoved: {
      addListener: (listener) => listeners.add(listener),
      removeListener: (listener) => listeners.delete(listener),
    },
  };
  return { api, origins, listeners, request, remove };
}

const REQUIRED = REQUIRED_HOSTS.map((host) => host.pattern);

describe('sitePattern', () => {
  it.each([
    ['https://careers.example.com/jobs/123?ref=feed#apply', 'https://careers.example.com/*'],
    ['http://localhost:11434/api/chat', 'http://localhost/*'],
    ['https://Jobs.Example.COM/', 'https://jobs.example.com/*'],
  ])('covers every page of the site of %s', (url, pattern) => {
    expect(sitePattern(url)).toBe(pattern);
  });

  it.each(['chrome://extensions', 'file:///Users/me/resume.pdf', 'ftp://example.com/'])(
    'refuses %s, which is not a web page',
    (url) => {
      expect(() => sitePattern(url)).toThrow(/only works on web pages/);
    },
  );
});

describe('site access', () => {
  it('has the required job boards and ATS sites from the start, and nothing else', async () => {
    const access = createSiteAccess(fakePermissions(REQUIRED).api);

    expect(await access.has('https://jobs.lever.co/parcel/123/apply')).toBe(true);
    expect(await access.has('https://careers.example.com/jobs/1')).toBe(false);
  });

  it('asks for one site at a time, and has it once the user allows it', async () => {
    const { api, request } = fakePermissions(REQUIRED);
    const access = createSiteAccess(api);

    expect(await access.request('https://careers.example.com/jobs/1')).toBe(true);

    expect(request).toHaveBeenCalledWith({ origins: ['https://careers.example.com/*'] });
    expect(await access.has('https://careers.example.com/other')).toBe(true);
  });

  it('asks for a company’s own site as its domain and every host under it, over https', async () => {
    const { api, request } = fakePermissions(REQUIRED);
    const access = createSiteAccess(api);

    expect(await access.hasDomain('practicestudio.example')).toBe(false);
    expect(await access.requestDomain('practicestudio.example')).toBe(true);
    expect(request).toHaveBeenCalledWith({ origins: ['https://*.practicestudio.example/*'] });
    expect(await access.hasDomain('practicestudio.example')).toBe(true);
  });

  it('reports a refusal, so the run can skip the job', async () => {
    const { api, origins } = fakePermissions(REQUIRED, false);
    const access = createSiteAccess(api);

    expect(await access.request('https://careers.example.com/jobs/1')).toBe(false);
    expect(await access.has('https://careers.example.com/jobs/1')).toBe(false);
    origins.add(EVERY_SITE);
    expect(await access.has('https://careers.example.com/jobs/1')).toBe(false);
  });

  it('notices when the user removes access in the browser, and can ask again', async () => {
    const { api } = fakePermissions([...REQUIRED, 'https://careers.example.com/*']);
    const access = createSiteAccess(api);
    const removed: string[][] = [];
    const stop = access.onRemoved((patterns) => removed.push(patterns));

    await api.remove({ origins: ['https://careers.example.com/*'] });

    expect(removed).toEqual([['https://careers.example.com/*']]);
    expect(await access.has('https://careers.example.com/jobs/1')).toBe(false);
    expect(await access.request('https://careers.example.com/jobs/1')).toBe(true);
    expect(await access.has('https://careers.example.com/jobs/1')).toBe(true);
    await api.remove({ origins: ['https://careers.example.com/*'] });
    expect(await access.has('https://careers.example.com/jobs/1')).toBe(false);
    stop();
  });

  it('isn’t let into a site by a leave for every one of them, until the person allows it', async () => {
    const { api } = fakePermissions([...REQUIRED, EVERY_SITE]);
    const access = createSiteAccess(api);
    const [jobs, elsewhere] = ['https://careers.example.com/jobs/1', 'https://example.org/'];

    expect(await access.has(jobs)).toBe(false);
    expect(await access.request(jobs)).toBe(true);
    // Everywhere fillfree asks, as each has a site access of its own.
    expect(await createSiteAccess(api).has(jobs)).toBe(true);
    expect(await access.has(elsewhere)).toBe(false);
    // The ones it came with are as they were.
    expect(await access.has('https://jobs.lever.co/parcel/123/apply')).toBe(true);
  });

  it('isn’t let into a company’s own site by one for every site, or for a page of it', async () => {
    const { api } = fakePermissions([...REQUIRED, EVERY_SITE, 'https://careers.example.com/*']);
    const access = createSiteAccess(api);

    expect(await access.hasDomain('example.com')).toBe(false);
    expect(await access.requestDomain('example.com')).toBe(true);
    expect(await createSiteAccess(api).hasDomain('example.com')).toBe(true);
    // A yes to a company's whole site is one to each page of it, as without that leave.
    expect(await access.has('https://www.example.com/jobs/1')).toBe(true);
    expect(await access.hasDomain('example.org')).toBe(false);
  });

  it('keeps a yes to the own site of a company whose system others’ jobs are on, for that alone', async () => {
    const access = createSiteAccess(fakePermissions(REQUIRED).api);

    expect(await access.hasDomain('bamboohr.com')).toBe(false);
    expect(await access.requestDomain('bamboohr.com')).toBe(true);
    expect(await access.hasDomain('bamboohr.com')).toBe(true);
    expect(await access.has('https://northwind.bamboohr.com/careers/41')).toBe(false);
  });

  it('isn’t let into a site it came only to read postings on, until the person allows it', async () => {
    const { api } = fakePermissions(REQUIRED);
    const access = createSiteAccess(api);
    const [jobs, another] = ['northwind', 'harbour'].map(
      (employer) => `https://${employer}.bamboohr.com/careers/41`,
    );

    expect(await access.has(jobs ?? '')).toBe(false);
    expect(await access.request(jobs ?? '')).toBe(true);
    expect(await access.has(jobs ?? '')).toBe(true);
    // Each employer has a site of its own there.
    expect(await access.has(another ?? '')).toBe(false);
  });

  it('is in a site under a domain the person allowed', async () => {
    const access = createSiteAccess(fakePermissions([...REQUIRED, 'https://*.example.com/*']).api);
    const asked = ['https://example.com/', 'https://www.example.com/', 'https://example.org/'];
    expect(await Promise.all(asked.map((url) => access.has(url)))).toEqual([true, true, false]);
  });

  it('forgets a site once it’s taken back, so a later leave for every one isn’t a yes to it', async () => {
    const { api, origins } = fakePermissions(REQUIRED);
    const access = createSiteAccess(api);
    access.forgetRemoved();
    const jobs = 'https://careers.example.com/jobs/1';
    await access.request(jobs);

    await api.remove({ origins: ['https://careers.example.com/*'] });
    origins.add(EVERY_SITE);

    await expect.poll(() => access.has(jobs)).toBe(false);
  });

  it('forgets the sites allowed while it was let into every one, once that’s taken back', async () => {
    const { api, origins } = fakePermissions([...REQUIRED, EVERY_SITE]);
    const access = createSiteAccess(api);
    access.forgetRemoved();
    const jobs = 'https://careers.example.com/jobs/1';
    await access.request(jobs);
    await access.request('https://boards.greenhouse.io/northwind');

    await api.remove({ origins: [EVERY_SITE] });

    // What it's still let into stays.
    await expect.poll(() => allowedSites().all()).toEqual(['https://boards.greenhouse.io/*']);
    origins.add(EVERY_SITE);
    expect(await access.has(jobs)).toBe(false);
  });

  it('forgets one taken back by itself while it’s let into every one', async () => {
    const jobs = 'https://careers.example.com/jobs/1';
    const { api } = fakePermissions([...REQUIRED, 'https://careers.example.com/*']);
    const access = createSiteAccess(api);
    access.forgetRemoved();
    await access.request(jobs);
    await api.request({ origins: [EVERY_SITE] });

    await api.remove({ origins: ['https://careers.example.com/*'] });

    await expect.poll(() => access.has(jobs)).toBe(false);
  });

  it('forgets what they allowed on delete all', async () => {
    const { api, origins } = fakePermissions(REQUIRED);
    const access = createSiteAccess(api);
    await access.request('https://careers.example.com/jobs/1');

    await access.removeAllowedSites();
    origins.add(EVERY_SITE);

    expect(await access.has('https://careers.example.com/jobs/1')).toBe(false);
  });

  it('stops calling back once unsubscribed', async () => {
    const { api, listeners } = fakePermissions([...REQUIRED, 'https://a.example.com/*']);
    const listener = vi.fn();
    createSiteAccess(api).onRemoved(listener)();

    await api.remove({ origins: ['https://a.example.com/*'] });

    expect(listener).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });

  it('gives back every allowed site on delete all, and keeps the required ones', async () => {
    const { api, origins } = fakePermissions([
      ...REQUIRED,
      'https://careers.example.com/*',
      'http://localhost/*',
    ]);

    await createSiteAccess(api).removeAllowedSites();

    expect([...origins].sort()).toEqual([...REQUIRED].sort());
  });

  it('does nothing on delete all when no site was allowed', async () => {
    const { api, remove } = fakePermissions(REQUIRED);

    await createSiteAccess(api).removeAllowedSites();

    expect(remove).not.toHaveBeenCalled();
  });
});
