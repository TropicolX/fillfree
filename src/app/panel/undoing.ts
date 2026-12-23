import type { Desk } from './desk';
import { askedBy } from './run-words';
import type { LeftIn } from './seen';
import { withStill } from './start';

/**
 * Takes out of the page what the runs on this visit put in (SPEC 5's trust item, "can stop or
 * undo it"), the last first, each only where its field still holds exactly that: a field the
 * person has changed since is theirs. An answer given on a card is theirs too, and stays. The
 * page is then looked at afresh, so the form is planned as it stands and can be filled again.
 * What couldn't be taken out is said by its question, to be changed on the page, and kept by its
 * field, to be shown there.
 */
export const undoing = (desk: Desk) =>
  async function undo(): Promise<boolean> {
    const before = desk.seen();
    if (before.is !== 'application' || desk.busy() || desk.put.length === 0) return false;
    const { empty } = desk.formIn(before.tabId, before.frame);
    if (empty === undefined) return false;
    const stuck: LeftIn[] = [];
    /** A field still holds what fillfree put in: said by its question, in the form's order. */
    const stillIn = (id: string) => {
      const step = before.steps.find((each) => each.field.id === id);
      if (step !== undefined) stuck.unshift({ id, asked: askedBy(step.field) });
    };
    const pending = desk.put.toReversed();
    const stands = await desk.alone(async () => {
      let reached = 0;
      try {
        for (; reached < pending.length; reached += 1) {
          const [id, was] = pending[reached] ?? ['', ''];
          const result = await empty(id, was);
          // Gone from the page, or changed by the person since: nothing of fillfree's is left there.
          if (!result.done && result.why !== 'gone' && result.why !== 'changed') stillIn(id);
        }
      } catch {
        // The page stopped answering partway. What it hadn't reached is still in the form, the
        // one it was on included, and is said so: an undo cut short is never called done. If
        // the page itself has gone, the look that follows says that instead.
        for (const [id] of pending.slice(reached)) stillIn(id);
      }
      // Whatever it left in, the look to come begins the form afresh.
      desk.put = [];
      desk.answered = [];
    });
    // Looked at afresh either way: by now, where nothing changed beside the panel meanwhile.
    if (stands) await desk.lookNow();
    // Asked afresh: the look has put something new on show.
    const after = desk.seen();
    if (after.is === 'application') {
      // What it left in counts as filled in the form's lines, with what the agent's runs put in and
      // this undo didn't try: not what the person changed of either.
      const tried = new Set(pending.map(([id]) => id));
      const stillIn = [
        ...(after.stillIn ?? []).filter((id) => !tried.has(id)),
        ...stuck.map(({ id }) => id),
      ];
      const run = withStill(after.run, stillIn.length, after.steps.length);
      desk.show({ ...after, run, stillIn, undone: stuck });
    }
    return true;
  };

/** What the agent's runs put into a tab's page, as the side panel keeps it (`PutIn`). */
export interface RunPut {
  tabId: number;
  frame: string;
  put: readonly (readonly [id: string, was: string])[];
}

/**
 * Takes out what the agent's runs put into the page (DESIGN 7, "The agent's run has a fill's ways
 * back") as `undo` takes out a fill's: given to it as this visit's, where the panel looks at that
 * tab's form. Says whether it was: not where the panel looks at another or the undo can't start,
 * and then what this visit's fill put in is left to its own undo.
 */
export const undoingRun = (desk: Desk, undo: () => Promise<boolean>) =>
  async function undoRun(run: RunPut): Promise<boolean> {
    const seen = desk.seen();
    if (seen.is !== 'application' || seen.tabId !== run.tabId || seen.frame !== run.frame) {
      return false;
    }
    const before = desk.put;
    desk.put = run.put.map(([id, was]) => [id, was]);
    const took = await undo();
    if (!took) desk.put = before;
    return took;
  };
