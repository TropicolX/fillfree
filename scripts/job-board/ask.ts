import { gunzipSync } from 'node:zlib';
import { heldIn } from '../../src/boards/lookup';

/*
 * How the collector asks the employers' boards for their lists: thousands of requests a run, to a
 * handful of hosts, each at a pace it can take. A host that says it's busy is waited for, and one
 * that goes on not answering is left alone until the next run. An employer that's no longer there
 * is told from a board that didn't answer, since only the first has no jobs to show.
 */

/**
 * What came of asking: a list's data, a page's or a file's text, an image's bytes, or where an
 * address leads.
 */
export type Answer =
  /**
   * `from` is the address a file or a page came from, where asking for it led to another. Of a `lead`
   * it's where that would be, and nothing has been read.
   */
  | { kind: 'answered'; data: unknown; from?: string }
  /** The board has no such employer, or no longer. */
  | { kind: 'gone' }
  /** It didn't answer, or not with a list, however often it was asked. */
  | { kind: 'failed'; why: string };

/**
 * An employer's list, a page, a file or an image on its site, or a `lead`: a page that isn't followed
 * where it leads elsewhere.
 */
export type Asked = 'list' | 'page' | 'file' | 'image' | 'lead';

/** What one request keeps to besides, its times in milliseconds. */
export interface Within {
  /** How long its host asks to be left between two requests, where that's longer than its pace. */
  gap?: number | undefined;
  /** When it's too late to ask, where that's before the run's time is up. */
  until?: number;
  /** Whether it's asked for once alone: one that goes unanswered is otherwise asked for again. */
  once?: boolean;
  /** The part of a file that's asked for, by its first byte and its last. */
  bytes?: readonly [from: number, to: number];
}

/** Asks a board for one of those. */
export type Ask = (address: string, what?: Asked, within?: Within) => Promise<Answer>;

/** Why something wasn't asked for: the run's time was up, or its own. */
export const OUT_OF_TIME = 'out of time';
/** Or its host had left too much before it unanswered. */
export const GIVEN_UP = 'the host stopped answering';
/** Whether something was asked for, whatever came of it. */
export const wasAsked = (answer: { kind: string; why?: string }): boolean =>
  answer.kind !== 'failed' || (answer.why !== OUT_OF_TIME && answer.why !== GIVEN_UP);

/** Who the boards are told is asking. */
export const ASKED_BY = 'job-board-collector/1.0';

/** How a host is asked: the least time between two requests, in milliseconds, and how many at once. */
export interface Pace {
  gap: number;
  atOnce: number;
}

/** CareerPlug's domains (`careerplug.ts`): a site there is the same one on each, so on one server. */
export const CAREERPLUGS = [
  'apscareerportal.com',
  'careerplug.com',
  'careinhomesjobs.com',
  'otrecruit.com',
  'r365hire.com',
  'sfagentjobs.com',
  'vzwirelessjobs.com',
];
/** Zoho Recruit's domains (`zohorecruit.ts`), each of its own servers in another part of the world. */
export const ZOHO_RECRUITS = [
  'zohorecruit.ca',
  'zohorecruit.com',
  'zohorecruit.com.au',
  'zohorecruit.eu',
  'zohorecruit.in',
  'zohorecruit.jp',
  'zohorecruit.sa',
];
/** The domains on which each employer has a host of its own: their hosts are paced as one. */
const EACH_ON_ITS_OWN = [
  ...CAREERPLUGS,
  'applytojob.com',
  'bamboohr.com',
  'gupy.io',
  'hire.trakstar.com',
  'homerun.co',
  'jobs.personio.de',
  'pinpointhq.com',
  'recruitee.com',
  'softgarden.io',
  'teamtailor.com',
  ...ZOHO_RECRUITS,
];
/** What a host is paced by: its own name, or the domain all its board's employers are on. */
const pacedBy = (address: string): string => {
  const { hostname } = new URL(address);
  const domain = EACH_ON_ITS_OWN.find((one) => hostname.endsWith(`.${one}`)) ?? hostname;
  return CAREERPLUGS.includes(domain) ? 'careerplug.com' : domain;
};
/** Whether an address is on a host of its employer's own, among those paced as one. */
const isOnItsOwn = (address: string) => pacedBy(address) !== new URL(address).hostname;

/**
 * Lever's robots.txt asks for a second between requests, and its EU host is given the same.
 * The others say nothing of a pace, so theirs is a guess on the slow side.
 */
