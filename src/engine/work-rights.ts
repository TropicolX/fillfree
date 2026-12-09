import { countriesIn, REGIONS, type Standing } from '../bank/standing';

/** What the person said about working in one place: they can, they will need sponsorship later,
 * or they would need sponsorship there. */
type Right = 'yes' | 'later' | 'sponsor';

/**
 * What the saved answers say about working in a country or region (SPEC 4.1, step 5): its own row
 * if they listed it, else a listed region's it's in, else the answer for everywhere else when that
 * is "I'd need sponsorship". Nothing when it's theirs to answer: "ask me each time", a row with no
 * answer saved, or nothing said.
 */
function rightIn(
  code: string,
  workIn: readonly string[],
  saved: readonly Standing[],
): Right | undefined {
  const rowFor = (listed: string) => {
    const answer = saved.find((each) => each.topic === 'work' && each.country === listed);
    return answer?.topic === 'work' ? answer.choice : undefined;
  };
  if (workIn.includes(code)) return rowFor(code);
  const region = workIn.find((listed) => REGIONS[listed]?.members.includes(code) === true);
  if (region !== undefined) return rowFor(region);
  const elsewhere = saved.find((each) => each.topic === 'elsewhere');
  return elsewhere?.topic === 'elsewhere' && elsewhere.choice === 'sponsor' ? 'sponsor' : undefined;
}

/** A question about citizenship, which no right-to-work answer says (SPEC 2.4). */
const ASKS_CITIZENSHIP = /\b(citizen(ship)?|nationality|national of)\b/i;

/**
 * A question about the person's own place, not the job's: "your current country of residence",
 * "your home country", "where you live". It names no country, and isn't about where the job is.
 */
const ASKS_OWN_PLACE =
  /\b(your|my)\s+(current\s+|own\s+)?(home\s+)?(country|location|place)\b|\bresiden(ce|t|cy)\b|\bhome country\b|\bwhere you (live|are based|reside)\b/i;

/**
 * A question whose yes says no sponsorship is needed: "authorized to work … without requiring
 * sponsorship". Someone who will need it later is a no there, unless it asks about now alone.
 */
const WITHOUT_SPONSORSHIP = /\bwithout\b[^?]*\bsponsor/i;
const ONLY_NOW = (asked: string) =>
  /\b(currently|at present|right now)\b/i.test(asked) && !/\b(future|later|ever)\b/i.test(asked);

/** The yes or no a saved answer for one place gives a question of a topic. */
function answerFor(topic: 'work-authorization' | 'visa-sponsorship', right: Right, asked: string) {
  if (topic === 'visa-sponsorship') return right !== 'yes';
  if (WITHOUT_SPONSORSHIP.test(asked))
    return right === 'yes' || (right === 'later' && ONLY_NOW(asked));
  return right !== 'sponsor';
}

/** A place as the countries it holds: a region's members, or the country itself. */
const countriesOf = (code: string): readonly string[] => REGIONS[code]?.members ?? [code];

/**
 * The answer the person's saved answers give to a form's question about the right to work in a
 * country, as yes or no, with no model (SPEC 2.3, 2.4): are they authorized to work there, or will
 * they need sponsorship there, now or later.
 *
 * The countries are the ones the question names. A question that names none ("in the location
 * where this job is posted", "in this country") asks about where the job is: `jobIn`, every
 * country or region the job is posted in, where fillfree could tell them all. It's answered only
 * where every one of them, a region's members each, gets the same answer: a job in Oslo is
 * "everywhere else" for someone who listed only Kenya, and one in Nairobi and Oslo is theirs to
 * answer. So is a question that names several ("in Norway or Sweden"), whether it means either or
 * both.
 *
 * Nothing, so the person is asked, when the answer isn't theirs already: where they can work
 * hasn't been said; the places asked about don't all get the same answer, or the question names
 * none and the job's are unknown; it asks about citizenship; or what they said for a place is to
 * ask each time.
 */
export function workRightsAnswer(
  topic: 'work-authorization' | 'visa-sponsorship',
  asked: string,
  workIn: readonly string[] | null,
  saved: readonly Standing[],
  jobIn: readonly string[] = [],
): boolean | undefined {
  if (workIn === null || ASKS_CITIZENSHIP.test(asked)) return undefined;
  const named = countriesIn(asked);
  if (named.length === 0 && ASKS_OWN_PLACE.test(asked)) return undefined;
  const places = named.length > 0 ? named : jobIn;
  const answers = new Set<boolean | undefined>(
    places.flatMap(countriesOf).map((code) => {
      const right = rightIn(code, workIn, saved);
      return right === undefined ? undefined : answerFor(topic, right, asked);
    }),
  );
  const [answer, ...others] = answers;
  return others.length > 0 ? undefined : answer;
}
