import { wordShares } from '../jobs/fit/shares';
import type { EmployerJobs } from './job';
import { TABLE } from './table';

/*
 * The job board's index of words (DESIGN 7, "Every job there is"): for each word postings ask for,
 * the jobs that ask for it, by their places in the table, and what it earns of each one's fit. It's
 * in packs, each word in the one its hash says, common or not, so a pack that's fetched never says
 * which word of someone's profile it's for.
 *
 * A pack is the table's layout number, how many words it has, and then those. A word is the length of its letters in
 * UTF-8, those, the length of its list, and that. As a word earns only a few different shares, its
 * list goes by them: a share, how many jobs it's earned in, and for each how far on it is from the
 * one before. Every number is seven bits a byte, the lowest first, with the top bit set where more
 * follow.
 */

/** Which of so many packs a word is in, by its FNV-1a hash. */
export function packOf(word: string, packs: number): number {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(word)) {
    hash = Math.imul(hash ^ byte, 0x01000193);
  }
  return (hash >>> 0) % packs;
}

/** Bytes written one after another, however many. */
function writer() {
  let bytes = new Uint8Array(16);
  let length = 0;
  const add = (byte: number) => {
    if (length === bytes.length) {
      const wider = new Uint8Array(length * 2);
      wider.set(bytes);
      bytes = wider;
    }
    bytes[length] = byte;
    length += 1;
  };
  const addNumber = (value: number) => {
    let left = value;
    for (; left > 127; left >>>= 7) add(left | 128);
    add(left);
  };
  return {
    addNumber,
    /** Adds some bytes after how many they are. */
    addSized: (some: Uint8Array) => {
      addNumber(some.length);
      for (const byte of some) add(byte);
    },
    written: () => bytes.slice(0, length),
  };
}

/** A word's list, from the jobs each of its shares is earned in. */
function listOf(shares: ReadonlyMap<number, readonly number[]>): Uint8Array {
  const list = writer();
  for (const [share, jobs] of [...shares].sort(([a], [b]) => a - b)) {
    list.addNumber(share);
    list.addNumber(jobs.length);
    let last = 0;
    for (const at of jobs) {
      list.addNumber(at - last);
      last = at;
    }
  }
  return list.written();
}

/** The packs of the words that jobs ask for, the jobs counted as `tableOf` counts them. */
export function wordPacksOf(held: Iterable<EmployerJobs>, packs: number): Uint8Array[] {
  const words = new Map<string, Map<number, number[]>>();
  let at = 0;
  for (const { jobs } of held) {
    for (const { asks } of jobs) {
      for (const [word, share] of asks === undefined ? [] : wordShares(asks)) {
        const shares = words.get(word) ?? new Map<number, number[]>();
        const its = shares.get(share) ?? [];
        its.push(at);
        words.set(word, shares.set(share, its));
      }
      at += 1;
    }
  }
  const inPacks = Array.from({ length: packs }, (): string[] => []);
  // In one order, so the same jobs make the same packs.
  for (const word of [...words.keys()].sort()) inPacks[packOf(word, packs)]?.push(word);
  const letters = new TextEncoder();
  return inPacks.map((its) => {
    const pack = writer();
    pack.addNumber(TABLE);
    pack.addNumber(its.length);
    for (const word of its) {
      pack.addSized(letters.encode(word));
      pack.addSized(listOf(words.get(word) ?? new Map()));
    }
    return pack.written();
  });
}

/** Reads a pack's or a list's numbers one after another. */
function reader(bytes: Uint8Array) {
  let at = 0;
  return {
    /** How many bytes are left: fewer than none where more were read than there are. */
    left: () => bytes.length - at,
    number: () => {
      let value = 0;
      for (let shift = 0; ; shift += 7) {
        const byte = bytes[at++] ?? 0;
        value |= (byte & 127) << shift;
        if (byte < 128) return value;
      }
    },
    /** So many bytes as they are. */
    bytes: (length: number) => bytes.subarray(at, (at += length)),
  };
}

/** The lists of some words that a pack has: none where it isn't whole or is of another layout. */
function listsIn(
  pack: Uint8Array,
  words: ReadonlySet<string>,
): { word: string; list: Uint8Array }[] | undefined {
  const read = reader(pack);
  if (read.number() !== TABLE) return undefined;
  const letters = new TextDecoder();
  const lists: { word: string; list: Uint8Array }[] = [];
  for (let left = read.number(); left > 0; left -= 1) {
    const word = letters.decode(read.bytes(read.number()));
    const list = read.bytes(read.number());
    if (read.left() < 0) return undefined;
    if (words.has(word)) lists.push({ word, list });
  }
  return read.left() === 0 ? lists : undefined;
}

/** Tells each job on a word's list, and what the word earns of it. */
function eachOn(list: Uint8Array, tell: (job: number, share: number) => void) {
  const read = reader(list);
  while (read.left() > 0) {
    const share = read.number();
    let job = 0;
    for (let left = read.number(); left > 0; left -= 1) {
      job += read.number();
      tell(job, share);
    }
  }
}

/**
 * Adds what some words earn to what each job has earned, by its place in the table. False, with
 * nothing added, where the pack isn't whole or is of another layout.
 */
export function addEarned(
  pack: Uint8Array,
  words: ReadonlySet<string>,
  earned: Uint32Array,
): boolean {
  const lists = listsIn(pack, words);
  for (const { list } of lists ?? []) {
    eachOn(list, (job, share) => {
      earned[job] = (earned[job] ?? 0) + share;
    });
  }
  return lists !== undefined;
}

/**
 * What each of some words earns of one job, by its place in the table: those it asks for alone.
 * Nothing where one of the packs can't be read, as for `addEarned`.
 */
export function sharesOfOne(
  packs: readonly Uint8Array[],
  words: ReadonlySet<string>,
  at: number,
): Map<string, number> | undefined {
  const shares = new Map<string, number>();
  for (const pack of packs) {
    const lists = listsIn(pack, words);
    if (lists === undefined) return undefined;
    for (const { word, list } of lists) {
      eachOn(list, (job, share) => {
        if (job === at) shares.set(word, share);
      });
    }
  }
  return shares;
}