const PACES: Readonly<Record<string, Pace>> = {
  'api.lever.co': { gap: 1000, atOnce: 2 },
  'api.eu.lever.co': { gap: 1000, atOnce: 2 },
  'apply.workable.com': { gap: 1500, atOnce: 1 },
  'boards-api.greenhouse.io': { gap: 200, atOnce: 4 },
  'api.ashbyhq.com': { gap: 250, atOnce: 4 },
  'jobs.lever.co': { gap: 1000, atOnce: 2 },
  'jobs.eu.lever.co': { gap: 1000, atOnce: 2 },
  'jobs.ashbyhq.com': { gap: 500, atOnce: 2 },
  // Without a key it allows fewer than 60 a minute, and doesn't say how many.
  'himalayas.app': { gap: 2000, atOnce: 1 },
  // Asked faster than about two a second, it refuses everything after a few minutes.
  'job-boards.greenhouse.io': { gap: 1000, atOnce: 2 },
  'job-boards.eu.greenhouse.io': { gap: 1000, atOnce: 2 },
  'api.gem.com': { gap: 500, atOnce: 2 },
  'applytojob.com': { gap: 400, atOnce: 3 },
  'bamboohr.com': { gap: 400, atOnce: 3 },
  'careerplug.com': { gap: 400, atOnce: 3 },
  // For parts of its files it asks for fewer than ten a second, but after five minutes of seven it
  // refused.
  'data.commoncrawl.org': { gap: 250, atOnce: 4 },
  'gupy.io': { gap: 400, atOnce: 3 },
  'hire.trakstar.com': { gap: 400, atOnce: 3 },
  'homerun.co': { gap: 400, atOnce: 3 },
  'jobs.personio.de': { gap: 400, atOnce: 3 },
  'pinpointhq.com': { gap: 500, atOnce: 2 },
  'recruitee.com': { gap: 400, atOnce: 3 },
  'softgarden.io': { gap: 400, atOnce: 3 },
  'teamtailor.com': { gap: 400, atOnce: 3 },
  ...Object.fromEntries(ZOHO_RECRUITS.map((domain) => [domain, { gap: 400, atOnce: 3 }])),
};
/** Any other host's, until its own is known. */
const CAREFUL: Pace = { gap: 2000, atOnce: 1 };
/**
 * Any host's for its images. Those of many sites are on one host that's there to give them out, and
 * each site is asked for a few.
 */
const IMAGES: Pace = { gap: 100, atOnce: 8 };

/** How long an answer has to begin, and each piece of it to follow the last, in milliseconds. */
const ANSWER_WAIT = 30_000;
/** And how long it has in all: the longest lists are tens of megabytes, from slow hosts. */
const LONGEST_ANSWER = 5 * 60_000;
/** The longest a file or a list can be, also once it's unpacked: a sitemap is 50 MB at most. */
const LONGEST_FILE = 100_000_000;
/**
 * The most bytes of an answer that are read, as one can go on for as long as it's listened to. A
 * page that's any use is a small part of this, and so is a logo.
 */
const LONGEST: Readonly<Record<Asked, number>> = {
  list: LONGEST_FILE,
  file: LONGEST_FILE,
  page: 20_000_000,
  lead: 20_000_000,
  image: 5_000_000,
};
/** How long to wait before asking again, the first time, the second and the third. */
const WAITS = [2000, 10_000, 30_000] as const;
/** The longest a host is waited for on its own word. */
const LONGEST_WAIT = 120_000;
/**
 * How much in a row can go unanswered before a host is left alone for the run: employers on a
 * board's host, and requests on any other, one company's site.
 */
const ENOUGH = 12;
/**
 * How many refusals in a row do, where each employer has a host of its own, an answer that isn't a
 * list among them. One's says nothing of the others', and those that always refuse come one after
 * another, as they're all as long unread: 12 of the first 2,445 did. This many is the board itself
 * refusing.
 */
const ENOUGH_REFUSED = 100;

const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** One request's answer, or why it's worth asking again; `busy` where the whole host is. */
type Try = Answer | { kind: 'again'; why: string; busy: boolean; wait?: number | undefined };

/** One host: its turns, handed out at its pace, for as long as it's worth asking. */
class Host {
  #pace: Pace;
  #until: number;
  /** When it can next be asked. */
  #next = 0;
  #running = 0;
  #waiting: (() => void)[] = [];
  /** The addresses that went unanswered in a row, each as often as it did. */
  #unanswered: string[] = [];
  #refusedInARow = 0;
  /** Whether it stands for many, one an employer (`EACH_ON_ITS_OWN`). */
  #many: boolean;
  /** Whether it's a board's, on which each address is another employer's. */
  #isBoards: boolean;

