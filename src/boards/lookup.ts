import { z } from 'zod';
import { plain } from '../engine/fit';
import { factsOf, momentOf, payOf, workplaceOf, type Facts } from '../jobs/facts';
import type { Markup } from './description';
import { boardNamesFor, titlesAmong } from './names';
import type { Board, Posting } from './posting';

/**
 * A job as a board lists it: the board's own name for it, its title, where it is, and what else
 * the board says of it.
 */
export interface Listed extends Facts {
  job: string;
  title: string;
  place: string;
  /**
   * Every place it's posted at, each with its country where the board gives that apart, where the
   * list says more than `place` does.
   */
  places?: readonly string[];
  /** The codes of the countries those are in, where the list gives them. */
  countries?: readonly string[];
  /** The employer's offices it's filed under, where the list gives them: Greenhouse's, in full. */
  offices?: readonly string[];
  /**
   * Its posting's markup, where the board's list gives it with the job: Lever's and Ashby's do,
   * and Greenhouse's in full.
   */
  posting?: readonly Markup[];
  /** When the board last changed its posting, where the list says. */
  revised?: string;
}

/** Markup a list gives, or none where it gives something else: never the job left out for it. */
const MarkupPart = z.string().nullish().catch(undefined);
const LeverMarkup = {
  description: MarkupPart,
  lists: z
    .array(z.object({ text: z.string(), content: z.string() }))
    .nullish()
    .catch(undefined),
  additional: MarkupPart,
};

/** A Lever posting's markup: its description, each of its lists under its own title, its close. */
export function leverPieces({
  description,
  lists,
  additional,
}: {
  description?: string | null | undefined;
  lists?: readonly { text: string; content: string }[] | null | undefined;
  additional?: string | null | undefined;
}): Markup[] {
  return [
    { markup: description ?? '' },
    ...(lists ?? []).map(({ text, content }) => {
      const title = text.replace(/\s+/g, ' ').trim().replace(/:$/, '');
      return { markup: content, under: title === '' ? [] : [title] };
    }),
    { markup: additional ?? '' },
  ];
}

/** A job's posting as a list gives it, where any piece has markup. */
const postingOf = (pieces: readonly Markup[]): Pick<Listed, 'posting'> =>
  pieces.some(({ markup }) => markup.trim() !== '') ? { posting: pieces } : {};

/** A place a board gives in parts, as one line. */
const line = (...parts: (string | null | undefined)[]) =>
  parts.filter((part) => typeof part === 'string' && part.trim() !== '').join(', ');

/** Every place a job is posted at, where that says more than its one line does. */
const placesOf = (place: string, places: readonly string[]): Pick<Listed, 'places'> => {
  const each = [...new Set(places.filter((one) => one !== ''))];
  return each.length === 0 || (each.length === 1 && each[0] === place) ? {} : { places: each };
};

const officesOf = (offices: readonly string[]): Pick<Listed, 'offices'> => {
  const named = offices.filter((office) => office !== '');
  return named.length === 0 ? {} : { offices: named };
};

/** Pay in a board's own shape, or nothing where it's in another: never the job left out for it. */
const PayParts = <T extends z.ZodRawShape>(shape: T) => z.object(shape).nullish().catch(undefined);

