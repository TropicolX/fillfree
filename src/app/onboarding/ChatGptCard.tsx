import { useRef, useState } from 'react';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import type { SettingsRepository } from '../../storage/settings';
import { Button } from '../../ui/components/Button';
import { ChatGptButton, ChatGptLogo } from '../../ui/components/ChatGptButton';
import { ConnectCard } from '../../ui/components/ConnectCard';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import { chatGptSignIn } from '../ai-sign-in/chatgpt';
import { useSignIn } from '../ai-sign-in/use-sign-in';
import styles from './ai-step.module.css';
import { MoreInfo } from './MoreInfo';
import { SignInAction } from './SignInAction';

const TITLE = 'Your ChatGPT plan';
/** What it is, once it's the AI in use. */
const LINE = 'Uses the Plus or Pro plan you already pay for.';
/** While it's a choice, who it's for leads: the step's rule, as a question on the tile it names. */
const QUESTION = ['Paying for', 'ChatGPT?'] as const;
const CHOOSING = 'Use the Plus or Pro plan you already have.';
/**
 * What sending costs, before the button that sends it, in the shape of OpenRouter's note (SPEC
 * 2.3), so the two cards' rows match: a short line, then "How this works".
 */
const NOTE = (
  <>
    What you send counts toward your plan’s limits.{' '}
    <MoreInfo label="How this works">
      fillfree signs in with your ChatGPT account, so what it sends goes to OpenAI and counts toward
      your plan’s usage limits. You can see and manage that usage in your ChatGPT settings. fillfree
      sends your AI only what a question needs.
    </MoreInfo>
  </>
);

/**
 * The person's ChatGPT plan, connected in place on the AI step (SPEC 2.3, provider 1, and 4.1):
 * OpenAI's own button signs in on their page in a new tab, then the card tries the plan's models
 * and shows it connected. After the first sign-in only, and once the plan is in use, OpenAI's
 * "You're using your ChatGPT plan", as its guidelines ask. `say` reads each change aloud.
 */
export function ChatGptCard({
  connections,
  settings,
  connected,
  beside,
  celebrate,
  onConnected,
  say,
}: {
  connections: Connections;
  settings: Pick<SettingsRepository, 'get' | 'set'>;
  connected: boolean;
  /** Whether the other answer's tile is beside it, whose sizes it then takes once connected. */
  beside: boolean;
  /** Connected just now, on this visit: the card plays the medium moment. */
  celebrate: boolean;
  onConnected: (connection: Connection) => void;
  say: (words: string) => void;
}) {
  const [welcome, setWelcome] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const signIn = useSignIn({
    makeSignIn: chatGptSignIn,
    button,
    connections,
    say,
    onConnected: (connection) => {
      onConnected(connection);
      // OpenAI's notice, after the first sign-in, once the plan really is in use. It opens after
      // the step has moved focus to "Continue", so closing it goes back there.
      void settings.get('chatGptPlanNoticeShown').then(async (shown) => {
        if (shown) return;
        await settings.set('chatGptPlanNoticeShown', true);
        setWelcome(true);
      });
    },
  });

  const card = connected ? (
    <ConnectCard
      title={TITLE}
      line={LINE}
      look="connected"
      shape={beside ? 'tile' : 'card'}
      inUse="on your ChatGPT plan"
      celebrate={celebrate}
    />
  ) : (
    <ConnectCard
      title={TITLE}
      question={QUESTION}
      connecting={signIn.doing !== undefined}
      line={CHOOSING}
      note={NOTE}
      action={
        <SignInAction signIn={signIn}>
          <ChatGptButton onPress={signIn.start} ref={button} />
        </SignInAction>
      }
    />
  );
  return (
    <>
      {card}
      {/* Outside the card, so it stays open if the plan connects while the person reads it. */}
      <Dialog
        title="You’re using your ChatGPT plan"
        mark={<ChatGptLogo className={styles['mark']} />}
        isOpen={welcome}
        onOpenChange={setWelcome}
        dismissable={false}
      >
        <p>
          fillfree’s AI requests now use your ChatGPT plan. You can see and manage that usage in
          your ChatGPT settings.
        </p>
        <OverlayActions>
          <Button
            variant="primary"
            onPress={() => {
              setWelcome(false);
            }}
          >
            Got it
          </Button>
        </OverlayActions>
      </Dialog>
    </>
  );
}
