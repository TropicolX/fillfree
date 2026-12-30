import type { Listed } from '../../src/boards/listed';
import { plainWords as wordsOf } from '../../src/engine/fit';
import { plainWords } from '../../src/feed/plain-words';
import type { PageOf } from './job-links';
import { isLikeTitle, mainOf, type Titles } from './known-titles';
import { headingsOn, saidIn, saysSo, seenOf, spelledIn, type Heading } from './page-heading';
import { placeAround, type Places } from './place-in-lines';
import { countriesByTown, whereIn } from './where';

/*
 * The job on a page of an employer's own site that has no data for it (`job-page.ts`), by its words
 * alone: its title is the heading that says what the page's address says, or a link to it.
 */

/** A job's page has at least so much to say of it, in characters. */
const ENOUGH = 400;
/** How many lines after a title are looked through for its place, and how many before it. */
const AFTER = 14;
const BEFORE = 3;

/*
 * What a page has after what it's about, and in between. A tag's name goes on after a hyphen, so
 * `<header-menu>` is no `<header>`: none of these ends at a word's end alone.
 */
const ENDS = /<footer(?![\w-])|<\/main\s*>/i;
const BETWEEN = /<(nav|form|select|button)(?![\w-])[\s\S]*?(?:<\/\1\s*>|$)/gi;
/** Who said what's quoted there, which is a footer of its own. */
const CITED = /<footer(?![\w-])(?:(?!<footer(?![\w-]))[\s\S])*?<\/footer\s*>(?=\s*<\/blockquote)/gi;
/** What's before its title, where a header or a form that's open still has the title in it. */
const CLOSED_BETWEEN =
  /<(nav|header|form|select|button)(?![\w-])(?:(?!<\/?\1(?![\w-]))[\s\S])*?<\/\1\s*>/gi;
/** What it has beside that: a few facts, such as the job's place, or the site's other jobs. */
const BESIDE = /<aside(?![\w-])[\s\S]*?(?:<\/aside\s*>|$)/gi;

/** What a page has above and below what it's about, on every page of its site. */
const AROUND = /<(nav|header|footer)(?![\w-])[\s\S]*?(?:<\/\1\s*>|$)/gi;
/**
 * What a page with a job says to whoever wants it, in the languages of most: that they apply, or send
 * their CV. One that only tells of a kind of work, or a team, seldom does.
 */
const ASKS = new RegExp(
  [
    '(?<!\\p{L})(?:appl(?:y|ying|icants?|ications?)|cvs?|r[eé]sum[eé]s?)(?!\\p{L})',
    `(?<!\\p{L})(?:${[
      'ansøg|ansök|aplica|aplik|başvur|bewerb|bewirb|candidat|curr[ií]cul|hakemu|jelentkez|kandidat',
      'lebenslauf|önéletrajz|postul|prijav|sollicit|søk|životopis|отклик|резюме',
    ].join('|')})`,
    '応募|申请|申請|投递|이력서|지원',
  ].join('|'),
  'iu',
);

/** Where a line of a page starts or ends. */
const LINE =
  /<\/?(?:a|address|article|b|br|button|dd|div|dl|dt|figure|h[1-6]|header|hr|label|li|main|ol|p|section|span|strong|table|td|th|time|tr|ul)\b[^<>]*>/gi;
/** What can be around a few words of one, which goes on after it. */
const IN_LINE = /<\/?(?:a|b|span|strong)(?![\w-])[^<>]*>/gi;
const linesOf = (markup: string): string[] =>
  markup
    .split(LINE)
    .map(plainWords)
    .filter((line) => /\p{L}/u.test(line));

/** What a page about a site's jobs is headed, and one about none: "Early careers". */
const OF_JOBS =
  /(?<!\p{L})(?:careers|jobs|vacancies|vacatures|(?:job|career|current|internship)s? (?:openings|opportunities)|open positions|stellenangebote|karriere|emplois)(?!\p{L})/iu;
