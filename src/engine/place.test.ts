import { describe, expect, it } from 'vitest';
import { placeAmong, type Place } from './place';

/* Which of the places a site offers is the person's, by its town, its region and its country. */

const at = (city: string, region = '', country = ''): Place => ({ city, region, country });
const picked = (place: Place, options: readonly string[]) => {
  const index = placeAmong(place, options);
  return index === undefined ? undefined : options[index];
};

const PORTLANDS = ['Portland, OR, USA', 'Portland, ME, USA', 'Portland, VIC, AUS'];
const LISBONS = ['Lisbon, PRT', 'Lisbon, Lisboa, PRT', 'Lisbon, WI, USA', 'Lisbon, CT, USA'];

describe('the person’s place among a site’s', () => {
  it('is the one whose region is theirs, whatever country the site adds', () => {
    expect(picked(at('Portland', 'OR'), PORTLANDS)).toBe('Portland, OR, USA');
    expect(picked(at('Portland', 'Maine', 'United States'), PORTLANDS)).toBe('Portland, ME, USA');
    expect(picked(at('portland', 'vic', 'Australia'), PORTLANDS)).toBe('Portland, VIC, AUS');
  });

  it('knows a country by its name or its letters, and takes the plainest place in it', () => {
    expect(picked(at('Lisbon', '', 'Portugal'), LISBONS)).toBe('Lisbon, PRT');
    expect(picked(at('Lisbon', 'Lisboa', 'PT'), LISBONS)).toBe('Lisbon, Lisboa, PRT');
    expect(picked(at('Lisbon', 'Wisconsin', 'USA'), LISBONS)).toBe('Lisbon, WI, USA');
    expect(picked(at('London', '', 'UK'), ['London, ON, CAN', 'London, GBR'])).toBe('London, GBR');
    expect(picked(at('London', '', 'United Kingdom'), ['London, ON, CA', 'London, UK'])).toBe(
      'London, UK',
    );
  });

  it('takes the place that says more of theirs', () => {
    const ystads = ['Ystad, SWE', 'Ystad, Skåne, SWE'];
    expect(picked(at('Ystad', 'Skane', 'Sweden'), ystads)).toBe('Ystad, Skåne, SWE');
    expect(picked(at('Ystad', '', 'Sweden'), ystads)).toBe('Ystad, SWE');
  });

  it('reads a site that writes countries in full, or in two letters after a region', () => {
    const written = ['Portland, Oregon, United States', 'Portland, Maine, United States'];
    expect(picked(at('Portland', 'OR'), written)).toBe('Portland, Oregon, United States');
    expect(picked(at('Malmö', '', 'Sweden'), ['Malmo, SE', 'Malmo, Skåne, SE'])).toBe('Malmo, SE');
    expect(picked(at('Paris', '', 'France'), ['Paris, TX, US', 'Paris, Île-de-France, FR'])).toBe(
      'Paris, Île-de-France, FR',
    );
  });

  it('picks none when theirs could be several, or says too little to tell', () => {
    // Two regions in their country, and no region of theirs to tell them apart.
    expect(picked(at('Lisbon', '', 'United States'), LISBONS)).toBeUndefined();
    // A town alone: every Portland is a guess, and so is the only one a site offers.
    expect(picked(at('Portland'), PORTLANDS)).toBeUndefined();
    expect(picked(at('Portland'), ['Portland, OR, USA'])).toBeUndefined();
    // Nothing of theirs at all.
    expect(picked(at(''), PORTLANDS)).toBeUndefined();
  });

  it('picks none that says another region or another country than theirs', () => {
    expect(picked(at('Portland', 'WA', 'United States'), PORTLANDS)).toBeUndefined();
    expect(picked(at('Portland', 'OR', 'Canada'), PORTLANDS)).toBeUndefined();
    expect(picked(at('Lisbon', '', 'Spain'), LISBONS)).toBeUndefined();
    // Another town that starts the same isn't theirs.
    expect(picked(at('Port', 'OR'), PORTLANDS)).toBeUndefined();
  });

  it('knows a town by either spelling of a letter a site can’t write', () => {
    expect(picked(at('Tromsø', '', 'Norway'), ['Tromso, NOR', 'Tromsdalen, NOR'])).toBe(
      'Tromso, NOR',
    );
    expect(picked(at('Lodz', '', 'Poland'), ['Łódź, POL'])).toBe('Łódź, POL');
  });

  it('takes a town a site lists alone, when it is the only one', () => {
    expect(picked(at('Ystad', 'Skåne', 'Sweden'), ['Ystad', 'Ystadsund'])).toBe('Ystad');
  });
});
