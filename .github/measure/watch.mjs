// Says every so often what the reader's memory is, and which functions made what's still held.
import { readFileSync } from 'node:fs';
import { Session } from 'node:inspector/promises';
import { getHeapSpaceStatistics } from 'node:v8';
if (process.argv[1]?.endsWith('careers.ts')) {
  const session = new Session();
  session.connect();
  await session.post('HeapProfiler.enable');
  await session.post('HeapProfiler.startSampling', { samplingInterval: 1 << 20 });
  const began = Date.now();
  const mb = (n) => Math.round(n / 1e6);
  const free = () => Number(/MemAvailable:\s+(\d+)/.exec(readFileSync('/proc/meminfo', 'utf8'))?.[1]) / 1000;
  const swap = () => Number(/SwapFree:\s+(\d+)/.exec(readFileSync('/proc/meminfo', 'utf8'))?.[1]) / 1000;
  const who = async () => {
    const { profile } = await session.post('HeapProfiler.getSamplingProfile');
    const own = new Map();
    const under = new Map();
    const walk = (node, stack) => {
      const { functionName, url, lineNumber } = node.callFrame;
      const name = `${functionName || '(none)'} ${url.split('/').slice(-2).join('/')}:${lineNumber + 1}`;
      const isOurs = url.includes('/scripts/') || url.includes('/src/');
      const here = isOurs ? [...stack, name] : stack;
      own.set(name, (own.get(name) ?? 0) + node.selfSize);
      const path = here.slice(-3).join(' > ');
      under.set(path, (under.get(path) ?? 0) + node.selfSize);
      for (const child of node.children) walk(child, here);
    };
    walk(profile.head, []);
    const top = (of) => [...of].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([name, size]) => `    ${mb(size)} MB ${name}`).join('\n');
    console.log(`  held, by what made it:\n${top(own)}\n  by ours above it:\n${top(under)}`);
  };
  let n = 0;
  const say = async () => {
    const { rss, heapUsed, heapTotal, external, arrayBuffers } = process.memoryUsage();
    const kinds = Object.entries(Object.groupBy(process.getActiveResourcesInfo(), (one) => one)).map(([kind, all]) => `${kind} ${all.length}`).join(' ');
    console.log(`${Math.round((Date.now() - began) / 1000)}s rss ${mb(rss)} heap ${mb(heapUsed)} of ${mb(heapTotal)} external ${mb(external)} buffers ${mb(arrayBuffers)} free ${Math.round(free())} swap ${Math.round(swap())} | ${kinds}`);
    n += 1;
    if (n % 20 === 0) {
      console.log('  spaces', getHeapSpaceStatistics().map(({ space_name, space_used_size }) => `${space_name} ${mb(space_used_size)}`).join(', '));
      await who();
    }
    if (free() < 1500) {
      await who();
      console.log('Too little left: stopping.');
      process.exit(3);
    }
  };
  setInterval(() => void say(), 15_000).unref();
}
