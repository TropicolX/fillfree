import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { newGradPage } from '../../src/boards/new-grad';
import { BoardEmployer, type BoardJob, type EmployerJobs } from '../../src/job-board/job';
import { isSoftware } from '../../src/job-board/software';
import type { Support } from '../../src/jobs/support';
import type { Ask } from './ask';
import { KEPT_FOR, workedOut } from './collect';
import { namedInList } from './company';
import { writeWhole } from './kept-files';

/*
 * The New Grad list: new graduates' jobs in North America, kept by hand on GitHub in one file that
 * its table is made from, under the MIT licence (`LICENCE`). It has no postings. Each job's link is
 * a short one that goes on to the employer's page, on a site whose robots.txt asks programs not to
 * follow it, so it's kept as it is.
 */
const LIST =
  'https://raw.githubusercontent.com/vanshb03/New-Grad-2027/dev/.github/scripts/listings.json';

/** Its licence, which goes with what's made from it. */
export const LICENCE = `Some of the jobs in these files, those on the board "new-grad", are from the New Grad 2027 list,
https://github.com/vanshb03/New-Grad-2027, under this licence:

The MIT License (MIT)

Copyright (c) 2025 Vansh Bataviya

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
`;

/** What's kept of the list in a folder, in `new-grad.json`. */
interface Kept {
  readAt: number;
  jobs: { company: string; job: BoardJob }[];
}

const InList = z.object({
  url: z.string(),
  company_name: z.string(),
  title: z.string().min(1),
  locations: z.array(z.string()),
  sponsorship: z.string().nullish().catch(undefined),
  active: z.boolean(),
  is_visible: z.boolean().default(true),
  /** In seconds. */
  date_posted: z.number().positive().nullish().catch(undefined),
});

/** What the list says of a visa, where it says: most of its jobs are "Other". */
const VISAS: Readonly<Record<string, Support['visa']>> = {
  'Offers Sponsorship': 'yes',
  'Does Not Offer Sponsorship': 'no',
  'U.S. Citizenship is Required': 'no',
};

/** A job's name in the list's own links, where its link is one. */
function nameIn(url: string): string | undefined {
  const name = /\/([\w-]+)$/.exec(url)?.[1];
  return name !== undefined && newGradPage(name) === url ? name : undefined;
}

/** An employer's name in fillfree's files, from what the list calls it: "northwind-freight". */
const slugOf = (company: string) =>
  company
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '');

const employerOf = (company: string): BoardEmployer => ({
  board: 'new-grad',
  name: slugOf(company),
  company,
});

/** An open software job in the list, and whose it is: none for any other. */
function keptFrom(one: z.infer<typeof InList>): Kept['jobs'][number] | undefined {
  const job = nameIn(one.url);
  if (job === undefined || !one.active || !one.is_visible || !isSoftware(one.title)) return;
  const company = namedInList({ name: one.company_name });
  // Named as it will be in the files, so none gets there with a name nothing can be asked by.
  if (company === undefined || !BoardEmployer.safeParse(employerOf(company)).success) return;
  const visa = VISAS[one.sponsorship ?? ''];
  const places = one.locations.map((place) => place.trim()).filter((place) => place !== '');
  const listed = {
    job,
    title: one.title,
    place: '',
    places,
    ...(typeof one.date_posted === 'number' && { postedAt: one.date_posted * 1000 }),
  };
  // With no posting it asks for nothing that's known.
  const found = workedOut(listed, company);
  return { company, job: { ...found, ...(visa !== undefined && { visa }) } };
}

const at = (folder: string) => join(folder, 'new-grad.json');
const readKept = (folder: string): Kept =>
  existsSync(at(folder))
    ? (JSON.parse(readFileSync(at(folder), 'utf8')) as Kept)
    : { readAt: 0, jobs: [] };

/**
 * Reads the list, keeps its open software jobs in the folder's `new-grad.json`, and says how it
 * went. All of it is one file, so a job goes as soon as it's marked closed there.
 */
export async function readNewGrad(folder: string, ask: Ask, now = Date.now()): Promise<string> {
  const answer = await ask(LIST);
  const rows = answer.kind === 'answered' ? z.array(z.unknown()).safeParse(answer.data).data : [];
  const listed = (rows ?? []).flatMap((one) => InList.safeParse(one).data ?? []);
  if (listed.length === 0) {
    const why = { answered: 'a list in another shape', gone: 'it’s gone', failed: '' }[answer.kind];
    return `The New Grad list couldn’t be read: ${answer.kind === 'failed' ? answer.why : why}`;
  }
  const last = readKept(folder);
  const before = new Map(last.jobs.map(({ job }) => [job.job, job.foundAt]));
  const jobs = listed.flatMap((one) => {
    const kept = keptFrom(one);
    if (kept === undefined) return [];
    const foundAt = before.get(kept.job.job) ?? now;
    return [{ ...kept, job: { ...kept.job, foundAt } }];
  });
  writeWhole(at(folder), { readAt: now, jobs } satisfies Kept);
  const open = listed.filter(({ active, is_visible }) => active && is_visible).length;
  return `${String(jobs.length)} software jobs on the New Grad list, of ${String(open)} open there`;
}

/** What the list has, by employer: nothing once it hasn't been read for days. */
export function onNewGrad(folder: string, now: number): EmployerJobs[] {
  const { readAt, jobs } = readKept(folder);
  if (now - readAt > KEPT_FOR) return [];
  const employers = new Map<string, { employer: BoardEmployer; jobs: BoardJob[] }>();
  for (const { company, job } of jobs) {
    const employer = employerOf(company);
    const { jobs: theirs } = employers.get(employer.name) ?? { jobs: [] };
    employers.set(employer.name, { employer, jobs: [...theirs, job] });
  }
  return [...employers.values()];
}
