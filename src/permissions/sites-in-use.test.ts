import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { allowedSites } from './allowed-sites';
import { sitesInUse } from './sites-in-use';

beforeEach(() => {
  fakeBrowser.reset();
});

/** The browser's permissions, as a stand-in: it gives back a site only where `gives`. */
function permissions(origins: string[], gives = true) {
  const listened = () => ({ addListener: vi.fn(), removeListener: vi.fn() });
  return {
    // Every site over https, where it's let into them all.
    contains: ({ origins: [asked = ''] }: { origins: string[] }) =>
      Promise.resolve(
        origins.includes(asked) || (origins.includes('https://*/*') && asked.startsWith('https:')),
      ),
    getAll: () => Promise.resolve({ origins }),
    remove: vi.fn(() => Promise.resolve(gives)),
    request: vi.fn(() => Promise.resolve(true)),
    onAdded: listened(),
    onRemoved: listened(),
  };
}

describe('sitesInUse', () => {
  it('reads every site fillfree may use, and gives one back', async () => {
    const browser = permissions(['https://jobs.lever.co/*', 'https://careers.example.com/*']);
    const sites = sitesInUse(browser);

    expect(await sites.allowed()).toEqual([
      'https://jobs.lever.co/*',
      'https://careers.example.com/*',
    ]);
    await sites.remove('https://careers.example.com/*');
    expect(browser.remove).toHaveBeenCalledWith({ origins: ['https://careers.example.com/*'] });
  });

  it('says so where the browser keeps a site it was asked to give back', async () => {
    const sites = sitesInUse(permissions(['https://careers.example.com/*'], false));

    await expect(sites.remove('https://careers.example.com/*')).rejects.toThrow(
      'The browser kept https://careers.example.com/*.',
    );
  });

  it('has the sites they allowed while it was let into every one, and forgets one of those itself', async () => {
    const browser = permissions(['https://*/*', 'https://careers.example.com/*']);
    const sites = sitesInUse(browser);
    const heard = vi.fn();
    const stop = sites.onChange(heard);
    await allowedSites().add('https://careers.example.com/*');
    await allowedSites().add('https://jobs.example.org/*');
    // One whose leave is gone.
    await allowedSites().add('http://localhost/*');

    expect(await sites.allowed()).toEqual([
      'https://*/*',
      'https://careers.example.com/*',
      'https://jobs.example.org/*',
    ]);
    await fakeBrowser.storage.local.set({ another: 1 });
    expect(heard).toHaveBeenCalledTimes(3);

    await sites.remove('https://jobs.example.org/*');
    expect(await sites.allowed()).not.toContain('https://jobs.example.org/*');
    expect(browser.remove).not.toHaveBeenCalled();
    expect(heard).toHaveBeenCalledTimes(4);
    stop();
    await allowedSites().clear();
    expect(heard).toHaveBeenCalledTimes(4);
  });

  it('hears of a site allowed or removed anywhere, until it stops listening', () => {
    const browser = permissions([]);
    const stop = sitesInUse(browser).onChange(() => undefined);

    expect(browser.onAdded.addListener).toHaveBeenCalledOnce();
    expect(browser.onRemoved.addListener).toHaveBeenCalledOnce();
    stop();
    expect(browser.onAdded.removeListener).toHaveBeenCalledWith(
      browser.onAdded.addListener.mock.calls[0]?.[0],
    );
    expect(browser.onRemoved.removeListener).toHaveBeenCalledWith(
      browser.onRemoved.addListener.mock.calls[0]?.[0],
    );
  });
});
