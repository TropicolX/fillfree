import { domainToUnicode } from 'node:url';
import { COUNTRY_CODES } from '../../src/bank/standing';
import { shownName } from '../../src/feed/add-employer';
import { plainWords } from '../../src/feed/plain-words';
import { domainOf, spelled } from '../../src/research/site';
import { cleaned, NO_NAME, titleOf } from './company';
import { siteOn } from './job-page';
import { isCalled, isNamedFor } from './logo-whose';
import { seenOf } from './page-heading';
import { READ_AS_ANY } from './sites';

/*
 * Whose an employer's own site is, and which country it's in, by its front page and its address. Its
 * jobs' pages don't say either where they have no data for search engines.
 */

/** What stands between a name and what else is said beside it, or nothing: "Kelpline | Night boats". */
const APART = /(?:^|\s+)[-–—|·•→]+(?:\s+|$)|[:;]\s+|\s*[｜：]\s*/;
/**
 * A name no company goes by, which a site can have on its pages for its own, or in its jobs' data: a
 * word for the page or its jobs, or what was there to be written over.
 */
const IS_NOBODY = new RegExp(
  `^(?:${[
    'home(?:page)?|index|start(?:seite)?|welcome|ホーム|トップページ',
    'blog|(?:my |new )?(?:web)?site|oss|admin(?:istrator)?|demo|test',
    '(?:my )?careers?(?: (?:cent(?:er|re)|page|portal|site))?|jobs?|vacanc(?:ies|y)',
    'bewerbung|carrières?(?: et recrutement)?|karriere(?:portal|seite)?|recrutement',
    'our (?:team|vacancies)|vacatures?|werken bij|採用(?:サイト|情報)',
    '(?:(?:my|our|the|your) )?company(?: name)?|(?:the )?employer|human resources',
    'organi[sz]ation(?: name)?|bedrijfsnaam|empresa|entreprise|muster(?:firma)?|unternehmen',
    '会社名などが入ります。',
  ].join('|')})$`,
  'i',
);

/** What a site for a company's jobs has before the name: "Careers at Kelpline". */
const JOBS_AT =
  /^.*\b(?:careers?|empleos?|jobb|jobs?|karriere|opportunities|stellen(?:angebote)?|vacancies)\s+(?:@|at|bei|en|hos|with)\s+(?:(?:the|dem|den|der)\s+)?/i;
/** And after it: "Kelpline Career Site". */
const ITS_JOBS =
  /\s+(?:career (?:opportunities|site)|jobs|karriere(?:portal)?|recruitment|vacatures)$/i;
/** What a system can call each site on it, beside whose it is: "Kelpline - Stellenportal". */
const JOBS_SITE =
  /^(?:careers? (?:web)?site|karriärsida|site d['’]offres d['’]emploi|stellenportal)$/i;
/** What says whose the jobs are, and not what kind: "Career Opportunities" but not "Night Jobs". */
const SAYS_WHOSE =
  /\b(?:careers?|jobb|jobs?|karriere|stellen(?:angebote)?|vacancies)\s+(?:@|at|bei|hos)\s|\s(?:career (?:opportunities|site)|karriereportal)$/i;
/** How words for whatever there is begin: "Current Career Opportunities", "Offene Stellen". */
const IS_ANY =
  /^(?:aktuelle|all|alle|available|current|explore|find|latest|lediga|new|offene|offres|open|our|search|stellen\p{L}*|vacan\p{L}+|view|welcome)(?!\p{L})/iu;
/**
 * Systems for careers sites that are each a company's own, by the first name in its address: those
 * read here, and others whose sites the crawls have. So is a site where anyone can put one up.
 */
