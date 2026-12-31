// Finds the logos of the employers with jobs, and keeps each drawn as a tile (`logo-image.ts`).
//
// Run: pnpm jobs:logos <folder>
// The folder is as the collector leaves it: its `files/` say who has jobs, and `leads.json` where the
// feeds say some logos are. What's found is written to `logos/found/` beside them, and read back the
// next time, so an employer is looked at again only after months. It asks for three hours at most,
// those with the most jobs first: the rest wait for the next run.
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import type { BoardEmployer } from '../../src/job-board/job';
import { domainOf } from '../../src/research/site';
import { boardAsker, wasAsked, type Answer, type Ask, type Asked } from './ask';
import { keepsOut } from './careers';
import { hiringIn, hiringKey, onItsOwn, type Hiring } from './hiring';
import { jobOnPage } from './job-page';
import { readEntries, writeEntries } from './kept-files';
import { readLeads, webAddress, type Lead } from './leads';
import { BEST, drawLogo, LAST, SQUARE } from './logo-image';
import { domainFor, iconsOn, logoOn, pageOf, placesOn, SAID_ON } from './logo-places';
import { StockPictures } from './logo-stock';
import { isNamedFor } from './logo-whose';
import { memorySaid } from './memory';
import { decidesForItself, KEPT_OUT } from './robots-first';
import { systemOf } from './systems';
import { LONGEST_GAP, ONCE, REFUSED, RulesOfPictures, RulesOfWebsites } from './website-rules';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** How long a run goes on asking. */
const LONGEST = 3 * HOUR;
/**
 * How many employers are looked at once: those on a site of their own, each asked by itself, and
 * those of each board, which are held up by its pace.
 */
const SITES_AT_ONCE = 128;
const AT_ONCE = 32;
/** How often what's been found is written, in case the run is cut short. */
const WRITTEN_EVERY = 10 * 60 * 1000;

/** How long an employer is left before it's looked at again: with a logo, with none, or unanswered. */
const LASTS = 90 * DAY;
const NONE_FOR = 30 * DAY;
const UNANSWERED_FOR = 3 * DAY;
/** How long what's found is kept of an employer that has no jobs any more. */
const KEPT_FOR = 180 * DAY;
/**
 * When a careers site's jobs were first looked at too, and a wide logo first cut to its symbol: an
 * employer with no good logo from before then may have one.
 */
const MORE_FROM = Date.parse('2026-12-29T12:00:00Z');
/** When more was first looked at on a board or a job system, by its lane (`laneOf`). */
const MORE_ON: ReadonlyMap<string, number> = new Map([
  // The website that an employer's page leads to.
  ['greenhouse', Date.parse('2026-12-29T20:00:00Z')],
  // The page of one whose name on the board has a dot in it.
  ['teamtailor', Date.parse('2026-12-29T20:00:00Z')],
  // What the pages on these say of whose they are.
  ...SAID_ON.map((lane) => [lane, Date.parse('2026-12-30T18:00:00Z')] as const),
]);

/** A logo that was found. */
export interface Logo {
  /** The tile, a WebP file, in base64. */
  image: string;
  /** How well what it was made from suits a tile (`DrawnLogo`). */
  rank: number;
  /** Where that was. */
  from: string;
  /** The company it was looked for as: one logo is kept for all of a site's. */
  company?: string;
}
/** What came of looking for an employer's logo. */
interface Found {
  /** When it was last looked for. */
  triedAt: number;
  logo?: Logo;
  /** Whether something that could have had one didn't answer. */
  unanswered?: true;
  /** The website it was said to have then (`leads.json`). */
  site?: string;
}

const at = (folder: string) => join(folder, 'logos', 'found');
/** What a folder has found, by each employer's key (`hiringKey`). */
export const readLogos = (folder: string): Map<string, Found> => readEntries(at(folder));

/** An employer to look at: a careers site can be a few companies', whose logo is the same there. */
interface Looked {
  key: string;
  /** Who it's for, the one with the most jobs first. */
  employer: BoardEmployer;
  jobs: number;
  /** One of them, by its name on the employer's board. */
  job: string;
}

/** Who has jobs, each once, by the most jobs. */
function lookedAt(hiring: readonly Hiring[]): Looked[] {
  const all = new Map<string, Looked>();
  for (const one of hiring) {
    const { jobs, job } = one;
    const key = hiringKey(one);
    const before = all.get(key);
    if (before === undefined) all.set(key, { key, employer: onItsOwn(one), jobs, job });
    else before.jobs += jobs;
  }
  return [...all.values()].toSorted((a, b) => b.jobs - a.jobs);
}

