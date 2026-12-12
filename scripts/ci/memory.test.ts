import { describe, expect, it } from 'vitest';
import { browserMbOf, memoryOf, report, samplesIn } from './memory.ts';

describe('the runner’s memory while browser tests run', () => {
  it('reads what the system has in all and has left, in megabytes', () => {
    const meminfo = [
      'MemTotal:       16381388 kB',
      'MemFree:         1024000 kB',
      'MemAvailable:    8190694 kB',
    ].join('\n');
    expect(memoryOf(meminfo)).toEqual({ totalMb: 15997, availableMb: 7999 });
  });

  it('adds up the browser’s processes by their names, and nothing else', () => {
    const ps = [
      ' 512000 firefox',
      '1048576 Isolated Web Co',
      ' 204800 Web Content',
      ' 102400 WebExtensions',
      ' 307200 node',
      '  51200 chrome',
      '  10240 bash',
    ].join('\n');
    expect(browserMbOf(ps)).toBe(500 + 1024 + 200 + 100 + 50);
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
        'Most the browser held: 3900 MB, at 2s.',
      ].join('\n'),
    );
    expect(report([], 15997, 4)).toBe('The runner has 15997 MB and 4 cores; nothing was sampled.');
  });
});