  constructor(pace: Pace, until: number, { many = false, isBoards = false }) {
    this.#pace = pace;
    this.#until = until;
    this.#many = many;
    this.#isBoards = isBoards;
  }

  /** Runs a request in its turn, or fails it where the host has been given up on. */
  async turn(address: string, request: () => Promise<Try>, within: Within): Promise<Try> {
    const { gap = 0, until = Infinity } = within;
    const end = Math.min(this.#until, until);
    if (this.#running < this.#pace.atOnce) this.#running += 1;
    // The one that finishes hands its place over.
    else await new Promise<void>((go) => this.#waiting.push(go));
    try {
      // Another's turn, or a rest, can put the time off again while this one waits.
      while (this.#next > Date.now()) {
        if (this.#next >= end) return { kind: 'failed', why: OUT_OF_TIME };
        await sleep(this.#next - Date.now());
      }
      if (this.#givenUp) return { kind: 'failed', why: GIVEN_UP };
      if (Date.now() >= end) return { kind: 'failed', why: OUT_OF_TIME };
      this.#next = Date.now() + Math.max(this.#pace.gap, gap);
      const tried = await request();
      this.#note(address, tried);
      return tried;
    } finally {
      const go = this.#waiting.shift();
      if (go === undefined) this.#running -= 1;
      else go();
    }
  }

  /**
   * A few employers that don't answer say nothing of the others on their board, and while all that
   * are in hand are asked for again, none that would answer is asked in between.
   */
  get #givenUp(): boolean {
    const unanswered = this.#isBoards ? new Set(this.#unanswered).size : this.#unanswered.length;
    return unanswered >= ENOUGH || this.#refusedInARow >= ENOUGH_REFUSED;
  }

  /** Counts what goes unanswered, and leaves a busy host alone: longer each time in a row. */
  #note(address: string, tried: Try): void {
    if (tried.kind === 'answered' || tried.kind === 'gone') {
      this.#unanswered = [];
      this.#refusedInARow = 0;
      return;
    }
    if (tried.kind === 'failed' && this.#many) {
      this.#refusedInARow += 1;
      return;
    }
    const wait = WAITS[Math.min(this.#unanswered.length, WAITS.length - 1)] ?? 0;
    this.#unanswered.push(address);
    if (tried.kind === 'again' && tried.busy) {
      this.#next = Math.max(this.#next, Date.now() + (tried.wait ?? wait));
    }
  }
}

/** How long a busy host asks to be left, from its `Retry-After`: seconds, or a date. */
function askedToWait(answer: Response): number | undefined {
  const said = answer.headers.get('retry-after');
  if (said === null) return undefined;
  const ms = /^\d+$/.test(said) ? Number(said) * 1000 : Date.parse(said) - Date.now();
  return Number.isNaN(ms) ? undefined : Math.min(ms, LONGEST_WAIT);
}

/**
 * Whether an employer's list led to another's, as it does once an employer has changed its name on
 * a board where each has a host of its own. The one there now is asked for by its own name.
 */
const isAnothers = (address: string, from: string) =>
  from !== '' &&
  pacedBy(from) === pacedBy(address) &&
  new URL(from).hostname !== new URL(address).hostname;

const ACCEPTS: Readonly<Record<Asked, string>> = {
  list: 'application/json',
  page: 'text/html',
  file: '*/*',
  image: 'image/*,*/*;q=0.8',
  lead: 'text/html',
};

/** A file's text, unpacked where it's kept packed, as many long ones are ("sitemap.xml.gz"). */
async function textOf(answer: Response): Promise<string> {
  const bytes = Buffer.from(await answer.arrayBuffer());
  const packed = bytes[0] === 0x1f && bytes[1] === 0x8b;
  return new TextDecoder().decode(
    packed ? gunzipSync(bytes, { maxOutputLength: LONGEST_FILE }) : bytes,
  );
}

/** What a request may take: `signal` stops it once it's late, and `came` puts that off a while. */
function inTime() {
  const stop = new AbortController();
  const late = () => {
    stop.abort(new DOMException('It took too long', 'TimeoutError'));
  };
  const next = setTimeout(late, ANSWER_WAIT);
  const end = setTimeout(late, LONGEST_ANSWER);
  return {
    signal: stop.signal,
    came: () => {
      next.refresh();
    },
    done: () => {
      clearTimeout(next);
      clearTimeout(end);
      // An answer that wasn't read to its end would keep its connection open.
      stop.abort();
    },
  };
}

/** An answer that says so each time a piece of it comes, and is cut off past its longest. */
function watched(answer: Response, came: () => void, longest: number): Response {
  let length = 0;
  const watch = new TransformStream<Uint8Array, Uint8Array>({
    transform(piece, to) {
      came();
      length += piece.length;
      if (length > longest) throw new RangeError('Too long');
      to.enqueue(piece);
    },
  });
  return new Response(answer.body?.pipeThrough(watch), answer);
}

async function once(
  address: string,
  what: Asked,
  { bytes }: Within,
  send: typeof fetch,
): Promise<Try> {
  const { signal, came, done } = inTime();
  try {
    const answer = await send(address, {
      headers: {
        accept: ACCEPTS[what],
        'user-agent': ASKED_BY,
        ...(bytes !== undefined && { range: `bytes=${bytes.join('-')}` }),
      },
      ...(what === 'lead' && { redirect: 'manual' }),
      signal,
    });
    const isLed = answer.status >= 300 && answer.status < 400;
    const lead = answer.headers.get('location');
    if (isLed && lead !== null)
      return { kind: 'answered', data: '', from: new URL(lead, address).href };
    if (answer.ok) {
      if (isAnothers(address, answer.url)) return { kind: 'gone' };
      const body = watched(answer, came, LONGEST[what]);
      if (what === 'list') return { kind: 'answered', data: await heldIn(body) };
      if (what === 'image') {
        return { kind: 'answered', data: Buffer.from(await body.arrayBuffer()) };
      }
      const data = await (what === 'file' ? textOf(body) : body.text());
      const led = answer.url !== '' && answer.url !== new URL(address).href;
      return { kind: 'answered', data, ...(led && { from: answer.url }) };
    }
    if (answer.status === 404 || answer.status === 410) return { kind: 'gone' };
    const why = `HTTP ${String(answer.status)}`;
    const busy = answer.status === 429 || answer.status === 503;
    if (busy) return { kind: 'again', why, busy, wait: askedToWait(answer) };
    // Any other refusal is its answer: asking again won't change it.
    return answer.status >= 500 ? { kind: 'again', why, busy } : { kind: 'failed', why };
  } catch (error) {
    // No connection, no answer in time, or one that's neither JSON nor XML.
    const why = error instanceof Error ? error.name : 'unknown';
    // On a host of the employer's own, that last is a web page it has there now, as a refusal is.
    if (error instanceof SyntaxError && isOnItsOwn(address)) return { kind: 'failed', why };
    // What's too long is as long the next time.
    if (error instanceof RangeError) return { kind: 'failed', why };
    return { kind: 'again', why, busy: false };
  } finally {
    done();
  }
}

/**
 * Asks boards for their lists, each host at its own pace. Ask for as many as there are at once:
 * each waits its turn. None is asked past `until`, a time in milliseconds. One that didn't answer
 * and can't be asked again in time has failed as it did, not for want of time.
 */
export function boardAsker(
  send: typeof fetch = fetch,
  paces: Readonly<Record<string, Pace>> = PACES,
  until = Infinity,
): Ask {
  const hosts = new Map<string, Host>();
  const hostOf = (address: string, what: Asked) => {
    const isImage = what === 'image';
    const name = `${isImage ? 'images on ' : ''}${pacedBy(address)}`;
    const pace = isImage ? IMAGES : paces[name];
    const many = isOnItsOwn(address);
    const host =
      hosts.get(name) ?? new Host(pace ?? CAREFUL, until, { many, isBoards: pace !== undefined });
    hosts.set(name, host);
    return host;
  };

  return async (address, what = 'list', within = {}) => {
    const host = hostOf(address, what);
    let last: string | undefined;
    for (let tries = 0; ; tries += 1) {
      const tried = await host.turn(address, () => once(address, what, within, send), within);
      if (tried.kind !== 'again') {
        // One that was sent once, and couldn't be again, has failed as it did.
        return !wasAsked(tried) && last !== undefined ? { kind: 'failed', why: last } : tried;
      }
      last = tried.why;
      const wait = WAITS[tries];
      if (wait === undefined || within.once === true) return { kind: 'failed', why: last };
      await sleep(wait);
    }
  };
}
