import { describe, expect, it, vi } from 'vitest';
import { askForEverySite, isInEverySite } from './every-site';
import { OPTIONAL_HOSTS } from './hosts';

/** The browser's permissions, where it lets fillfree in at these patterns. */
const letIn = (...patterns: string[]) => ({
  contains: ({ origins }: { origins: string[] }) =>
    Promise.resolve(origins.every((each) => patterns.includes(each))),
});

describe('being let into every site', () => {
  it('is having the one leave for all of them, which the manifest says may be asked for', async () => {
    expect(await isInEverySite(letIn('https://*/*'))).toBe(true);
    expect(OPTIONAL_HOSTS).toContain('https://*/*');
  });

  it('is asked for at once, as the browser asks only while it handles a press', async () => {
    const request = vi.fn(() => Promise.resolve(true));
    const asked = askForEverySite({ request });
    expect(request).toHaveBeenCalledExactlyOnceWith({ origins: ['https://*/*'] });
    expect(await asked).toBe(true);
  });

  it('isn’t having some, however many', async () => {
    expect(await isInEverySite(letIn('https://*.bamboohr.com/*', 'http://*/*'))).toBe(false);
  });
});
