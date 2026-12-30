import { describe, expect, it } from 'vitest';
import { isInEverySite } from './every-site';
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

  it('isn’t having some, however many', async () => {
    expect(await isInEverySite(letIn('https://*.bamboohr.com/*', 'http://*/*'))).toBe(false);
  });
});
