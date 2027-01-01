import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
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
import type { SettingsRepository } from '../../storage/settings';
import { Button } from '../../ui/components/Button';
import { ConnectCard } from '../../ui/components/ConnectCard';
import { Menu, MenuTrigger, type MenuGroup } from '../../ui/components/Menu';
import styles from './ai-step.module.css';
import { ChatGptCard } from './ChatGptCard';
import { ChromeAiCard } from './ChromeAiCard';
import { useEnterToContinue } from './enter';
import { OpenRouterCard } from './OpenRouterCard';

const CHROME = 'Chrome’s built-in AI';

/** Whether a connection has a card of its own among the four, rather than one after them. */
const hasItsOwnCard = ({ id, kind }: Connection) =>
  kind === 'chatgpt' || kind === 'gemini' || kind === 'chrome-ai' || id === FREE_CONNECTION_ID;

/** A connection made another way, such as with a pasted key, on a card after the others. */
const OTHER_CARDS: Readonly<Record<Connection['kind'], { title: string; inUse: string }>> = {
  ollama: { title: 'Ollama', inUse: 'on this computer' },
  'lm-studio': { title: 'LM Studio', inUse: 'on this computer' },
  local: { title: 'Your local model server', inUse: 'on this computer' },
  compatible: { title: 'Your endpoint', inUse: 'at its address' },
  openai: { title: 'Your OpenAI key', inUse: 'with your key' },
  anthropic: { title: 'Your Anthropic key', inUse: 'with your key' },
  openrouter: { title: 'Your OpenRouter key', inUse: 'with your key' },
  // These have cards of their own; the entries keep the table whole.
  chatgpt: { title: 'Your ChatGPT plan', inUse: 'on your ChatGPT plan' },
  gemini: { title: 'A free Gemini key', inUse: 'with your key' },
  'chrome-ai': { title: CHROME, inUse: 'on this computer' },
};

/** A way in, in its place on the step, and whether it's the person's now. */
interface Way {
  key: string;
  chosen: boolean;
  /** Whether they'd connected it and its sign-in isn't here, as after a restore. */
  isSignedOut?: boolean;
  card: ReactNode;
}

/**
 * A way in after the two the step leads with: a row of the list under its title. Chosen while the
 * others are folded away, that title is gone too, so its own heading is the step's next level.
 */
const row = (alone: boolean) => ({ shape: 'row', level: alone ? 2 : 3 }) as const;

/** How the person's AI reading the resume for what code missed is going (SPEC 4.1, step 3). */
export type AiRead =
  | { status: 'idle' }
  | { status: 'reading' }
  | { status: 'read'; filled: number }
  | { status: 'failed' };

/** Your AI's read of the resume, when it failed: it's tried again later. */
const RESUME_UNREAD = aiWords('aiResumeRead', { name: 'Your AI' });

/** What the step says about it, in a line under the cards. */
function readWords(read: AiRead): string {
  switch (read.status) {
    case 'idle':
      return '';
    case 'reading':
      return 'Your AI is reading your resume for what fillfree missed.';
    case 'read':
      return read.filled === 0
        ? 'Your AI read your resume. There was nothing more to fill in.'
        : read.filled === 1
          ? 'Your AI filled in 1 part of your profile. You’ll check it in step 3.'
          : `Your AI filled in ${String(read.filled)} parts of your profile. You’ll check them in step 3.`;
    case 'failed': {
      const { title, body } = RESUME_UNREAD;
      return `${title}. ${body}`;
    }
  }
}

/**
 * A way in, under the provider's own name, as its connect page names it; a menu item, so it starts
 * with a capital ("Your local model server").
 */
const way = (kind: ProviderKind) => ({ id: kind, label: capitalized(PROVIDERS[kind].name) });

/** The other ways in, grouped as SPEC 2.3 groups them: providers 4 and 5. */
const MORE_WAYS: readonly MenuGroup[] = [
  {
    title: 'A model on this computer',
    items: [way('ollama'), way('lm-studio'), way('local')],
  },
  {
    title: 'Your own key',
    items: [way('openai'), way('anthropic'), way('gemini'), way('openrouter'), way('compatible')],
  },
];

/**
 * Onboarding's AI step (SPEC 4.1, step 2): the ways in, in SPEC 2.3's order, each with one plain
 * line. The two it recommends lead, side by side, the answers to one question: the person's
 * ChatGPT plan, or else OpenRouter's free models. The others are a list under them, folded under
 * "Other ways to connect" until it's pressed: a free Gemini key, Chrome's built-in AI, and "More
 * ways" to the other connect pages. ChatGPT, OpenRouter and Chrome's built-in AI connect in place.
 * The way on is "No AI for now?", what still works and "Go on without AI" until something is
 * connected, and "Continue" once it is, in the same place. `onConnected` marks the step done, as soon as something is connected, whether here or
 * before; it gets the connection when one is made on this screen. Cards
 * for what's `fresh`, connected on this visit, play SPEC 4.1's medium moment. Under the cards, a
 * line says what the person's AI is doing with their resume (`aiRead`).
 */
