import { describe, expect, it } from 'vitest';
import { findOnBoards } from './lookup';
import { applicationOf, postingAt } from './posting';

/**
 * A live check of the boards' public APIs, opt-in: LIVE_CHECKS=1 runs it, with an employer named
 * in LIVE_BOARD_COMPANY (none is written here). It reads that employer's public list on Lever,
 * takes its first job's title, and looks the job up from the name and the title alone, as a
 * listing from some other board would be: a dozen GET requests at most, with no cookies.
 */
const company = process.env['LIVE_BOARD_COMPANY'] ?? '';

describe.runIf(process.env['LIVE_CHECKS'] === '1' && company !== '')(
  'an employer’s board, live',
  () => {
    it(
      'finds a job the employer lists, from its name, title and place',
      { timeout: 60_000 },
      async () => {
        const list = (await (
          await fetch(`https://api.lever.co/v0/postings/${company.toLowerCase()}?mode=json&limit=1`)
        ).json()) as {
          id: string;
          text: string;
          applyUrl: string;
          categories: { location: string };
        }[];
        const [listed] = list;
        if (listed === undefined) throw new Error('That employer lists no job on Lever now.');

        const found = await findOnBoards({
          company,
          title: listed.text,
          place: listed.categories.location,
        });

        // The posting itself is among them, with the form the board's own API names for it.
        expect(found.map(({ posting }) => posting.board)).toContain('lever');
        expect(found.map(({ posting }) => applicationOf(posting))).toContain(listed.applyUrl);
        expect(postingAt(listed.applyUrl)).toMatchObject({ job: listed.id, applying: true });
        // Every one is that title, in that town.
        expect(new Set(found.map(({ title }) => title))).toEqual(new Set([listed.text]));
      },
    );
  },
);