const AshbyPlace = z.object({
  location: z.string().nullish(),
  address: z
    .object({ postalAddress: z.object({ addressCountry: z.string().nullish() }).nullish() })
    .nullish()
    .catch(undefined),
});
/** An Ashby place with its country, which its own words often leave out: "Ystad", "Harbour HQ". */
const ashbyPlace = ({ location, address }: z.infer<typeof AshbyPlace>) => {
  const words = location?.trim() ?? '';
  const country = address?.postalAddress?.addressCountry?.trim() ?? '';
  return ` ${plain(words)}`.endsWith(` ${plain(country)}`) ? words : line(words, country);
};
const Ashby = z.object({
  jobs: z.array(
    AshbyPlace.extend({
      id: z.string(),
      title: z.string(),
      secondaryLocations: z.array(AshbyPlace).nullish().catch(undefined),
      isListed: z.boolean().optional(),
      descriptionHtml: MarkupPart,
      publishedAt: z.unknown().optional(),
      workplaceType: z.unknown().optional(),
      isRemote: z.unknown().optional(),
      compensation: PayParts({
        summaryComponents: z.array(
          z.object({
            compensationType: z.unknown().optional(),
            interval: z.unknown().optional(),
            currencyCode: z.unknown().optional(),
            minValue: z.unknown().optional(),
            maxValue: z.unknown().optional(),
          }),
        ),
      }),
    }),
  ),
});
const Lever = z.array(
  z.object({
    id: z.string(),
    text: z.string(),
    categories: z
      .object({
        location: z.string().nullish(),
        allLocations: z.array(z.string()).nullish().catch(undefined),
      })
      .nullish(),
    ...LeverMarkup,
    createdAt: z.unknown().optional(),
    workplaceType: z.unknown().optional(),
    salaryRange: PayParts({
      currency: z.unknown().optional(),
      interval: z.unknown().optional(),
      min: z.unknown().optional(),
      max: z.unknown().optional(),
    }),
  }),
);
const Greenhouse = z.object({
  jobs: z.array(
    z.object({
      id: z.number(),
      title: z.string(),
      location: z.object({ name: z.string().nullish() }).nullish(),
      first_published: z.unknown().optional(),
      updated_at: z.string().nullish().catch(undefined),
      // These two only where the list is asked for with its postings: `?content=true`.
      content: MarkupPart,
      offices: z
        .array(z.object({ name: z.string().nullish(), location: z.string().nullish() }))
        .nullish()
        .catch(undefined),
    }),
  ),
});
const WorkablePlace = z.object({
  city: z.string().nullish(),
  region: z.string().nullish(),
  country: z.string().nullish(),
});
const Workable = z.object({
  jobs: z.array(
    z.object({
      shortcode: z.string(),
      title: z.string(),
      city: z.string().nullish(),
      state: z.string().nullish(),
      country: z.string().nullish(),
      locations: z.array(WorkablePlace).nullish().catch(undefined),
      published_on: z.unknown().optional(),
      telecommuting: z.unknown().optional(),
      description: MarkupPart,
    }),
  ),
});

type WorkableJob = z.infer<typeof Workable>['jobs'][number];

const workablePlace = ({ city, state, country }: WorkableJob) => line(city, state, country);

/** Workable's jobs, each once with all its places: its list has one again for each place it's in. */
function workableJobs(answer: unknown): (WorkableJob & { places: string[] })[] | undefined {
  const jobs = Workable.safeParse(answer).data?.jobs;
  const byCode = Map.groupBy(jobs ?? [], ({ shortcode }) => shortcode);
  return jobs
    ?.filter((job) => byCode.get(job.shortcode)?.[0] === job)
    .map((job) => ({
      ...job,
      places: (byCode.get(job.shortcode) ?? []).flatMap((one) =>
        (one.locations ?? []).length === 0
          ? workablePlace(one)
          : (one.locations ?? []).map(({ city, region, country }) => line(city, region, country)),
      ),
    }));
}

