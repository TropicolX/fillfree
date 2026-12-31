import { countriesIn, countryCodeOf } from '../bank/standing';
import { countryOfState } from '../bank/states';
import { countryOfLetters } from '../engine/country-codes';
import type { Profile } from '../profiles/profile';
import { type PlaceAsked, placesAsked } from './place-asked';
import { POSTED, type JobSearch } from './search';

/*
 * The Jobs page's search on the boards fillfree doesn't read, as each board's own address: the big
 * boards' job searches, and posts saying someone's hiring. Each is only a link the person opens;
 * fillfree never reads what it shows. What goes with each is what its address takes: the words,
 * the place, the way of working and how recent, where the board has them.
 */

/** A board's job search for the search. */
export interface BoardSearch {
  board: 'linkedin' | 'indeed' | 'wellfound' | 'workatastartup';
  href: string;
}

/** A search for posts saying someone's hiring, on a site where people post. */
export interface PostsSearch {
  site: 'linkedin' | 'x';
  href: string;
}

export interface OtherBoards {
  jobs: BoardSearch[];
  /** None without a role: "hiring" alone finds everything. */
  posts?: PostsSearch[];
}

/**
 * Indeed's site for each country, by the country's code, from Indeed's own list of them
 * (indeed.com/worldwide). Most are the code; the US's is www, and those below are their own.
 */
const INDEED_CODES =
  'AR AU AT BH BE BR CA CL CN CO CR CZ DK EC EG FI FR DE GR HK HU IN ID IE IL IT JP KW LU MX MA ' +
  'NL NZ NG NO OM PK PA PE PH PL PT QA RO SA SG ZA KR ES SE CH TW TH TR UA AE UY VE VN';
const INDEED_OWN: Readonly<Record<string, string>> = { GB: 'uk', MY: 'malaysia', US: 'www' };

/** Indeed's site for a country, by its code: indeed.com for one it has no site for. */
export function indeedHost(country: string | undefined): string {
  const code = country?.toUpperCase() ?? '';
  const sub =
    INDEED_OWN[code] ?? (INDEED_CODES.split(' ').includes(code) ? code.toLowerCase() : 'www');
  return `${sub}.indeed.com`;
}

/** LinkedIn's way of working for its `f_WT`. */
const LINKEDIN_WORK = { onsite: '1', remote: '2', hybrid: '3' } as const;

const DAY = 24 * 60 * 60;

/** Words as an address takes them: spaces run together, and no quotes of their own. */
const tidy = (words: string) => words.replace(/["“”]/g, ' ').replace(/\s+/g, ' ').trim();

/** The job's words, with all of its title where that's asked for. */
const roleTyped = ({ title = '', role = '' }: JobSearch) => tidy(`${title} ${role}`);

/** Whether a place is every country, with nothing beside it: "All countries". */
const isAll = ({ every, countries, parts, towns = [], words }: PlaceAsked) =>
  every === true && countries.length + parts.length + towns.length + words.length === 0;

/** "All countries" beside a place, which says nothing more of it: "Everywhere in Germany". */
const EVERY = /\b(?:(?:all|any|every) countr(?:y|ies)|everywhere)(?: in)?\b/gi;

/** What's typed in "Where" as a board takes it. "All countries" is no place to a board. */
function whereTyped({ where = '' }: JobSearch): string {
  const words = tidy(where);
  const places = placesAsked(words);
  if (!places.some(isAll)) return tidy(words.replace(EVERY, ' '));
  return places.some(({ remote }) => remote) ? 'remote' : '';
}

/**
 * The country a profile says they live in, as its code, for the boards' searches: its own, by name
 * or code, or else the one its state is in, where the phone doesn't say otherwise.
 */
export function countryOfProfile({ contact: { location, phone } }: Profile): string | undefined {
  const written = location.country.trim();
  if (written !== '') return countryCodeOf(written) ?? countryOfLetters(written);
  return countryOfState(location.region, phone);
}

/**
 * Whether the search has words a board can take: a filter alone isn't a search another board takes
 * the same way.
 */
export function takesWords(search: JobSearch): boolean {
  return roleTyped(search) !== '' || whereTyped(search) !== '';
}

/**
 * The search as each board's address: `country` is the profile's, for Indeed's site where "Where"
 * names no country.
 */
export function otherBoards(
  search: JobSearch,
  { country }: { country?: string } = {},
): OtherBoards {
  // "At" a company is this page's own way to say it: a board has the words before it and the name.
  // One with an "and" after it is a name's own, "AT & Tide", and one in a job's title the title's.
  const typed = tidy(search.role ?? '');
  const [, words = typed, company = ''] =
    /^(.*?)(?:^|\s)at\s(?!(?:&|\+|and)\s)(.+)$/iu.exec(typed) ?? [];
  const roles = [tidy(search.title ?? ''), words, company].filter((each) => each !== '');
  const role = roles.join(' ');
  const whereWords = whereTyped(search);
  // "remote" in "Where" is a way of working, as the search reads it, and the rest the place.
  const remote =
    search.work === 'remote' || /(?<![\p{L}\p{N}])remote(?![\p{L}\p{N}])/iu.test(whereWords);
  const place = tidy(whereWords.replace(/(?<![\p{L}\p{N}])remote(?![\p{L}\p{N}])/giu, ' ')).replace(
    /^[,;\s]+|[,;\s]+$/g,
    '',
  );
  const work = remote ? 'remote' : search.work;
  const days = search.posted === undefined ? undefined : POSTED[search.posted];

  const address = (base: string, query: Record<string, string | undefined>) => {
    const url = new URL(base);
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined && value !== '') url.searchParams.set(name, value);
    }
    return url.href;
  };

  const jobs: BoardSearch[] = [
    {
      board: 'linkedin',
      href: address('https://www.linkedin.com/jobs/search/', {
        keywords: role,
        location: place,
        f_WT: work && LINKEDIN_WORK[work],
        f_TPR: days === undefined ? undefined : `r${String(days * DAY)}`,
      }),
    },
    {
      board: 'indeed',
      // Its place takes "Remote" alone; with a place, "remote" goes with the words.
      href: address(`https://${indeedHost(countriesIn(place)[0] ?? country)}/jobs`, {
        q: remote && place !== '' ? `${role} remote`.trim() : role,
        l: place === '' && remote ? 'Remote' : place,
        fromage: days === undefined ? undefined : String(days),
      }),
    },
    // Wellfound's pages are for the roles it lists, so a typed role can't go there.
    {
      board: 'wellfound',
      href: remote ? 'https://wellfound.com/remote' : 'https://wellfound.com/jobs',
    },
    // Y Combinator's board for its startups. Without `role=all` it lists only engineering jobs.
    {
      board: 'workatastartup',
      href: address('https://www.workatastartup.com/jobs', { role: 'all', q: role }),
    },
  ];
  if (role === '') return { jobs };

  const quoted = roles.map((each) => `"${each}"`);
  const said = ['hiring', ...quoted, place, remote ? 'remote' : ''].filter(Boolean).join(' ');
  return {
    jobs,
    posts: [
      {
        site: 'linkedin',
        href: address('https://www.linkedin.com/search/results/content/', {
          keywords: said,
          sortBy: '"date_posted"',
        }),
      },
      { site: 'x', href: address('https://x.com/search', { q: said, f: 'live' }) },
    ],
  };
}
