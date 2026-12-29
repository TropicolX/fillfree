/*
 * Which of the pages a site lists for search engines are likely its jobs', by nothing but their
 * addresses. A site can list a hundred thousand, and only those are worth asking for.
 */

/** What an address has in it where it's of a job, in the languages sites were seen to say it in. */
const SAYS_JOB = new RegExp(
  [
    'job|career|vacan|position|opening|opportunit|employ|hiring|recruit|posting|requisition|listing',
    'work-?(?:with|for|at)-?us|join-?(?:us|our)|apply|application|internship|apprentice|\\broles?\\b',
    // German and Dutch, then the Nordic languages.
    'karriere|(?<!her|be)stelle|angebot|ausschreibung|ausbildung|bewerb|vacature|sollicit',
    'werken-?bij|karri[aä]r|\\bledig|stilling|rekrytering|ty[oö]paik',
    // French, Spanish, Portuguese and Italian.
    'carri[eè]re|emploi|offres?\\b|\\bpostes?\\b|recrut|empleo|trabajo|oferta|vacante|\\bvagas?\\b',
    'carreira|emprego|trabalh|oportunid|\\blavor|offert[ae]|posizion|candidat',
    // Polish, Czech, Slovak, Croatian, Hungarian and Romanian, then Turkish, Russian and others.
    'karier|\\bprac[aey]|pracovn|pozic|ofert[ay]|posao|zaposl|natje[cč]aj|munka|cariere',
    '(?<!\\p{L})[aá]ll[aá]s|locuri|kariyer|\\bilan|rabota|vakan|работ|ваканс',
    'viec-?lam|tuyen-?dung|lowongan|loker|saiyo|kyujin|bosh?yu|\\bentry\\b|採用|求人|募集|招聘',
  ].join('|'),
  'iu',
);

/** A folder that's a language's or a region's: "/us/en/job/1", "/careers/de/1". */
const VERSION = /^(?:[a-z]{2}(?:[-_][a-z]{2})?|global|intl)$/i;
/** One of those that says only where, in English as likely as not: "/us/job/1". */
const PLACE = /^(?:us|uk|gb|ca|au|nz|ie|global|intl)$/i;
/** The one folder those can come after. */
const SECTION = /^(?:careers?|jobs?|karriere|stellen|carrieres?|emplois?|vacatures|empleos?)$/i;

/** A page's folders, those that say which version of it it is apart from the rest. */
function foldersOf(address: string): { version: string[]; rest: string[] } {
  const folders = new URL(address).pathname.split('/').filter((folder) => folder !== '');
  const start = SECTION.test(folders[0] ?? '') ? 1 : 0;
  const end = folders.findIndex((folder, index) => index >= start && !VERSION.test(folder));
  return end === -1
    ? { version: [], rest: folders }
    : { version: folders.slice(start, end), rest: folders.toSpliced(start, end - start) };
}

/** What a page's versions share. */
const versionless = (address: string) =>
  `${foldersOf(address).rest.join('/')}${new URL(address).search}`;
const isInEnglish = (address: string) => /\/(?:en|[a-z]{2}[-_]en|en[-_][a-z]{2})\//i.test(address);
/** Whether a page is a version in another language, by its address. */
const isInAnother = (address: string) =>
  foldersOf(address).version.some((folder) => !PLACE.test(folder)) && !isInEnglish(address);

/** An address's text as it's read: "stellen/müller" of "stellen/m%C3%BCller". */
export const readable = (text: string): string => {
  try {
    return decodeURIComponent(text);
  } catch {
    // Written another way than addresses are: read as it is.
    return text;
  }
};

/** A folder's words without its numbers and codes: "night pilot" of "night-pilot_R2011". */
const wordsOf = (folder: string): string[] =>
  readable(folder)
    .split(/[-_+.,\s]+/)
    .filter((word) => word !== '' && !/\d/.test(word));

/**
 * What an address says of its job, in small letters: the words of all its folders, as any of them can
 * be the title, or a place or a section that many jobs are under. Nothing where each has one word at
 * most, as that can be what the site calls all of its jobs: "/jobs/12".
 */
function saidIn(address: string): string {
  const folders = foldersOf(address)
    .rest.map(wordsOf)
    .filter(({ length }) => length > 0);
  if (!folders.some(({ length }) => length > 1)) return '';
  return folders
    .map((words) => words.join(' '))
    .join('/')
    .toLowerCase();
}

