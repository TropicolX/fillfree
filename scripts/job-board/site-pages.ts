import { isSoftware } from '../../src/job-board/software';

/*
 * Which of the pages a site lists for search engines are likely its software jobs', by nothing but
 * their addresses. A site can list a hundred thousand, and only those are worth asking for.
 */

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

/** A folder's words: "software-engineer_7" is "software engineer 7". */
const wordsOf = (folder: string): string => {
  let said = folder;
  try {
    said = decodeURIComponent(folder);
  } catch {
    // Written another way than addresses are: read as it is.
  }
  return said.replace(/[-_+.,\s]+/g, ' ').trim();
};

/** A folder's words without its numbers and codes: "senior engineer" of "senior engineer R2011". */
const plainWords = (words: string): string[] => words.split(' ').filter((word) => !/\d/.test(word));

/**
 * The software job's title an address has, in small letters. A title is the folder with the most
 * words, or as a place can be longer, the last with more than one ("/New-York-NY-USA/Web-Developer")
 * or with any ("/new-york/developer"). Where more than one of those is software, one is the job's
 * own and the others a folder of such jobs, in either order ("/software-engineering/data-engineer"),
 * so it's all of them.
 */
function titleIn(address: string): string | undefined {
  const said = foldersOf(address).rest.map(wordsOf);
  const counts = said.map((words) => plainWords(words).length);
  const most = Math.max(...counts);
  const last = [0, 1].map((few) => counts.findLastIndex((count) => count > few));
  const titles = said.filter(
    (words, index) => (counts[index] === most || last.includes(index)) && isSoftware(words),
  );
  if (titles.length === 0) return undefined;
  const plain = titles.map((words) => plainWords(words).join(' '));
  return plain.join('/').toLowerCase();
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

/**
 * The pages that look like software jobs', each in one of its languages: the one `isKnown` already
 * by its name on the site, else the English one, else one its address doesn't say is in another
 * language, else the first. One that `hasRefused` is only taken where they all have. A new page in
 * another language with the title of an English one is taken for the same job, as some sites number
 * each language apart.
 */
export function softwareAmong(
  pages: readonly string[],
  isKnown: (name: string) => boolean,
  hasRefused: (name: string) => boolean = () => false,
): string[] {
  const versions = Map.groupBy(
    pages.filter((address) => titleIn(address) !== undefined),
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
  const inEnglish = new Set(
    each
      .filter(isInEnglish)
      .filter((address) => isKnown(nameIn(address)) || hasnt(address))
      .map(titleIn),
  );
  return each.filter(
    (address) =>
      isKnown(nameIn(address)) || !isInAnother(address) || !inEnglish.has(titleIn(address)),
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
