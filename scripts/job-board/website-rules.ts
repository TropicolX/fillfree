import type { Answer, Ask } from './ask';
import { rulesIn } from './robots';
import { KEPT_OUT } from './robots-first';

/*
 * What companies' websites let a program do, for what opens a page or two of each. Each one's
 * robots.txt is asked for once, before anything else on it.
 */

/** Asked for once: a site that doesn't answer is looked at again another day. */
export const ONCE = { once: true };
/** The longest pause between two requests that a website is left. One that asks for more isn't read. */
export const LONGEST_GAP = 60 * 1000;

/** What a website lets a program do. */
export interface WebsiteRules {
  /** The origin whose rules they are. */
  there: string;
  mayAsk: (address: string) => boolean;
  /** How long it asks for between two requests. */
  gap: number;
}

type Failed = Extract<Answer, { kind: 'failed' }>;

/** A website's rules by what came for its robots.txt: those of the one it leads to, where it does. */
function rulesBy(answer: Exclude<Answer, Failed>, origin: string): WebsiteRules {
  // With none, everything may be asked for. A page is none: some hosts lead every address of
  // theirs to the one, whatever's asked for.
  const { data, from = origin } = answer.kind === 'answered' ? answer : { data: '' };
  const led = new URL(from);
  const isPage = from !== origin && !led.pathname.endsWith('/robots.txt');
  // One that's kept elsewhere, such as at "/en/robots.txt", is still for the website asked.
  const there = led.pathname === '/robots.txt' ? led.origin : origin;
  const { mayAsk, gap = 0 } = rulesIn(isPage ? '' : String(data), there);
  return { there, mayAsk, gap };
}

export class RulesOfWebsites {
  readonly #ask: Ask;
  readonly #read = new Map<string, WebsiteRules>();

  constructor(ask: Ask) {
    this.#ask = ask;
  }

  /** A website's rules by its origin, where they've been asked for. */
  had(origin: string): WebsiteRules | undefined {
    return this.#read.get(origin);
  }

  /** A website's rules: those of the one it leads to, where it does. Nothing where it didn't answer. */
  async of(origin: string): Promise<WebsiteRules | undefined> {
    const had = this.had(origin);
    if (had !== undefined) return had;
    const answer = await this.#ask(`${origin}/robots.txt`, 'file', ONCE);
    if (answer.kind === 'failed') return undefined;
    const rules = rulesBy(answer, origin);
    this.#read.set(origin, rules).set(rules.there, rules);
    return rules;
  }
}

/** A refusal, which would be the same in a few days. A busy or slow host's answer isn't one. */
export const REFUSED = /^HTTP 4(?!08|29)/;

/**
 * What the hosts of pictures let a program do. One can have those of thousands of companies, so
 * each is asked once for them all.
 */
export class RulesOfPictures {
  readonly #ask: Ask;
  readonly #hosts = new Map<string, Promise<WebsiteRules | Failed>>();

  constructor(ask: Ask) {
    this.#ask = ask;
  }

  async #read(origin: string): Promise<WebsiteRules | Failed> {
    const answer = await this.#ask(`${origin}/robots.txt`, 'file', ONCE);
    if (answer.kind !== 'failed') return rulesBy(answer, origin);
    // Many a file host refuses an address it has nothing at, and doesn't say there's nothing.
    if (REFUSED.test(answer.why)) return rulesBy({ kind: 'gone' }, origin);
    // The next picture there asks once more.
    this.#hosts.delete(origin);
    return answer;
  }

  /** Why a picture isn't to be asked for, as what came of asking: nothing where it may be. */
  async whyNot(address: string): Promise<Failed | undefined> {
    const { origin } = new URL(address);
    const rules = this.#hosts.get(origin) ?? this.#read(origin);
    this.#hosts.set(origin, rules);
    const its = await rules;
    if ('kind' in its) return its;
    return its.mayAsk(address) ? undefined : { kind: 'failed', why: KEPT_OUT };
  }
}
