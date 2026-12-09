import { describe, expect, it, vi } from 'vitest';
import { createSiteAccess, sitePattern, type PermissionsApi } from './access';
import { REQUIRED_HOSTS } from './hosts';

/** A browser's permissions, as far as site access sees them. */
function fakePermissions(granted: string[], answer = true) {
  const origins = new Set(granted);
  const listeners = new Set<(permissions: { origins?: string[] }) => void>();
  const request = vi.fn(({ origins: asked }: { origins: string[] }) => {
    if (answer) for (const origin of asked) origins.add(origin);
    return Promise.resolve(answer);
  });
  const remove = vi.fn(({ origins: removed }: { origins: string[] }) => {
    for (const origin of removed) origins.delete(origin);
    for (const listener of listeners) listener({ origins: removed });
    return Promise.resolve(true);
  });
  const api: PermissionsApi = {
    contains: ({ origins: asked }) => Promise.resolve(asked.every((origin) => origins.has(origin))),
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
    const access = createSiteAccess(fakePermissions(REQUIRED, false).api);

    expect(await access.request('https://careers.example.com/jobs/1')).toBe(false);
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
    stop();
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
