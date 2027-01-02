import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { CHATGPT_CONNECTION_ID } from '../../ai/chatgpt/connect';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import type { Made } from '../../ai/first-to-answer';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import { aiWords } from '../../ai/error-messages';
import { PROVIDERS, type ProviderKind } from '../../ai/providers';
import { ERRORS } from '../../errors/errors';
import { ErrorCode } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { capitalized } from '../../lib/text';
import type { Profile } from '../../profiles/profile';
import type { SettingsRepository } from '../../storage/settings';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { ChatGptLogo } from '../../ui/components/ChatGptButton';
import { ConnectCard } from '../../ui/components/ConnectCard';
import { useLongWait } from '../../ui/components/long-wait';
import { Menu, MenuTrigger } from '../../ui/components/Menu';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import { WaitWords } from '../../ui/components/Waiting';
import { firstLine } from '../../writing/first-line';
import { chatGptWayIn } from '../ai-sign-in/chatgpt';
import { chromeAiWayIn } from '../ai-sign-in/chrome-ai';
import { Ended, Followed } from '../ai-sign-in/Followed';
import { openRouterWayIn } from '../ai-sign-in/openrouter';
import { useWayIn } from '../ai-sign-in/use-way-in';
import { AiDesk } from './AiDesk';
import type { Asked } from './AskSheet';
import styles from './ai-step.module.css';
import { inUseWords } from './ai-words';
import { ChromeAiCard } from './ChromeAiCard';
import { useEnterToContinue } from './enter';
import { lockIcon } from './lock-icon';
import type { ResumeState } from './ResumeStep';
import { Acts, StepPage } from './StepPage';
import step from './step.module.css';
import { WaysIn } from './WaysIn';

/** How the person's AI reading the resume for what code missed is going (SPEC 4.1, step 3). */
export type AiRead =
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'read'; filled: number }
  | { status: 'failed' };

/** Your AI's read of the resume, when it failed: it's tried again later. */
const RESUME_UNREAD = aiWords('aiResumeRead', { name: 'Your AI' });

/** What came of it: what it added is on their paper, in the colour of what they've yet to read. */
function readWords(read: AiRead): string {
  switch (read.status) {
    case 'read':
      return read.filled === 0
        ? 'Your AI read your resume too. Nothing was missing.'
        : `Your AI added ${read.filled === 1 ? 'a line' : `${String(read.filled)} lines`} to your resume. You’ll check ${read.filled === 1 ? 'it' : 'them'} in step 3.`;
    case 'failed':
      return 'Your resume’s fine. Your AI couldn’t read it this time.';
    case 'idle':
    case 'reading':
      return '';
  }
}

/** A line on their AI reading their resume, said as it starts, past a moment, and as it ends. */
function ReadLine({ read }: { read: AiRead }) {
  const isLong = useLongWait(read.status === 'reading');
  return (
    <>
      <p role="status" className={styles['read']}>
        {read.status === 'reading'
          ? isLong && <WaitWords>Your AI is reading your resume for what fillfree missed</WaitWords>
          : readWords(read)}
      </p>
      {read.status === 'failed' && <ErrorCode error={RESUME_UNREAD} step="resume" />}
    </>
  );
}

/**
 * A way in, under the provider's own name, as its connect page names it; a menu item, so it starts
 * with a capital ("Your local model server").
 */
const way = (kind: ProviderKind) => ({ id: kind, label: capitalized(PROVIDERS[kind].name) });

const LOCAL = [way('ollama'), way('lm-studio'), way('local')];
const WITH_A_KEY = [way('openai'), way('anthropic'), way('openrouter'), way('compatible')];

/**
 * Whether one just connected is what fillfree uses from here on: picked for that, unless it can't
 * answer yet, or it's Chrome's own, which only does the small tasks.
 */
export const takesOver = ({ connection, waits }: Made): boolean =>
  waits === undefined && connection.kind !== 'chrome-ai';

const toConnect = (kind: string | number) => {
  location.assign(`#/connect/${kind}`);
};

const PICK = 'pick your AI.';
const WHAT_FOR =
  'It writes your answers and letters from your own resume. Everything else works without one.';

