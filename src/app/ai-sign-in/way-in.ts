import type { Trial, Connections } from '../../ai/connections';
import type { Made } from '../../ai/first-to-answer';
import type { ModelChoice } from '../../ai/models';

/** One of the things a way in does, in order, and the line a page has over it as it does it. */
export interface WayStep {
  words: string;
  title: string;
}

/** What else there is to say of the step that's going on. */
export interface Going {
  /** A quiet line under it: who's signed in, where the page is. */
  small?: string | undefined;
  /** How much of it is done, 0 to 1, where that's known, as for a download. */
  done?: number;
  /** What only the person can do next, in another app, and the button that leads there. */
  press?: {
    words: string;
    /** They've pressed it, so it's being waited for, and this is for doing it over. */
    isAgain: boolean;
    /** Where it leads, as another app's own address. */
    href?: string;
    onPress: () => void;
  };
  /** A page for somebody who can't do that yet. */
  help?: { words: string; href: string };
}

/** What a press under an ending does. Which of them a place can do is its own to say. */
export type Does = 'again' | 'account' | 'free' | 'elsewhere' | 'edit' | 'model' | 'go-on';

/** A way on from an ending: what it does here, or a page that's the place to do it. */
export type WayOn =
  | {
      does: Does;
      words: string;
      /** Said with what happened, only where this way is offered: what it costs. */
      also?: string;
    }
  | { href: string; words: string };

/** How a try ended without an answer: what happened, what's safe, and what to do, best first. */
export interface Ending {
  title: string;
  body: string;
  /** Somebody said no, them or their browser: nothing went wrong, so it's calm and has no code. */
  isCalm?: boolean;
  code?: string;
  /** It's about what they typed, so it's said under that field, where it's put right. */
  onField?: boolean;
  ways: readonly WayOn[];
}

/**
 * One way to give fillfree an AI, followed from its press until it has answered (DESIGN.md section
 * 7, "An AI connected, followed"): signing in on a company's page, a download, a key.
 */
export interface WayIn {
  steps: readonly WayStep[];
  /**
   * Connects it, and keeps it once it's answered. Call it straight from the press, as it asks the
   * browser for the company's sites before anything. `onAt` is told each step as it starts, the
   * first before this returns. What's been done already, as signing in, isn't done again.
   */
  connect: (options: {
    connections: Pick<Connections, 'list' | 'save'>;
    signal: AbortSignal;
    trial: Trial | undefined;
    onAt: (step: number, going?: Going) => void;
    /** The company's page is open: `show` brings it in front. */
    onTab: (show: () => void) => void;
    /** Asks the person which model, with the one they picked before there to begin with. */
    choose: (models: readonly ModelChoice[], before?: ModelChoice) => Promise<ModelChoice>;
  }) => Promise<Made>;
  /**
   * How it ended, in the person's words, or nothing when they stopped it themselves. `isKept`
   * where they're signed in and it's connected all the same, though no model answered.
   */
  endingOf: (error: unknown, isKept: boolean) => Ending | undefined;
  /** Takes back what a try left behind it, as being signed in, where nothing came of it. */
  undo: () => Promise<void>;
}
