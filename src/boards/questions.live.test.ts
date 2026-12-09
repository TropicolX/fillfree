import { describe, expect, it } from 'vitest';
import { questionsOf } from './questions';

/**
 * A live check of Greenhouse's public API, opt-in: LIVE_CHECKS=1 runs it, with an employer's
 * board named in LIVE_GREENHOUSE_BOARD (none is written here). It reads that board's first job's
 * form: two GET requests, with no cookies.
 */
const company = process.env['LIVE_GREENHOUSE_BOARD'] ?? '';

describe.runIf(process.env['LIVE_CHECKS'] === '1' && company !== '')(
  'a Greenhouse job’s questions, live',
  () => {
    it('reads the form of a job the board lists now', { timeout: 60_000 }, async () => {
      const list = (await (
        await fetch(`https://boards-api.greenhouse.io/v1/boards/${company}/jobs`)
      ).json()) as { jobs: { id: number }[] };
      const [listed] = list.jobs;
      if (listed === undefined) throw new Error('That board lists no job now.');

      const fields = await questionsOf({
        board: 'greenhouse',
        company,
        job: String(listed.id),
        applying: true,
      });

      // What every Greenhouse form asks, under the names its page uses.
      expect(fields?.find(({ id }) => id === 'first_name')).toMatchObject({ kind: 'text' });
      expect(fields?.find(({ id }) => id === 'resume')).toMatchObject({ kind: 'file' });
      expect(fields?.filter(({ label }) => label.trim() === '')).toEqual([]);
      // A list comes with its choices, which the page shows only once it's opened.
      expect(
        fields?.filter(({ kind, options }) => kind === 'combobox' && options.length === 0),
      ).toEqual([]);
    });
  },
);
