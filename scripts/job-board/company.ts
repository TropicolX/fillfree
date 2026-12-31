import { z } from 'zod';
import { allIn, readXml, saidIn } from '../../src/boards/xml';
import { plainWords } from '../../src/feed/plain-words';
import { asRead } from './as-read';
import type { OnBoard } from './collect';

/*
 * What an employer is called. An address has only its board's name for it, "northwind-1", and each
 * board says the real one somewhere: Greenhouse and Recruitee on every job, and Workable and
 * Teamtailor once, in the list that's read anyway, and Ashby, Lever and Personio only in the title
 * of the employer's page.
 */

const Theirs = z.array(z.object({ company_name: z.string().nullish() })).nullish();
/** The start of a list, where it says whose it is. */
const Whose = z.object({ name: z.string().nullish(), jobs: Theirs, offers: Theirs });

/**
 * A name as an employer typed it, without what it adds for itself: "Northwind - Careers", or
 * "Northwind Careers". None where that leaves nothing, or no name anyone has.
 */
export function cleaned(name: string): string | undefined {
  const [said = ''] = name.trim().split(/\s+[-–—|]\s+/);
  const first = said.replace(/(^|\s+)careers$/i, '');
  return first === '' || first.length > 100 ? undefined : first;
}

/** What a careers page has before its employer's name: "Werken bij Kelpline", "#VemSerKelpline". */
const PAGE_OF =
  /^(?:(?:(?:arbeiten|jobs|karriere) bei|(?:careers|jobs) at|carreiras(?: n[ao])?|carrières(?: chez)?|(?:vacatures|werken) bij|werken voor|vem ser)\s+|#vem ?ser\s*)/i;
/** And after it: "Kelpline Karriere", "Kelpline Internal Job Board". */
const ITS_PAGE =
  /(?:\s+(?:corporate|internal|private|public))?\s+(?:careers(?: (?:page|portal|site))?|career (?:page|portal|site)|carreiras|carrières?|job ?(?:board|portal)|karriere(?:portal|seite)?|karriär|stellenangebote|vacatures)$/i;
/** What's left of one that names nobody: "Our" or "Private". */
export const NO_NAME =
  /^(?:aktuelle|alle|campus|corporate|external|internal|my|nos|offene|ons|onze|our|private|public|student program|the|uns|unsere?|us)$/i;
/** Or that's cut in the middle: "Beruf &". */
const IS_CUT = /(?:[&/]|\s(?:and|en|et|och|og|und))$/i;

/** What an employer goes by, where it's called what its careers page is: "Kelpline Karriere". */
export function withoutItsPage(name: string): string {
  const left = name.replace(PAGE_OF, '').replace(ITS_PAGE, '');
  if (left === name) return name;
  const its = left.replace(/^(?:der|het|the) |^[\s:,|–—-]+|\s*[:,|–—-]+$/g, '');
  return its === '' || NO_NAME.test(its) || IS_CUT.test(its) ? name : its;
}

/** What an employer is called on the board, as a person would write it, from how a page has it. */
export const companyRead = (name: string): string => withoutItsPage(asRead(name));

/**
 * What an employer on Greenhouse calls the boards it has besides its public one: for its own people
 * and those they know, for whoever is sent a link, or with each job once for every town around, to
 * be passed on to other sites.
 */
const ASIDE =
  /internal(?![ _-]?med)|referral|managed[ _]posts|hidden (?:board|events|\()|private (?:job|role)|[([]private[)\]]$| private$/i;
/** What a board is called that's there to try things on: "Kelpline Sandbox", "Sandbox: Kelpline". */
const TRIAL = /sandbox[\]:]|(?<!^the)[ (-]sandbox| (?:demo|test) account$| demo(?: \d+)?$/i;
/** And in its address, which can end in where it's hosted: "kelplinesandbox.na". */
const TRIAL_AT = /(?<!^|^the[-_]?)sandbox(?:\.(?:au|na))?$/i;

/** Whether an employer's board isn't meant for everyone, by its name there and the employer's. */
export const isAside = ({ board, name, company = '' }: OnBoard & { company?: string }): boolean =>
  (board === 'greenhouse' && (ASIDE.test(name) || ASIDE.test(company))) ||
  TRIAL.test(company) ||
  TRIAL_AT.test(name);

/** What an employer is called in its board's list, where the list says. */
export function namedInList(data: unknown): string | undefined {
  if (typeof data === 'string') return cleaned(saidIn(allIn(readXml(data), 'channel')[0], 'title'));
  const { name, jobs, offers } = Whose.safeParse(data).data ?? {};
  return cleaned((jobs ?? offers)?.[0]?.company_name ?? name ?? '');
}

/** The page whose title names an employer, on the boards whose list doesn't. */
export function pageNaming({ board, name, eu }: OnBoard): string | undefined {
  if (board === 'ashby') return `https://jobs.ashbyhq.com/${encodeURIComponent(name)}`;
  if (board === 'personio') {
    return `https://${encodeURIComponent(name)}.jobs.personio.de/?language=en`;
  }
  if (board !== 'lever') return undefined;
  return `https://jobs${eu === true ? '.eu' : ''}.lever.co/${encodeURIComponent(name)}`;
}

/** A page's title, or `''`. */
export const titleOf = (page: string) => plainWords(/<title[^<>]*>([^<]*)</i.exec(page)?.[1] ?? '');

/** What a title says before a name: "Careers at Northwind", "Welcome to Northwind". */
const BEFORE = /^(?:(?:careers|jobs|join the team) (?:at|@) (?:the )?|welcome to )/i;
/** And after one, or with none: "Northwind Jobs", "Northwind is hiring!", "Open Positions". */
const AFTER = /(?:^|\s+)(?:careers|jobs|open positions|(?:career )?opportunities|is hiring)[!.]?$/i;
/** One that asks whoever reads it, and names nobody: "Join our team". */
const ASKS = /^join (?:our|us)\b/i;

/** What an employer is called in its page's title, where that has a name. */
export function namedInTitle(page: string): string | undefined {
  // The name's own part first, as in "Northwind Jobs | Gem" and "Northwind - Jobs".
  const [said = ''] = titleOf(page).split(/\s+[-–—|]\s+/);
  return ASKS.test(said) ? undefined : cleaned(said.replace(BEFORE, '').replace(AFTER, ''));
}

/**
 * What that page calls it: Ashby's title is "Northwind Jobs", Personio's "Jobs at Northwind", and
 * Lever's "Northwind".
 */
export function namedOnPage(board: OnBoard['board'], page: string): string | undefined {
  const title = titleOf(page);
  if (board === 'ashby') return cleaned(title.replace(/\s*Jobs$/, ''));
  return cleaned(board === 'personio' ? title.replace(/^Jobs at(\s+|$)/, '') : title);
}