const SYSTEMS = new Set([
  'applicantpool.com',
  'applicantpro.com',
  'avature.net',
  'azurewebsites.net',
  'careercentre.net.nz',
  'catsone.nl',
  'cloud.sap',
  'csod.com',
  'current-vacancies.com',
  'dvinci-easy.com',
  'dvinci.de',
  'eightfold.ai',
  'freshteam.com',
  'gestmax.fr',
  'github.io',
  'gupy.io',
  'hiringroom.com',
  'isolvedhire.com',
  'jobs2web.com',
  'jobsoid.com',
  'keka.com',
  'mindkey-app.com',
  'mysmarthire.com',
  'netlify.app',
  'ninjagig.com',
  'odoo.com',
  'onecruiter.com',
  'qjumpersjobs.co',
  'reachmee.com',
  'recman.page',
  'recruitmenthub.co.nz',
  'recruitmenthub.com.au',
  'sincron.biz',
  'softgarden.io',
  'subscribe-hr.com',
  'talentics.app',
  'trakstar.com',
  'vercel.app',
  'welcomekit.co',
  'whitecarrot.ai',
  ...READ_AS_ANY,
]);
/** What some put before that name, in one of a few languages: "jobs.kelpline.bizneo.cloud". */
const FOR_JOBS =
  /^(?:careers?|emplois?|empleos?|jobs?|karriere|recruiting|stellen|trabaj[ao]s?|vacantes?|vagas|www)$/i;
/** And with it, in one: "kelpline-karriere.dvinci-hr.com". */
const WITH_JOBS = /^(?:bewerbung|careers?|jobs?|karriere)-|-(?:careers?|jobs?|karriere|recrute)$/i;

/** The domain an address is on, as a person reads it, and what a system's site there goes by. */
function placed(host: string) {
  // The whole host, as a name that's a number would be read as an address: "3600" as 0.0.14.16.
  const written = domainToUnicode(host);
  const on = domainOf(written) ?? { name: host, domain: host };
  // Some have a part of the system's own between the two: "kelpline.hire.trakstar.com".
  const first = written
    .slice(0, -on.domain.length - 1)
    .split('.')
    .find((part) => part !== '' && !FOR_JOBS.test(part));
  return { on, first, isOnSystem: SYSTEMS.has(on.domain) };
}

/**
 * Tells the names on a site that are nobody's: a word any site has, or what the system it's on is
 * called, or how that begins: "CATS" on "kelpline.catsone.nl".
 */
export function nobodysOn(host: string): (company: string) => boolean {
  const { on, first, isOnSystem } = placed(host);
  // The system's own site goes by its name.
  const system = isOnSystem && first !== undefined ? spelled(on.name) : '';
  return (company) => {
    const name = spelled(company);
    return IS_NOBODY.test(company.trim()) || (name.length >= TELLING && system.startsWith(name));
  };
}

/** The longest a name is, in words, where the address hasn't all of it: past that it's a sentence. */
const MOST_WORDS = 5;

const partsOf = (words: string): string[] => words.replace(/[®™©]/g, '').split(APART);
/** One of them without what it says of jobs. */
const withoutJobs = (part: string) => part.replace(JOBS_AT, '').replace(ITS_JOBS, '');

/** The names some parts of a page's words can be, in their order. */
const namesOf = (parts: string[]): string[] =>
  parts
    .flatMap((part) => cleaned(withoutJobs(part)) ?? [])
    .filter((name) => !IS_NOBODY.test(name) && !NO_NAME.test(name));

const isShort = (name: string) => name.split(' ').length <= MOST_WORDS;

/**
 * Whose jobs a title says a site has, where that's one name: beside what it calls the site,
 * "Careers site | Kelpline", or with a word for them, "Kelpline Career Opportunities". It goes
 * before the address, so only where it can be nothing else.
 */
function whoseJobs(title: string): string | undefined {
  const parts = partsOf(title);
  const beside = parts.filter((part) => !JOBS_SITE.test(part));
  const names = namesOf(
    beside.length < parts.length ? beside : parts.filter((part) => SAYS_WHOSE.test(part)),
  );
  const [name] = names;
  if (name === undefined || names.length > 1) return undefined;
  return isShort(name) && !IS_ANY.test(name) ? name : undefined;
}

