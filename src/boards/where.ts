import { z } from 'zod';
import { countriesIn } from '../bank/standing';
import { namesState } from '../bank/states';
import { ask } from './lookup';
import type { Posting } from './posting';
import { offerAt, recruiteeCountries } from './recruitee';
import { personioPlaces, positionsAt } from './personio';
import { jobsAt, teamtailorCountries } from './teamtailor';

/*
 * Where a job is posted, as its employer's board says, in countries and regions: for a question
 * about the right to work that names no country ("in the location where this job is posted"),
 * which is answered for every one of them (src/engine/work-rights.ts). Each board's shape was
 * measured on its public API.
 */

const Address = z.object({
  postalAddress: z.object({ addressCountry: z.string().nullish() }).nullish(),
});
const Place = z.object({ location: z.string().nullish(), address: Address.nullish() });
const AshbyBoard = z.object({
  jobs: z.array(Place.extend({ id: z.string(), secondaryLocations: z.array(Place).nullish() })),
});
const GreenhouseJob = z.object({ location: z.object({ name: z.string().nullish() }).nullish() });
const LeverPosting = z.object({
  categories: z
    .object({ location: z.string().nullish(), allLocations: z.array(z.string()).nullish() })
    .nullish(),
});

/**
 * An Ashby place in words: its address's country where it has one, as the board fills it in for
 * each place, else the words it shows. Ashby's own words can be a town alone ("Bergen"), which no
 * country can be told from.
 */
const ashbyPlace = ({ location, address }: z.infer<typeof Place>) => {
  const country = address?.postalAddress?.addressCountry?.trim() ?? '';
  return country === '' ? (location ?? '') : country;
};

/**
 * Every place a board says the job is posted, each in its own words, or nothing where the board
 * doesn't answer or doesn't have the job. Greenhouse writes several in one line, ";" between.
 * Lever's own `country` isn't taken: it was "US" for a job it placed in "North America".
 */
async function placesOf(posting: Posting, send: typeof fetch): Promise<string[] | undefined> {
  const { board, job } = posting;
  if (posting.company === undefined || job === undefined) return undefined;
  const company = encodeURIComponent(posting.company);
  const id = encodeURIComponent(job);
  switch (board) {
    case 'ashby': {
      const answer = AshbyBoard.safeParse(
        await ask(`https://api.ashbyhq.com/posting-api/job-board/${company}`, send),
      ).data;
      const found = answer?.jobs.find((each) => each.id === job);
      return found === undefined
        ? undefined
        : [found, ...(found.secondaryLocations ?? [])].map(ashbyPlace);
    }
    case 'greenhouse': {
      const answer = GreenhouseJob.safeParse(
        await ask(`https://boards-api.greenhouse.io/v1/boards/${company}/jobs/${id}`, send),
      ).data;
      return answer?.location?.name?.split(';');
    }
    case 'lever': {
      const host = posting.eu === true ? 'api.eu.lever.co' : 'api.lever.co';
      const answer = LeverPosting.safeParse(
        await ask(`https://${host}/v0/postings/${company}/${id}`, send),
      ).data?.categories;
      return answer?.allLocations ?? (answer?.location == null ? undefined : [answer.location]);
    }
    case 'personio':
      return personioPlaces(await ask(positionsAt(company), send), job);
    // The first two give the countries themselves (`countriesAt`), and the others aren't measured.
    case 'recruitee':
    case 'teamtailor':
    case 'workable':
    case 'workday':
      return undefined;
  }
}

/** The countries a job is in, by code, on the boards that give each place's apart. */
async function countriesAt(
  { board, company: name, job }: Posting,
  send: typeof fetch,
): Promise<string[] | undefined> {
  if (name === undefined || job === undefined) return undefined;
  const company = encodeURIComponent(name);
  return board === 'recruitee'
    ? recruiteeCountries(await ask(offerAt(company, encodeURIComponent(job)), send))
    : teamtailorCountries(await ask(jobsAt(company), send), job);
}

/**
 * The words of a place where its country can be: after the last part that names a state,
 * province or territory, by its name or its code, where it has one, else all of them. A state's
 * name isn't its country ("Atlanta, Georgia"), and nor is a town's before it ("Panama City,
 * Florida", "Lebanon, PA"); "Atlanta, Georgia, United States" still says the US.
 * A code that's a country's too ("Berlin, DE") leaves the place unknown.
 */
function afterState(place: string): string {
  const parts = place.split(',');
  let last = -1;
  parts.forEach((part, index) => {
    if (namesState(part)) last = index;
  });
  return parts.slice(last + 1).join(',');
}

/**
 * The countries and regions a job is posted in, as codes ("NO", "EU"), from its employer's
 * board. Nothing unless every place the board gives names one: a place in words no country can
 * be told from ("Remote", "Bergen", "North America") leaves the job's places unknown, and its
 * questions the person's, rather than answered for some of them.
 */
export async function whereIsJob(
  posting: Posting,
  send: typeof fetch = fetch,
): Promise<string[] | undefined> {
  const { board } = posting;
  if (board === 'recruitee' || board === 'teamtailor') return countriesAt(posting, send);
  const places = (await placesOf(posting, send))?.filter((place) => place.trim() !== '');
  if (places === undefined || places.length === 0) return undefined;
  const found = places.map((place) => countriesIn(afterState(place)));
  if (found.some((codes) => codes.length === 0)) return undefined;
  return [...new Set(found.flat())];
}
