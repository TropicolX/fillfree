import { describe, expect, it } from 'vitest';
import { jobsIn } from './made-up';
import { townsAmong } from './towns';

/* A town told from a word of a title, by the listed jobs' places and titles. */

describe('the towns the listed jobs are in', () => {
  it('has each name a place is written with, but for its case and accents', () => {
    const { isTown } = townsAmong(
      jobsIn(
        ...['Malmö, Sweden; Föhr - North Frisia', 'Kiel or Ystad', 'St. Kelp (Pellworth)'],
        ...['Fjordvik/Kelpwick | Inkwell', 'Nordholm and Harbourside'],
      ),
    );
    const names = ['malmo', 'SWEDEN', 'Föhr', 'north frisia', 'Kiel', 'ystad', 'st kelp'];
    const others = ['Pellworth', 'Fjordvik', 'Kelpwick', 'Inkwell', 'Nordholm', 'Harbourside'];
    for (const name of [...names, ...others]) expect(isTown(name), name).toBe(true);
    for (const name of ['', 'Frisia', 'Mal', 'Kiel or Ystad', 'Bergen']) {
      expect(isTown(name), name).toBe(false);
    }
  });

  it('isn’t sure of a word that’s in more titles and companies than places', () => {
    const { isTown } = townsAmong([
      ...jobsIn('Harbour', 'Harbour, Norway', 'Bergen'),
      ...jobsIn('Kiel').map((job) => ({ ...job, title: 'Harbour Pilot' })),
      ...jobsIn('Kiel').map((job) => ({ ...job, company: 'Harbour Ferries', title: 'Harbour' })),
    ]);
    // Two of each, as a job with it in both counts once.
    expect(isTown('Harbour')).toBe(false);
    expect(isTown('Harbour', 1.5)).toBe(true);
    expect(isTown('Bergen')).toBe(true);
  });

  it('counts every job in a town, of those with one place and those with several', () => {
    const { isTown } = townsAmong([
      ...jobsIn('Harbour', 'Harbour', 'Harbour, Norway'),
      ...jobsIn('Kiel', 'Kiel').map((job) => ({ ...job, title: 'Harbour Pilot' })),
    ]);
    expect(isTown('Harbour')).toBe(true);
  });

  it('counts the titles with all of a longer name’s words', () => {
    const titled = (title: string) => jobsIn('Kiel').map((job) => ({ ...job, title }));
    const { isTown } = townsAmong([
      ...jobsIn('Saltmarsh Quay', 'Fjord View', 'Fjord View'),
      ...['Fjord Pilot', 'View Keeper', 'Pilot, Saltmarsh Quay'].flatMap(titled),
    ]);
    expect(isTown('Saltmarsh Quay')).toBe(false);
    expect(isTown('Fjord View')).toBe(true);
  });

  it('knows a name by its start, for one still being typed', () => {
    const { isTownBegun } = townsAmong(jobsIn('Västerås', 'Saltmarsh Quay'));
    for (const start of ['v', 'VASTER', 'saltmarsh q', 'Västerås']) {
      expect(isTownBegun(start), start).toBe(true);
    }
    expect(isTownBegun('Quay')).toBe(false);
  });

  it('counts the jobs in every town that starts so against the titles with the start', () => {
    const { isTownBegun } = townsAmong([
      ...jobsIn('Kelpwick', 'Kelpwick', 'Kelpline Bay'),
      ...jobsIn('Bergen', 'Bergen', 'Bergen').map((job) => ({ ...job, title: 'Kelp Farmer' })),
    ]);
    expect(isTownBegun('kelp')).toBe(false);
    expect(isTownBegun('kelp', 1.5)).toBe(true);
    // No title has this much of it.
    expect(isTownBegun('kelpw')).toBe(true);
  });
});
