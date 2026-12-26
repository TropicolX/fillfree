import { describe, expect, it } from 'vitest';
import { listAt, listedOn, readList } from './lookup';
import { position, positions } from './personio.fixture';

/* Made-up jobs, in the shape Personio's feed gives an employer's. */

/** The one job of a feed, with these parts of it otherwise. */
const read = (over: Parameters<typeof position>[0] = {}) => {
  const jobs = readList('personio', positions([position(over)]));
  expect(jobs).toHaveLength(1);
  return jobs?.[0];
};

describe('an employer’s jobs on Personio', () => {
  it('are in the feed at its own address there', async () => {
    const at = 'https://kelpline-ports.jobs.personio.de/xml';
    expect(listAt('personio', 'kelpline-ports')).toBe(at);
    const xml = { headers: { 'content-type': 'text/xml' } };
    const send = () => Promise.resolve(new Response(positions([position()]), xml));
    expect(await listedOn('personio', 'kelpline-ports', send)).toHaveLength(1);
  });

  it('have their place, when they were posted and their posting, each part under its title', () => {
    const parts = [
      ['What you’ll do', '<p>Plan the routes.</p>'],
      ['Tide &amp; time', '<ul><li>Pilotage &amp; tides</li></ul>'],
      ['', '<p>Write to us.</p>'],
    ] as const;
    expect(read({ parts })).toEqual({
      job: '2904417',
      title: 'Fleet Planner (m/w/d)',
      place: 'Lübeck',
      postedAt: Date.UTC(2026, 10, 25, 10, 30),
      posting: [
        { markup: '<p>Plan the routes.</p>', under: ['What you’ll do'] },
        { markup: '<ul><li>Pilotage &amp; tides</li></ul>', under: ['Tide & time'] },
        { markup: '<p>Write to us.</p>' },
      ],
    });
  });

  it('have every office they’re at', () => {
    expect(read({ offices: ['Lübeck', 'Kiel', 'Lübeck'] })).toMatchObject({
      place: 'Lübeck',
      places: ['Lübeck', 'Kiel'],
    });
  });

  it.each([
    [['Remote'], 'remote', { place: '' }],
    [['Lübeck', 'Hybrid'], 'hybrid', { place: 'Lübeck' }],
    [['Hybrid', 'Remote', 'Lübeck', 'Kiel'], 'remote', { places: ['Lübeck', 'Kiel'] }],
    [['Remote - Kiel'], undefined, { place: 'Remote - Kiel' }],
  ] as const)('take an office that says how it’s worked for that: %s', (offices, way, where) => {
    const job = read({ offices: [...offices] });
    expect(job?.workplace).toBe(way);
    expect(job).toMatchObject(where);
  });

  it.each([
    ['yearly', 'year'],
    ['monthly', 'month'],
    ['hourly', 'hour'],
  ])('have their pay where it’s given, %s', (type, per) => {
    const pay = (parts: string) =>
      `<salaryInformation>${parts}<currencySymbol>€</currencySymbol>` +
      `<currencyCode>EUR</currencyCode><type>${type}</type></salaryInformation>`;
    const both = pay('<min>4200.00</min><max>5100.50</max>');
    expect(read({ pay: both })?.pay).toEqual({ currency: 'EUR', min: 4200, max: 5100.5, per });
    const least = pay('<min>18.00</min>');
    expect(read({ pay: least })?.pay).toEqual({ currency: 'EUR', min: 18, per });
  });

  it('are still listed where one says little, and none can be read from another answer', () => {
    const little = read({ offices: [''], parts: [], date: '' });
    expect(little).toEqual({ job: '2904417', title: 'Fleet Planner (m/w/d)', place: '' });
    expect(readList('personio', positions([]))).toEqual([]);
    expect(readList('personio', positions([position()]).slice(0, -8))).toBeUndefined();
    expect(readList('personio', '<rss></rss>')).toBeUndefined();
    expect(readList('personio', {})).toBeUndefined();
  });
});
