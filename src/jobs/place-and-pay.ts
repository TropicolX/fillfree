import { z } from 'zod';
import { claims, compared, foundIn, within } from '../ai/backed';
import { buildMessages } from '../ai/prompt';
import type { Task } from '../ai/run-task';
import type { JobOnPage } from '../page/posting/job';
import { MOST_TEXT, postingText } from '../research/ai-hooks';
import { PER, Pay } from './facts';

/*
 * The place and pay of a job saved from its page, read by the person's AI where the page's own
 * data gave none (SPEC 4.11; DESIGN, "Saving the job on screen"). Their AI copies the passage
 * each is from; code keeps each only where that passage is in the posting and what's kept is in
 * the passage: the place's names, the pay's amounts and currency, and its span where the passage
 * names one. Anything else is left out, never the job.
 */

/** What the model read. Plain, as strict structured outputs want: code holds it to the posting. */
export const ModelPlaceAndPay = z.object({
  places: z.array(z.object({ place: z.string(), passage: z.string() })),
  pays: z.array(
    z.object({
      currency: z.string(),
      lowest: z.number(),
      highest: z.number(),
      per: z.enum(PER),
      passage: z.string(),
    }),
  ),
});
export type ModelPlaceAndPay = z.infer<typeof ModelPlaceAndPay>;

/** How long the request may take, as the person waits on "Saving…". */
export const PLACE_AND_PAY_TAKE_AT_MOST = 20_000;

const SYSTEM =
  'You read a job posting and find where the job is and what it pays, only as the posting says. ' +
  'The place is the city, region or country the job is in, in a few words as the posting names ' +
  'it, such as "Ystad, Sweden"; for a remote job, where it is remote from, such as ' +
  '"Remote, UK". The pay is the salary or rate for the job: its currency as an ISO 4217 code, ' +
  'such as "GBP", its lowest and highest amounts as plain numbers, the same for one amount and ' +
  '0 for an end the posting doesn’t give, and the span of time it is for. Copy the passage each ' +
  'is from exactly as written, a sentence or part of one, and never change it. Give at most one ' +
  'place and one pay, or none: never a place or pay the posting doesn’t say, a list of offices, ' +
  'a bonus, equity or benefits.';

/** The one request for a posting's place and pay, the posting as data in a marked block. */
export const placeAndPayTask = (text: string): Task<ModelPlaceAndPay> => ({
  name: 'read place and pay',
  // A light task: Chrome's built-in AI takes it where it's ready, to save free requests.
  needs: { structured: true, inputTokens: 300 + Math.ceil(text.length / 3) },
  async run(provider, signal) {
    const answer = await provider.structured({
      messages: buildMessages({
        system: SYSTEM,
        task: 'Find the place and the pay of the job in the posting above.',
        pages: [{ source: 'job posting', text }],
      }),
      name: 'place_and_pay',
      schema: ModelPlaceAndPay,
      ...(signal === undefined ? {} : { signal }),
    });
    return {
      value: answer.value,
      model: answer.model,
      ...(answer.usage ? { usage: answer.usage } : {}),
    };
  },
});

/** A place in more words than this is a sentence, not a place. */
const MOST_PLACE_WORDS = 8;

/**
 * The model's place, where its passage is in the posting: each of its parts between commas whose
 * every name is in the passage, so a country it added ("Leeds, UK" where the posting says only
 * Leeds) goes and the city stays; else none. A part with no name in it ("remote") says nowhere.
 */
export function checkedPlace(found: ModelPlaceAndPay['places'], text: string): string | undefined {
  for (const { place, passage } of found) {
    const said = place.replace(/\s+/g, ' ').trim();
    const theirs = foundIn(passage, text, { fewest: 1 });
    if (theirs === undefined || said.split(' ').length > MOST_PLACE_WORDS) continue;
    const backed = said.split(/\s*,\s*/).filter((part) => {
      const named = claims(part, { first: true });
      return named.length > 0 && named.every((claim) => within(compared(theirs), compared(claim)));
    });
    if (backed.length > 0) return backed.join(', ');
  }
  return undefined;
}

