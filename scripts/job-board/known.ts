import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { Employer } from '../../src/feed/employer-board';
import type { Ask } from './ask';
import { keyOf, type Collected, type Held } from './collect';
import { namedOnPage, pageNaming } from './company';
import { readEntries, writeEntries, writeWhole } from './kept-files';

/*
 * The employers the collector knows of, found in crawls of the web (`crawl.ts`): those with a board
 * in a folder's `employers.json`, taken out once their boards are gone, and the sites of those on a
 * job system in its `on-systems.json`.
 */

/** An employer the collector knows of. */
export const Known = Employer.extend({
  /** Its own name, where it's known: an address has only the board's name for it. */
  company: Employer.shape.company.optional(),
  /** When its board was found gone, where it had been there before. */
  goneSince: z.number().optional(),
});
export type Known = z.infer<typeof Known>;

/** How long an employer whose board is gone is still asked for, as one can come back. */
const GONE_FOR = 30 * 24 * 60 * 60 * 1000;

const at = (folder: string) => join(folder, 'employers.json');

/** A folder's employers, or nothing where it has no list yet. One it can't read is an error. */
export const readKnown = (folder: string): Known[] | undefined =>
  existsSync(at(folder))
    ? z.array(Known).parse(JSON.parse(readFileSync(at(folder), 'utf8')))
    : undefined;

export const writeKnown = (folder: string, known: readonly Known[]): void => {
  writeWhole(at(folder), known);
};

const onSystemsAt = (folder: string) => join(folder, 'on-systems.json');

/** The employers' sites on job systems (`systems.ts`) that a folder knows of. */
export const readOnSystems = (folder: string): string[] =>
  existsSync(onSystemsAt(folder))
    ? z.array(z.string()).parse(JSON.parse(readFileSync(onSystemsAt(folder), 'utf8')))
    : [];

export const writeOnSystems = (folder: string, sites: readonly string[]): void => {
  writeWhole(onSystemsAt(folder), sites);
};

/** When the boards were first read for every kind of job: before, only software ones were kept. */
const EVERY_KIND_FROM = Date.parse('2026-12-28T17:24:00Z');
/** Whether a board had nothing when it was last read, but may have had jobs that weren't kept. */
const mayHaveHad = ({ readAt, jobs }: Held) => jobs.length === 0 && readAt < EVERY_KIND_FROM;

/**
 * What a folder's last run held, by `keyOf`, or nothing where there hasn't been one, less the boards
 * to be read as if for the first time. Written by these scripts alone. One that can't be read is an
 * error: going on would lose it.
 */
export const readHeld = (folder: string): Map<string, Held> =>
  new Map([...readEntries<Held>(join(folder, 'held'))].filter(([, held]) => !mayHaveHad(held)));

export const writeHeld = (folder: string, held: ReadonlyMap<string, Held>): void => {
  writeEntries(join(folder, 'held'), held);
};

/**
 * The employers still worth asking for, after a run. One that's gone is out at once where its board
 * was never there, as many a crawl saw have long closed theirs, and after a month where it was.
 */
export function stillKnown(
  known: readonly Known[],
  { gone, failed }: Pick<Collected, 'gone' | 'failed'>,
  before: ReadonlyMap<string, Held>,
  now: number,
): Known[] {
  const isGone = new Set(gone);
  return known.flatMap(({ goneSince, ...employer }) => {
    const key = keyOf(employer);
    if (!isGone.has(key)) {
      // One that couldn't be asked now is as gone as it was.
      return [failed.has(key) && goneSince !== undefined ? { ...employer, goneSince } : employer];
    }
    const since = goneSince ?? (before.has(key) ? now : undefined);
    return since === undefined || now - since > GONE_FOR ? [] : [{ ...employer, goneSince: since }];
  });
}

/**
 * The employers with what each is called: as its list says now, or as it was known, or as its page
 * says. A page is asked for once, and only where there are jobs to show under the name.
 */
export const withNames = (
  known: readonly Known[],
  { held, companies }: Pick<Collected, 'held' | 'companies'>,
  ask: Ask,
): Promise<Known[]> =>
  Promise.all(
    known.map(async (employer) => {
      const key = keyOf(employer);
      const said = companies.get(key) ?? employer.company;
      if (said !== undefined) return { ...employer, company: said };
      const page = pageNaming(employer);
      if (page === undefined || (held.get(key)?.jobs ?? []).length === 0) return employer;
      const answer = await ask(page, 'page');
      if (answer.kind !== 'answered' || typeof answer.data !== 'string') return employer;
      const company = namedOnPage(employer.board, answer.data);
      return company === undefined ? employer : { ...employer, company };
    }),
  );
