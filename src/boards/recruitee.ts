import { z } from 'zod';
import { namesState } from '../bank/states';
import { factsOf, momentOf, payOf, type Workplace } from '../jobs/facts';
import type { Markup } from './description';
import { line, MarkupPart, PayParts, placesOf, postingOf, type Listed } from './listed';

/*
 * An employer's jobs on Recruitee, as its public API gives them: a list of them all, each with its
 * posting, or one alone. Any page may read either, so it needs no site of its own in SPEC 2.7.
 */

const Place = z.object({
  city: z.string().nullish(),
  state: z.string().nullish(),
  /** In the employer's language: "Nederland". */
  country: z.string().nullish(),
  country_code: z.string().nullish(),
});
type Place = z.infer<typeof Place>;
const Offer = z.object({
  /** Its name in its page's address, and the one it's asked for by. */
  slug: z.string(),
  title: z.string(),
  locations: z.array(Place).nullish().catch(undefined),
  description: MarkupPart,
  requirements: MarkupPart,
  published_at: z.unknown().optional(),
  remote: z.unknown().optional(),
  hybrid: z.unknown().optional(),
  on_site: z.unknown().optional(),
  salary: PayParts({
    currency: z.unknown().optional(),
    period: z.unknown().optional(),
    min: z.unknown().optional(),
    max: z.unknown().optional(),
  }),
});
type Offer = z.infer<typeof Offer>;
const Offers = z.object({ offers: z.array(Offer) });
const OneOffer = z.object({ offer: Offer });

/** Where an employer's list is, and one job of it: both by names already encoded. */
export const offersAt = (company: string) => `https://${company}.recruitee.com/api/offers/`;
export const offerAt = (company: string, job: string) => `${offersAt(company)}${job}`;

const NAMES = new Intl.DisplayNames('en', { type: 'region' });
/** The code of the country a place is in, where it has one. */
const codeOf = ({ country_code: code }: Place) =>
  typeof code === 'string' && /^[A-Z]{2}$/.test(code) ? code : undefined;
/** The country a place is in, in English where its code says which. */
const countryOf = (place: Place): string => {
  const code = codeOf(place);
  return line(code === undefined ? place.country : NAMES.of(code));
};

/**
 * A place by its town and country. Its state is said only where a town is told from others by it,
 * as in the US, or where there's no town: not "Haarlem, Noord-Holland".
 */
function wordsOf(place: Place): string {
  const [city, state] = [line(place.city).trim(), line(place.state).trim()];
  return line(city, city === '' || namesState(state) ? state : '', countryOf(place));
}

/** Where a job is, with its countries where each of its places has one. */
function whereOf(places: readonly Place[]) {
  const words = places.map(wordsOf);
  const codes = places.flatMap((place) => codeOf(place) ?? []);
  const place = words[0] ?? '';
  return {
    place,
    ...placesOf(place, words),
    ...(places.length > 0 && codes.length === places.length && { countries: [...new Set(codes)] }),
  };
}

/** How it's worked: one can be all three, for whoever takes it to choose, and so from home. */
const workplaceOf = ({ remote, hybrid, on_site }: Offer): Workplace | undefined => {
  if (remote === true) return 'remote';
  if (hybrid === true) return 'hybrid';
  return on_site === true ? 'onsite' : undefined;
};

/** A moment as it's written there, "2027-03-01 09:00:00 UTC", in the form every browser reads. */
const written = (said: unknown) =>
  momentOf(typeof said === 'string' ? said.replace(/^(\S+) (\S+) UTC$/, '$1T$2Z') : undefined);
/** Pay's amounts are words there: "4200". */
const amount = (said: unknown) => (typeof said === 'string' ? Number(said) : undefined);

/** A posting's markup. What the job asks for is apart there, and its page gives it a title. */
const piecesOf = ({ description, requirements }: Offer): Markup[] => [
  { markup: description ?? '' },
  { markup: requirements ?? '', under: ['Requirements'] },
];

/** The jobs in an employer's list, or nothing where it's in a shape that isn't known. */
export const recruiteeList = (answer: unknown): Listed[] | undefined =>
  Offers.safeParse(answer).data?.offers.map((offer) => ({
    job: offer.slug,
    title: offer.title,
    ...whereOf(offer.locations ?? []),
    ...factsOf({
      postedAt: written(offer.published_at),
      workplace: workplaceOf(offer),
      pay: payOf({
        currency: offer.salary?.currency,
        min: amount(offer.salary?.min),
        max: amount(offer.salary?.max),
        per: offer.salary?.period,
      }),
    }),
    ...postingOf(piecesOf(offer)),
  }));

/** The posting of a job asked for alone. */
export const recruiteePosting = (answer: unknown): Markup[] | undefined => {
  const offer = OneOffer.safeParse(answer).data?.offer;
  return offer && piecesOf(offer);
};

/** The countries of a job asked for alone, in words, or nothing where a place of its has none. */
export const recruiteeCountries = (answer: unknown): string[] | undefined => {
  const countries = OneOffer.safeParse(answer).data?.offer.locations?.map(countryOf);
  return countries?.includes('') === true ? undefined : countries;
};
