import type { AddButton } from '../page/fill/adds';
import type { FillResult } from '../page/fill/basics';
import type { PutAway } from '../page/fill/entries';
import { saidOf } from '../page/fill/tick';
import type { EntryLine } from '../page/sites/entries';
import type { Field } from '../page/snapshot/fields';
import type { Profile } from '../profiles/profile';
import { entriesOn, entriesToAdd, entryLine, numberedOf, sectionKind, type Entry } from './entries';
import { holdsValue } from './fit';
import type { Step } from './plan';
import type { CodeFill, CodeStep, RunResult, RunWay } from './run';

/*
 * A form that takes the person's jobs and schools one at a time (page/sites/entries.ts): each is
 * opened with the form's own "Add", filled, and put away with its own button, and only then can
 * the next be opened. The last on the profile goes in first, since such a form puts each new one
 * on top, so the newest ends there.
 */

/** A job or a school a run put into a form that takes them one at a time. */
export interface AddedEntry {
  kind: Entry['kind'];
  /** Its place in the profile, and what it's called: "Deckhand, Ystad Ferries". */
  index: number;
  words: string;
  /** Where it's in, and the line it's shown as there: how an undo finds it. */
  section: string;
  line: EntryLine;
  /**
   * The parts the person should look at, by the form's words: one bent to fit, one refused, one the
   * profile has that the field can't take, as a list without their degree, or one the profile has
   * nothing for that holds what the site read in the resume, of another job perhaps.
   */
  check: string[];
  /** What its fields held before the run came to it, by their IDs: it was open already. */
  held: (readonly [id: string, value: string])[];
  /** The fields it was filled through, by their IDs: gone from the form now that it's away. */
  fields: string[];
}

/** One put in, as what code fills is told. */
export const wholeFill = ({
  kind,
  words,
  check,
}: AddedEntry): Extract<CodeFill, { from: 'added' }> => ({
  topic: kind === 'job' ? 'work-history' : 'education-history',
  from: 'added',
  words,
  check,
});

/**
 * Those put in, with one more, for an undo to take out. It's there once, though it may go in again:
 * the person took it out on the page, and the next fill put it back. And one they had begun stays in
 * at an undo, as what it held is theirs, unless what was put in before, `put`, is all of that.
 */
export const withEntry = (
  added: readonly AddedEntry[],
  next: AddedEntry,
  put: readonly (readonly [id: string, was: string])[],
): AddedEntry[] => {
  const others = added.filter(({ kind, index }) => kind !== next.kind || index !== next.index);
  const ours = next.held.every(([id, value]) =>
    put.some(([each, was]) => each === id && was === value),
  );
  return ours ? [...others, next] : others;
};

/** What a run does with a form's jobs and schools, once the rest of it is filled. */
interface Turns {
  added: AddedEntry[];
  /** What went into one that's still open, and what didn't: fields like any other. */
  filled: RunResult['filled'];
  missed: RunResult['missed'];
  stopped: boolean;
}

/** The parts of a form's page this needs: how it's read, and its own buttons pressed. */
interface TurnPage {
  read: () => Promise<readonly Field[]>;
  adds: () => Promise<readonly AddButton[]>;
  add: (id: string) => Promise<FillResult>;
  putAway: (id: string) => Promise<PutAway>;
}

type OnFilled = NonNullable<RunWay['onFilled']>;

/** Whether a field is part of the one that's open, on a form that takes them one at a time. */
export const inTheOpenOne = ({ lines }: Pick<Field, 'lines'>): boolean => lines !== undefined;

/** Whether a form's button opens one at a time, by the ones that are in, which it says. */
export const opensOne = ({ lines }: Pick<AddButton, 'lines'>): boolean => lines !== undefined;

/** Whether a part the form can't do without is still to be filled. */
const waits = (steps: readonly Step[]) =>
  steps.some(({ field, by }) => field.required && by !== 'nobody');

/**
 * Goes through the profile's jobs, then its schools, that a form doesn't have yet, one at a time.
 * One that's open already is finished first, where it's one of theirs. One that can't be put away
 * is left open for the person, its fields told as any others are (`onFilled`), and no more of its
 * kind go in: the form opens no other until that one's done.
 */
