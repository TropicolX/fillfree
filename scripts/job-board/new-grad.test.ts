import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Answer } from './ask';
import { onNewGrad, readNewGrad } from './new-grad';

/* The New Grad list read into a folder, from a made-up one in its shape. */

const DAY = 24 * 60 * 60 * 1000;
const NOW = Date.UTC(2026, 11, 27);

let folder: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'new-grad-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true });
});

/** A job as the list has it. */
const listed = (code: string, over: Record<string, unknown> = {}) => ({
  id: `id-${code}`,
  url: `https://go.vansh.nyc/${code}`,
  company_name: 'Northwind Freight',
  title: 'Software Engineer, New Grad',
  locations: ['Seattle, WA'],
  sponsorship: 'Other',
  active: true,
  is_visible: true,
  date_posted: NOW / 1000 - 86_400,
  ...over,
});

const answering = (data: unknown) => {
  const asked: string[] = [];
  const ask = (address: string): Promise<Answer> => {
    asked.push(address);
    return Promise.resolve({ kind: 'answered', data } as Answer);
  };
  return { ask, asked };
};

describe('the New Grad list', () => {
  it('gives its open software jobs by employer, with where, when and what it says of a visa', async () => {
    const { ask, asked } = answering([
      listed('4k2', { locations: [' Seattle, WA', ''] }),
      listed('4k3', { title: 'Backend Engineer', sponsorship: 'Offers Sponsorship' }),
      listed('5a1', {
        company_name: ' Harbour Ferries, Inc. ',
        sponsorship: 'U.S. Citizenship is Required',
        locations: ['Austin, TX', 'Toronto, Canada', 'Remote'],
      }),
      listed('5a2', { sponsorship: 'Does Not Offer Sponsorship', title: 'iOS Engineer' }),
    ]);

    const said = await readNewGrad(folder, ask, NOW);

    expect(asked).toHaveLength(1);
    expect(said).toBe('4 software jobs on the New Grad list, of 4 open there');
    const all = onNewGrad(folder, NOW);
    expect(all.map(({ employer }) => employer)).toEqual([
      { board: 'new-grad', name: 'northwind-freight', company: 'Northwind Freight' },
      { board: 'new-grad', name: 'harbour-ferries-inc', company: 'Harbour Ferries, Inc.' },
    ]);
    const [northwind, harbour] = all;
    expect(northwind?.jobs.map(({ job, visa }) => [job, visa])).toEqual([
      ['4k2', undefined],
      ['4k3', 'yes'],
      ['5a2', 'no'],
    ]);
    expect(northwind?.jobs[0]).toEqual({
      job: '4k2',
      title: 'Software Engineer, New Grad',
      places: ['Seattle, WA'],
      countries: ['US'],
      regions: [],
      remote: false,
      postedAt: NOW - DAY,
      foundAt: NOW,
    });
    expect(harbour?.jobs[0]).toMatchObject({
      countries: ['US', 'CA'],
      remote: true,
      visa: 'no',
    });
  });

  it('leaves out what’s closed, hidden, no software job, or linked to some other way', async () => {
    const { ask } = answering([
      listed('4k2'),
      listed('4k3', { active: false }),
      listed('4k4', { is_visible: false }),
      listed('4k5', { title: 'Marketing Associate' }),
      listed('4k6', { url: 'https://jobs.example.com/4k6' }),
      listed('4k7', { company_name: '' }),
      // A name with nothing in it to make an address of.
      listed('4k9', { company_name: '!!!' }),
      // Nor in what's left of one once it's cut to the employer's.
      listed('4ka', { company_name: '!!! - Careers' }),
      { url: 'https://go.vansh.nyc/4k8' },
    ]);

    expect(await readNewGrad(folder, ask, NOW)).toBe(
      '1 software jobs on the New Grad list, of 6 open there',
    );
    expect(onNewGrad(folder, NOW).flatMap(({ jobs }) => jobs.map(({ job }) => job))).toEqual([
      '4k2',
    ]);
  });

  it('keeps when each was first there, and lets one go once it’s closed', async () => {
    await readNewGrad(folder, answering([listed('4k2'), listed('4k3')]).ask, NOW);
    await readNewGrad(folder, answering([listed('4k2'), listed('4k4')]).ask, NOW + DAY);

    const jobs = onNewGrad(folder, NOW + DAY).flatMap((each) => each.jobs);
    expect(jobs.map(({ job, foundAt }) => [job, foundAt])).toEqual([
      ['4k2', NOW],
      ['4k4', NOW + DAY],
    ]);
  });

  it('is as it was where the list can’t be read, for three days', async () => {
    await readNewGrad(folder, answering([listed('4k2')]).ask, NOW);

    const failing = () => Promise.resolve({ kind: 'failed', why: 'HTTP 500' } as Answer);
    expect(await readNewGrad(folder, failing, NOW + DAY)).toBe(
      'The New Grad list couldn’t be read: HTTP 500',
    );
    expect(await readNewGrad(folder, answering({ jobs: [] }).ask, NOW + DAY)).toBe(
      'The New Grad list couldn’t be read: a list in another shape',
    );
    const gone = () => Promise.resolve({ kind: 'gone' } as Answer);
    expect(await readNewGrad(folder, gone, NOW + DAY)).toMatch(/it’s gone$/);

    expect(onNewGrad(folder, NOW + 2 * DAY)).toHaveLength(1);
    expect(onNewGrad(folder, NOW + 4 * DAY)).toEqual([]);
  });
});
