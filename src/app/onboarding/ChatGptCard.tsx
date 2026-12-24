import { useEffect, useRef, useState } from 'react';
import { SignInError } from '../../ai/chatgpt/authorize';
import { chatGptAccount } from '../../ai/chatgpt/browser-account';
import { connectChatGpt } from '../../ai/chatgpt/connect';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import { aiWords, describeError } from '../../ai/error-messages';
import { toProviderError } from '../../ai/errors';
import { AI_ERRORS } from '../../errors/ai';
import type { SettingsRepository } from '../../storage/settings';
import { Button } from '../../ui/components/Button';
import { ChatGptButton, ChatGptLogo } from '../../ui/components/ChatGptButton';
import { ConnectCard } from '../../ui/components/ConnectCard';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import styles from './ai-step.module.css';
import { CardProblem, type Outcome } from './CardProblem';
import { MoreInfo } from './MoreInfo';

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

const SIGNING_IN = 'Finish signing in on OpenAI’s page, in the tab fillfree opened.';
const checking = (who: string) => `Signed in as ${who}. Checking your plan’s models.`;

/** What went wrong, in the person's words, or nothing when they stopped it themselves. */
function outcomeOf(error: unknown): Outcome | undefined {
  const failure = toProviderError(error);
  if (failure.kind === 'cancelled') return undefined;
  if (failure instanceof SignInError) {
    switch (failure.reason) {
      case 'no-access': {
        const { body, code } = aiWords('siteNotAllowed', { name: 'OpenAI' });
        return { words: body, code };
      }
      case 'denied':
        return {
          words: 'Nothing was connected. You can try again whenever you like.',
          quiet: true,
        };
      case 'no-plan':
        return {
          words:
            'This ChatGPT account has no Plus or Pro plan fillfree can use. Sign in with the one that does.',
          code: AI_ERRORS.planNotEligible.code,
        };
      // Trying again is the way for each: an unregistered client registers anew on the next try.
      case 'failed':
      case 'signed-out':
      case 'unregistered': {
        const { title, body, code } = aiWords('signInUnfinished', { name: 'OpenAI' });
        return { words: `${title}. ${body}`, code };
      }
    }
  }
  // The AI layer's words, so a used-up plan leads to OpenAI's "Manage usage", as its guidelines ask.
  const { title, body, action, code } = describeError(failure, { kind: 'chatgpt' });
  return {
    words: `${title}. ${body}`,
    ...(code === undefined ? {} : { code }),
    ...(action?.kind === 'link' ? { link: { label: action.label, href: action.href } } : {}),
  };
}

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
  const [account] = useState(chatGptAccount);
  const [phase, setPhase] = useState<'ready' | 'signing-in' | 'checking'>('ready');
  const [who, setWho] = useState('');
  const [problem, setProblem] = useState<Outcome>();
  /** A try ended without connecting: the button comes back with focus, where the person left it. */
  const [tried, setTried] = useState(false);
  const [welcome, setWelcome] = useState(false);
  const stop = useRef<AbortController>(undefined);
  const signInButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (tried && phase === 'ready') signInButton.current?.focus();
  }, [tried, phase]);

  const connect = () => {
    const controller = new AbortController();
    stop.current = controller;
    // From the press itself: the sign-in asks the browser for OpenAI's sites before anything.
    const connecting = connectChatGpt(account, {
      connections,
      signal: controller.signal,
      onSignedIn: ({ email }) => {
        const name = email ?? 'your ChatGPT account';
        setWho(name);
        setPhase('checking');
        say(checking(name));
      },
    });
    setPhase('signing-in');
    setProblem(undefined);
    say(SIGNING_IN);
    connecting.then(
      ({ connection }) => {
        setPhase('ready');
        onConnected(connection);
        // OpenAI's notice, after the first sign-in, once the plan really is in use. It opens after
        // the step has moved focus to "Continue", so closing it goes back there.
        void settings.get('chatGptPlanNoticeShown').then(async (shown) => {
          if (shown) return;
          await settings.set('chatGptPlanNoticeShown', true);
          setWelcome(true);
        });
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
      connecting={phase !== 'ready'}
      line={CHOOSING}
      note={NOTE}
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
          <p className={styles['doing']}>{checking(who)}</p>
        ) : (
          <>
            <ChatGptButton onPress={connect} ref={signInButton} />
            {problem !== undefined && <CardProblem problem={problem} />}
          </>
        )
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
