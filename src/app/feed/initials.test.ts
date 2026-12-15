import { describe, expect, it } from 'vitest';
import { initialsOf } from './initials';

describe('a company’s initials, for its tile in the feed', () => {
  it('takes the first letter of each of its first two words', () => {
    expect(initialsOf('Harbour Ferries')).toBe('HF');
    expect(initialsOf('Brightwater Ports and Docks')).toBe('BP');
    expect(initialsOf('Harbourline')).toBe('H');
    expect(initialsOf('island lines')).toBe('IL');
    expect(initialsOf('  Northwind   Freight ')).toBe('NF');
  });

  it('passes over a word with no letter, and marks before a letter', () => {
    expect(initialsOf('Coastal & Crossings')).toBe('CC');
    expect(initialsOf('(The) Ferry Company')).toBe('TF');
    expect(initialsOf('1st Mate Crewing')).toBe('1M');
  });

  it('keeps a letter with its accent, and any script', () => {
    expect(initialsOf('ørsted marine')).toBe('ØM');
    // "I" and a combining circumflex: one letter as it's seen.
    expect(initialsOf('I\u0302le Lines')).toBe('I\u0302L');
    expect(initialsOf('Ελληνικές Γραμμές')).toBe('ΕΓ');
  });

  it('is empty where the name has no letter', () => {
    expect(initialsOf('')).toBe('');
    expect(initialsOf(' & - ')).toBe('');
  });
});