/** A sentence, about people with a job or to them: "Why pilots join us", "Meet our divers". */
const IS_SAID =
  /^(?:about|how|i(?:['’]m| am| have)|meet(?=\s\p{L})(?! and)|our|we|what|when|why|your?)(?!\p{L})/iu;

/** What stands on a page for the words that nobody has put there yet, as a site's makers give it. */
const IS_UNWRITTEN = /lorem ipsum|this is placeholder text/i;

/** What says that a job is taken, alone on a line beside its title: "Closed", "Status: Closed". */
const CLOSED = 'closed|expired|filled|besetzt|geschlossen|gesloten|vergeben|vervuld|pourvue?';
const IS_CLOSED = new RegExp(`^(?:(?:\\p{L}+ )?status: ?)?(?:${CLOSED})(?: now)?[.!]?$`, 'iu');
/** And what does as a sentence, wherever it is: "This role is now closed." */
const JOB = [
  "(?:(?:(?:we(?: a|['’])re )?sorry|unfortunately),? (?:but )?)?(?:(?:the|this|die|diese|de|deze|ce|cette) |l['’])?",
  '(?:applications?|job|listing|opening|position|posting|role|vacancy',
  '|stelle|functie|vacature|offre|poste)(?: (?:advert|listing|opening|posting))?',
].join('');
const IS = 'already|are|been|currently|has|have|is|now|ist|bereits|reeds|est|déjà';
const GOES_ON = 'accepting|active|available|(?:being )?accepted|open';
const SAYS_CLOSED = new RegExp(
  [
    `(?:^|[.!?] )${JOB}(?: (?:${IS}))* (?:${CLOSED})(?: now)?(?: (?:for|to) (?:new )?applica(?:nts|tions))?(?: ?[.!]|$)`,
    `(?:^|[.!?] )(?:${JOB} (?:is|are)|we(?: a|['’])re)(?: currently)? no longer (?:${GOES_ON})`,
  ].join('|'),
  'i',
);

/** The heading on a page that's its job's title, by what its address says and the links to it. */
function titleOn(
  at: string,
  headings: readonly Heading[],
  said: readonly string[],
  titles: Titles,
): Heading | undefined {
  const known = headings.filter(({ says }) => isLikeTitle(titles, says));
  const links = said.map(wordsOf);
  // Where the first heading with the most of them, down to a title's own, is no title, the page is
  // about that: a team, with its jobs below. Not where they're all that a title says: "Become an
  // electrician" above "Electrician".
  const isAbout = (words: readonly string[], title: Heading) => {
    const countIn = ({ says }: Heading) => {
      const its = spelledIn(says);
      return words.filter((word) => its.has(word)).length;
    };
    const above = headings.slice(0, headings.indexOf(title) + 1);
    const most = Math.max(...above.map(countIn));
    const first = above.find((one) => countIn(one) === most);
    const isTitle = known.some(
      (one) => countIn(one) === most && mainOf(one.says).split(' ').length === most,
    );
    return first !== undefined && !known.includes(first) && !isTitle;
  };
  // One that neither says can be anything on the page, such as what it asks about its cookies.
  const found = [saidIn(at), ...links.filter(({ length }) => length > 1)].map((words) => {
    const one = known.find(({ says }) => saysSo(says, words));
    return one === undefined || isAbout(words, one) ? undefined : one;
  });
  // One word of a link is more often a team's, or a town's, so it has to be all of a title.
  const whole = links.flatMap(([word = '', ...more]) =>
    more.length > 0 ? [] : known.find(({ says }) => mainOf(says) === word),
  );
  const title = [...found, ...whole].find((one) => one !== undefined);
  if (title === undefined || IS_SAID.test(title.says)) return undefined;
  // "Careers Adviser" is a job, as it ends with who does it, and so is one with a title of its own
  // before that: "Fleet Planner | Careers at Kelpline". A word alone is a kind of work: "Sales Jobs".
  const main = mainOf(title.says);
  const isTitle =
    titles.roles.has(main.split(' ').at(-1) ?? '') || (main.includes(' ') && !OF_JOBS.test(main));
  return OF_JOBS.test(title.says) && !isTitle ? undefined : title;
}

/**
 * The countries of a place that names none, nor a part of the world: its towns', else the site's own,
 * where a company whose page doesn't say most likely has its jobs.
 */
function countriesOf(place: string, { named, country }: Places): string[] {
  const { countries, regions } = whereIn(place);
  if (countries.length + regions.length > 0) return [];
  const byTown = countriesByTown([place], named);
  return byTown.length > 0 || country === undefined ? byTown : [country];
}

/** The job on a page, where there's one, with what the links to it said. */
export function jobInWords(
  { at, markup }: PageOf,
  said: readonly string[],
  places: Places,
): Omit<Listed, 'job'> | undefined {
  const page = seenOf(markup);
  const heading = titleOn(at, headingsOn(page), said, places.titles);
  if (heading === undefined) return undefined;
  const { says: title, start, end } = heading;
  // Apart, as the title can be in a header of its own, with the button to apply.
  const asks = [page.slice(0, start), page.slice(end)].some((part) =>
    ASKS.test(plainWords(part.replace(AROUND, ' '))),
  );
  if (!asks) return undefined;
  const rest = page.slice(end).replace(BETWEEN, ' ').replace(CITED, ' ');
  const about = rest.slice(0, ENDS.exec(rest)?.index);
  const posting = about.replace(BESIDE, ' ');
  const words = plainWords(posting);
  if (words.length < ENOUGH || IS_UNWRITTEN.test(words)) return undefined;
  const inTitle = title.split(/[()[\]|]|\s[-–—•·/]\s|:\s/).map((part) => part.trim());
  const toldOf = [...inTitle, ...said];
  const lines = linesOf(posting);
  // Far from the title it can be a shop's hours: "Sunday", "Closed".
  const beside = [...toldOf, ...lines.slice(0, AFTER)];
  const isClosed =
    beside.some((line) =>
      line.split(/[·•|]|\s[-–—/]\s/).some((part) => IS_CLOSED.test(part.trim())),
    ) ||
    [
      ...toldOf,
      // What a sentence goes on with in a tag starts small: "until <b>the position is filled</b>".
      ...lines.filter((line) => /^\p{Lu}/u.test(line)),
      ...linesOf(posting.replace(IN_LINE, ' ')),
    ].some((line) => SAYS_CLOSED.test(line));
  if (isClosed) return undefined;
  const before = linesOf(page.slice(0, start).replace(CLOSED_BETWEEN, ' ')).slice(-BEFORE);
  const after = linesOf(about).slice(0, AFTER);
  const place = placeAround({ before, after, said }, places);
  const countries = countriesOf(place, places);
  return {
    title,
    place,
    ...(countries.length > 0 && { countries }),
    posting: [{ markup: posting }],
  };
}