export async function addInTurn(
  page: TurnPage,
  profile: Profile,
  {
    planned,
    asItIs,
    naming,
    goThrough,
    onFilled,
    onAdded,
    stopped,
  }: {
    planned: (fields: readonly Field[]) => Step[];
    /**
     * The same with nothing taken for empty: `planned` takes the site's own words so, for the
     * profile's to go in over them, and a part that holds either is filled.
     */
    asItIs: (fields: readonly Field[]) => Step[];
    /** The form to tell its jobs and schools by, as `planned` does. */
    naming: (fields: readonly Field[]) => readonly Field[];
    /** Fills these steps, telling `onFilled` of each. */
    goThrough: (
      steps: readonly Step[],
      onFilled: OnFilled,
    ) => Promise<Pick<RunResult, 'filled' | 'missed' | 'stopped'>>;
    onFilled?: OnFilled | undefined;
    /** One was just put away. */
    onAdded: (added: AddedEntry) => Promise<void>;
    stopped: () => boolean;
  },
): Promise<Turns> {
  const turns: Turns = { added: [], filled: [], missed: [], stopped: false };

  /** One job or school put in; whether another of its kind can be. */
  const turn = async (kind: Entry['kind'], tried: Set<number>): Promise<boolean> => {
    const isOpen = (field: Field) => inTheOpenOne(field) && numberedOf(field)?.kind === kind;
    let fields = await page.read();
    // What the site wrote from the resume is no one's: `planned` takes it out.
    const held = planned(fields).filter(({ field }) => isOpen(field) && holdsValue(field));
    if (!fields.some(isOpen)) {
      const adds = await page.adds().catch(() => []);
      const button = adds.find((each) => opensOne(each) && sectionKind(each.section) === kind);
      const next = entriesToAdd(fields, profile, adds)[kind].length;
      if (button === undefined || next === 0) return false;
      await page.add(button.id).catch(() => undefined);
      fields = await page.read();
    }
    const steps = planned(fields).filter(({ field }) => isOpen(field));
    const [first] = steps;
    const index = first && entriesOn(naming(fields), profile).of(first.field)?.index;
    const entry = (kind === 'job' ? profile.experience : profile.education)[index ?? -1];
    // None where the button brought nothing. One the profile doesn't have is the person's to finish,
    // and one this run has put in isn't put in again, should the form show it in other words.
    if (first === undefined || index === undefined || entry === undefined) return false;
    if (tried.has(index)) return false;
    tried.add(index);
    const fills: { step: CodeStep; value: string; told: { other?: string } }[] = [];
    const went = await goThrough(steps, (step, value, told) => {
      fills.push({ step, value, told });
    });
    const now = await page.read();
    const after = planned(now).filter(({ field }) => isOpen(field));
    const holding = new Set(now.filter(holdsValue).map(({ id }) => id));
    const inSitesWords = ({ by, field }: Step) =>
      by !== 'code' && !holdsValue(field) && holding.has(field.id);
    const needsMore = waits(asItIs(now).filter(({ field }) => isOpen(field)));
    // Asked again before the press: they may have stopped it as the last part went in.
    const over = went.stopped || stopped();
    const away =
      over || needsMore ? undefined : await page.putAway(first.field.id).catch(() => undefined);
    if (away?.done !== true) {
      for (const { step, value, told } of fills) onFilled?.(step, value, told);
      turns.filled.push(...went.filled);
      turns.missed.push(...went.missed);
      turns.stopped = over;
      return false;
    }
    const added: AddedEntry = {
      kind,
      index,
      words: entryLine(entry),
      section: away.section,
      line: away.line,
      check: [
        ...fills.filter(({ step, told }) => !step.fit.sure || told.other !== undefined),
        ...went.missed,
        ...after
          .filter((step) => (step.by === 'person' && step.why === 'no-fit') || inSitesWords(step))
          .map((step) => ({ step })),
      ].map(({ step }) => step.field.label),
      held: held.map(({ field: { id, value } }) => [id, saidOf(value)]),
      fields: steps.map(({ field }) => field.id),
    };
    turns.added.push(added);
    await onAdded(added);
    return true;
  };

  for (const kind of ['job', 'school'] as const) {
    const tried = new Set<number>();
    do {
      turns.stopped ||= stopped();
    } while (!turns.stopped && (await turn(kind, tried)));
  }
  return turns;
}
