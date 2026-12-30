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
/** A postcode as only the UK writes one, and the islands beside it, which are no part of it. */
const BRITISH = /-(?!GY|IM|JE)[A-Z]{1,2}\d[A-Z\d]?-\d[A-Z]{2}$/;
/**
 * The first three digits that each state's postcodes have, from and to. Italy's provinces and Spain's
 * regions have codes like theirs, before postcodes that look the same: "VA" is Varese too, and "CT"
 * Catalonia. Trento's province shares "TN" and its 380 with Tennessee, which is left out here.
 */
const ZIPS = [
  'AK995-999 AL350-369 AR716-729 AZ850-865 CA900-961 CO800-816 CT060-069 DC200-205 DE197-199',
  'FL320-349 GA300-319 GA398-399 HI967-968 IA500-528 ID832-838 IL600-629 IN460-479 KS660-679',
  'KY400-427 LA700-714 MA010-027 MD206-219 ME039-049 MI480-499 MN550-567 MO630-658 MS386-397',
  'MT590-599 NC270-289 ND580-588 NE680-693 NH030-038 NJ070-089 NM870-884 NV889-898 NY100-149',
  'OH430-459 OK730-749 OR970-979 PA150-196 RI028-029 SC290-299 SD570-577 TN370-379 TN381-385',
  'TX750-799 UT840-847 VA201-201 VA220-246 VT050-059 WA980-994 WI530-549 WV247-268 WY820-831',
].flatMap((some) => some.split(' '));
/** Those of the city of Trento, among Memphis's. */
const TRENTO = /^38(?:100|12[1-3])/;
const isOf = (state: string, zip: string): boolean =>
  !TRENTO.test(zip) &&
  ZIPS.some((range) => {
    const first = zip.slice(0, 3);
    return range.startsWith(state) && range.slice(2, 5) <= first && first <= range.slice(6);
  });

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
  if (!isOf(addressRegion, zip)) return { addressLocality };
  return { addressLocality, addressRegion, addressCountry: 'US' };
}