/** An Ashby job's salary, from the parts of its pay: its equity and the like aren't pay here. */
const ashbyPay = (pay: z.infer<typeof Ashby>['jobs'][number]['compensation']) => {
  const salary = pay?.summaryComponents.find(
    ({ compensationType }) => compensationType === 'Salary',
  );
  return salary === undefined
    ? undefined
    : payOf({
        currency: salary.currencyCode,
        min: salary.minValue,
        max: salary.maxValue,
        per: salary.interval,
      });
};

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
    // Its pay only comes when asked for.
    at: (name) => `https://api.ashbyhq.com/posting-api/job-board/${name}?includeCompensation=true`,
    read: (answer) =>
      Ashby.safeParse(answer)
        .data?.jobs.filter((job) => job.isListed !== false)
        .map((job) => ({
          job: job.id,
          title: job.title,
          place: line(job.location),
          ...placesOf(line(job.location), [job, ...(job.secondaryLocations ?? [])].map(ashbyPlace)),
          ...factsOf({
            postedAt: momentOf(job.publishedAt),
            workplace:
              workplaceOf(job.workplaceType) ?? (job.isRemote === true ? 'remote' : undefined),
            pay: ashbyPay(job.compensation),
          }),
          ...postingOf([{ markup: job.descriptionHtml ?? '' }]),
        })),
  },
  {
    board: 'lever',
    at: (name) => `https://api.lever.co/v0/postings/${name}?mode=json`,
    read: (answer) =>
      Lever.safeParse(answer).data?.map((job) => ({
        job: job.id,
        title: job.text,
        place: line(job.categories?.location),
        ...placesOf(line(job.categories?.location), job.categories?.allLocations ?? []),
        ...factsOf({
          postedAt: momentOf(job.createdAt),
          workplace: workplaceOf(job.workplaceType),
          pay:
            job.salaryRange === undefined || job.salaryRange === null
              ? undefined
              : payOf({ ...job.salaryRange, per: job.salaryRange.interval }),
        }),
        ...postingOf(leverPieces(job)),
      })),
  },
  {
    board: 'greenhouse',
    at: (name) => `https://boards-api.greenhouse.io/v1/boards/${name}/jobs`,
    read: (answer) =>
      Greenhouse.safeParse(answer).data?.jobs.map((job) => ({
        job: String(job.id),
        title: job.title,
        place: line(job.location?.name),
        ...officesOf((job.offices ?? []).map(({ name, location }) => line(location) || line(name))),
        ...factsOf({ postedAt: momentOf(job.first_published) }),
        ...(typeof job.updated_at === 'string' && { revised: job.updated_at }),
        ...postingOf([{ markup: job.content ?? '', escaped: true }]),
      })),
  },
  {
    board: 'workable',
    // Its postings only come when asked for.
    at: (name) => `https://apply.workable.com/api/v1/widget/accounts/${name}?details=true`,
    read: (answer) =>
      workableJobs(answer)?.map((job) => ({
        job: job.shortcode,
        title: job.title,
        place: workablePlace(job),
        ...placesOf(workablePlace(job), job.places),
        // Not working from home isn't said to be on site: it may be hybrid.
        ...factsOf({
          postedAt: momentOf(job.published_on),
          workplace: job.telecommuting === true ? 'remote' : undefined,
        }),
        ...postingOf([{ markup: job.description ?? '' }]),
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
 * Where a board lists an employer's jobs, by the employer's name there. Nothing for a board
 * fillfree reads no list of (Workday's). Lever's EU instance answers on its own host, and
 * Greenhouse's EU employers on the one all its employers do.
 */
export function listAt(board: Board, company: string, eu = false): string | undefined {
  const list = BOARDS.find((each) => each.board === board);
  if (list === undefined || (eu && board !== 'lever' && board !== 'greenhouse')) return undefined;
  const address = list.at(encodeURIComponent(company));
  return eu ? address.replace('//api.lever.co/', '//api.eu.lever.co/') : address;
}

/** The jobs in a board's answer at `listAt`, or nothing where it's in a shape it doesn't know. */
export const readList = (board: Board, answer: unknown): Listed[] | undefined =>
  BOARDS.find((each) => each.board === board)?.read(answer);

/**
 * Every job an employer's own board lists. Nothing where the board doesn't answer, or answers
 * with something else (`listAt`, `readList`).
 */
export async function listedOn(
  board: Board,
  company: string,
  send: typeof fetch = fetch,
  eu = false,
  wait = ASK_WAIT,
): Promise<Listed[] | undefined> {
  const at = listAt(board, company, eu);
  return at === undefined ? undefined : readList(board, await ask(at, send, wait));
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
