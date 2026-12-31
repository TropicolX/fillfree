import { createHash } from 'node:crypto';
import { statesNamed, stateName } from '../../src/bank/states';
import { postingOf } from '../../src/boards/listed';
import { plainWords } from '../../src/feed/plain-words';
import { factsOf, momentOf } from '../../src/jobs/facts';
import { webAddress } from './leads';
import type { About, InList, ListingEach } from './systems';

/*
 * A school district's jobs on AppliTrack (Frontline Recruiting and Hiring), all on one page with
 * their postings. It says which school a job is at and seldom the town, so that's the district's own,
 * from its front page. Districts can also have one site between them, for a county say, which has
 * jobs of its own that name their district, and lists others' that are on their sites as well.
 */

const HOST = 'www.applitrack.com';
/** A district's name in its pages' addresses, in any case. The pages that aren't one's have none. */
const NAME = /^([\w-]+)\/onlineapp(?:\/|$)/i;
const nameOf = (site: string) => site.slice(HOST.length + 1);

/** What a page has around its jobs, with or without any. */
const LIST = /\bid=["']AppliTrackListContent["']/;
/** Where each job starts, and its number on its site. */
const EACH = /(?=<ul class=["']postingsList["'])/;
const NUMBER = /^<ul class=["']postingsList["'] id=["']p(\d+)/;
/** The table a job starts with: its title, its number and the button to apply. */
const HEAD = /<table class=["']title["'][\s\S]*?<\/table>/;
const TITLE = /<td id=["']wrapword["'][^>]*>([\s\S]*?)<\/td>/;
/** Where what a job says ends, and the ways to share it start. */
const SHARED = /<div class=["']label["'] align=["']right["']/;
/** The button on a job that's on its own district's site as well, which it names. */
const ON_ANOTHER = /\bapplyForOutsideDistrict\(["']([\w-]+)["']/;

/** Each thing a job says under a name: "Date Posted:", "Location:", "District:". */
const LABELLED = /<li><span class=["']label["'][^>]*>([^<]*):\s*<\/span>([\s\S]*?)<\/li>/g;
const labelled = (job: string): ReadonlyMap<string, string> =>
  new Map(
    [...job.matchAll(LABELLED)].map(([, label = '', said = '']) => [
      label.trim(),
      plainWords(said),
    ]),
  );
/** A district's name, whole: "Kelpwick - Pellworth School District" is one. */
const called = (said = ''): string | undefined => plainWords(said) || undefined;

/** What shows a job's description, and its start, which is hidden until that's pressed. */
const TOGGLE =
  /<span class=["']label["'][^>]*>[^<]*<\/span><span[^>]*><a href=["']javascript:[\s\S]*?<\/a>/g;
const HIDDEN = /<span id=["']DescriptionText[^>]*>/g;

const DAY = 24 * 60 * 60 * 1000;
/** The start of a day as it's written there: "12/31/2026". Nothing for "Until filled". */
function dayOf(said = ''): number | undefined {
  const [, month = '', day = '', year = ''] = /^(\d\d?)\/(\d\d?)\/(\d{4})$/.exec(said) ?? [];
  return momentOf(`${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`);
}

/** The jobs on a page, each as it's written there up to the ways to share it. */
const jobsOn = (page: string): string[] =>
  page
    // A space as it's mostly written there. Only a browser reads it so.
    .replace(/&nbsp(?!;)/g, '&nbsp;')
    .split(EACH)
    .slice(1)
    .map((job) => job.split(SHARED, 1)[0] ?? '');

const CLIENT_NAME = /\bid="LbLHeaderClientName"[^>]*>([^<]*)</;
const CLIENT_PAGE = /<a href="([^"]*)" id="HrefClientHomePage"/;
/** The last line of the address, after the street's, which leads to a map. */
const TOWN = /\bid="contactInfo"[\s\S]*?<li>([^<]*?), *([A-Z]{2})\b[^<]*<\/li>/;
/** What's all there is where a district has left. Its list stays as it was. */
const HAS_LEFT = /\bis no longer active\b/;

/** A town as it's written, or as others are where that's all in capitals: "O'Kelp", "St. Mary's". */
const inLetters = (town: string) =>
  town === town.toUpperCase()
    ? town.toLowerCase().replace(/(?<!\p{L})\p{L}(?=[\p{L}'’.])/gu, (first) => first.toUpperCase())
    : town;

/** Where a district is, and the state, which is all that's known of others on its site. */
function placed(page: string): Pick<About, 'at' | 'around'> {
  const [, town = '', code = ''] = TOWN.exec(page) ?? [];
  // The first is the US's or Canada's, where the districts are, for a code that's Australia's too.
  const [state] = statesNamed(code);
  if (state === undefined) return {};
  const countries = [state.country];
  return {
    at: { place: `${inLetters(plainWords(town))}, ${code}`, countries },
    around: { place: stateName(state), countries },
  };
}

export const applitrack: ListingEach = {
  domain: HOST,
  isOneHost: true,
  nameIn: (path) => NAME.exec(path)?.[1]?.toLowerCase(),
  // Without `embed` it's a script that writes the page.
  listAt: (site) =>
    `https://${HOST}/${nameOf(site)}/onlineapp/jobpostings/Output.asp?all=1&embed=1`,
  listIs: 'page',
  names: {
    sitesIn: (page) =>
      jobsOn(String(page)).flatMap((job) => {
        const [, name] = ON_ANOTHER.exec(job) ?? [];
        return name === undefined ? [] : [`${HOST}/${name.toLowerCase()}`];
      }),
  },
  readList(data, site = '', now = Date.now()) {
    const page = String(data);
    if (!LIST.test(page)) return undefined;
    return jobsOn(page).flatMap((job): InList[] => {
      const [, number] = NUMBER.exec(job) ?? [];
      if (number === undefined || ON_ANOTHER.test(job)) return [];
      const says = labelled(job);
      // A day there ends half a day after it does in UTC, at the latest.
      const closes = dayOf(says.get('Closing Date'));
      if (closes !== undefined && closes + 1.5 * DAY < now) return [];
      return [
        {
          page: `${nameOf(site)}/onlineapp/default.aspx?AppliTrackJobId=${number}`,
          said: createHash('sha256').update(job).digest('base64url'),
          posting: job,
          company: called(says.get('District')),
        },
      ];
    });
  },
  readPosting(data) {
    const job = String(data);
    const title = plainWords(TITLE.exec(job)?.[1] ?? '');
    if (title === '') return undefined;
    // The kind of work it's filed under isn't what it asks for: "Administration/Principal".
    const markup = job
      .replace(HEAD, '')
      .replace(LABELLED, '')
      .replace(TOGGLE, '')
      .replace(HIDDEN, '<span>');
    return {
      listed: {
        title,
        place: '',
        ...factsOf({ postedAt: dayOf(labelled(job).get('Date Posted')) }),
        ...postingOf([{ markup }]),
      },
    };
  },
  leftFor: 20 * 60 * 60 * 1000,
  aboutAt: (site) => `https://${HOST}/${nameOf(site)}/onlineapp/default.aspx`,
  aboutIs: 'page',
  needsAbout: true,
  readAbout(data) {
    const page = String(data);
    if (HAS_LEFT.test(page)) return 'gone';
    const company = called(CLIENT_NAME.exec(page)?.[1]);
    if (company === undefined) return undefined;
    // Some are written "http://https://…".
    const website = webAddress(CLIENT_PAGE.exec(page)?.[1]?.replace(/^http:\/\/(?=https?:)/, ''));
    return {
      company,
      ...(website !== undefined && { website }),
      ...placed(page),
    };
  },
};