/** The fewest letters a name is told by however it's written: with less, only its capitals do. */
const TELLING = 4;
/** What can stand between two letters of a name, where its address has nothing. */
const BETWEEN = "(?: ?& ?|[ '’.-])?";

/** The tags that only style letters, and put no space between them: "<b>K</b>elpline". */
const STYLES = /<\/?(?:b|em|font|i|span|strong)(?=[\s/>])[^<>]*>/gi;

/** An address's name as its page writes it most, for a person to read: "Kelp Line" for "kelpline". */
function writtenOn(front: string, name: string): string | undefined {
  const letters = Array.from(spelled(name), (letter) => `${letter}\\p{M}*`);
  if (letters.length < 2) return undefined;
  const isShort = letters.length < TELLING;
  // Not one that's part of another word, or of an address.
  const said = new RegExp(
    `(?<![\\p{L}\\p{M}\\p{N}@./_-])${letters.join(isShort ? '' : BETWEEN)}(?![\\p{L}\\p{M}\\p{N}@_]|[./-]\\w)`,
    'giu',
  );
  const times = new Map<string, number>();
  const seen = plainWords(seenOf(front).replace(STYLES, '')).normalize('NFD');
  for (const [one] of seen.matchAll(said)) {
    const isName = isShort ? one === one.toUpperCase() : one !== one.toLowerCase();
    if (isName) times.set(one, (times.get(one) ?? 0) + 1);
  }
  const [most] = [...times].toSorted(([, a], [, b]) => b - a);
  return most?.[0].normalize('NFC');
}

/**
 * What the company goes by whose site a front page is: the name on it that its address has too, else
 * the one it has both for itself and in its title, else its address's own: as the page writes it, or
 * as words. On a system's domain that's never the system's.
 */
export function ownerOf(host: string, front: string): string {
  const { on, first, isOnSystem } = placed(host);
  const system = isOnSystem ? on.name : undefined;
  const isSystems = (one: string) => system !== undefined && isNamedFor(system, one);
  const whole = (system === undefined ? undefined : first) ?? on.name;
  const name = system === undefined ? whole : whole.replace(WITH_JOBS, '');
  const said = titleOf(front);
  const theirs = (words: string) => namesOf(partsOf(words)).filter((one) => !isSystems(one));
  const [site, title] = [theirs(siteOn(front)), theirs(said)];
  const either = [...site, ...title];
  const calledFor = (address: string) =>
    either.find((one) => isCalled(address, one)) ??
    either.find((one) => isShort(one) && isNamedFor(address, one));
  const asWritten = () => writtenOn(front, whole) ?? writtenOn(front, name);
  const whose = system === undefined ? undefined : whoseJobs(said);
  return (
    calledFor(whole) ??
    calledFor(name) ??
    site.find((one) => title.includes(one)) ??
    // One with few letters can stand for many names.
    (spelled(name).length < TELLING ? undefined : asWritten()) ??
    (whose === undefined || isSystems(whose) ? undefined : whose) ??
    asWritten() ??
    shownName(name)
  );
}

/** The countries' endings that are sold for what they say, or by few of whom are there. */
const SOLD = new Set(
  [
    'ag ai as bi bz cc cf co cx fm ga gd gg gl gq gs im io la ly me ml ms nu pw sc sh sm so st sx',
    'tk to tt tv vc vg ws',
  ].flatMap((some) => some.split(' ')),
);

/** The country that a site's address ends in, where that says so: "SE" of "kelpline.se". */
export function countryOf(host: string): string | undefined {
  const ending = host.split('.').at(-1) ?? '';
  if (SOLD.has(ending)) return undefined;
  const code = ending === 'uk' ? 'GB' : ending.toUpperCase();
  return COUNTRY_CODES.includes(code) ? code : undefined;
}