/** A page's name on its site: its address without the site's own. */
export const nameIn = (address: string): string => {
  const { pathname, search } = new URL(address);
  return `${pathname}${search}`.slice(1);
};

/** How a site writes the addresses of one kind of page: "careers/job/*". */
export const shapeOf = (address: string): string =>
  foldersOf(address)
    .rest.map((folder, index, all) =>
      (index > 0 && index === all.length - 1) || /\d/.test(folder) || folder.split('-').length > 3
        ? '*'
        : folder.toLowerCase(),
    )
    .join('/');

/** What's known of a site's pages before they're read. */
export interface KnownPages {
  /** Whether a page is known already, by its name on the site. */
  isKnown?: (name: string) => boolean;
  /** Whether it refused the last time. */
  hasRefused?: (name: string) => boolean;
  /** How the addresses of its jobs' pages are written, as far as that's known (`shapeOf`). */
  shapes?: ReadonlySet<string>;
}

/**
 * How likely a page is a job's: most where jobs' pages there are written the same, then where a
 * folder it's in says so, then where only its own name does or its site's. Not at all where none do.
 */
function worthOf(address: string, shapes: ReadonlySet<string> | undefined): number {
  if (shapes?.has(shapeOf(address)) === true) return 3;
  const { hostname, pathname, search } = new URL(address);
  if (`${pathname}${search}` === '/') return 0;
  const [name = '', ...folders] = readable(`${pathname}${search}`).split('/').reverse();
  if (SAYS_JOB.test(folders.join('/'))) return 2;
  return Number(SAYS_JOB.test(name) || SAYS_JOB.test(hostname));
}

/** Whether a folder that a page is in says jobs, or the page's own name where it's told by a query. */
export function isInJobs(address: string): boolean {
  const { pathname, search } = new URL(address);
  const path = readable(pathname);
  return SAYS_JOB.test(search === '' ? path.replace(/[^/]*\/?$/, '') : path);
}

/** How many of some addresses there are, by what's said in them. */
const manyOf = (addresses: readonly string[], by: (address: string) => string) =>
  new Map([...Map.groupBy(addresses, by)].map(([said, { length }]) => [said, length]));

/**
 * The pages that look like jobs', the likeliest first, each in one of its languages: the one that's
 * known already, else the English one, else one its address doesn't say is in another language, else
 * the first. One that refused is only taken where they all have. As some sites number each language
 * apart, new pages in another language are taken for the English ones that say the same, where there
 * are as many of those.
 */
export function jobsAmong(
  pages: readonly string[],
  { isKnown = () => false, hasRefused = () => false, shapes }: KnownPages = {},
): string[] {
  const likely = Map.groupBy(pages, (address) => worthOf(address, shapes));
  const versions = Map.groupBy(
    [3, 2, 1].flatMap((worth) => likely.get(worth) ?? []),
    versionless,
  );
  const hasnt = (address: string) => !hasRefused(nameIn(address));
  const each = [...versions.values()].flatMap((all) => {
    const some = all.some(hasnt) ? all.filter(hasnt) : all;
    return (
      all.find((address) => isKnown(nameIn(address))) ??
      some.find(isInEnglish) ??
      some.find((address) => !isInAnother(address)) ??
      some.slice(0, 1)
    );
  });
  const inEnglish = manyOf(
    each
      .filter((address) => isInEnglish(address) && saidIn(address) !== '')
      .filter((address) => isKnown(nameIn(address)) || hasnt(address)),
    saidIn,
  );
  const saidThere = (address: string) =>
    `${foldersOf(address).version.join('/')} ${saidIn(address)}`;
  // Of all the pages, as those with an address in English too are no longer in `each`.
  const inOthers = manyOf([...versions.values()].flat().filter(isInAnother), saidThere);
  return each.filter(
    (address) =>
      isKnown(nameIn(address)) ||
      !isInAnother(address) ||
      (inOthers.get(saidThere(address)) ?? 0) > (inEnglish.get(saidIn(address)) ?? 0),
  );
}

/**
 * A site's sitemaps, the likeliest to have its jobs first: the site's own, then those that say jobs,
 * then those in English.
 */
export const likeliest = (files: readonly string[], site: string): string[] => {
  const worth = (file: string) => {
    const { origin, pathname } = new URL(file);
    return (
      Number(origin === site) * 4 +
      Number(/job|career|vacanc|position|stelle|karriere/i.test(pathname)) * 2 +
      Number(isInEnglish(file))
    );
  };
  return files.toSorted((a, b) => worth(b) - worth(a));
};
