import { followUps, type Piece } from '../../questions/gaps';
import { stepCount, stepsFor, unitOf, type StoryDraft, type StoryStep } from './story';

/**
 * Everything the story card can ask, one question a place, in the order it asks them (SPEC 4.14;
 * DESIGN 6): where they told it, who each person in it is, each gap in it, a figure's amount
 * after its unit, and the check of what was heard. "Next" goes to the place after, of those this
 * story is asked at, and "Back" to the one before.
 */
export const PLACES = [
  'spark',
  'where',
  'tell',
  'who-1',
  'who-2',
  'part',
  'ending',
  'number',
  'amount',
  'check',
] as const;
export type Place = (typeof PLACES)[number];

/** The places that ask for a piece the story's missing, and the piece each asks for. */
const GAPS = { part: 'part', ending: 'ending', number: 'number', amount: 'number' } as const;
export type GapPlace = keyof typeof GAPS;
export const isGap = (place: Place): place is GapPlace => place in GAPS;

/** The step a place is on, as the card counts them: who's who is part of telling it. */
const stepOf = (place: Place): StoryStep => {
  if (isGap(place)) return 'gaps';
  return place === 'who-1' || place === 'who-2' ? 'tell' : place;
};

/** The places a story as it now is gets asked at, in order. */
export function placesFor({
  story,
  people,
  unit,
  checks,
}: {
  story: StoryDraft;
  /** How many people in it are asked about. */
  people: number;
  /** The pill picked for its rough figure, where one is: a unit has an amount to ask for. */
  unit: string | undefined;
  /** Whether what's heard in it is to be checked. */
  checks: boolean;
}): readonly Place[] {
  const gaps: readonly Piece[] = followUps(story.words ?? '');
  const asked: Readonly<Record<Place, boolean>> = {
    spark: true,
    where: true,
    tell: true,
    'who-1': people > 0,
    'who-2': people > 1,
    part: gaps.includes('part'),
    ending: gaps.includes('ending'),
    number: gaps.includes('number'),
    amount: gaps.includes('number') && unitOf(unit) !== undefined,
    check: checks,
  };
  return PLACES.filter((place) => asked[place]);
}

/** Whether one place comes before another. */
export const isBefore = (one: Place, other: Place): boolean =>
  PLACES.indexOf(one) < PLACES.indexOf(other);

/** The place after this one, of those asked: none after the last. */
export const placeAfter = (place: Place, asked: readonly Place[]): Place | undefined =>
  asked.find((each) => isBefore(place, each));

/** The place before this one, of those asked: none before the first. */
export const placeBefore = (place: Place, asked: readonly Place[]): Place | undefined =>
  asked.findLast((each) => isBefore(each, place));

/** Where it is among what the card can ask, for its title line: "Step 2 of 5" (`stepCount`). */
export function countAt(place: Place, story: StoryDraft, canHear: boolean): string {
  const gaps = followUps(story.words ?? '');
  const left = isGap(place) ? gaps.length - gaps.indexOf(GAPS[place]) : 0;
  return stepCount(stepOf(place), stepsFor(canHear), left);
}
