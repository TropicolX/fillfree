import { describe, expect, it } from 'vitest';
import type { UsageApplication } from '../../ai/usage-log';
import { siteService } from './site-service';

/*
 * The why card's read of the company's site, asked of their AI for the application it's at (SPEC
 * 4.14's request budget). In the browser, as its pages are read with the browser's own parser.
 */

const POSTING = 'https://job-boards.greenhouse.io/practice-studio/jobs/4100';
const DOMAIN = 'practicestudio.example';
const CREWS = `https://www.${DOMAIN}/crews`;

describe('the company’s site for the why card', () => {
  it('asks their AI for the hooks on its pages for the application it’s at', async () => {
    const askedFor: (UsageApplication | undefined)[] = [];
    const made = siteService({
      hasAi: () => Promise.resolve(true),
      posting: () =>
        Promise.resolve({
          company: 'practice-studio',
          parts: [
            { headings: [], lines: ['We keep 12 islands connected all year.'], links: [CREWS] },
          ],
        }),
      access: {
        hasDomain: () => Promise.resolve(true),
        requestDomain: () => Promise.resolve(true),
      },
      ask: (_task, application) => {
        askedFor.push(application);
        return Promise.resolve({ hooks: [] });
      },
      // Each of its pages, a made-up line about its crews.
      send: () =>
        Promise.resolve(
          new Response('<main><p>Our crews are home every night.</p></main>', {
            headers: { 'content-type': 'text/html; charset=utf-8' },
          }),
        ),
    });
    await made.find(POSTING);
    const here = { address: POSTING, title: 'Harbour Pilot at Practice Studio' };

    await made.read(POSTING, here);

    expect(askedFor).toEqual([here]);
  });
});
