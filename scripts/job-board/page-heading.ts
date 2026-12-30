import { existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { plainWords as wordsOf } from '../../src/engine/fit';
import { plainWords } from '../../src/feed/plain-words';
import { saysNoJob } from './crawl-pages';
import { writeWhole } from './kept-files';
import { readable } from './site-pages';

/*
 * The heading of a page that says what its address says: "Night Pilot (m/f/d)" at "/jobs/night-pilot".
 * Many employers' own pages for their jobs have no data that says so, and that's how to tell one.
 */

/** What on a page nobody sees: what runs, waits or styles it, and notes to whoever wrote it. */
const UNSEEN = /<(script|style|noscript|template)\b[\s\S]*?(?:<\/\1\s*>|$)|<!--[\s\S]*?(?:-->|$)/gi;
/** A page's markup without that. */
export const seenOf = (page: string): string => page.replace(UNSEEN, ' ');
/** A page's largest headings, each up to its end or the next heading of any size. */
const HEADING = /<h[12]\b[^<>]*>([\s\S]*?)(?=<\/?h[1-6]\b|$)/gi;
/** How much of one is read, with its tags, and the longest its words can be: past that it's a text. */
const READ = 2000;
const LONGEST = 200;
/** How many of the address's words a heading has to have. */
const MOST = 0.6;

/**
 * The words an address ends in, without numbers and codes: "night pilot" of "/night-pilot_R2/12".
 * None where that's only the part of the site it's in: "/careers/12".
 */
export function saidIn(address: string): string[] {
  const parts = new URL(address).pathname.split('/').map((part) => {
    const name = readable(part).replace(/\.\w{2,5}$/, '');
    return { name, words: wordsOf(name).filter((word) => !/\d/.test(word)) };
  });
  const last = parts.findLast(({ words }) => words.length > 0);
  return last === undefined || saysNoJob(last.name) ? [] : last.words;
}

/** The letters an address has two for, where it doesn't leave their marks out. */
const AS_TWO: Readonly<Record<string, string>> = { ä: 'ae', ö: 'oe', ø: 'oe', ü: 'ue', å: 'aa' };
/** A heading's words, each also as an address may spell it: "kuechenhilfe" beside "kuchenhilfe". */
export function spelledIn(heading: string): Set<string> {
  const other = heading
    .normalize('NFC')
    .toLowerCase()
    .replace(/[äöøüå]/g, (letter) => AS_TWO[letter] ?? letter);
  return new Set([...wordsOf(heading), ...wordsOf(other)]);
}

/** A heading on a page: what it says, and where it starts and ends in the markup. */
export interface Heading {
  says: string;
  start: number;
  end: number;
}

/** The headings on a page, as it's seen (`seenOf`). */
export const headingsOn = (page: string): Heading[] =>
  [...page.matchAll(HEADING)]
    .map(({ 0: { length }, 1: held = '', index }) => ({
      says: plainWords(held.slice(0, READ)),
      start: index,
      end: index + length,
    }))
    .filter(({ says }) => says !== '' && says.length <= LONGEST);

/** Whether a heading has most of some words, where there are any. */
export function saysSo(heading: string, said: readonly string[]): boolean {
  const words = spelledIn(heading);
  return said.length > 0 && said.filter((word) => words.has(word)).length >= MOST * said.length;
}

/** The first heading of a page that says what its address says, where it has one. */
export function headingAt(address: string, page: string): string | undefined {
  const said = saidIn(address);
  return headingsOn(seenOf(page)).find(({ says }) => saysSo(says, said))?.says;
}

/** Such a page of each of some sites, by their hosts: its address, and its heading. */
export type Headings = Record<string, [address: string, heading: string]>;
const Headings = z.record(
  z.string(),
  z.tuple([z.string(), z.string()]),
) satisfies z.ZodType<Headings>;

const at = (folder: string, crawl: string) => join(folder, 'headings', `${crawl}.json`);

/** Those a folder has of a crawl's pages so far. */
export const readHeadings = (folder: string, crawl: string): Headings =>
  existsSync(at(folder, crawl))
    ? Headings.parse(JSON.parse(readFileSync(at(folder, crawl), 'utf8')))
    : {};

export function writeHeadings(folder: string, crawl: string, headings: Headings): void {
  mkdirSync(join(folder, 'headings'), { recursive: true });
  writeWhole(at(folder, crawl), headings);
}
