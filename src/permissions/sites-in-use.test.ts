import { describe, expect, it, vi } from 'vitest';
import { sitesInUse } from './sites-in-use';

/** The browser's permissions, as a stand-in: it gives back a site only where `gives`. */
function permissions(origins: string[], gives = true) {
  const listened = () => ({ addListener: vi.fn(), removeListener: vi.fn() });
  return {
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
    const sites = sitesInUse(permissions([], false));

    await expect(sites.remove('https://careers.example.com/*')).rejects.toThrow(
      'The browser kept https://careers.example.com/*.',
    );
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
