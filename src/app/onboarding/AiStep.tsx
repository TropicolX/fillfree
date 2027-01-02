import { useEffect, useRef, useState, type ReactNode } from 'react';
import { CHATGPT_CONNECTION_ID } from '../../ai/chatgpt/connect';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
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
import { ConnectCard } from '../../ui/components/ConnectCard';
import { useLongWait } from '../../ui/components/long-wait';
import { Menu, MenuTrigger } from '../../ui/components/Menu';
import { WaitWords } from '../../ui/components/Waiting';
import { AskSheet } from './AskSheet';
import styles from './ai-step.module.css';
import { inUseWords } from './ai-words';
import { ChatGptCard } from './ChatGptCard';
import { ChromeAiCard } from './ChromeAiCard';
import desk from './desk.module.css';
import { useEnterToContinue } from './enter';
import { lockIcon } from './lock-icon';
import { OpenRouterCard } from './OpenRouterCard';
import { OwnPaper } from './OwnPaper';
import type { ResumeState } from './ResumeStep';
import { Acts, StepPage } from './StepPage';
import step from './step.module.css';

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

const toConnect = (kind: string | number) => {
  location.assign(`#/connect/${kind}`);
};

/**
 * Setup's AI step (SPEC 4.1, step 2): their plan or free models, side by side with what an AI is
 * for, an employer's question waiting for its answer (DESIGN.md section 7, "Setup on their own
 * paper"). The other ways in are a press away, and so is going on with none. ChatGPT, OpenRouter
 * and Chrome's built-in AI connect in place. Once one is connected the step says so, and “Use
 * something else” leads back to the ways. Their paper goes on filling beside it, from a resume
 * still being read and from what their AI finds in it (`aiRead`).
 *
 * `onConnected` marks the step done, as soon as something is connected, whether here or before; it
 * gets the connection when one is made on this screen.
 */
export function AiStep({
  bar,
  own,
  resume,
  connections,
  settings,
  fresh,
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
  /** The connections made on this visit to the step, here or on a connect page. */
  fresh: readonly string[];
  /** How the person's AI reading their resume is going. */
  aiRead?: AiRead;
  /** Whether it opens on the ways in, though one is connected: from Settings, to connect another. */
  startsOpen?: boolean;
  onConnected: (here?: Connection) => void;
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
  const isConnected = connected.length > 0 && showing === undefined;
  useEnterToContinue(onContinue, isConnected);

  const paper = (
    <>
      <OwnPaper
        className={desk['own']}
        profile={resume.status === 'reading' ? undefined : own}
        unsure={resume.status === 'read' ? resume.summary.unsure : undefined}
        isComing={resume.status === 'reading'}
      />
      <AskSheet className={desk['front']} />
    </>
  );
  if (unread) {
    return (
      <StepPage bar={bar} title="pick your AI." desk={paper}>
        <Trouble error={ERRORS.aiRead} step="ai" />
      </StepPage>
    );
  }

  const has = (kind: Connection['kind']) => connected.find((each) => each.kind === kind);
  const plan = connected.find(({ id }) => id === CHATGPT_CONNECTION_ID);
  const free = connected.find(({ id }) => id === FREE_CONNECTION_ID);
  /** One connected on this screen: the step says so, and is done. */
  const connectedHere = (connection: Connection) => {
    setList((shown) => [...(shown ?? []).filter(({ id }) => id !== connection.id), connection]);
    setInUse(connection);
    setShowing(undefined);
    setNews('');
    onConnected(connection);
  };
  const ways = (
    <div
      key="ways"
      className={`${styles['ways'] ?? ''} ${step['comes'] ?? ''}`}
      hidden={showing === 'others' || isConnected}
    >
      <div className={styles['cell']}>
        <ChatGptCard
          connections={connections}
          settings={settings}
          connected={plan !== undefined}
          say={setNews}
          onConnected={connectedHere}
        />
      </div>
      <div className={styles['cell']}>
        <OpenRouterCard
          connections={connections}
          connected={free !== undefined}
          say={setNews}
          onConnected={connectedHere}
        />
      </div>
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
        {connected.length === 0 ? (
          <Button variant="secondary" onPress={onWithoutAi}>
            Go on without AI
          </Button>
        ) : (
          <Button
            variant="secondary"
            onPress={() => {
              // Here only to connect another: with none wanted after all, there's nothing to stay for.
              if (startsOpen && fresh.length === 0) onContinue();
              else setShowing(undefined);
            }}
          >
            Keep the one you have
          </Button>
        )}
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
      hidden={showing !== 'others'}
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
        connections={connections}
        connected={has('chrome-ai') !== undefined}
        say={setNews}
        onConnected={connectedHere}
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
  const isJustConnected = inUse !== undefined && fresh.includes(inUse.id);
  return (
    <StepPage
      bar={bar}
      state={isConnected ? 'connected' : (showing ?? 'ways')}
      title={
        isConnected ? (
          <>
            your AI is{' '}
            <Highlighter size="setup" {...(isJustConnected ? { sweepAt: 0 as const } : {})}>
              connected.
            </Highlighter>
          </>
        ) : showing === 'others' ? (
          'other ways.'
        ) : (
          'pick your AI.'
        )
      }
      lead={
        isConnected
          ? `${inUseWords(inUse ?? connected[0])} You read every word before it goes.`
          : showing === 'others'
            ? undefined
            : 'It writes your answers and letters from your own resume. Everything else works without one.'
      }
      desk={paper}
      says={news}
      footer={
        showing === 'others' ? (
          <Button
            variant="link"
            onPress={() => {
              setShowing('ways');
            }}
          >
            Back to the first two
          </Button>
        ) : isConnected ? (
          readLine || undefined
        ) : (
          <p className={styles['private']}>
            {lockIcon}
            Your AI reads your resume once, then only what each question needs.
          </p>
        )
      }
    >
      {isConnected && (
        <Acts>
          <Button variant="primary" big onPress={onContinue}>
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
      {/* Both stay while the other shows, so neither loses what it was saying. */}
      {ways}
      {others}
    </StepPage>
  );
}
