import { z } from 'zod';
import { plain } from '../engine/fit';
import { boardNamesFor, titlesAmong } from './names';
import type { Board, Posting } from './posting';

/** A job as a board lists it: the board's own name for it, its title, and where it is. */
export interface Listed {
  job: string;
  title: string;
  place: string;
}

/** A place a board gives in parts, as one line. */
const line = (...parts: (string | null | undefined)[]) =>
  parts.filter((part) => typeof part === 'string' && part.trim() !== '').join(', ');

const Ashby = z.object({
  jobs: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      location: z.string().nullish(),
      isListed: z.boolean().optional(),
    }),
  ),
});
const Lever = z.array(
  z.object({
    id: z.string(),
    text: z.string(),
    categories: z.object({ location: z.string().nullish() }).nullish(),
  }),
);
const Greenhouse = z.object({
  jobs: z.array(
    z.object({
      id: z.number(),
      title: z.string(),
      location: z.object({ name: z.string().nullish() }).nullish(),
    }),
  ),
});
const Workable = z.object({
  jobs: z.array(
    z.object({
      shortcode: z.string(),
      title: z.string(),
      city: z.string().nullish(),
      state: z.string().nullish(),
      country: z.string().nullish(),
    }),
  ),
});

/**
 * Each board's public list of an employer's jobs, most likely board first (a sample
 * found 18 on Ashby, 14 on Lever, 4 on Greenhouse and none on Workable): where it is, and how to
 * read its answer, which is checked as anything from the network is. A job a board has taken
 * off its list isn't one. Their hosts are among the sites fillfree may use without asking
 * (SPEC 2.7).
 */
const BOARDS: readonly {
  board: Board;
  at: (name: string) => string;
  read: (answer: unknown) => Listed[] | undefined;
}[] = [
  {
    board: 'ashby',
    at: (name) => `https://api.ashbyhq.com/posting-api/job-board/${name}`,
    read: (answer) =>
      Ashby.safeParse(answer)
        .data?.jobs.filter((job) => job.isListed !== false)
        .map(({ id, title, location }) => ({ job: id, title, place: line(location) })),
  },
  {
    board: 'lever',
    at: (name) => `https://api.lever.co/v0/postings/${name}?mode=json`,
    read: (answer) =>
      Lever.safeParse(answer).data?.map(({ id, text, categories }) => ({
        job: id,
        title: text,
        place: line(categories?.location),
      })),
  },
  {
    board: 'greenhouse',
    at: (name) => `https://boards-api.greenhouse.io/v1/boards/${name}/jobs`,
    read: (answer) =>
      Greenhouse.safeParse(answer).data?.jobs.map(({ id, title, location }) => ({
        job: String(id),
        title,
        place: line(location?.name),
      })),
  },
  {
    board: 'workable',
    at: (name) => `https://apply.workable.com/api/v1/widget/accounts/${name}`,
    read: (answer) =>
      Workable.safeParse(answer).data?.jobs.map(({ shortcode, title, city, state, country }) => ({
        job: shortcode,
        title,
        place: line(city, state, country),
      })),
  },
];

/**
 * How long a board has to answer, in milliseconds, before it's taken as not answering: the side
 * panel waits on it before it shows a form.
 */
const ASK_WAIT = 5000;

/**
 * A board's answer as data, or nothing: no such employer, no answer in time, or one that isn't
 * JSON.
 */
export async function ask(address: string, send: typeof fetch, wait = ASK_WAIT): Promise<unknown> {
  try {
    // No cookies: a job board never learns who is looking.
    const answer = await send(address, {
      credentials: 'omit',
      headers: { accept: 'application/json' },
      signal: AbortSignal.timeout(wait),
    });
    return answer.ok ? ((await answer.json()) as unknown) : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Every job an employer's own board lists, by the employer's name there. Nothing where the board
 * doesn't answer, answers in a shape it doesn't know, or is one fillfree reads no list of
 * (Workday's). Lever's EU instance answers on its own host; Greenhouse's EU boards aren't
 * measured, so aren't asked.
 */
export async function listedOn(
  board: Board,
  company: string,
  send: typeof fetch = fetch,
  eu = false,
  wait = ASK_WAIT,
): Promise<Listed[] | undefined> {
  const list = BOARDS.find((each) => each.board === board);
  if (list === undefined || (eu && board !== 'lever')) return undefined;
  const address = list.at(encodeURIComponent(company));
  const at = eu ? address.replace('//api.lever.co/', '//api.eu.lever.co/') : address;
  return list.read(await ask(at, send, wait));
}

/**
 * A posting as its own board lists it, by the job's own name there: its title and place. Nothing
 * where the board's public list of the employer's jobs doesn't hold it (`listedOn`), or for an
 * address that names no employer or job.
 */
export async function onItsBoard(
  posting: Posting,
  send: typeof fetch = fetch,
): Promise<Found | undefined> {
  const { board, company, job } = posting;
  if (company === undefined || job === undefined) return undefined;
  const listed = (await listedOn(board, company, send, posting.eu === true))?.find(
    (each) => each.job === job,
  );
  return listed === undefined ? undefined : { posting, title: listed.title, place: listed.place };
}

/** A listing's job as an employer's own board holds it. */
export interface Found {
  posting: Posting;
  /** The job's title as the employer's board writes it. */
  title: string;
  /** Where the board says the job is, in its own words; empty when it doesn't say. */
  place: string;
}

/**
 * The parts a place is written in, each as plain words: "London, United Kingdom", "Remote -
 * London" and "London / Remote" all have "london" among theirs.
 */
const partsOf = (place: string) =>
  place
    .split(/[,/|;()]|\s[-–—]\s/)
    .map((part) => plain(part))
    .filter((part) => part !== '');

/**
 * A listing found on the employer's own board, from its company's name and its title: each
 * guess at the board's name is asked of each board in turn, one request at a time, and the
 * first board that holds the title is the answer. An employer often lists one title a place, so
 * the answer is every posting with that title, or only those in the listing's town when it
 * names one the board has. None when no board answers to the name with that job on it. At most
 * three names and four boards, twelve requests; a sample took under six a company.
 */
export async function findOnBoards(
  listing: { company: string; title: string; place?: string },
  send: typeof fetch = fetch,
): Promise<Found[]> {
  // The town a listing's place starts with: "London" of "London, UK".
  const [town = ''] = partsOf(listing.place ?? '');
  for (const name of boardNamesFor(listing.company)) {
    for (const { board, at, read } of BOARDS) {
      const jobs = read(await ask(at(name), send)) ?? [];
      const same = titlesAmong(
        listing.title,
        jobs.map(({ title }) => title),
      ).flatMap((index) => jobs[index] ?? []);
      // The town as a whole part of the board's place, never as letters inside another: "LA"
      // isn't in "Atlanta", nor "York" in "New York".
      const there = town === '' ? [] : same.filter(({ place }) => partsOf(place).includes(town));
      const found = there.length > 0 ? there : same;
      if (found.length > 0) {
        return found.map(({ job, title, place }) => ({
          posting: { board, company: name, job, applying: false },
          title,
          place,
        }));
      }
    }
  }
  return [];
}
