import { ASKED_BY } from './ask';

/*
 * What a site asks of the programs that read it, in its robots.txt (RFC 9309): which of its pages
 * they may ask for, how long to leave between two, and where it lists its pages for them.
 */

export interface Rules {
  /** Whether a page on the site may be asked for. */
  mayAsk: (address: string) => boolean;
  /** The files that list its pages, as whole addresses. */
  sitemaps: string[];
  /** How long it asks to be left between two requests, in milliseconds. */
  gap?: number;
}

/** What a group of rules says: the start of a path, or a pattern of one, that's allowed or not. */
interface Group {
  names: string[];
  rules: { allows: boolean; path: string }[];
  delay?: number;
}

/** The name the collector goes by, which a site can give rules of its own. */
const OURS = ASKED_BY.replace(/\/.*$/, '').toLowerCase();

/** Each line's name and what it's given, in order, without comments. */
const linesOf = (robots: string) =>
  robots.split(/\r\n?|\n/).flatMap((line) => {
    const [, name, value] = /^\s*([\w-]+)\s*:\s*([^#]*)/.exec(line) ?? [];
    return name === undefined ? [] : [{ name: name.toLowerCase(), value: (value ?? '').trim() }];
  });

/** The groups in a robots.txt. Several names in a row share the rules after them. */
function groupsIn(robots: string): Group[] {
  const groups: Group[] = [];
  let naming = false;
  for (const { name, value } of linesOf(robots)) {
    const last = groups.at(-1);
    if (name === 'user-agent') {
      const agent = value.replace(/\/.*$/, '').trim().toLowerCase();
      if (naming) last?.names.push(agent);
      else groups.push({ names: [agent], rules: [] });
      naming = true;
    } else if (name === 'crawl-delay') {
      naming = false;
      if (last !== undefined && Number(value) > 0) last.delay = Number(value) * 1000;
    } else if (name === 'allow' || name === 'disallow') {
      naming = false;
      // One that's empty rules nothing out.
      if (value !== '') last?.rules.push({ allows: name === 'allow', path: value });
    }
    // Any other line is no part of a group, wherever it is: a sitemap is the whole site's.
  }
  return groups;
}

/** The characters that mean the same with an escape and without. */
const PLAIN = /[\w.~!$'()-]/;
/**
 * A path in one way of writing it, whichever a site or a rule has: "/büro" as "/b%C3%BCro", and
 * "%7e" as "~". A star that's escaped stays so, as in a rule it's only a star.
 */
const written = (path: string) =>
  encodeURI(path.toWellFormed())
    .replace(/%25([\da-f]{2})/gi, '%$1')
    .replace(/%[\da-f]{2}/gi, (code) => {
      const letter = String.fromCharCode(Number.parseInt(code.slice(1), 16));
      return PLAIN.test(letter) ? letter : code.toUpperCase();
    });

/**
 * Whether a rule is about a path: it's how the path starts, "*" standing for anything in it, and "$"
 * for the path's end. Each piece is looked for once, so no rule can take long.
 */
function isAbout(rule: string, path: string): boolean {
  const ends = rule.endsWith('$');
  const [first = '', ...rest] = written(ends ? rule.slice(0, -1) : rule).split('*');
  if (!path.startsWith(first)) return false;
  const last = ends ? rest.pop() : undefined;
  let from = first.length;
  for (const piece of rest) {
    const found = path.indexOf(piece, from);
    if (found === -1) return false;
    from = found + piece.length;
  }
  if (!ends) return true;
  if (last === undefined) return from === path.length;
  return path.length - last.length >= from && path.endsWith(last);
}

/**
 * What a site's robots.txt says to the collector: by the groups that name it, or else by those for
 * any program. The longest rule about a page says, and one that allows it where two are as long.
 */
export function rulesIn(robots: string, site: string): Rules {
  const groups = groupsIn(robots);
  const named = groups.filter(({ names }) => names.includes(OURS));
  const ours = named.length > 0 ? named : groups.filter(({ names }) => names.includes('*'));
  const rules = ours
    .flatMap((group) => group.rules)
    .map((rule) => ({ ...rule, long: written(rule.path).length }))
    .toSorted((a, b) => b.long - a.long || Number(b.allows) - Number(a.allows));
  const gap = ours.map(({ delay }) => delay).find((delay) => delay !== undefined);
  return {
    mayAsk: (address) => {
      const { pathname, search } = new URL(address);
      const path = written(pathname + search).replaceAll('*', '%2A');
      return rules.find((rule) => isAbout(rule.path, path))?.allows ?? true;
    },
    sitemaps: linesOf(robots)
      .filter(({ name, value }) => name === 'sitemap' && value !== '' && URL.canParse(value, site))
      .map(({ value }) => new URL(value, site).href),
    ...(gap !== undefined && { gap }),
  };
}
