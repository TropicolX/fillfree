import { describe, expect, it } from 'vitest';
import { browserMbOf, memoryOf, pssKbOf, report, samplesIn } from './memory.ts';

describe('the runner’s memory while browser tests run', () => {
  it('reads what the system has in all and has left, in megabytes', () => {
    const meminfo = [
      'MemTotal:       16381388 kB',
      'MemFree:         1024000 kB',
      'MemAvailable:    8190694 kB',
    ].join('\n');
    expect(memoryOf(meminfo)).toEqual({ totalMb: 15997, availableMb: 7999 });
  });

  it('adds up the browser’s processes by name, each by its share of the pages it shares', () => {
    const ps = [
      '  101 firefox',
      '  102 Isolated Web Co',
      '  103 Web Content',
      '  104 WebExtensions',
      '  105 node',
      '  106 chrome',
      '  107 bash',
    ].join('\n');
    const pss = new Map([
      [101, 512_000],
      [102, 1_048_576],
      [103, 204_800],
      [104, 102_400],
      [105, 307_200],
      [106, 51_200],
      [107, 10_240],
    ]);
    expect(browserMbOf(ps, (pid) => pss.get(pid) ?? 0)).toBe(500 + 1024 + 200 + 100 + 50);
    const rollup = ['Rss:              921600 kB', 'Pss:              512000 kB'].join('\n');
    expect(pssKbOf(rollup)).toBe(512_000);
    expect(pssKbOf('')).toBe(0);
  });

  it('says the runner’s size, the least it had left and the most the browser held', () => {
    const samples = samplesIn(
      ['0 9000 300', '1 4000 3100', '2 5000 3900', 'garbled', '3 cut 4', ''].join('\n'),
    );
    expect(samples).toHaveLength(3);
    expect(report(samples, 15997, 4)).toBe(
      [
        'The runner has 15997 MB and 4 cores; 3 seconds sampled.',
        'Least left: 4000 MB, at 1s.',
        'Most the browser held (PSS): 3900 MB, at 2s.',
      ].join('\n'),
    );
    expect(report([], 15997, 4)).toBe('The runner has 15997 MB and 4 cores; nothing was sampled.');
  });
});
