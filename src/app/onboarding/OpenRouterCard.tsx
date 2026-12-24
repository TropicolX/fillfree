import { useEffect, useRef, useState } from 'react';
import { browser } from 'wxt/browser';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import { aiWords, describeError } from '../../ai/error-messages';
import { toProviderError, type ProviderError } from '../../ai/errors';
import { connectFreeOpenRouter } from '../../ai/openrouter/free-connection';
import { OpenRouterSignInError } from '../../ai/openrouter/sign-in';
import { Button } from '../../ui/components/Button';
import { ConnectCard } from '../../ui/components/ConnectCard';
import { clockTime } from '../clock';
import styles from './ai-step.module.css';
import { CardProblem, type Outcome } from './CardProblem';
import { MoreInfo } from './MoreInfo';

const TITLE = 'Free AI with OpenRouter';
/** What it is, once it's the AI in use. */
// The card's title names OpenRouter, so its line doesn't again: on one line, beside ChatGPT's.
const LINE = 'Free models with a free account. No card needed.';
/** While it's a choice, who it's for leads: the step's rule, as a question on the tile it names. */
const QUESTION = ['', 'Not paying?'] as const;
const CHOOSING = 'Use OpenRouter’s free models, with a free account and no card.';
const SIGNING_IN = 'Finish on OpenRouter’s page, in the tab fillfree opened.';
const CHECKING = 'Signed in. Checking a free model.';

/** When OpenRouter's free requests come back: midnight UTC, in the person's own time. */
function nextUtcMidnight(now = new Date()): string {
  const at = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return clockTime(at);
}

/** What went wrong, in the person's words, or nothing when they stopped it themselves. */
function outcomeOf(error: unknown): Outcome | undefined {
  const failure = toProviderError(error);
  if (failure.kind === 'cancelled') return undefined;
  return problemOf(failure);
}

/** A failure's words, what happened and the one thing to do next, and its code. */
function problemOf(failure: ProviderError): Outcome {
  const said = (
    named: Parameters<typeof aiWords>[0],
    names: Partial<Parameters<typeof aiWords>[1]> = {},
  ): Outcome => {
    const { title, body, code } = aiWords(named, { name: 'OpenRouter', ...names });
    return { words: `${title}. ${body}`, code };
  };
  if (failure instanceof OpenRouterSignInError) {
    switch (failure.reason) {
      case 'no-access': {
        const { body, code } = aiWords('siteNotAllowed', { name: 'OpenRouter' });
        return { words: body, code };
      }
      case 'denied':
        return {
          words: 'Nothing was connected. You can try again whenever you like.',
          quiet: true,
        };
      case 'failed':
        return said('signInUnfinished');
      case 'expired':
        return said('signInExpired');
      case 'no-free-models':
        return said('noFreeModels');
    }
  }
  if (failure.kind === 'quota') return said('freeRequestsUsed', { wait: nextUtcMidnight() });
  // The key OpenRouter's own sign-in just made: not one the person pasted.
  if (failure.kind === 'auth') return said('madeKeyRefused');
  if (failure.kind === 'network') {
    const { title, body, code } = describeError(failure, { kind: 'openrouter' });
    return { words: `${title}. ${body}`, ...(code === undefined ? {} : { code }) };
  }
  // Each free model tried was busy, gone or broken: another try may find one free.
  return said('freeModelsBusy');
}

/** Where what's sent to a free model goes, with the longer answer a press away (SPEC 2.3). */
const dataNote = (
  <>
    Free models may keep what you send.{' '}
    <MoreInfo label="How this works">
      OpenRouter passes free requests to the AI companies your OpenRouter privacy settings allow,
      and some of them keep what they’re sent, or learn from it. fillfree sends your AI only what a
      question needs.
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
  beside,
  celebrate,
  onConnected,
  say,
}: {
  connections: Connections;
  connected: boolean;
  /** Whether the other answer's tile is beside it, whose sizes it then takes once connected. */
  beside: boolean;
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
        shape={beside ? 'tile' : 'card'}
        inUse="using its free models"
        note={dataNote}
        celebrate={celebrate}
      />
    );
  }
  return (
    <ConnectCard
      title={TITLE}
      question={QUESTION}
      connecting={phase !== 'ready'}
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
            {problem !== undefined && <CardProblem problem={problem} />}
          </>
        )
      }
    />
  );
}
