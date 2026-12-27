import { isSoftware } from '../../src/job-board/software';

/*
 * Which of the pages a site lists for search engines are likely its software jobs', by nothing but
 * their addresses. A site can list a hundred thousand, and only those are worth asking for.
 */

/** A folder at the start of a path that's a language's or a region's: "/us/en/job/1", "/de/1". */
const VERSION = /^(?:[a-z]{2}(?:[-_][a-z]{2})?|global|intl)$/i;

/** A page's folders, those that say which version of it it is apart from the rest. */
function foldersOf(address: string): { version: string[]; rest: string[] } {
  const folders = new URL(address).pathname.split('/').filter((folder) => folder !== '');
  const from = folders.findIndex((folder) => !VERSION.test(folder));
  return from === -1
    ? { version: [], rest: folders }
    : { version: folders.slice(0, from), rest: folders.slice(from) };
}

/** What a page's versions share. */
const versionless = (address: string) =>
  `${foldersOf(address).rest.join('/')}${new URL(address).search}`;
const isInEnglish = (address: string) => /\/(?:en|[a-z]{2}[-_]en|en[-_][a-z]{2})\//i.test(address);
/** Whether a page is a version in another language, by its address. */
const isInAnother = (address: string) =>
  foldersOf(address).version.length > 0 && !isInEnglish(address);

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

/** The parts of an address that have the most words: a job's title is one, where any is. */
function longestIn(address: string): string[] {
  const said = foldersOf(address).rest.map(wordsOf);
  const count = (words: string) => words.split(' ').length;
  const most = Math.max(...said.map(count));
  return said.filter((words) => count(words) === most);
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
 * by its name on the site, else the English one, else the first. A page in another language with
 * the title of an English one is taken for the same job, as some sites number each language apart.
 */
export function softwareAmong(
  pages: readonly string[],
  isKnown: (name: string) => boolean,
): string[] {
  const versions = Map.groupBy(
    pages.filter((address) => longestIn(address).some(isSoftware)),
    versionless,
  );
  const each = [...versions.values()].flatMap(
    (all) =>
      all.find((address) => isKnown(nameIn(address))) ?? all.find(isInEnglish) ?? all.slice(0, 1),
  );
  const titleOf = (address: string) => longestIn(address).join(' ').toLowerCase();
  const inEnglish = new Set(each.filter(isInEnglish).map(titleOf));
  return each.filter((address) => !isInAnother(address) || !inEnglish.has(titleOf(address)));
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