/**
 * OpenAI's "You're using your ChatGPT plan", once, as its guidelines ask: after the first sign-in,
 * as they go on from the step.
 */
function PlanNotice({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) {
  return (
    <Dialog
      title="You’re using your ChatGPT plan"
      mark={<ChatGptLogo className={styles['mark']} />}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      dismissable={false}
    >
      <p>
        fillfree’s AI requests now use your ChatGPT plan. You can see and manage that usage in your
        ChatGPT settings.
      </p>
      <OverlayActions>
        <Button variant="primary" onPress={onClose}>
          Got it
        </Button>
      </OverlayActions>
    </Dialog>
  );
}

/**
 * Setup's AI step (SPEC 4.1, step 2): their plan or free models in one panel, side by side with what
 * an AI is for, an employer's question waiting for its answer (DESIGN.md section 7, "Pick your
 * AI"). The other ways in are a press away, and so is going on with none. Whichever is pressed is
 * followed where the choices were, and the small request that finds out whether it works has it
 * answer that question from their own resume, on the sheet. Coming back with one connected, the
 * step says so, and "Use something else" leads back to the ways. Their paper goes on filling
 * beside it, from a resume still being read and from what their AI finds in it (`aiRead`).
 *
 * `onConnected` marks the step done, as soon as something is connected, whether here or before; it
 * gets what came of it when one is made on this screen.
 */
export function AiStep({
  bar,
  own,
  resume,
  connections,
  settings,
  fresh,
  wrote,
  aiRead = { status: 'idle' },
  startsOpen = false,
  onConnected,
  onWithoutAi,
  onContinue,
  continueWords = 'Continue',
}: {
  bar: ReactNode;
  /** The profile their resume filled, as it's kept now. */
  own?: Profile | undefined;
  resume: ResumeState;
  connections: Connections;
  settings: Pick<SettingsRepository, 'get' | 'set'>;
  /** The connections made on this visit to setup, here or on a connect page. */
  fresh: readonly string[];
  /** What the newest of them wrote as it was tried, where it did. */
  wrote?: string | undefined;
  /** How the person's AI reading their resume is going. */
  aiRead?: AiRead;
  /** Whether it opens on the ways in, though one is connected: from Settings, to connect another. */
  startsOpen?: boolean;
  onConnected: (here?: Made) => void;
  onWithoutAi: () => void;
  onContinue: () => void;
  /** The way on's words: "Back to settings" when settings opened the step. */
  continueWords?: string;
}) {
  const [list, setList] = useState<readonly Connection[]>();
  /** The one fillfree uses, which the step's words are about. */
  const [inUse, setInUse] = useState<Connection>();
  const [unread, setUnread] = useState(false);
  const [news, setNews] = useState('');
  const [showing, setShowing] = useState<'ways' | 'others' | undefined>(
    startsOpen && fresh.length === 0 ? 'ways' : undefined,
  );
  const [isNoticeOpen, setNoticeOpen] = useState(false);
  // An AI connected before, here or anywhere else, means the step is done: "finish setting up"
  // shouldn't ask for one the person has.
  const markDone = useRef(onConnected);
  useEffect(() => {
    markDone.current = onConnected;
  });
  useEffect(() => {
    let shown = true;
    Promise.all([connections.connected(), connections.default()]).then(
      ([found, standing]) => {
        if (!shown) return;
        setList(found);
        setInUse(standing);
        if (found.length > 0) markDone.current();
      },
      () => {
        if (shown) setUnread(true);
      },
    );
    return () => {
      shown = false;
    };
  }, [connections]);
  const connected = list ?? [];

  const [chatGpt] = useState(chatGptWayIn);
  const [openRouter] = useState(openRouterWayIn);
  const trial = useMemo(() => firstLine(own), [own]);
  const { now, start, stop, leave } = useWayIn({
    ...{ connections, trial, say: setNews },
    onConnected: (made) => {
      const { connection } = made;
      setList((shown) => [...(shown ?? []).filter(({ id }) => id !== connection.id), connection]);
      setInUse((standing) => (takesOver(made) ? connection : (standing ?? connection)));
      setShowing(undefined);
      // The title says it, and has the keyboard.
      if (made.waits === undefined) setNews('');
      onConnected(made);
    },
  });
  const isConnected = connected.length > 0 && showing === undefined && now === undefined;
  const isJustConnected = inUse !== undefined && fresh.includes(inUse.id);

  const goOn = () => {
    if (inUse?.id !== CHATGPT_CONNECTION_ID || now !== undefined) {
      onContinue();
      return;
    }
    void settings
      .get('chatGptPlanNoticeShown')
      .catch(() => true)
      .then((shown) => {
        if (shown) onContinue();
        else setNoticeOpen(true);
      });
  };
  const noticed = () => {
    setNoticeOpen(false);
    void settings
      .set('chatGptPlanNoticeShown', true)
      .catch(() => undefined)
      .then(onContinue);
  };
  useEnterToContinue(goOn, isConnected && !isNoticeOpen);

  const asked: Asked =
    isConnected && wrote !== undefined
      ? { is: 'here', wrote, isNew: isJustConnected }
      : now?.is === 'going' && now.at > 0 && trial !== undefined
        ? { is: 'writing' }
        : { is: 'waiting' };
  const paper = <AiDesk own={own} resume={resume} asked={asked} isStill={now?.is === 'going'} />;
  if (unread) {
    return (
      <StepPage bar={bar} title={PICK} desk={paper}>
        <Trouble error={ERRORS.aiRead} step="ai" />
      </StepPage>
    );
  }

  const has = (kind: Connection['kind']) => connected.find((each) => each.kind === kind);
  const hasFree = connected.some(({ id }) => id === FREE_CONNECTION_ID);
  const withoutAi =
    connected.length === 0
      ? { words: 'Go on without AI', onPress: onWithoutAi }
      : {
          words: 'Keep the one you have',
          onPress: () => {
            leave();
            // Here only to connect another: with none wanted after all, there's nothing to stay for.
            if (startsOpen && fresh.length === 0) onContinue();
            else setShowing(undefined);
          },
        };
  const ways = (
    <div
      key="ways"
      className={`${styles['ways'] ?? ''} ${step['comes'] ?? ''}`}
      hidden={showing === 'others' || isConnected || now !== undefined}
    >
      <WaysIn
        hasPlan={connected.some(({ id }) => id === CHATGPT_CONNECTION_ID)}
        hasFree={hasFree}
        onChatGpt={() => {
          start(chatGpt);
        }}
        onOpenRouter={() => {
          start(openRouter);
        }}
      />
      <div className={styles['or']}>
        <span>Or</span>
        <Button
          variant="secondary"
          onPress={() => {
            setShowing('others');
          }}
        >
          Other ways
        </Button>
        <Button variant="secondary" onPress={withoutAi.onPress}>
          {withoutAi.words}
        </Button>
      </div>
    </div>
  );
  const gemini = has('gemini');
  const local = connected.find(({ kind }) => PROVIDERS[kind].local && kind !== 'chrome-ai');
  const keyed = connected.find(
    ({ id, kind }) => id !== FREE_CONNECTION_ID && WITH_A_KEY.some((each) => each.id === kind),
  );
  const others = (
    <div
      key="others"
      className={`${styles['few'] ?? ''} ${step['comes'] ?? ''}`}
      hidden={showing !== 'others' || now !== undefined}
    >
      <ConnectCard
        small
        title="A free Gemini key"
        // What Google's free tier does with what it's sent is its cost, so its line says it, before
        // the button. The key's page says it whole, and what to do about it, before one is pasted.
        line="Make one on Google’s page and paste it here. Google may use what you send."
        look={gemini === undefined ? 'open' : 'connected'}
        inUse="with your key"
        action={
          <Button
            variant="secondary"
            onPress={() => {
              toConnect('gemini');
            }}
          >
            Use a Gemini key
          </Button>
        }
      />
      <ChromeAiCard
        // Chrome may have dropped the model since it was tried, as it does when space runs low:
        // looked at again, so the card never offers a try that can't work.
        key={now?.is}
        connected={has('chrome-ai') !== undefined}
        onUse={(isHere) => {
          start(chromeAiWayIn(isHere));
        }}
      />
      <ConnectCard
        small
        title="A model on this computer"
        line="For Ollama, LM Studio and others."
        look={local === undefined ? 'open' : 'connected'}
        inUse={local?.model}
        action={
          <MenuTrigger>
            <Button variant="secondary">Connect it</Button>
            <Menu label="A model on this computer" items={LOCAL} onAction={toConnect} />
          </MenuTrigger>
        }
      />
      <ConnectCard
        small
        title="Your own key"
        line="From OpenAI, Anthropic or another company."
        look={keyed === undefined ? 'open' : 'connected'}
        inUse={keyed === undefined ? undefined : capitalized(PROVIDERS[keyed.kind].name)}
        action={
          <MenuTrigger>
            <Button variant="secondary">Paste a key</Button>
            <Menu label="Your own key" items={WITH_A_KEY} onAction={toConnect} />
          </MenuTrigger>
        }
      />
    </div>
  );

  const readLine = aiRead.status !== 'idle' && <ReadLine read={aiRead} />;
  const at = ((): { state: string; title: ReactNode; lead?: ReactNode; footer?: ReactNode } => {
    if (now?.is === 'going') {
      const title = now.way.steps[now.at]?.title ?? PICK;
      return { state: title, title };
    }
    if (now?.is === 'ended') {
      // Signed in, they've nothing to pick: what's left is its to do.
      if (now.isKept) return { state: 'kept', title: 'you’re in.' };
      const hasElsewhere = now.ending.ways.some((way) => 'does' in way && way.does === 'elsewhere');
      return {
        ...{ state: 'ended', title: PICK, lead: WHAT_FOR },
        footer: (
          <div className={styles['or']}>
            {!hasElsewhere && (
              <Button variant="link" onPress={leave}>
                Pick another way
              </Button>
            )}
            <Button variant="link" onPress={withoutAi.onPress}>
              {withoutAi.words}
            </Button>
          </div>
        ),
      };
    }
    if (isConnected) {
      return {
        state: 'connected',
        title: isJustConnected ? (
          <>
            it{' '}
            <Highlighter size="setup" sweepAt={0}>
              works.
            </Highlighter>
          </>
        ) : (
          <>
            your AI is <Highlighter size="setup">connected.</Highlighter>
          </>
        ),
        lead: `${inUseWords(inUse ?? connected[0])} You read every word before it goes.`,
        footer: readLine || undefined,
      };
    }
    if (showing === 'others') {
      return {
        ...{ state: 'others', title: 'other ways.' },
        footer: (
          <Button
            variant="link"
            onPress={() => {
              setShowing('ways');
            }}
          >
            Back to the first two
          </Button>
        ),
      };
    }
    return {
      ...{ state: 'ways', title: PICK, lead: WHAT_FOR },
      footer: (
        <p className={styles['private']}>
          {lockIcon}
          Your AI reads your resume once, then only what each question needs.
        </p>
      ),
    };
  })();
  return (
    <StepPage bar={bar} {...at} desk={paper} says={news}>
      {now?.is === 'going' && <Followed now={now} size="step" onStop={stop} />}
      {now?.is === 'ended' && (
        <Ended
          now={now}
          size="step"
          step="ai"
          on={{
            again: () => {
              start(now.way);
            },
            account: () => {
              start(now.way);
            },
            elsewhere: () => {
              if (now.isKept) setShowing('ways');
              leave();
            },
            'go-on': goOn,
            ...(hasFree
              ? {}
              : {
                  free: () => {
                    start(openRouter);
                  },
                }),
          }}
        />
      )}
      {isConnected && (
        <Acts>
          <Button variant="primary" big onPress={goOn}>
            {continueWords}
          </Button>
          <Button
            variant="link"
            big
            onPress={() => {
              setShowing('ways');
            }}
          >
            Use something else
          </Button>
        </Acts>
      )}
      {asked.is === 'here' && (
        // On the sheet, where there's room for one; here for a narrow window and a screen reader.
        <p className={styles['wrote']}>
          <span>Written from your resume: </span>“{asked.wrote}”
        </p>
      )}
      {/* Both stay while the other shows, so neither loses what it was saying. */}
      {ways}
      {others}
      <PlanNotice isOpen={isNoticeOpen} onClose={noticed} />
    </StepPage>
  );
}
