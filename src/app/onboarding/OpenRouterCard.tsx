import { useRef } from 'react';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import { Button } from '../../ui/components/Button';
import { ConnectCard } from '../../ui/components/ConnectCard';
import { openRouterSignIn } from '../ai-sign-in/openrouter';
import { useSignIn } from '../ai-sign-in/use-sign-in';
import { MoreInfo } from './MoreInfo';
import { SignInAction } from './SignInAction';

/**
 * Who it's for, while it's a choice, and where what's sent goes, before anything is (SPEC 2.3), with
 * the longer answer a press away.
 */
const CHOOSING = (
  <>
    Use OpenRouter’s free models. A free account, no card. They may keep what you send.{' '}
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
  onConnected,
  say,
}: {
  connections: Connections;
  connected: boolean;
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
        title="Free AI with OpenRouter"
        line="Free models may keep what you send."
        look="connected"
        inUse="using its free models"
      />
    );
  }
  return (
    <ConnectCard
      title="Not paying?"
      line={CHOOSING}
      action={
        <SignInAction signIn={signIn}>
          <Button variant="primary" onPress={signIn.start} ref={button}>
            Connect OpenRouter
          </Button>
        </SignInAction>
      }
    />
  );
}
