import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { writeWhole } from './kept-files';

/*
 * Where an employer's logo is, or its website, which has one, by what's read for its jobs: the feeds
 * that list many employers say it of each, and so do an employer's own postings (`site-said.ts`).
 */

export interface Lead {
  /** The address of its logo. */
  logo?: string;
  /** The address of its website. */
  site?: string;
}

const at = (folder: string) => join(folder, 'leads.json');

/** What a folder has been told, by each employer's board and name there: "workable:northwind". */
export const readLeads = (folder: string): Map<string, Lead> =>
  new Map(
    existsSync(at(folder))
      ? Object.entries(JSON.parse(readFileSync(at(folder), 'utf8')) as Record<string, Lead>)
      : [],
  );

/**
 * Keeps what a feed has said now over what was said before. Nothing's awaited between the two, so
 * feeds read at once don't lose each other's.
 */
export function addLeads(folder: string, said: ReadonlyMap<string, Lead>): void {
  if (said.size === 0) return;
  writeWhole(at(folder), Object.fromEntries([...readLeads(folder), ...said]));
}

/** An address as a feed gives it, where it's a web page's: "northwind.example" is one too. */
export function webAddress(said: unknown): string | undefined {
  if (typeof said !== 'string' || said.trim() === '') return undefined;
  const whole = /^[a-z][a-z\d+.-]*:/i.test(said.trim()) ? said.trim() : `https://${said.trim()}`;
  const { protocol, username, hostname = '', href } = URL.canParse(whole) ? new URL(whole) : {};
  const isOnTheWeb = protocol === 'https:' || protocol === 'http:';
  // An email address, "N.A." and "1.5" can each be read as one, and none of them is.
  const isSites = username === '' && /\.[a-z][a-z\d-]+$/.test(hostname);
  return isOnTheWeb && isSites ? href : undefined;
}
