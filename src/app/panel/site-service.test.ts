import { describe, expect, it } from 'vitest';
import type { PostingPart } from '../../boards/description';
import { siteService } from './site-service';

/* The why card's look at the company's own site, in the side panel (SPEC 4.14 with 2.7). */

const POSTING = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';
const DOMAIN = 'practicestudio.example';
const CREWS = `https://www.${DOMAIN}/crews`;
/** A made-up posting that links to its company's crews page. */
const PARTS: PostingPart[] = [
  { headings: [], lines: ['We keep 12 islands connected all year.'], links: [CREWS] },
];

/** The service, with stand-ins for their AI, the posting, the browser and the site. */
function service({
  ai = true,
  parts = PARTS,
  allowed = false,
  yes = false,
}: { ai?: boolean; parts?: PostingPart[]; allowed?: boolean; yes?: boolean } = {}) {
  const requested: string[] = [];
  const sent: string[] = [];
  const asked: unknown[] = [];
  const made = siteService({
    hasAi: () => Promise.resolve(ai),
    posting: () => Promise.resolve({ company: 'practice-studio', parts }),
    access: {
      hasDomain: () => Promise.resolve(allowed),
      requestDomain: (domain) => {
        requested.push(domain);
        return Promise.resolve(yes);
      },
    },
    ask: (task) => {
      asked.push(task);
      return Promise.resolve({ hooks: [] });
    },
    // No page comes: what's asked for is what's checked here (`readSite` has its own tests).
    send: (address) => {
      sent.push(
        typeof address === 'string' ? address : address instanceof URL ? address.href : address.url,
      );
      return Promise.reject(new Error('Not in this test.'));
    },
  });
  return { made, requested, sent, asked };
}

describe('the company’s site for the why card', () => {
  it('is the site its posting links to, only with an AI of theirs, with whether the browser lets fillfree read it', async () => {
    expect(await service().made.find(POSTING)).toEqual({ domain: DOMAIN, allowed: false });
    expect(await service({ allowed: true }).made.find(POSTING)).toEqual({
      domain: DOMAIN,
      allowed: true,
    });
    expect(await service({ ai: false }).made.find(POSTING)).toBeUndefined();
    const nowhere = [{ headings: [], lines: ['We keep 12 islands connected all year.'] }];
    expect(await service({ parts: nowhere }).made.find(POSTING)).toBeUndefined();
  });

  it('asks the browser for its domain within the press, before anything is awaited, and reads nothing on a no', async () => {
    const { made, requested, sent, asked } = service();
    await made.find(POSTING);

    const reading = made.read(POSTING);
    expect(requested).toEqual([DOMAIN]);
    expect(await reading).toBe('refused');
    expect(sent).toEqual([]);
    expect(asked).toEqual([]);
  });

  it('reads its home page and the pages its posting links to only with the browser’s yes', async () => {
    const { made, requested, sent } = service({ yes: true });
    await made.find(POSTING);

    // No page came, so nothing could be read.
    expect(await made.read(POSTING)).toEqual({ read: false });
    expect(requested).toEqual([DOMAIN]);
    expect([...sent].sort()).toEqual([`https://www.${DOMAIN}/`, CREWS]);
  });

  it('asks the browser nothing for a posting it found no site for', async () => {
    const { made, requested, sent } = service({ ai: false, yes: true });
    await made.find(POSTING);

    expect(await made.read(POSTING)).toEqual({ read: false });
    expect(requested).toEqual([]);
    expect(sent).toEqual([]);
  });
});