/** How a passage may write a currency, besides its code. */
const DOLLAR = /\$|dollar/i;
const WRITTEN: Readonly<Record<string, RegExp>> = {
  USD: DOLLAR,
  CAD: DOLLAR,
  AUD: DOLLAR,
  NZD: DOLLAR,
  SGD: DOLLAR,
  HKD: DOLLAR,
  GBP: /£|pound|sterling/i,
  EUR: /€|euro/i,
  INR: /₹|rupee/i,
  NGN: /₦|naira/i,
  JPY: /¥|yen/i,
  CHF: /franc/i,
  SEK: /\bkr\b|kronor|krona/i,
  NOK: /\bkr\b|kroner|krone/i,
  DKK: /\bkr\b|kroner|krone/i,
};

/** How a passage may name each span: in words, any case, or abbreviated, as written. */
const SPANS: Readonly<Record<Pay['per'], readonly RegExp[]>> = {
  year: [/year|annum|annual/i, /\byr\b|\bp\.?a\b/],
  month: [/month/i, /\bmo\b|\bpcm\b/],
  week: [/week/i, /\bwk\b|\bpw\b/],
  day: [/\bday|daily|diem/i],
  hour: [/hour/i, /\bhr\b|\bph\b/],
};

/**
 * The amounts in a passage, each as it may be read: "60,000" and "60.000" as sixty thousand,
 * "15.50" and "15,50" as fifteen and a half, "60k" as sixty thousand.
 */
function amountsIn(passage: string): number[] {
  return [...passage.matchAll(/(\d[\d.,]*)\s?([kK])?(?!\p{L})/gu)].flatMap(
    ([, written = '', thousands]) => {
      const digits = written.replace(/[.,]+$/, '');
      const times = thousands === undefined ? 1 : 1000;
      return [
        Number(digits.replaceAll(',', '')),
        Number(digits.replaceAll('.', '').replace(',', '.')),
      ].flatMap((amount) => (Number.isFinite(amount) ? [amount * times] : []));
    },
  );
}

/**
 * The model's pay, where its passage is in the posting, each amount given is one there, its
 * currency is written there, and the span it says is the one there where the passage names one;
 * else none.
 */
export function checkedPay(found: ModelPlaceAndPay['pays'], text: string): Pay | undefined {
  for (const { currency, lowest, highest, per, passage } of found) {
    const theirs = foundIn(passage, text, { fewest: 1 });
    if (theirs === undefined) continue;
    const code = currency.trim().toUpperCase();
    if (!within(theirs, code) && !(WRITTEN[code]?.test(theirs) ?? false)) continue;
    const amounts = amountsIn(theirs);
    const given = [lowest, highest].filter((amount) => amount > 0);
    if (!given.every((amount) => amounts.some((there) => Math.abs(there - amount) < 0.005))) {
      continue;
    }
    const named = PER.filter((span) => SPANS[span].some((words) => words.test(theirs)));
    if (named.length > 0 && !named.includes(per)) continue;
    const pay = Pay.safeParse({
      currency: code,
      ...(lowest > 0 ? { min: lowest } : {}),
      ...(highest > 0 ? { max: highest } : {}),
      per,
    });
    if (pay.success) return pay.data;
  }
  return undefined;
}

/**
 * A job read from its page, with the place or pay their AI read in its description where the
 * page gave none (`ask` runs the request), each kept as `checkedPlace` and `checkedPay` hold it to
 * the posting. With both given, or no description, nothing is asked.
 */
export async function withPlaceAndPay(
  job: JobOnPage,
  ask: (task: Task<ModelPlaceAndPay>) => Promise<ModelPlaceAndPay>,
): Promise<JobOnPage> {
  const placeless = job.place === '';
  const payless = job.facts.pay === undefined;
  const text = postingText(job.parts).slice(0, MOST_TEXT);
  if ((!placeless && !payless) || text.trim() === '') return job;
  const found = await ask(placeAndPayTask(text));
  const place = placeless ? checkedPlace(found.places, text) : undefined;
  const pay = payless ? checkedPay(found.pays, text) : undefined;
  return {
    ...job,
    ...(place === undefined ? {} : { place }),
    ...(pay === undefined ? {} : { facts: { ...job.facts, pay } }),
  };
}
