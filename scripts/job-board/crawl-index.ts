// Finds the sites with pages that look like jobs', or like a list of them, in a crawl of the web, a
// share of its index on each of a few machines, for `pnpm jobs:crawl-careers` to open some of them.
//
// Run: pnpm jobs:crawl-index <folder> <crawl> <share> [--no-lists]
// The index is a few hundred gigabytes, and nearly all of its lines are thrown away unread
// (`crawl-pages.ts`). What a share finds is written to a file of its own in the folder's `pages/`:
// "2-of-20.json". With `--no-lists`, a site with nothing else is left out: those have to be opened, and
// that takes days for each crawl.
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isLeftOut } from './careers';
import { shareNamed, type Share } from './careers-shares';
import { MAY_BE_JOB, sitesWithJobs, type WithJobs } from './crawl-pages';
import { writeWhole } from './kept-files';
import { isOnBoard } from './sites';
import { eachOf, pathsIn, readBy } from './whole-files';

/** The files of a crawl's index. */
const filesOf = async (crawl: string, send: typeof fetch): Promise<string[]> =>
  (await pathsIn(`crawl-data/${crawl}/cc-index.paths.gz`, send)).filter((path) =>
    /\/cdx-\d+\.gz$/.test(path),
  );

/** What finds the lines that may be of a job's page: a hundredth of them. */
const MAY_BE = ['grep', '-aE', MAY_BE_JOB];

/** Whether a site's jobs come another way, or not at all: nothing of it need be opened. */
const isRead = ({ host, some, list }: WithJobs) =>
  isLeftOut(host) || [...some, ...(list ? [list] : [])].some(({ address }) => isOnBoard(address));

/** Looks through a share of a crawl's index, and says how it went. */
export async function findPages(
  folder: string,
  crawl: string,
  share: Share,
  { send = fetch, withLists = true }: { send?: typeof fetch; withLists?: boolean } = {},
): Promise<string> {
  const files = (await filesOf(crawl, send)).filter((_, i) => i % share.of === share.at - 1);
  const found: WithJobs[] = [];
  await eachOf(files, async (file) => {
    const sites = await readBy(MAY_BE, file, sitesWithJobs, send);
    found.push(...sites.filter((site) => !isRead(site)));
  });
  mkdirSync(join(folder, 'pages'), { recursive: true });
  const name = `${String(share.at)}-of-${String(share.of)}`;
  const withPages = found.filter((site) => site.pages > 0);
  writeWhole(join(folder, 'pages', `${name}.json`), withLists ? found : withPages);
  const pages = withPages.reduce((sum, site) => sum + site.pages, 0);
  return (
    `${crawl}, ${name}: ${String(withPages.length)} sites with ${String(pages)} pages like a job’s, ` +
    `and ${String(found.length - withPages.length)} more with a list of jobs` +
    `${withLists ? '' : ', which are left out'}, ` +
    `in ${String(files.length)} files of its index`
  );
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder, crawl, words = '', option] = process.argv.slice(2);
  const share = shareNamed(words);
  if (folder === undefined || crawl === undefined || share === undefined) {
    console.error(
      'Which folder, and which share of which crawl? "crawled CC-MAIN-2027-09 2-of-20"',
    );
    process.exit(2);
  }
  console.log(await findPages(folder, crawl, share, { withLists: option !== '--no-lists' }));
}
