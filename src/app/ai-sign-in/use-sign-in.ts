import { useEffect, useRef, useState, type RefObject } from 'react';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';

/**
 * Why a try didn't connect: its words, quiet when it was the person's own choice, a link where
 * the AI's company has a page for it, and the code where it's an error.
 */
export interface Outcome {
  words: string;
  quiet?: boolean;
  link?: { label: string; href: string };
  code?: string;
}

/** An AI signed in to on its company's own page, in a tab: what does it, and its words. */
export interface SignIn {
  /** While the person is on the company's page. */
  signingIn: string;
  /**
   * Signs in and saves the connection. Called straight from the press, as it asks the browser for
   * the company's sites before anything. `onChecking` is told what to say once they're signed in
   * and a model is being tried.
   */
  connect: (options: {
    connections: Pick<Connections, 'list' | 'save'>;
    signal: AbortSignal;
    onChecking: (words: string) => void;
  }) => Promise<Connection>;
  /** What went wrong, in the person's words, or nothing when they stopped it themselves. */
  outcomeOf: (error: unknown) => Outcome | undefined;
}

/** A sign-in under way: what to say of it, and whether it can still be stopped. */
export interface Doing {
  words: string;
  canStop: boolean;
}

/**
 * Follows a sign-in from its button's press till a model has answered, or it ended without one.
 * `say` reads each change aloud. `makeSignIn` is called once.
 */
export function useSignIn({
  makeSignIn,
  button,
  connections,
  onConnected,
  onFailed,
  say,
}: {
  makeSignIn: () => SignIn;
  /**
   * The button that starts it: it comes back with focus after a try that didn't connect, unless
   * they've gone elsewhere meanwhile.
   */
  button: RefObject<HTMLButtonElement | null>;
  connections: Pick<Connections, 'list' | 'save'>;
  onConnected: (connection: Connection) => void;
  /**
   * It ended without connecting: why, or nothing when they stopped it themselves. The try is
   * still under way till this is done, so what signs in can be replaced without a word between.
   */
  onFailed?: (outcome: Outcome | undefined) => Promise<void>;
  say: (words: string) => void;
}): {
  doing: Doing | undefined;
  problem: Outcome | undefined;
  start: () => void;
  stop: () => void;
} {
  const [signIn] = useState(makeSignIn);
  const [doing, setDoing] = useState<Doing>();
  const [problem, setProblem] = useState<Outcome>();
  /** A try ended without connecting: the button comes back with focus, where they left it. */
  const [tried, setTried] = useState(false);
  const running = useRef<AbortController>(undefined);
  useEffect(() => {
    if (!tried || doing !== undefined) return;
    // What they pressed is gone, so focus is nowhere, or on what its row passed it on to.
    const at = document.activeElement;
    const isHere = at === document.body || button.current?.closest('li')?.contains(at) === true;
    if (isHere) button.current?.focus();
  }, [tried, doing, button]);

  const start = () => {
    const controller = new AbortController();
    running.current = controller;
    const connecting = signIn.connect({
      connections,
      signal: controller.signal,
      onChecking: (words) => {
        setDoing({ words, canStop: false });
        say(words);
      },
    });
    setDoing({ words: signIn.signingIn, canStop: true });
    setProblem(undefined);
    say(signIn.signingIn);
    connecting.then(
      (connection) => {
        setDoing(undefined);
        onConnected(connection);
      },
      async (error: unknown) => {
        const outcome = signIn.outcomeOf(error);
        say(outcome?.words ?? 'Stopped. Nothing was connected.');
        await onFailed?.(outcome);
        setDoing(undefined);
        setProblem(outcome);
        setTried(true);
      },
    );
  };
  const stop = () => {
    running.current?.abort();
  };
  return { doing, problem, start, stop };
}
