import type { AddedEntry } from '../../engine/in-turn';
import type { Step } from '../../engine/plan';
import type { EmptyResult } from '../../page/fill/empty';
import type { Desk } from './desk';
import { askedBy } from './run-words';
import type { Applying, LeftIn } from './seen';
import { addedId, emptied, withStill } from './start';

/** The most an undo takes in all, however many fields it empties, so long as the page keeps up. */
const MOST = 1200;

/** One thing an undo takes out, and how to say it's still in: at `at`, where the page says so. */
interface Pending {
  id: string;
  takeOut: () => Promise<EmptyResult>;
  stillIn: (at?: string) => void;
}

/** A file's name as a page draws it, with each run of spaces as one. */
const spaced = (name: string) => name.replace(/\s+/g, ' ').trim();

/**
 * Takes out of the page what the runs on this visit put in (SPEC 5's trust item, "can stop or
 * undo it"), the last first, each only where its field still holds exactly that: a field the
 * person has changed since is theirs. An answer given on a card is theirs too, and stays. It's
 * seen as the fill was (DESIGN 7, "An undo is the fill run backwards"): `pace` apart, each field
 * going from its section and from the log as it empties. The page is then looked at afresh, so the
 * form is planned as it stands and can be filled again. What couldn't be taken out is said by its
 * question, to be changed on the page, and kept by its field, to be shown there.
 */
