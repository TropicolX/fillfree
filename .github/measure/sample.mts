import { hiringIn } from '../../scripts/job-board/hiring.ts';
import { boardAsker } from '../../scripts/job-board/ask.ts';
import { keyOf } from '../../scripts/job-board/collect.ts';
import { laneOf, look, readLogos } from '../../scripts/job-board/logos.ts';

/* What a sample of the careers sites with no logo answer from here. Prints counts alone. */
const folder = process.argv[2] ?? '';
const found = readLogos(folder);
const seen = new Set<string>();
const none = hiringIn(folder).filter(({ employer }) => {
  const key = keyOf(employer);
  if (seen.has(key) || laneOf(employer) !== 'careers') return false;
  seen.add(key);
  const it = found.get(key);
  return it !== undefined && it.logo === undefined;
});
const TOP = 150;
const step = Math.ceil((none.length - TOP) / 350);
const pick = [...none.slice(0, TOP), ...none.slice(TOP).filter((_, at) => at % step === 0)];
const ask = boardAsker();
const counts = new Map<string, [number, number]>();
const add = (key: string, jobs: number) => {
  const [n, sum] = counts.get(key) ?? [0, 0];
  counts.set(key, [n + 1, sum + jobs]);
};
let next = 0;
await Promise.all(
  Array.from({ length: 60 }, async () => {
    for (let at = next++; at < pick.length; at = next++) {
      const { employer, jobs, job } = pick[at] ?? {};
      if (employer === undefined || jobs === undefined) continue;
      const part = at < TOP ? 'top' : 'rest';
      const how = found.get(keyOf(employer))?.unanswered === true ? 'unanswered' : 'none';
      const said: string[] = [];
      const wasJob: string[] = [];
      let isJob = false;
      const search = await look(
        employer,
        undefined,
        async (address, what, within) => {
          const came = await ask(address, what, within);
          const own = new URL(address).hostname === employer.name ? 'own' : 'other';
          if (what === 'page' && new URL(address).pathname !== '/') isJob = true;
          if (isJob) wasJob.push(address);
          const kind = isJob && what === 'page' ? 'job' : what;
          said.push(`${own} ${String(kind)}: ${came.kind}${came.kind === 'failed' ? ` ${came.why}` : ''}`);
          return came;
        },
        job,
      );
      const by = search.best === undefined ? 'still none' : wasJob.includes(search.best.from) ? 'by its job' : 'by a front page';
      add(`${part} | was ${how} | ${by}`, jobs);
      if (search.best === undefined) for (const one of new Set(said)) add(`   still none, ${one}`, jobs);
      else if (by === 'by its job') for (const one of new Set(said)) add(`   by its job, ${one}`, jobs);
    }
  }),
);
console.log(`${String(none.length)} with none, ${String(pick.length)} looked at`);
for (const [key, [n, jobs]] of [...counts].sort(([a], [b]) => a.localeCompare(b))) console.log(`${key}: ${String(n)} (${String(jobs)} jobs)`);
