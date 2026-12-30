import { plainWords } from '../../src/feed/plain-words';
import { readable } from './site-pages';

/*
 * Where a job is, by its page's address on one of SAP's careers sites. They write each the same way,
 * its town, title, state and postcode: "/job/Reno-Night-Pilot-NV-89501/104233/". Where an employer
 * lays its pages out in its own way, that's often the only place that says so.
 */

/** The part of an address that says it, before the job's number and maybe its language. */
const SAID = /\/job\/([^/]+)\/\d+(?:-[a-z]{2}_[A-Z]{2})?\/?$/;
/** A state or province at its end, with a postcode as the US or Canada writes one. */
const STATE = /-([A-Z]{2})-(?:(\d{5}(?:-\d{4})?)|[A-Z]\d[A-Z]-?\d[A-Z]\d)$/;
/** A postcode as only the UK writes one. */
const BRITISH = /-[A-Z]{1,2}\d[A-Z\d]?-\d[A-Z]{2}$/;
/** The states whose postcodes start with each digit, from 0. "VA" is Varese too, and "MI" Milan. */
const STATES = [
  'CT MA ME NH NJ RI VT',
  'DE NY PA',
  'DC MD NC SC VA WV',
  'AL FL GA MS TN',
  'IN KY MI OH',
  'IA MN MT ND SD WI',
  'IL KS MO NE',
  'AR LA OK TX',
  'AZ CO ID NM NV UT WY',
  'AK CA HI OR WA',
].map((states) => states.split(' '));

/** How much of a title has to be there, as a long one is cut short. */
const ENOUGH = 8;
/** Only a text's letters and numbers, as an address leaves out most of the rest: "(m/w/d)", "mwd". */
const bare = (text: string): string => text.normalize('NFKD').replace(/[^\p{L}\p{N}]/gu, '');

/** How many letters two texts have the same from their start. */
function sameIn(one: string, other: string): number {
  let at = 0;
  while (at < one.length && one[at] === other[at]) at += 1;
  return at;
}

export interface Address {
  addressLocality: string;
  addressRegion?: string;
  addressCountry?: string;
}

/**
 * The town before a job's title in its page's address, with its state and country where the postcode
 * at the end is one of the US, Canada or the UK.
 */
export function placeInAddress(address: string, title: string): Address | undefined {
  const said = plainWords(readable(SAID.exec(address)?.[1] ?? ''));
  const wanted = bare(title);
  // Each part of it can be where the title starts. A town can be in the title too: the most counts.
  const starts = [...said.matchAll(/^|-/g)].map(({ index, 0: dash }) => {
    const start = index + dash.length;
    return { start, same: sameIn(wanted, bare(said.slice(start))) };
  });
  const same = Math.max(...starts.map((one) => one.same));
  const start = starts.find((one) => one.same === same)?.start ?? 0;
  if (same < Math.min(wanted.length, ENOUGH)) return undefined;
  // What stands in for a dot is an underscore, and some write the state after the town too.
  const [town = ''] = said.slice(0, start).replaceAll('_', '.').split(',');
  const addressLocality = town.replaceAll('-', ' ').trim();
  if (addressLocality === '') return undefined;
  if (BRITISH.test(said)) return { addressLocality, addressCountry: 'GB' };
  const [end, addressRegion = '', zip] = STATE.exec(said) ?? [];
  if (end === undefined) return { addressLocality };
  if (zip === undefined) return { addressLocality, addressRegion, addressCountry: 'CA' };
  const isThere = STATES[Number(zip[0])]?.includes(addressRegion) === true;
  return { addressLocality, ...(isThere && { addressRegion, addressCountry: 'US' }) };
}