export function AiStep({
  connections,
  settings,
  fresh,
  aiRead = { status: 'idle' },
  onConnected,
  onWithoutAi,
  onContinue,
  continueWords = 'Continue',
}: {
  connections: Connections;
  settings: Pick<SettingsRepository, 'get' | 'set'>;
  /** The connections made on this visit to the step, here or on a connect page. */
  fresh: readonly string[];
  /** How the person's AI reading their resume is going. */
  aiRead?: AiRead;
  onConnected: (here?: Connection) => void;
  onWithoutAi: () => void;
  onContinue: () => void;
  /** The way on's words: "Back to settings" when settings opened the step. */
  continueWords?: string;
}) {
  const [list, setList] = useState<readonly Connection[]>();
  const [unread, setUnread] = useState(false);
  /** The ones they'd connected whose key or sign-in isn't here, by their ids. */
  const [signedOut, setSignedOut] = useState<ReadonlySet<string>>(new Set());
  const [news, setNews] = useState('');
  // Once an AI is connected, the ways not chosen fold away under "Use a different AI".
  const [othersOpen, setOthersOpen] = useState(false);
  // The ways after the two it leads with, a press away (DESIGN 6, "The AI step asks one question
  // first").
  const [listOpen, setListOpen] = useState(false);
  const grid = useId();
  const listId = useId();
  /** Connected on this screen just now: "Continue" takes focus from the card that did it. */
  const [justConnected, setJustConnected] = useState(false);
  const continueButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (justConnected) continueButton.current?.focus();
  }, [justConnected]);
  // An AI connected before, here or anywhere else, means the step is done: "finish setting up"
  // shouldn't ask for one the person has.
  const markDone = useRef(onConnected);
  useEffect(() => {
    markDone.current = onConnected;
  });
  useEffect(() => {
    let shown = true;
    Promise.all([connections.connected(), connections.list()]).then(
      ([found, all]) => {
        if (!shown) return;
        const here = new Set(found.map(({ id }) => id));
        setSignedOut(new Set(all.map(({ id }) => id).filter((id) => !here.has(id))));
        setList(found);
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
  const any = connected.length > 0;
  useEnterToContinue(onContinue, any);
  if (unread) return <Trouble page error={ERRORS.aiRead} step="ai" />;
  // The connections take a moment to read, and a card that changes as they arrive would jump.
  if (list === undefined) return null;
  const has = (kind: Connection['kind']) =>
    connected.some((connection) => connection.kind === kind);
  /** A card connected on this screen: it shows, the step is done, and "Continue" takes focus. */
  const connectedHere = (connection: Connection, news: string) => {
    setList((shown) => [...(shown ?? []).filter(({ id }) => id !== connection.id), connection]);
    setJustConnected(true);
    setNews(news);
    onConnected(connection);
  };

  // Once something is connected, it leads, and the ways not chosen fold away until asked for. One
  // of theirs that's signed out stays, as "Sign in again" in Settings leads here.
  const folded = any && !othersOpen;
  // The ways in, in SPEC 2.3's order, each with whether it's the person's now: first the two it
  // recommends, the plan they pay for or else free models, then the others, a list under them.
  const lead: Way[] = [
    {
      key: 'chatgpt',
      chosen: has('chatgpt'),
      isSignedOut: signedOut.has(CHATGPT_CONNECTION_ID),
      card: (
        <ChatGptCard
          connections={connections}
          settings={settings}
          connected={has('chatgpt')}
          beside={!folded}
          celebrate={fresh.includes(CHATGPT_CONNECTION_ID)}
          say={setNews}
          onConnected={(connection) => {
            connectedHere(connection, 'ChatGPT connected. fillfree is using your plan.');
          }}
        />
      ),
    },
    {
      key: 'openrouter',
      chosen: connected.some(({ id }) => id === FREE_CONNECTION_ID),
      isSignedOut: signedOut.has(FREE_CONNECTION_ID),
      card: (
        <OpenRouterCard
          connections={connections}
          connected={connected.some(({ id }) => id === FREE_CONNECTION_ID)}
          beside={!folded}
          celebrate={fresh.includes(FREE_CONNECTION_ID)}
          say={setNews}
          onConnected={(connection) => {
            connectedHere(connection, 'OpenRouter connected. fillfree is using its free models.');
          }}
        />
      ),
    },
  ];
  const others: Way[] = [
    {
      key: 'gemini',
      chosen: has('gemini'),
      card: (
        <ConnectCard
          {...row(folded && has('gemini'))}
          title="A free Gemini key"
          // What Google's free tier does with what it's sent is its cost, so its line says it,
          // before the button. The key's page says it whole, and what to do about it, before a
          // key is pasted.
          line="Free from Google, which may use what you send."
          look={has('gemini') ? 'connected' : 'open'}
          inUse="with your key"
          celebrate={fresh.includes('gemini')}
          action={
            <Button
              variant="secondary"
              onPress={() => {
                location.assign('#/connect/gemini');
              }}
            >
              Set it up
            </Button>
          }
        />
      ),
    },
    {
      key: 'chrome-ai',
      chosen: has('chrome-ai'),
      card: (
        <ChromeAiCard
          place={row(folded && has('chrome-ai'))}
          connections={connections}
          connected={has('chrome-ai')}
          celebrate={fresh.includes('chrome-ai')}
          say={setNews}
          onConnected={(connection) => {
            connectedHere(
              connection,
              'Chrome’s built-in AI connected. fillfree gives it small tasks.',
            );
          }}
        />
      ),
    },
    ...connected
      .filter((connection) => !hasItsOwnCard(connection))
      .map((connection) => {
        const { title, inUse } = OTHER_CARDS[connection.kind];
        return {
          key: connection.id,
          chosen: true,
          card: (
            <ConnectCard
              {...row(folded)}
              title={title}
              line={`The model ${connection.model}`}
              look="connected"
              inUse={inUse}
              celebrate={fresh.includes(connection.id)}
            />
          ),
        };
      }),
    {
      key: 'more',
      chosen: false,
      card: (
        // The ways in for fewer people, under one button.
        <ConnectCard
          {...row(false)}
          title="More ways"
          line="A model on this computer, or your own key."
          look="quiet"
          action={
            <MenuTrigger>
              <Button variant="secondary">Choose one</Button>
              <Menu
                label="More ways to connect an AI"
                items={MORE_WAYS}
                onAction={(kind) => {
                  location.assign(`#/connect/${kind}`);
                }}
              />
            </MenuTrigger>
          }
        />
      ),
    },
  ];
  // The others show once asked for, and always where the one in use is among them, which is then
  // under their own title as before.
  const otherInUse = others.some(({ chosen }) => chosen);
  const listShown = listOpen || otherInUse;
  // Each way keeps its place, folded or not, so none is drawn afresh and loses what it was saying,
  // such as ChatGPT's notice on the plan it's using.
  const place =
    (other: boolean) =>
    ({ key, chosen, isSignedOut = false, card }: Way) => (
      <div
        key={key}
        className={styles['cell']}
        hidden={(folded && !chosen && !isSignedOut) || (other && !listShown)}
      >
        {card}
      </div>
    );

  return (
    <>
      <div id={grid} className={styles['ways']} data-folded={folded ? '' : undefined}>
        <div className={styles['lead']}>{lead.map(place(false))}</div>
        <div id={listId} className={styles['others']}>
          {/* The rest a press away, on a line under the two answers. Where the one in use is
              among the rest, they show under their own title. */}
          {otherInUse ? (
            <h2 className={styles['othersTitle']} hidden={folded}>
              Other ways
            </h2>
          ) : (
            <div className={styles['fold']} hidden={folded}>
              <h2 className={styles['foldTitle']}>
                <Button
                  variant="link"
                  aria-expanded={listOpen}
                  aria-controls={listId}
                  onPress={() => {
                    setListOpen((open) => !open);
                  }}
                >
                  Other ways to connect
                </Button>
              </h2>
            </div>
          )}
          {others.map(place(true))}
        </div>
      </div>
      {aiRead.status !== 'idle' && (
        <div className={styles['read']}>
          <p className={styles['reading']}>{readWords(aiRead)}</p>
          {aiRead.status === 'failed' && <ErrorCode error={RESUME_UNREAD} step="resume" />}
        </div>
      )}
      {!any && (
        <div className={styles['actions']}>
          {/* No AI is a way on too, saying what still works (SPEC 4.1, step 3). */}
          <p className={styles['without']}>
            <strong>No AI for now?</strong> fillfree still fills everything it knows and asks you
            the rest.{' '}
            <Button variant="link" inLine onPress={onWithoutAi}>
              Go on without AI
            </Button>
          </p>
        </div>
      )}
      {any && (
        <div className={styles['actions']}>
          <Button variant="primary" onPress={onContinue} ref={continueButton}>
            {continueWords}
          </Button>
          <Button
            variant="link"
            aria-expanded={othersOpen}
            aria-controls={grid}
            onPress={() => {
              setOthersOpen((open) => !open);
            }}
          >
            Use a different AI
          </Button>
        </div>
      )}
      <p role="status" className={styles['spoken']}>
        {news}
      </p>
      {/* Its own region, so a connection's words and the reading's don't cut each other off. */}
      <p role="status" className={styles['spoken']}>
        {readWords(aiRead)}
      </p>
    </>
  );
}
