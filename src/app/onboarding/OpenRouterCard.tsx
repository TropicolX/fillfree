import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import { toProviderError, type ProviderError } from '../../ai/errors';
import { connectFreeOpenRouter } from '../../ai/openrouter/free-connection';
import { OpenRouterSignInError } from '../../ai/openrouter/sign-in';
import { Button } from '../../ui/components/Button';
import { ConnectCard } from '../../ui/components/ConnectCard';
import styles from './ai-step.module.css';
import { MoreInfo } from './MoreInfo';

const TITLE = 'Free AI with OpenRouter';
/** What it is, once it's the AI in use. */
const LINE = 'Free models with a free OpenRouter account. No card needed.';
/** While it's a choice, its line starts with who it's for: the step's rule, on the card it names. */
const CHOOSING = (
  <>
    <strong>Not paying?</strong> {LINE}
  </>
);
const SIGNING_IN = "Finish on OpenRouter's page, in the tab fillfree opened.";
const CHECKING = 'Signed in. Checking a free model.';

/** When OpenRouter's free requests come back: midnight UTC, in the person's own time. */
function nextUtcMidnight(now = new Date()): string {
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(at);
}

/** Why a try didn't connect. `quiet` when it was the person's own choice, not a failure. */
interface Outcome {
  words: string;
  quiet?: boolean;
}

/** What went wrong, in the person's words, or nothing when they stopped it themselves. */
function outcomeOf(error: unknown): Outcome | undefined {
  const failure = toProviderError(error);
  if (failure.kind === 'cancelled') return undefined;
  const words = problemOf(failure);
  return failure instanceof OpenRouterSignInError && failure.reason === 'denied'
    ? { words, quiet: true }
    : { words };
}

/** A failure's words: what happened and the one thing to do next. */
function problemOf(failure: ProviderError): string {
  if (failure instanceof OpenRouterSignInError) {
    switch (failure.reason) {
      case 'no-access':
        return 'Your browser asks before fillfree talks to OpenRouter. Try again, and choose Allow.';
      case 'denied':
        return 'Nothing was connected. You can try again whenever you like.';
      case 'expired':
        return 'That sign-in ran out before it finished. Try again.';
      case 'failed':
        return "The sign-in didn't finish. Try again. If it keeps happening, OpenRouter may be having trouble.";
      case 'no-free-models':
        return 'Your OpenRouter account has no free models fillfree can use. Its privacy settings may be holding them back.';
    }
  }
  if (failure.kind === 'quota') {
    return `Today's free requests on OpenRouter are used up. They come back at ${nextUtcMidnight()}.`;
  }
  if (failure.kind === 'network') {
    return "fillfree couldn't reach OpenRouter. Check your connection, then try again.";
  }
  if (failure.kind === 'auth') return 'OpenRouter turned down the key it just made. Try again.';
  return "OpenRouter's free models are busy right now. Try again in a minute.";
}

/** Where what's sent to a free model goes, with the longer answer a press away (SPEC 2.3). */
const dataNote = (
  <>
    Free models may keep what you send.{' '}
    <MoreInfo label="How this works">
      OpenRouter passes free requests to the AI companies your OpenRouter privacy settings allow,
      and some of them keep what they&apos;re sent, or learn from it. fillfree sends your AI only
      what a question needs.
    </MoreInfo>
  </>
);

/**
 * Connect with OpenRouter, in place on the AI step (SPEC 2.3 and 4.1): one press opens OpenRouter's
 * page in a new tab, and the card follows along until a free model has answered, then shows it
 * connected. Where what's sent goes is on the card before anything is sent. `say` reads each change
 * aloud.
 */
export function OpenRouterCard({
  connections,
  connected,
  celebrate,
  onConnected,
  say,
}: {
  connections: Connections;
  connected: boolean;
  /** Connected just now, on this visit: the card plays the medium moment. */
  celebrate: boolean;
  onConnected: (connection: Connection) => void;
  say: (words: string) => void;
}) {
  const [phase, setPhase] = useState<'ready' | 'signing-in' | 'checking'>('ready');
  const [problem, setProblem] = useState<Outcome>();
  /** A try ended without connecting: the button comes back with focus, where the person left it. */
  const [tried, setTried] = useState(false);
  const stop = useRef<AbortController>(undefined);
  const connectButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (tried && phase === 'ready') connectButton.current?.focus();
  }, [tried, phase]);

  const connect = () => {
    const controller = new AbortController();
    stop.current = controller;
    // From the press itself: the sign-in asks the browser for OpenRouter's sites before anything.
    const connecting = connectFreeOpenRouter(
      { permissions: browser.permissions, tabs: browser.tabs },
      {
        connections,
        signal: controller.signal,
        onSignedIn: () => {
          setPhase('checking');
          say(CHECKING);
        },
      },
    );
    setPhase('signing-in');
    setProblem(undefined);
    say(SIGNING_IN);
    connecting.then(
      (connection) => {
        setPhase('ready');
        onConnected(connection);
      },
      (error: unknown) => {
        const outcome = outcomeOf(error);
        setPhase('ready');
        setProblem(outcome);
        setTried(true);
        say(outcome?.words ?? 'Stopped. Nothing was connected.');
      },
    );
  };

  if (connected) {
    return (
      <ConnectCard
        title={TITLE}
        line={LINE}
        look="connected"
        inUse="using its free models"
        note={dataNote}
        celebrate={celebrate}
      />
    );
  }
  return (
    <ConnectCard
      title={TITLE}
      line={CHOOSING}
      note={dataNote}
      action={
        phase === 'signing-in' ? (
          <>
            <p className={styles['doing']}>{SIGNING_IN}</p>
            <Button
              variant="link"
              onPress={() => {
                stop.current?.abort();
              }}
            >
              Stop
            </Button>
          </>
        ) : phase === 'checking' ? (
          <p className={styles['doing']}>{CHECKING}</p>
        ) : (
          <>
            <Button variant="secondary" onPress={connect} ref={connectButton}>
              Connect OpenRouter
            </Button>
            {problem !== undefined && (
              <p className={styles['problem']} data-quiet={problem.quiet}>
                {problem.words}
              </p>
            )}
          </>
        )
      }
    />
  );
}