export const undoing = (desk: Desk, pace: () => number) =>
  async function undo(began?: () => void): Promise<boolean> {
    const before = desk.seen();
    if (before.is !== 'application' || desk.busy()) return false;
    if (desk.put.length + desk.added.length === 0) return false;
    const { empty, takeOut } = desk.formIn(before.tabId, before.frame);
    if (empty === undefined) return false;
    const stuck: LeftIn[] = [];
    /** The fields that still hold something of it, which a file with no box of its own has none of. */
    const holding: string[] = [];
    /**
     * What's still in, shown at `id` and said by the question of the field that holds it, in the
     * form's order. Said once, though it may have gone in twice: they took it out themself, and
     * another fill put it back.
     */
    const leftIn = (id: string, step: Step | undefined, asked = '') => {
      if (stuck.some((each) => each.id === id)) return;
      stuck.unshift({ id, asked: step === undefined ? asked : askedBy(step.field) });
      if (step !== undefined) holding.unshift(step.field.id);
    };
    /** A field still holds what fillfree put in. */
    const stillIn = (id: string) => {
      const step = before.steps.find((each) => each.field.id === id);
      if (step !== undefined) leftIn(id, step);
    };
    /**
     * A file put into field `id` that the site holds apart from its input, shown at `at`: said by
     * the question of the box that lists it, its own where that's still there, else, where the site
     * took that away too, by the file's name.
     */
    const stillTaken = (id: string, name: string, at: string) => {
      const listing = before.steps.filter(
        ({ field: { kind, value } }) =>
          kind === 'file' &&
          Array.isArray(value) &&
          value.some((each) => spaced(each) === spaced(name)),
      );
      leftIn(at, listing.find(({ field }) => field.id === id) ?? listing[0], name);
    };
    // The jobs and schools it put in whole, then the fields, each kind from the last.
    const whole = desk.added.toReversed();
    const pending: Pending[] = [
      ...(takeOut === undefined
        ? []
        : whole.map((added): Pending => {
            const id = addedId(added);
            return {
              id,
              takeOut: () => takeOut(added.section, added.line),
              stillIn: (at = id) => {
                leftIn(at, undefined, added.words);
              },
            };
          })),
      ...desk.put.toReversed().map(([id, was]): Pending => ({
        id,
        takeOut: () => empty(id, was),
        stillIn: (at) => {
          if (at === undefined) stillIn(id);
          else stillTaken(id, was, at);
        },
      })),
    ];
    const apart = Math.min(pace(), MOST / pending.length);
    // The form as the undo leaves it, field by field: nothing else is shown until it's over.
    const out: string[] = [];
    let going: Applying = { ...before, undoable: false, changeable: false, undone: null };
    const showInHand = (id: string | undefined) => {
      const topic = before.steps.find((each) => each.field.id === id)?.topic;
      going = {
        ...going,
        run: { state: 'undoing', out: [...out], ...(topic === undefined ? {} : { topic }) },
      };
      desk.show(going);
    };
    const stands = await desk.alone(async () => {
      showInHand(pending[0]?.id);
      began?.();
      let reached = 0;
      // The first is seen in hand before it goes, and each that went before the next: one the page
      // won't let go of has nothing to be seen, and takes no time.
      let beat = apart > 0;
      try {
        for (; reached < pending.length; reached += 1) {
          const each = pending[reached];
          if (each === undefined) break;
          const { id } = each;
          if (beat) await desk.wait(apart);
          const result = await each.takeOut();
          beat = apart > 0 && result.done;
          // Gone from the page, or changed by the person since: nothing of fillfree's is left there.
          const theirs = !result.done && (result.why === 'gone' || result.why === 'changed');
          if (!result.done && !theirs) each.stillIn(result.at);
          if (result.done) {
            out.push(id);
            going = {
              ...going,
              steps: going.steps.map((step) => (step.field.id === id ? emptied(step) : step)),
              filled: going.filled.filter((told) => told.id !== id),
            };
          }
          showInHand(pending[reached + 1]?.id ?? id);
        }
      } catch {
        // The page stopped answering partway. What it hadn't reached is still in the form, the
        // one it was on included, and is said so: an undo cut short is never called done. If
        // the page itself has gone, the look that follows says that instead.
        for (const each of pending.slice(reached)) each.stillIn();
      }
      // Whatever it left in, the look to come begins the form afresh.
      desk.put = [];
      desk.added = [];
      desk.answered = [];
    });
    const tried = new Set(pending.map(({ id }) => id));
    const took = whole.filter((added) => out.includes(addedId(added)));
    const jobs = took.filter(({ kind }) => kind === 'job').length;
    const tookOut = { jobs, schools: took.length - jobs };
    /** The form as it's looked at afresh, with what the undo did said over it. */
    const undone = (found: Applying): Applying => {
      // What it left in counts as filled in the form's lines, with what the agent's runs put in and
      // this undo didn't try: not what the person changed of either.
      const left = [...(found.stillIn ?? []).filter((id) => !tried.has(id)), ...holding];
      const wholeIn = (found.wholeIn ?? []).filter((each) => !tried.has(addedId(each)));
      const still = { stillIn: left, wholeIn };
      const run = withStill(found.run, still, found.steps.length);
      const emptiedOut = out.length - took.length;
      return { ...found, ...still, run, undone: stuck, emptied: emptiedOut, tookOut };
    };
    // Looked at afresh either way: by now, where nothing changed beside the panel meanwhile, with
    // what it did there from the first, or the rows would come in once without it and again with.
    if (stands) await desk.lookNow(undone);
    const after = desk.seen();
    if (after.is === 'application' && after.undone !== stuck) desk.show(undone(after));
    return true;
  };

/** What the agent's runs put into a tab's page, as the side panel keeps it (`PutIn`). */
export interface RunPut {
  tabId: number;
  frame: string;
  put: readonly (readonly [id: string, was: string])[];
  added?: readonly AddedEntry[];
}

/**
 * Takes out what the agent's runs put into the page (DESIGN 7, "The agent's run has a fill's ways
 * back") as `undo` takes out a fill's: given to it as this visit's, where the panel looks at that
 * tab's form. `began` hears it begin, once it's sure to be done. Says whether it was: not where the
 * panel looks at another or the undo can't start, and then what this visit's fill put in is left to
 * its own undo.
 */
export const undoingRun = (desk: Desk, undo: (began?: () => void) => Promise<boolean>) =>
  async function undoRun(run: RunPut, began?: () => void): Promise<boolean> {
    const seen = desk.seen();
    if (seen.is !== 'application' || seen.tabId !== run.tabId || seen.frame !== run.frame) {
      return false;
    }
    const { put, added } = desk;
    desk.put = run.put.map(([id, was]) => [id, was]);
    desk.added = [...(run.added ?? [])];
    const took = await undo(began);
    if (!took) Object.assign(desk, { put, added });
    return took;
  };
