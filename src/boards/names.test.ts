import { describe, expect, it } from 'vitest';
import { boardNamesFor, titlesAmong } from './names';

/* Made-up employers and jobs. */

describe('the names an employer’s board may have', () => {
  it('guesses from the company’s name: joined, hyphened, and its first word', () => {
    expect(boardNamesFor('Northwind Freight, Inc.')).toEqual([
      'northwindfreight',
      'northwind-freight',
      'northwind',
    ]);
    expect(boardNamesFor('The Brightwater Company')).toEqual(['brightwater']);
    expect(boardNamesFor('Kalmár Maritime GmbH')).toEqual([
      'kalmarmaritime',
      'kalmar-maritime',
      'kalmar',
    ]);
  });

  it('writes a name in the plain letters a board’s name is made of', () => {
    // Letters that are more than a letter and a mark: a board's name has none of them.
    expect(boardNamesFor('Øresund Shipping')).toEqual([
      'oresundshipping',
      'oresund-shipping',
      'oresund',
    ]);
    expect(boardNamesFor('Łódź Straße')).toEqual(['lodzstrasse', 'lodz-strasse', 'lodz']);
    expect(boardNamesFor('Æther & Œuvre')).toEqual(['aetheroeuvre', 'aether-oeuvre', 'aether']);
    // A name in another script has no plain letters to guess from, and costs no request.
    expect(boardNamesFor('Морской флот')).toEqual([]);
    expect(boardNamesFor('北風 Freight')).toEqual(['freight']);
  });

  it('guesses nothing from a name with no word of its own, and no single letter', () => {
    expect(boardNamesFor('The Company, Inc.')).toEqual([]);
    expect(boardNamesFor('')).toEqual([]);
    expect(boardNamesFor('X Haulage')).toEqual(['xhaulage', 'x-haulage']);
  });
});

describe('a listing’s title among a board’s', () => {
  it('is the board’s titles with the same words, whatever is in brackets or about being remote', () => {
    const titles = ['Senior Fleet Planner', 'Fleet Planner', 'Route Clerk', 'Planner, Fleet'];

    expect(titlesAmong('Fleet Planner (Remote)', titles)).toEqual([1, 3]);
    expect(titlesAmong('Remote Route Clerk', titles)).toEqual([2]);
    expect(titlesAmong('SENIOR FLEET PLANNER', titles)).toEqual([0]);
  });

  it('is none of them when the words differ: a senior job isn’t the job, nor is one with a word more', () => {
    expect(titlesAmong('Fleet Planner', ['Senior Fleet Planner', 'Route Clerk'])).toEqual([]);
    expect(titlesAmong('Senior Fleet Planner - EMEA', ['Senior Fleet Planner'])).toEqual([]);
    expect(titlesAmong('', ['Fleet Planner'])).toEqual([]);
    expect(titlesAmong('(Remote)', ['Remote'])).toEqual([]);
  });
});
