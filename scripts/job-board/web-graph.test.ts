import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { webGraph } from './web-graph.fixture';
import { employersLinked, graphs } from './web-graph';

const GRAPH = 'cc-main-2027-jan-feb-mar';
const HOSTS = ['com,bamboohr,', 'com,personio,jobs,', 'com,teamtailor,', 'de,personio,jobs,'];

describe('employersLinked', () => {
  it('names the employers a graph has hosts of, each once, and the sites on job systems', async () => {
    const { send } = webGraph(GRAPH, [
      'kelpline.bamboohr.com',
      'jobs.personio.com',
      'harbour.jobs.personio.com',
      'brightwater.teamtailor.com',
      'tidewater.na.teamtailor.com',
      'teamtailors.com',
      'harbour.jobs.personio.de',
      'pilot.jobs.personio.de',
    ]);
    expect(await employersLinked(GRAPH, send, HOSTS)).toEqual({
      employers: [
        { board: 'personio', name: 'harbour' },
        { board: 'teamtailor', name: 'brightwater' },
        { board: 'teamtailor', name: 'tidewater.na' },
        { board: 'personio', name: 'pilot' },
      ],
      sites: ['kelpline.bamboohr.com'],
    });
  });

  it('names none by a board’s own pages, or by a host on another board', async () => {
    const { send } = webGraph(GRAPH, [
      'help.bamboohr.com',
      'images.kelpline.bamboohr.com',
      'kelpline.recruitee.com',
      'www.teamtailor.com',
    ]);
    expect(await employersLinked(GRAPH, send, HOSTS)).toEqual({ employers: [], sites: [] });
  });

  it('reads only the files that can hold them, by where each starts', async () => {
    const { send, asked } = webGraph(
      GRAPH,
      ['harbour.co', 'abacus.com'],
      // Teamtailor's first are after others, and go on into the next.
      ['kelp.com', 'brightwater.teamtailor.com'],
      ['kelpline.teamtailor.com', 'zebra.com'],
      ['zoo.com', 'harbour.de'],
      ['harbour.org'],
    );
    const { employers } = await employersLinked(GRAPH, send, ['com,teamtailor,']);
    expect(employers.map(({ name }) => name)).toEqual(['brightwater', 'kelpline']);
    expect(asked).toEqual([
      ...[0, 1, 2, 3, 4].map((n) => `the start of ${String(n)}`),
      'all of 1',
      'all of 2',
    ]);
  });

  it('reads the last file, and one far longer than what’s asked for to see its first line', async () => {
    // Names that don't zip well, so that the start of the file is only a small part of it.
    const others = Array.from({ length: 2000 }, () => `${randomBytes(12).toString('hex')}.com`);
    const { send } = webGraph(GRAPH, ['harbour.co'], [...others, 'kelpline.teamtailor.com']);
    expect((await employersLinked(GRAPH, send, ['com,teamtailor,'])).employers).toEqual([
      { board: 'teamtailor', name: 'kelpline' },
    ]);
  });

  it('fails where a file can’t be had, and never gives what it has so far', async () => {
    const { send } = webGraph(
      GRAPH,
      ['harbour.teamtailor.com'],
      ['kelpline.teamtailor.com', 'zoo.com'],
    );
    const half: typeof fetch = (input, init) => {
      const { url, headers } = new Request(input, init);
      return url.endsWith('part-00001.txt.gz') && !headers.has('range')
        ? Promise.resolve(new Response('', { status: 503 }))
        : send(input, init);
    };
    await expect(employersLinked(GRAPH, half, ['com,teamtailor,'])).rejects.toThrow('HTTP 503');
  });
});

describe('graphs', () => {
  it('names them as they’re listed', async () => {
    expect(await graphs(webGraph(GRAPH).send)).toEqual([GRAPH]);
  });
});
