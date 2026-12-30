import { inCharacters, plainWords } from '../../src/feed/plain-words';

/*
 * What a page's own markup says of the things on it: HTML's microdata, the other way to tell search
 * engines what `ld+json` scripts do. `itemscope` starts a thing, `itemtype` is what it is, and
 * `itemprop` is what a tag says of the thing it's in.
 */

/** A thing in the shape `ld+json` gives it in: its type, and what's said of it, by name. */
export type Thing = Record<string, unknown>;

const held = new WeakMap<Thing, string>();
/** All that's in the tag that starts a thing, as the page has it. */
export const heldBy = (thing: Thing): string => held.get(thing) ?? '';

/**
 * A comment, a script or a style, whose words aren't the page's, or else a tag: whether it closes,
 * its name and its attributes. A value in quotes can hold markup of its own, and a tag with a quote
 * anywhere else goes to its first ">". Each way on is told by the next character, so a page takes no
 * longer for being broken.
 */
const TAG =
  /<!--[\s\S]*?(?:-->|$)|<(script|style)\b[^<>]*>[\s\S]*?(?:<\/\1\b|$)|<(\/?)([a-z][a-z\d-]*)([^<>"'=]*(?:=(?:\s*(?:"[^"]*"|'[^']*')|(?!\s*["']))[^<>"'=]*)*|[^<>]*)>/gi;
/** An attribute, and what it says where it says anything. */
const ATTRIBUTE = /([^\s"'=/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"']+)))?/g;
/** The tags that hold nothing, so that nothing closes them. */
const ALONE = /^(?:area|base|br|col|embed|hr|img|input|link|meta|source|track|wbr)$/;

/** What a tag's attributes say, as they read, by their names: the first of each, as in a browser. */
function attributesIn(text: string): Map<string, string> {
  const said = new Map<string, string>();
  for (const [, given = '', double, single, bare] of text.matchAll(ATTRIBUTE)) {
    const name = given.toLowerCase();
    if (!said.has(name)) said.set(name, inCharacters(double ?? single ?? bare ?? ''));
  }
  return said;
}

/** The most of what's in a tag that's read for a name: past it, a page didn't close the tag. */
const LONGEST_NAME = 2000;
/** How many things can be in one another: past it, a page didn't close them. */
const DEEPEST = 20;

/**
 * Adds what's said of a thing to it. The first word on something stands, but for the description: of
 * those, the longest, as some pages have one for the job and one for whoever's hiring. Of things
 * there can be several, as a job can be in several places.
 */
function say(of: Thing, name: string, value: string | Thing): void {
  const had = of[name];
  if (Array.isArray(had)) {
    if (typeof value !== 'string') had.push(value);
  } else if (had === undefined || (typeof had === 'string' && had.trim() === '')) of[name] = value;
  else if (typeof value !== 'string') of[name] = typeof had === 'string' ? value : [had, value];
  else if (name === 'description' && typeof had === 'string' && value.length > had.length) {
    of[name] = value;
  }
}

/** A tag that's open, and starts a thing or says something of one. */
interface Marked {
  /** The one it starts. */
  thing: Thing | undefined;
  /** The thing that what's in it is said of: the one it starts, or else the one it's in. */
  within: Thing | undefined;
  /** How many things in one another that one is the last of. */
  depth: number;
  /** What its words say of the thing it's in, where it's for them to say. */
  says: string[];
  /** Where on the page its words start. */
  from: number;
  isOpen: boolean;
}

/** The things a page's markup names, but for those it only says of another. */
export function thingsOn(page: string): Thing[] {
  const things: Thing[] = [];
  const marked: Marked[] = [];
  /** Those of them by their tags' names, each with the plain tags of its name that opened since. */
  const open = new Map<string, (Marked | undefined)[]>();
  const closeLast = (at: number) => {
    const last = marked.pop();
    if (last === undefined) return;
    last.isOpen = false;
    if (last.thing) held.set(last.thing, page.slice(last.from, at));
    if (last.within === undefined) return;
    for (const name of last.says) {
      const words = page.slice(last.from, at);
      const isName = name !== 'description';
      say(last.within, name, isName ? plainWords(words.slice(0, LONGEST_NAME)) : words);
    }
  };

  for (const tag of page.matchAll(TAG)) {
    const [whole, , closes, given = '', attributes = ''] = tag;
    const name = given.toLowerCase();
    const alike = open.get(name) ?? [];
    if (closes === '/') {
      const one = alike.pop();
      // Those in it that nothing closed end with it.
      while (one?.isOpen === true) closeLast(tag.index);
      continue;
    }
    const says = /item(?:scope|prop)/i.test(attributes) ? attributesIn(attributes) : undefined;
    const names = (says?.get('itemprop') ?? '').split(/\s+/).filter(Boolean);
    const isThing = says?.has('itemscope') === true;
    if (!isThing && names.length === 0) {
      if (alike.length > 0) alike.push(undefined);
      continue;
    }

    const { within: of, depth = 0 } = marked.at(-1) ?? {};
    const said = says?.get('content') ?? says?.get('datetime');
    const thing = isThing ? { '@type': (says.get('itemtype') ?? '').split(/\s+/) } : undefined;
    const isItsOwn = thing !== undefined && (!of || names.length === 0);
    if (isItsOwn) things.push(thing);
    const value = thing ?? said;
    if (of && value !== undefined && depth < DEEPEST) for (const one of names) say(of, one, value);
    if (ALONE.test(name)) continue;
    const one: Marked = {
      thing,
      within: thing ?? of,
      depth: isItsOwn ? 1 : depth + Number(isThing),
      says: value === undefined ? names : [],
      from: tag.index + whole.length,
      isOpen: true,
    };
    marked.push(one);
    alike.push(one);
    open.set(name, alike);
  }
  while (marked.length > 0) closeLast(page.length);
  return things;
}
