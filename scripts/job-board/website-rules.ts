import type { Ask } from './ask';
import { rulesIn } from './robots';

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
    // With none, everything may be asked for. A page is none: some hosts lead every address of
    // theirs to the one, whatever's asked for.
    const { data, from = origin } = answer.kind === 'answered' ? answer : { data: '' };
    const led = new URL(from);
    const isPage = from !== origin && !led.pathname.endsWith('/robots.txt');
    // One that's kept elsewhere, such as at "/en/robots.txt", is still for the website asked.
    const there = led.pathname === '/robots.txt' ? led.origin : origin;
    const { mayAsk, gap = 0 } = rulesIn(isPage ? '' : String(data), there);
    const rules = { there, mayAsk, gap };
    this.#read.set(origin, rules).set(there, rules);
    return rules;
  }
}
