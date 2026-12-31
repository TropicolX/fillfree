import { useRef } from 'react';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import { Button } from '../../ui/components/Button';
import { ConnectCard } from '../../ui/components/ConnectCard';
import { openRouterSignIn } from '../ai-sign-in/openrouter';
import { useSignIn } from '../ai-sign-in/use-sign-in';
import { MoreInfo } from './MoreInfo';
import { SignInAction } from './SignInAction';

const TITLE = 'Free AI with OpenRouter';
/** What it is, once it's the AI in use. */
// The card's title names OpenRouter, so its line doesn't again: on one line, beside ChatGPT's.
const LINE = 'Free models with a free account. No card needed.';
/** While it's a choice, who it's for leads: the step's rule, as a question on the tile it names. */
const QUESTION = ['', 'Not paying?'] as const;
const CHOOSING = 'Use OpenRouter’s free models, with a free account and no card.';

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
  const button = useRef<HTMLButtonElement>(null);
  const signIn = useSignIn({
    makeSignIn: openRouterSignIn,
    ...{ button, connections, onConnected, say },
  });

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
      connecting={signIn.doing !== undefined}
      line={CHOOSING}
      note={dataNote}
      action={
        <SignInAction signIn={signIn}>
          <Button variant="secondary" onPress={signIn.start} ref={button}>
            Connect OpenRouter
          </Button>
        </SignInAction>
      }
    />
  );
}