/**
 * Those to look at now: the ones never looked at, and then the ones longest ago. One that has only a
 * stock picture may have a logo that was never looked for, as that seemed good enough. One with no
 * good logo may have it on a website it's been said to have since.
 */
function dueNow(
  employers: readonly Looked[],
  found: ReadonlyMap<string, Found>,
  { stock, leads }: { stock: StockPictures; leads: ReadonlyMap<string, Lead> },
  now: number,
) {
  const triedAt = ({ key }: Looked) => found.get(key)?.triedAt ?? 0;
  const leftFor = ({ key, employer }: Looked) => {
    const { triedAt: last = 0, logo, unanswered, site } = found.get(key) ?? {};
    const moreFrom = MORE_ON.get(laneOf(employer)) ?? MORE_FROM;
    const isNews = last < moreFrom || leads.get(key)?.site !== site;
    if (isNews && (logo?.rank ?? 0) < SQUARE) return 0;
    if (logo !== undefined && stock.has(logo.image)) return 0;
    if (unanswered === true) return UNANSWERED_FOR;
    return logo === undefined ? NONE_FOR : LASTS;
  };
  return employers
    .filter((one) => now - triedAt(one) >= leftFor(one))
    .toSorted((a, b) => triedAt(a) - triedAt(b));
}

/** Whether what came of asking says it's not for a program, which it would again in a few days. */
const isRefusal = (why: string) => REFUSED.test(why) || why === KEPT_OUT;
/** How many times a website can lead to another, such as from its old name to its new. */
const MOST_HOPS = 3;

/** Looks for one employer's logo. */
class Search {
  readonly #employer: BoardEmployer;
  readonly #ask: Ask;
  readonly #stock: Pick<StockPictures, 'has'>;
  best: Logo | undefined;
  /** Whether there was anywhere to look. */
  hasLooked = false;
  /** Whether something wasn't answered, and whether something wasn't even asked. */
  unanswered = false;
  isCutShort = false;
  /** The websites it has been to: a feed and a board can both give the same one. */
  readonly #been = new Set<string>();
  /** The images it has looked at: a site's pages can all name the same ones. */
  readonly #seen = new Set<string>();
  /** The ones a robots.txt keeps programs from. */
  readonly keptOut = new Set<string>();
  /** What each website it has asked lets a program do, and what any other host of pictures does. */
  readonly #rules: RulesOfWebsites;
  readonly #pictures: RulesOfPictures;
  /** The logos at the top of the pages it has read, and the pause before each. */
  readonly #tops: { address: string; gap: number }[] = [];

