import { describe, expect, it } from 'vitest';
import { placeInAddress } from './place-in-address';

const HOST = 'https://jobs.kelpline.example';
const at = (said: string, title = 'Night Pilot (m/f)') =>
  placeInAddress(`${HOST}/job/${said}/104233/`, title);

describe('the place in the address of a job on one of SAP’s careers sites', () => {
  it.each([
    ['Reno-Night-Pilot-(mf)-NV-89501', 'Reno', 'NV', 'US'],
    ['Ogden-Night-Pilot-(mf)-UT-84401-1234', 'Ogden', 'UT', 'US'],
    // The first and the last of a state's.
    ['Kelpton-Night-Pilot-(mf)-GA-30002', 'Kelpton', 'GA', 'US'],
    ['Kelpton-Night-Pilot-(mf)-GA-39901', 'Kelpton', 'GA', 'US'],
    // Either side of Trento's own.
    ['Kelpton-Night-Pilot-(mf)-TN-38120', 'Kelpton', 'TN', 'US'],
    ['Kelpton-Night-Pilot-(mf)-TN-38124', 'Kelpton', 'TN', 'US'],
    ['Kelpton-Night-Pilot-(mf)-TN-37921', 'Kelpton', 'TN', 'US'],
    ['Calder-Quay-Night-Pilot-(mf)-ON-K1A-0B1', 'Calder Quay', 'ON', 'CA'],
    ['Port-Inkwell-Night-Pilot-(mf)-BC-V6B1A1', 'Port Inkwell', 'BC', 'CA'],
  ])('has its state: %s', (said, addressLocality, addressRegion, addressCountry) => {
    expect(at(said)).toStrictEqual({ addressLocality, addressRegion, addressCountry });
  });

  it('is in the UK by its postcode', () => {
    const uk = { addressLocality: 'Saltmarsh', addressCountry: 'GB' };
    expect(at('Saltmarsh-Night-Pilot-(mf)-CV7-9JU')).toStrictEqual(uk);
    expect(at('Saltmarsh-Night-Pilot-(mf)-Kent-M1-1AE')).toStrictEqual(uk);
    expect(at('Saltmarsh-Night-Pilot-(mf)-SW1A-1AA')).toStrictEqual(uk);
  });

  it.each([
    // Alone, with a region's code, or with a postcode that many countries write that way.
    ['Haarlem-Night-Pilot-(mf)', 'Haarlem'],
    ['K%C3%B6ln-Night-Pilot-(mf)-NW-51063', 'Köln'],
    ['Pune-Night-Pilot-(mf)-MH-411001', 'Pune'],
    ['Nordholm-Night-Pilot-(mf)-WA-6058', 'Nordholm'],
    // The state of no such postcode, which another country can have for its own: Milan's.
    ['Kelpton-Night-Pilot-(mf)-MI-20121', 'Kelpton'],
    // Nor of one that's near: Varese's, Viterbo's, Catalonia's, Madrid's and Galicia's.
    ['Kelpton-Night-Pilot-(mf)-VA-21013', 'Kelpton'],
    ['Kelpton-Night-Pilot-(mf)-VT-01100', 'Kelpton'],
    ['Kelpton-Night-Pilot-(mf)-CT-08001', 'Kelpton'],
    ['Kelpton-Night-Pilot-(mf)-MD-28001', 'Kelpton'],
    ['Kelpton-Night-Pilot-(mf)-GA-36201', 'Kelpton'],
    // Nor of one that both have: Trento's province and its city.
    ['Kelpton-Night-Pilot-(mf)-TN-38068', 'Kelpton'],
    ['Kelpton-Night-Pilot-(mf)-TN-38100', 'Kelpton'],
    ['Kelpton-Night-Pilot-(mf)-TN-38121', 'Kelpton'],
    ['Kelpton-Night-Pilot-(mf)-TN-38123', 'Kelpton'],
    // The Channel Islands and the Isle of Man have postcodes like the UK's.
    ['Kelpton-Night-Pilot-(mf)-JE4-8PN', 'Kelpton'],
    ['Kelpton-Night-Pilot-(mf)-GY1-1AR', 'Kelpton'],
    ['Kelpton-Night-Pilot-(mf)-IM1-1AG', 'Kelpton'],
    ['Kelpton-Night-Pilot-(mf)-CA', 'Kelpton'],
    // As it's written there, or in more than one way.
    ['St_-Pellworth-Night-Pilot-(mf)', 'St. Pellworth'],
    ['Reno,-NV-Night-Pilot-(mf)', 'Reno'],
    ['Quay-&amp;-Kelpwick-Night-Pilot-(mf)', 'Quay & Kelpwick'],
  ])('is only a town where nothing says more for sure: %s', (said, addressLocality) => {
    expect(at(said)).toStrictEqual({ addressLocality });
  });

  it('is what’s before the title, however that’s written', () => {
    const title = 'Köchin / Night-Cook:in - Reno, NV, from 02/1998';
    const said = 'Reno-K%C3%B6chin-NightCookin-Reno,-NV,-from-021998-NV-89501';
    expect(at(said, title)).toMatchObject({ addressLocality: 'Reno', addressRegion: 'NV' });
    expect(at('Reno-Ko%CC%88chin', 'Köchin')).toStrictEqual({ addressLocality: 'Reno' });
    // One that starts with the town, and one that's cut short.
    expect(at('Reno-Reno-Night-Pilot', 'Reno Night Pilot')).toStrictEqual({
      addressLocality: 'Reno',
    });
    const long = 'Night Pilot for the Northern Harbours and Islands';
    expect(at('Reno-Night-Pilot-for-the-Nor-NV-89501', long)).toMatchObject({
      addressRegion: 'NV',
    });
    expect(at('Reno-Cook', 'Cook')).toStrictEqual({ addressLocality: 'Reno' });
  });

  it('is none where nothing is before the title, or it isn’t there', () => {
    expect(at('Night-Pilot-(mf)-NV-89501')).toBeUndefined();
    expect(at('Reno-Night-Cook-NV-89501')).toBeUndefined();
    expect(at('Reno-Coo', 'Cook')).toBeUndefined();
    expect(at('Reno-Night-Pilot', '.')).toBeUndefined();
  });

  it('is only in an address written as those are', () => {
    const placed = (path: string) => placeInAddress(`${HOST}/${path}`, 'Night Pilot');
    const reno = { addressLocality: 'Reno' };
    expect(placed('ferries/job/Reno-Night-Pilot/104233')).toStrictEqual(reno);
    expect(placed('job/Reno-Night-Pilot/104233-en_US/')).toStrictEqual(reno);
    expect(placed('job/Reno-Night-Pilot')).toBeUndefined();
    expect(placed('jobs/Reno-Night-Pilot/104233/')).toBeUndefined();
    expect(placeInAddress('', 'Night Pilot')).toBeUndefined();
  });
});
