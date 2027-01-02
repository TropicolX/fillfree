import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { Followed } from '../ai-sign-in/Followed';
import { useHandOver } from '../ai-sign-in/use-hand-over';
import styles from './your-ai.module.css';

/** What a try is called while it goes on, and what it does when it's over. */
interface TryOut<Came> {
  /** Its step: "Try the new key". */
  step: string;
  /** Who's asked. */
  asks: string;
  attempt: (signal: AbortSignal) => Promise<Came>;
  onCame: (came: Came) => void;
  /** It didn't work: `isLate` where its time ran out. */
  onFailed: (error: unknown, isLate: boolean) => void;
}

/**
 * A key or a model tried in a dialog of settings', followed as any AI is that's being connected
 * (DESIGN.md section 7, "An AI connected, followed"): its step is in the place of the fields
 * (`shown`), with "Stop", which brings them back. Stopped, or with its dialog closed, whatever
 * comes back isn't theirs to hear about. The keyboard goes back to `otherwise` when it's over,
 * where nothing there takes it by itself.
 */
export function useTryOut({
  limit,
  otherwise,
}: {
  /** How long a try may take, in milliseconds. */
  limit: number;
  otherwise?: RefObject<HTMLElement | null>;
}): {
  start: <Came>(what: TryOut<Came>) => void;
  /** The try going on, or nothing while there isn't one. */
  shown: ReactNode;
  /** What's said aloud of it, kept in the dialog throughout. */
  aloud: ReactNode;
} {
  const [going, setGoing] = useState<{ step: string; small: string }>();
  const [said, setSaid] = useState('');
  const running = useRef<AbortController>(undefined);
  useEffect(
    () => () => {
      running.current?.abort();
    },
    [],
  );
  const part = useRef<HTMLDivElement>(null);
  useHandOver(going && { is: 'going', at: 0 }, part, otherwise);

  const start = <Came,>({ step, asks, attempt, onCame, onFailed }: TryOut<Came>) => {
    const controller = new AbortController();
    running.current = controller;
    const small = `One small question to ${asks}. Nothing changes until it answers.`;
    setGoing({ step, small });
    setSaid(`${step}. ${small}`);
    // One that takes the question and never answers would leave it trying for good.
    const late = AbortSignal.timeout(limit);
    attempt(AbortSignal.any([controller.signal, late])).then(
      (came) => {
        if (controller.signal.aborted) return;
        setGoing(undefined);
        onCame(came);
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setGoing(undefined);
        // What went wrong is said where it's shown.
        setSaid('');
        onFailed(error, late.aborted);
      },
    );
  };
  return {
    start,
    shown: going && (
      <div ref={part}>
        <Followed
          now={{ way: { steps: [{ words: going.step }] }, at: 0, small: going.small }}
          size="row"
          onStop={() => {
            running.current?.abort();
            setGoing(undefined);
            setSaid('Stopped.');
          }}
        />
      </div>
    ),
    aloud: (
      <p role="status" className={styles['spoken']}>
        {said}
      </p>
    ),
  };
}