  constructor(
    employer: BoardEmployer,
    ask: Ask,
    { stock, pictures }: { stock: Pick<StockPictures, 'has'>; pictures: RulesOfPictures },
  ) {
    this.#employer = employer;
    this.#stock = stock;
    this.#pictures = pictures;
    this.#ask = (...asked) => {
      this.hasLooked = true;
      return ask(...asked);
    };
    this.#rules = new RulesOfWebsites(async (...asked) => {
      const answer = await this.#ask(...asked);
      this.#answered(answer);
      return answer;
    });
  }

  /** The rank of the best there is so far: less than any logo's where there's none. */
  get #rank() {
    return this.best?.rank ?? 0;
  }

  /** Whether there's nothing so far, or nothing that anything else wouldn't be better than. */
  get isPoor() {
    return this.#rank <= LAST;
  }

  /** Whether it's as good as an icon is: square, and not tiny. */
  get isGood() {
    return this.#rank >= SQUARE;
  }

  /** Whether there's nothing left to find that's better. */
  get isDone() {
    return this.best?.rank === BEST || this.isCutShort;
  }

  /** What came of asking, where something did. */
  #answered(answer: Answer) {
    if (answer.kind === 'answered') return answer;
    if (answer.kind === 'failed') {
      if (!wasAsked(answer)) this.isCutShort = true;
      else if (!isRefusal(answer.why)) this.unanswered = true;
    }
    return undefined;
  }

  /** Looks at images, until one can't be bettered, after a pause before each. Stock ones don't count. */
  async images(addresses: readonly (string | undefined)[], { least = 0, gap = 0 } = {}) {
    for (const address of addresses) {
      if (address === undefined || this.isDone || this.#seen.has(address)) continue;
      if (keepsOut(new URL(address).hostname)) continue;
      this.#seen.add(address);
      const answer = await this.#image(address, gap);
      if (answer.kind === 'failed' && answer.why === KEPT_OUT) this.keptOut.add(address);
      const came = this.#answered(answer);
      const logo = came && (await drawLogo(came.data as Buffer));
      if (logo === undefined || logo.rank < least || logo.rank <= this.#rank) continue;
      const image = logo.webp.toString('base64');
      if (this.#stock.has(image)) continue;
      const { company } = this.#employer;
      this.best = { image, rank: logo.rank, from: address, company };
    }
  }

  /** Keeps the logo at the top of a page for later. */
  #keepTop({ data, from }: { data: string; from: string }, gap: number) {
    const address = logoOn(data, from);
    if (address !== undefined) this.#tops.push({ address, gap });
  }

  /**
   * Looks at the logos at the top of the pages it has read, where there's no good icon. They're only
   * said to be logos by the words there, so one the employer gave its board goes first.
   */
  async tops(): Promise<void> {
    for (const { address, gap } of this.#tops) {
      if (!this.isGood) await this.images([address], { gap });
    }
  }

  /** The page a website has at an address, and where that was: nothing on it where there's none. */
  async #read(address: string) {
    const came = await this.#ask(address, 'page', ONCE);
    if (came.kind === 'gone') return { data: '', from: address };
    const answer = this.#answered(came);
    return answer && { data: String(answer.data), from: answer.from ?? address };
  }

  /** A picture, where the robots.txt of the website or the host it's on lets a program ask for it. */
  async #image(address: string, gap: number): Promise<Answer> {
    this.hasLooked = true;
    const its = this.#rules.had(new URL(address).origin);
    if (its?.mayAsk(address) === false) return { kind: 'failed', why: KEPT_OUT };
    const whyNot = its === undefined ? await this.#pictures.whyNot(address) : undefined;
    if (whyNot !== undefined) return whyNot;
    if (gap > 0) await sleep(gap);
    return this.#ask(address, 'image', ONCE);
  }

  /**
   * Whether an address can be the employer's website, and one whose terms let a program read it. A
   * job system's isn't, even one that has the employer's name in it.
   */
  #isTheirs(address: string): boolean {
    const { hostname } = new URL(address);
    const isSystems = systemAt(hostname) !== undefined;
    return (
      domainFor(address, this.#employer.company) !== undefined && !isSystems && !keepsOut(hostname)
    );
  }

  /** Looks at a website's own icons, where its robots.txt lets a program. */
  async site(address: string | undefined): Promise<void> {
    if (address === undefined || this.isDone) return;
    let origin = `https://${new URL(address).host}`;
    for (let hops = 0; hops < MOST_HOPS && this.#isTheirs(origin); hops += 1) {
      if (this.#been.has(origin)) return;
      this.#been.add(origin);
      const rules = await this.#rules.of(origin);
      if (rules === undefined) return;
      const { there, mayAsk, gap } = rules;
      if (there !== origin && this.#been.has(there)) return;
      this.#been.add(there);
      if (!this.#isTheirs(there) || !mayAsk(`${there}/`) || gap > LONGEST_GAP) return;
      if (gap > 0) await sleep(gap);
      const front = await this.#read(`${there}/`);
      if (front === undefined) return;
      origin = new URL(front.from).origin;
      if (origin === there) {
        await this.images(iconsOn(front.data, front.from), { gap });
        this.#keepTop(front, gap);
        return;
      }
      // It led somewhere with rules of its own, such as to "www.", so it's read from there.
    }
  }

  /**
   * Looks at the page of a job on an employer's own site: the logo the job names, and the page's icons.
   * A site can keep its front page from programs, or have none of its own, and still show its jobs.
   */
  async job(address: string): Promise<void> {
    if (this.isDone) return;
    const { origin } = new URL(address);
    const rules = this.#isTheirs(origin) ? await this.#rules.of(origin) : undefined;
    if (rules === undefined) return;
    const { there, mayAsk, gap } = rules;
    const at = address.replace(origin, there);
    if (!this.#isTheirs(there) || !mayAsk(at) || gap > LONGEST_GAP) return;
    if (gap > 0) await sleep(gap);
    const page = await this.#read(at);
    if (page === undefined) return;
    const job = jobOnPage(page.data);
    // One that has closed can lead to whatever else is there now.
    if (job === undefined) return;
    // One that's posted elsewhere can lead there: to a job system, whose icons are its own.
    const landed = new URL(page.from).origin;
    const its = this.#isTheirs(landed) ? await this.#rules.of(landed) : undefined;
    const named = job.logo !== undefined && URL.canParse(job.logo, page.from);
    const logo = named ? webAddress(new URL(job.logo ?? '', page.from).href) : undefined;
    const isOpen = its !== undefined && its.gap <= LONGEST_GAP;
    const icons = isOpen ? iconsOn(page.data, page.from) : [];
    const pause = Math.max(gap, isOpen ? its.gap : 0);
    await this.images([logo, ...icons], { gap: pause });
    if (isOpen) this.#keepTop(page, pause);
  }

  /** An employer's page on its board, where the employer lets a program ask for it there. */
  async #onBoard(address: string, what: Asked): Promise<Answer> {
    const { origin, hostname } = new URL(address);
    if (decidesForItself(hostname)) {
      const rules = await this.#rules.of(origin);
      if (rules?.mayAsk(address) !== true) return { kind: 'failed', why: KEPT_OUT };
    }
    return this.#ask(address, what, ONCE);
  }

  /** Looks at an employer's page on its board, at its website by that, and at the logo it has there. */
  async board(job?: string): Promise<void> {
    const page = pageOf(this.#employer, job);
    if (page === undefined || this.isDone) return;
    const { address, what } = page;
    let answer = await this.#onBoard(address, what);
    const led = answer.kind === 'answered' ? answer.from : undefined;
    // One that leads elsewhere on its own host, such as to the same page in a language, is read there.
    if (led !== undefined && new URL(led).host === new URL(address).host) {
      answer = await this.#onBoard(led, what);
    }
    const came = this.#answered(answer);
    // A board shows anyone its employers' pages, so its refusal is of being asked too often.
    const hasFailed = answer.kind === 'failed' && answer.why !== KEPT_OUT;
    if (hasFailed && !this.isCutShort) this.unanswered = true;
    if (came === undefined) return;
    const { icon, logo, site } = placesOn(page, came.data, came.from);
    // One that isn't square was cut from something wider, through a word more often than not.
    await this.images([icon], { least: SQUARE });
    await this.site(site);
    await this.images([logo]);
  }
}

/** The website an employer's careers site belongs to, where it's by a name like the employer's. */
function parentOf({ name, company }: BoardEmployer): string | undefined {
  const { name: its = '', domain } = domainOf(name) ?? {};
  const isApart = domain !== undefined && `www.${domain}` !== name;
  return isApart && isNamedFor(its, company) ? `https://${domain}/` : undefined;
}

/** The job system a careers site is on: each of its employers', or the one site it has for them all. */
const systemAt = (name: string) => systemOf(name) ?? systemOf(`${name}/`);

/**
 * Looks for an employer's logo in all the places it can be, the likeliest to be good first. `job` is
 * one it has, by its name on the employer's board, `stock` the pictures that are nobody's, and
 * `pictures` what the hosts of the ones asked for so far let a program do.
 */
export async function look(
  employer: BoardEmployer,
  lead: Lead | undefined,
  ask: Ask,
  {
    job,
    stock = new Set(),
    pictures = new RulesOfPictures(ask),
  }: { job?: string; stock?: Pick<StockPictures, 'has'>; pictures?: RulesOfPictures } = {},
): Promise<Search> {
  const search = new Search(employer, ask, { stock, pictures });
  await search.images([lead?.logo]);
  await search.site(lead?.site);
  // Workable answers for a few hundred accounts a run, so it's asked where there's nothing else.
  if (search.isPoor) await search.board(job);
  // A careers site on a host of its own often has the icon of whoever made it, and its company's
  // website never does.
  if (!search.isGood) await search.site(parentOf(employer));
  const { board, name } = employer;
  const isOwn = board === 'careers' && systemAt(name) === undefined;
  if (isOwn && !search.isGood) await search.site(`https://${name}/`);
  await search.tops();
  if (isOwn && !search.isGood && job !== undefined) await search.job(`https://${name}/${job}`);
  await search.tops();
  return search;
}

/** What an employer waits its turn with: its board, or the job system its careers site is on. */
export const laneOf = ({ board, name }: BoardEmployer) =>
  board === 'careers' ? (systemAt(name)?.domain ?? board) : board;

/** Looks for the logos of a folder's employers that are due, and says how it went. */
export async function findLogos(folder: string, ask: Ask, now = Date.now()): Promise<string> {
  const hiring = hiringIn(folder);
  const employers = lookedAt(hiring);
  // With none, it isn't a folder the collector has written, and what's kept would be let go.
  if (employers.length === 0) throw new Error('Nobody has jobs in the files there');
  const keys = new Set(employers.map(({ key }) => key));
  const found = new Map(
    [...readLogos(folder)].filter(
      ([key, { triedAt }]) => keys.has(key) || now - triedAt < KEPT_FOR,
    ),
  );
  const leads = readLeads(folder);
  const stock = new StockPictures(folder);
  const pictures = new RulesOfPictures(ask);
  const learnStock = () => stock.learnFrom(hiring, (key) => found.get(key)?.logo);
  let [looked, dueInAll, written] = [0, 0, Date.now()];
  const wentWrong: string[] = [];

  const save = () => {
    writeEntries(at(folder), found);
    stock.save();
  };
  const lookFor = async ({ key, employer, job }: Looked) => {
    const lead = leads.get(key);
    const { best, hasLooked, unanswered, isCutShort, keptOut } = await look(employer, lead, ask, {
      job,
      stock,
      pictures,
    });
    const had = found.get(key)?.logo;
    // It's nobody's, or on a host that keeps programs from it, which wasn't asked when it was found.
    const isLetGo = had !== undefined && (stock.has(had.image) || keptOut.has(had.from));
    const before = isLetGo ? undefined : had;
    // Where not all of it answered, a worse one than there was may not be the best there is now.
    const isAll = !unanswered && !isCutShort;
    const isTaken = best !== undefined && (isAll || best.rank >= (before?.rank ?? 0));
    // There was no time for all of it, or no feed has said where to look yet: it's as due as it was.
    if (!isTaken && (isCutShort || !hasLooked)) return;
    const logo = isTaken ? best : before;
    // What didn't answer may well have better than one that's only better than none.
    const isSettled = isAll || (isTaken && best.rank > LAST);
    found.set(key, {
      triedAt: now,
      ...(logo !== undefined && { logo }),
      ...(!isSettled && { unanswered: true as const }),
      ...(lead?.site !== undefined && { site: lead.site }),
    });
    looked += 1;
    if (Date.now() - written < WRITTEN_EVERY) return;
    written = Date.now();
    save();
  };
  /** What goes wrong with one is said, and the others are still looked for. */
  const orSay = (key: string) => (error: unknown) => {
    wentWrong.push(String(error));
    found.set(key, { ...found.get(key), triedAt: now, unanswered: true });
  };
  const lookForAll = async (due: readonly Looked[]) => {
    dueInAll += due.length;
    await Promise.all(
      [...Map.groupBy(due, ({ employer }) => laneOf(employer))].flatMap(([lane, waiting]) => {
        const work = async () => {
          for (let one = waiting.shift(); one !== undefined; one = waiting.shift())
            await lookFor(one).catch(orSay(one.key));
        };
        return Array.from({ length: lane === 'careers' ? SITES_AT_ONCE : AT_ONCE }, work);
      }),
    );
  };
  await lookForAll(dueNow(employers, found, { stock, leads }, now));
  // A picture that many were found to share is known for stock only now, so those look further.
  for (let more = learnStock(); more.size > 0; more = learnStock()) {
    await lookForAll(employers.filter(({ key }) => more.has(found.get(key)?.logo?.image ?? '')));
  }
  save();

  const count = (some: readonly Looked[]) => some.reduce((sum, { jobs }) => sum + jobs, 0);
  const lines = [
    ...Map.groupBy(employers, ({ employer }) => laneOf(employer)),
    ['all', employers] as const,
  ].map(([lane, some]) => {
    const tried = some.filter(({ key }) => found.has(key));
    const has = some.filter(({ key }) => found.get(key)?.logo !== undefined);
    const share = Math.round((100 * count(has)) / count(some));
    return (
      `  ${lane}: ${String(has.length)} logos of ${String(tried.length)} looked at of ` +
      `${String(some.length)}, with ${String(share)}% of the jobs`
    );
  });
  lines.push(`  Stock pictures passed over: ${String(stock.size)}`);
  if (wentWrong.length > 0) {
    lines.push(`  ${String(wentWrong.length)} went wrong, such as ${wentWrong[0] ?? ''}`);
  }
  return [`${String(looked)} of the ${String(dueInAll)} due looked at`, ...lines].join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [folder] = process.argv.slice(2);
  if (folder === undefined) {
    console.error('Which folder? It holds files/, as pnpm jobs:files writes it, and gets logos/.');
    process.exit(2);
  }
  const said = await findLogos(folder, boardAsker(fetch, undefined, Date.now() + LONGEST));
  console.log(`${said}\n  ${memorySaid()}`);
}
