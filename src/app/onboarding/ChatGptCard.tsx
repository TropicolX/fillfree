import { useEffect, useRef, useState } from 'react';
import { SignInError } from '../../ai/chatgpt/authorize';
import { chatGptAccount } from '../../ai/chatgpt/browser-account';
import { connectChatGpt } from '../../ai/chatgpt/connect';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import { describeError } from '../../ai/error-messages';
import { toProviderError } from '../../ai/errors';
import type { SettingsRepository } from '../../storage/settings';
import { Button } from '../../ui/components/Button';
import { ChatGptButton, ChatGptLogo } from '../../ui/components/ChatGptButton';
import { ConnectCard } from '../../ui/components/ConnectCard';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import styles from './ai-step.module.css';

const TITLE = 'Your ChatGPT plan';
/** What it is, once it's the AI in use. */
const LINE = 'Uses the Plus or Pro plan you already pay for.';
/** While it's a choice, its line starts with who it's for: the step's rule, on the card it names. */
const CHOOSING = (
  <>
    <strong>Paying for ChatGPT?</strong> Use the Plus or Pro plan you already have.
  </>
);
const SIGNING_IN = "Finish signing in on OpenAI's page, in the tab fillfree opened.";
const checking = (who: string) => `Signed in as ${who}. Checking your plan's models.`;

/** Why a try didn't connect: its words, quiet when it was the person's own choice, and a link. */
interface Outcome {
  words: string;
  quiet?: boolean;
  link?: { label: string; href: string };
}

/** What went wrong, in the person's words, or nothing when they stopped it themselves. */
function outcomeOf(error: unknown): Outcome | undefined {
  const failure = toProviderError(error);
  if (failure.kind === 'cancelled') return undefined;
  if (failure instanceof SignInError) {
    switch (failure.reason) {
      case 'no-access':
        return {
          words: 'Your browser asks before fillfree talks to OpenAI. Try again, and choose Allow.',
        };
      case 'denied':
        return {
          words: 'Nothing was connected. You can try again whenever you like.',
          quiet: true,
        };
      case 'no-plan':
        return {
          words:
            'This ChatGPT account has no Plus or Pro plan fillfree can use. Sign in with the one that does.',
        };
      // Trying again is the way for each: an unregistered client registers anew on the next try.
      case 'failed':
      case 'signed-out':
      case 'unregistered':
        return {
          words:
            "The sign-in didn't finish. Try again. If it keeps happening, OpenAI may be having trouble.",
        };
    }
  }
  // The AI layer's words, so a used-up plan leads to OpenAI's "Manage usage", as its guidelines ask.
  const { title, body, action } = describeError(failure, { kind: 'chatgpt' });
  return {
    words: `${title}. ${body}`,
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
  celebrate,
  onConnected,
  say,
}: {
  connections: Connections;
  settings: Pick<SettingsRepository, 'get' | 'set'>;
  connected: boolean;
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
      inUse="on your ChatGPT plan"
      celebrate={celebrate}
    />
  ) : (
    <ConnectCard
      title={TITLE}
      line={CHOOSING}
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
            {problem !== undefined && (
              <p className={styles['problem']} data-quiet={problem.quiet}>
                {problem.words}
                {problem.link !== undefined && (
                  <>
                    {' '}
                    <a href={problem.link.href} target="_blank" rel="noreferrer">
                      {problem.link.label}
                    </a>
                  </>
                )}
              </p>
            )}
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
        title="You're using your ChatGPT plan"
        mark={<ChatGptLogo className={styles['mark']} />}
        isOpen={welcome}
        onOpenChange={setWelcome}
        dismissable={false}
      >
        <p>
          fillfree&apos;s AI requests now use your ChatGPT plan. You can see and manage that usage
          in your ChatGPT settings.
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
