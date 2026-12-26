import { useEffect, useState } from 'react';
import type { Why } from '../../tracker/record';
import { readLive } from '../live';
import type { KeptJob, Saved, SavedJob, Saving } from './saving';

/** A job open beside the panel: its tab, the frame it's read in, and its address. */
export interface JobBeside {
  tabId: number;
  /** The name of the frame whose script reads it; its top frame where there's none. */
  frame?: string;
  /** Where its application is kept, and looked up. */
  address: string;
}

/** Where a press of "Save this job" has got to. */
export type Pressed = { is: 'ready' } | { is: 'saving' } | Saved;

export interface SaveJob {
  /** Whether there's a job to save, and saving to do it. */
  offered: boolean;
  /** Held while the form is filled: shown as it was, not pressed till the fill ends. */
  held: boolean;
  /** Its application where it's kept, `null` where it isn't, unknown until looked up. */
  kept: KeptJob | null | undefined;
  pressed: Pressed;
  /** Set by "Skip" or "Done", so what says it's kept can take the focus the press had. */
  back: boolean;
  /** Set by "Undo", so "Save this job" can take the focus it had. */
  undone: boolean;
  save: () => void;
  /** "Undo" on the saved job: what the save made comes off. Whether it did. */
  undo: () => Promise<boolean>;
  /** "Skip" or "Done" on the saved job: the panel as it was, with the job kept. */
  done: () => void;
  /**
   * Back from a job saved another way (the page's menu): whether it's kept is looked up again,
   * and what says it's kept takes the focus "Skip" or "Done" had, or "Save this job" the focus
   * "Undo" had, where it was `undone`.
   */
  lookAgain: (undone?: boolean) => void;
  /** Keeps what drew them to a job saved, by its application's ID: whether it was kept. */
  keepWhy: (id: string, why: Why | undefined) => Promise<boolean>;
}

interface State {
  key: string | undefined;
  kept: KeptJob | null | undefined;
  pressed: Pressed;
  back: boolean;
  undone: boolean;
  /** How many times it's been looked up again. */
  looks: number;
}

const READY: Pressed = { is: 'ready' };
const SAVING: Pressed = { is: 'saving' };

/** A job just saved, as one kept already. */
const keptOf = ({ id, title, company, stage }: SavedJob): KeptJob => ({
  id,
  title,
  stage,
  ...(company === '' ? {} : { company }),
});
const fresh = (key: string | undefined): State => ({
  key,
  kept: undefined,
  pressed: READY,
  back: false,
  undone: false,
  looks: 0,
});

/**
 * Saving the job open beside the panel (SPEC 4.11): whether it's kept, looked up from its address
 * alone and again as what it's read from changes (the board moves it on, in any tab), and a
 * press's way from "Saving…" to the job saved or what went wrong. Another job, or none, starts
 * afresh; an answer about one that's gone is dropped. `held` while the form is filled: it stays
 * as it was, unpressed, and is looked up again once the fill ends, as filling can keep the job.
 */
export function useSaveJob(
  saving: Saving | undefined,
  job: JobBeside | undefined,
  held = false,
): SaveJob {
  const key =
    saving === undefined || job === undefined
      ? undefined
      : `${String(job.tabId)} ${job.frame ?? ''} ${job.address}`;
  const [state, setState] = useState<State>(() => fresh(key));
  const shown = state.key === key ? state : fresh(key);
  if (state.key !== key) setState(shown);
  const address = job?.address;
  const looks = shown.looks;
  useEffect(() => {
    if (held || key === undefined || saving === undefined || address === undefined) {
      return undefined;
    }
    let current = true;
    const found = (kept: KeptJob | null) => {
      if (current) setState((was) => (was.key === key ? { ...was, kept } : was));
    };
    const watching = readLive(() => saving.keptAt(address)).subscribe({
      next: (kept) => {
        found(kept ?? null);
      },
      // Unknown, it's offered: saving again joins what's kept.
      error: () => {
        found(null);
      },
    });
    return () => {
      current = false;
      watching.unsubscribe();
    };
  }, [key, saving, address, looks, held]);
  // A save that answers while held waits for the fill to end, saying "Saving…" till then, so the
  // job saved doesn't take the body's place from a form still filling.
  const pressed: Pressed = held && shown.pressed.is === 'saved' ? SAVING : shown.pressed;
  return {
    offered: key !== undefined,
    held,
    // While a press saves, the press says how it went: the application it keeps is read live, and
    // could otherwise show as kept before the save answers.
    kept: pressed.is === 'saving' ? null : shown.kept,
    pressed,
    back: shown.back,
    undone: shown.undone,
    save: () => {
      if (held || saving === undefined || job === undefined) return;
      setState((was) => ({ ...was, pressed: { is: 'saving' }, back: false, undone: false }));
      void saving.save(job.tabId, job.frame).then((pressed) => {
        setState((was) => (was.key === key ? { ...was, pressed } : was));
      });
    },
    done: () => {
      setState((was) =>
        was.pressed.is === 'saved'
          ? { ...was, kept: keptOf(was.pressed.job), pressed: READY, back: true }
          : was,
      );
    },
    undo: async () => {
      if (shown.pressed.is !== 'saved') return false;
      const off = (await saving?.unsave?.(shown.pressed.job)) ?? false;
      if (off) {
        setState((was) =>
          was.key === key ? { ...was, kept: null, pressed: READY, undone: true } : was,
        );
      }
      return off;
    },
    lookAgain: (undone = false) => {
      setState((was) => ({
        ...was,
        kept: undefined,
        back: !undone,
        undone,
        looks: was.looks + 1,
      }));
    },
    keepWhy: (id, why) => saving?.keepWhy(id, why) ?? Promise.resolve(false),
  };
}
