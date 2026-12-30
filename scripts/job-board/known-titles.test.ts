import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EmployerJobs } from '../../src/job-board/job';
import { isLikeTitle, readTitles, titlesOf, writeTitles, type Titles } from './known-titles';

/** An employer with these jobs. */
const hiring = (company: string, ...titles: string[]): EmployerJobs => ({
  employer: { board: 'greenhouse', name: company.toLowerCase(), company },
  jobs: titles.map((title, at) => ({
    job: String(at),
    title,
    places: [],
    countries: [],
    regions: [],
    remote: false,
  })),
});

const SHIPS = ['Harbour', 'River', 'Coastal', 'Night', 'Deep Sea', 'Relief', 'Island', 'Canal'];
const MORE = ['Ferry', 'Tug', 'Lake'];
/** Two employers with a job for each kind of ship that ends or starts with some words. */
const both = (title: (ship: string) => string, ships: readonly string[]): EmployerJobs[] =>
  ['Northwind', 'Tidewater'].map((company) => hiring(company, ...ships.map(title)));

const like = (titles: Titles, ...all: string[]) =>
  all.filter((words) => isLikeTitle(titles, words));

describe('what a job’s title is like', () => {
  it('is one that two employers have, by what it says before a place, a level or a team', () => {
    const titles = titlesOf([
      hiring('Northwind', 'Night Pilot (Ystad)', 'Fleet Planner', 'Our Harbour'),
      hiring('Tidewater', 'Night pilot, Relief', 'Fleet Planner – Charts'),
      // One employer under two names it writes alike.
      hiring('Kelpline', 'Lamp Trimmer'),
      hiring('kelpline', 'Lamp Trimmer'),
    ]);
    expect([...titles.titles].sort()).toEqual(['fleet planner', 'night pilot']);
    expect(
      like(
        titles,
        'NIGHT PILOT',
        'Night Pilot | Nordholm',
        'Fleet Planner: Charts',
        'Our Harbour',
        'Lamp Trimmer',
        'Pilot',
        '(Night Pilot)',
        '',
      ),
    ).toEqual(['NIGHT PILOT', 'Night Pilot | Nordholm', 'Fleet Planner: Charts']);
  });

  it('is one of a single word only where many employers have it', () => {
    const of = (count: number) =>
      titlesOf(Array.from({ length: count }, (_, at) => hiring(`Harbour ${String(at)}`, 'Purser')));
    expect(like(of(9), 'Purser')).toEqual([]);
    expect(like(of(10), 'Purser')).toEqual(['Purser']);
  });

  it('isn’t what a page about jobs is headed with, though some jobs are called that', () => {
    const none = ['Apply now', 'Join our team!', 'Wir suchen', 'Job 2', 'Now hiring: Purser'];
    // Words of those are in titles too.
    const some = ['Team Lead', 'Hiring Manager', 'Contact Center Agent', 'Job Coach 2'];
    const all = [...none, ...some];
    const titles = titlesOf([hiring('Northwind', ...all), hiring('Tidewater', ...all)]);
    expect(like(titles, ...all)).toEqual(some);
  });

  it('isn’t nothing, whatever says nothing before a bracket', () => {
    const told = titlesOf(
      Array.from({ length: 10 }, (_, at) => hiring(`Quay ${String(at)}`, '(Night) Pilot')),
    );
    expect(told.titles.size).toBe(0);
    expect(like(told, '', '(Day) Pilot')).toEqual([]);
  });

  it('is one with a word that many titles end with, wherever it has that', () => {
    const pilots = (ships: readonly string[]) => titlesOf(both((ship) => `${ship} Pilot`, ships));
    expect(like(pilots([...SHIPS, 'Ferry']), 'Pilot of the Föhr boats')).toEqual([]);
    const titles = pilots([...SHIPS, 'Ferry', 'Tug']);
    expect([...titles.roles]).toEqual(['pilot']);
    expect(like(titles, 'Pilot of the Föhr boats', 'Harbour life', 'Pilots we know')).toEqual([
      'Pilot of the Föhr boats',
    ]);
  });

  it('isn’t one for a word that as many titles have elsewhere', () => {
    const ends = both((ship) => `${ship} Charts`, [...SHIPS, ...MORE]);
    const elsewhere = (ships: readonly string[]) => both((ship) => `Charts ${ship} Clerk`, ships);
    expect(titlesOf([...ends, ...elsewhere(MORE)]).roles).toContain('charts');
    expect(titlesOf([...ends, ...elsewhere(SHIPS)]).roles).not.toContain('charts');
  });

  it('is one with a word that many start with, where that’s a title by itself', () => {
    const start = both((ship) => `Matros ${ship}`, [...SHIPS, ...MORE]);
    expect(titlesOf(start).roles.size).toBe(0);
    const alone = Array.from({ length: 10 }, (_, at) => hiring(`Quay ${String(at)}`, 'Matros'));
    expect([...titlesOf([...start, ...alone]).roles]).toEqual(['matros']);
  });

  it('isn’t one for a word that says only that there’s a job, or that isn’t one', () => {
    for (const word of ['Job', 'Opportunity', 'II', '24']) {
      expect(titlesOf(both((ship) => `${ship} ${word}`, [...SHIPS, ...MORE])).roles.size).toBe(0);
    }
  });

  it('is one that says it’s for anyone, known or not', () => {
    const none = titlesOf([]);
    const marked = [
      'Ahoi (m/w/d)',
      'Ahoi (d/f/m/x)',
      'Ahoi (W | M | D), 80%',
      'Ahoy H/F',
      'Ahoy (F/H)',
      'Ahoj [k/m/n]',
      'Ahoy*M/V',
      'Ahoi D/F (m/w/d)',
    ];
    expect(like(none, ...marked)).toEqual(marked);
    const others = ['24/7 (d/w)', 'Quay w/ men', 'Room h/f2', 'a/m/w/d', 'Team m/w/d/s', 'H & F'];
    expect(
      like(none, ...others, 'Shifts (d/k)', 'Storm/w', 'Berth 4/m/w', 'Room 4m/w', 'H/D', 'F/D'),
    ).toEqual([]);
  });
});

describe('what a collection’s titles are kept as', () => {
  let folder: string;
  beforeEach(() => {
    folder = mkdtempSync(join(tmpdir(), 'titles-'));
  });
  afterEach(() => {
    rmSync(folder, { recursive: true });
  });

  it('is read as it was written, and nothing where it hasn’t been', () => {
    expect(readTitles(folder)).toBeUndefined();
    const titles = titlesOf(both((ship) => `${ship} Pilot`, [...SHIPS, ...MORE]));
    writeTitles(folder, titles);
    expect(readTitles(folder)).toEqual(titles);
    expect(titles.titles.size).toBe(11);
  });
});
