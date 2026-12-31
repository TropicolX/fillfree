import { useEffect, useRef, useState } from 'react';
import {
  browserLanguageModel,
  chromeAiStatus,
  downloadChromeAi,
  type Availability,
} from '../../ai/adapters/chrome-ai';
import type { Connection } from '../../ai/connection';
import {
  DEFAULT_CAPABILITIES,
  providerFor,
  testConnection,
  type Connections,
} from '../../ai/connections';
import { describeError } from '../../ai/error-messages';
import { toProviderError } from '../../ai/errors';
import { Button } from '../../ui/components/Button';
import { ConnectCard, type ConnectShape } from '../../ui/components/ConnectCard';
import { Value } from '../../ui/components/OneForYou';
import { Progress, type StepState } from '../../ui/components/Progress';
import { Whole } from '../../ui/components/Whole';
import styles from './ai-step.module.css';
import type { Outcome } from '../ai-sign-in/use-sign-in';
import { CardProblem } from './CardProblem';
import { MoreInfo } from './MoreInfo';

type Status = Availability | 'unsupported' | 'checking';

const TITLE = 'Chrome’s built-in AI';
const LINE = 'Free, on this computer, for small tasks.';
const SEGMENTS = 10;

/** A download's progress as the progress segments draw it. */
const segments = (fraction: number): StepState[] =>
  Array.from({ length: SEGMENTS }, (_, index) =>
    index < Math.floor(fraction * SEGMENTS)
      ? 'done'
      : index === Math.floor(fraction * SEGMENTS)
        ? 'current'
        : 'upcoming',
  );

/** Tries the model with one small request and saves the connection once it has answered. */
async function connectHere(connections: Pick<Connections, 'save'>): Promise<Connection> {
  const connection: Connection = {
    id: 'chrome-ai',
    kind: 'chrome-ai',
    model: 'gemini-nano',
    capabilities: DEFAULT_CAPABILITIES['chrome-ai'],
  };
  const provider = await providerFor(connection, {
    secrets: { get: () => Promise.resolve(undefined) },
    languageModel: browserLanguageModel(),
  });
  await testConnection(provider);
  await connections.save(connection);
  return connection;
}

/**
 * Chrome's built-in AI, in place on the AI step (SPEC 2.3, provider 3, and 4.1's detection): what
 * fillfree found on this computer, said plainly, with what it needs a press away when it can't
 * run; one press to try it where it's ready, or to download it, follow the download and then try
 * it, where it isn't yet. It's a bonus: fillfree gives it only small tasks. `say` reads each
 * change aloud.
 */
export function ChromeAiCard({
  connections,
  connected,
  celebrate,
  onConnected,
  say,
  place = {},
}: {
  connections: Pick<Connections, 'save'>;
  connected: boolean;
  /** Connected just now, on this visit: the card plays the medium moment. */
  celebrate: boolean;
  onConnected: (connection: Connection) => void;
  say: (words: string) => void;
  /** Where it sits: a row of the list of other ways in, under its title, or a card of its own. */
  place?: { shape?: ConnectShape; level?: 2 | 3 };
}) {
  const [status, setStatus] = useState<Status>('checking');
  /** How much of the download is in, while the card follows it. */
  const [loaded, setLoaded] = useState<number>();
  const [trying, setTrying] = useState(false);
  const [problem, setProblem] = useState<Outcome>();
  const button = useRef<HTMLButtonElement>(null);
  const [tried, setTried] = useState(false);
  useEffect(() => {
    let shown = true;
    void chromeAiStatus(browserLanguageModel()).then((found) => {
      if (shown) setStatus(found);
    });
    return () => {
      shown = false;
    };
  }, []);
  useEffect(() => {
    if (tried && !trying && loaded === undefined) button.current?.focus();
  }, [tried, trying, loaded]);

  const fail = (error: unknown) => {
    const { title, body, code } = describeError(toProviderError(error), { kind: 'chrome-ai' });
    setProblem({ words: `${title}. ${body}`, ...(code === undefined ? {} : { code }) });
    say(`${title}. ${body}`);
    setTried(true);
    // Chrome may have dropped the model since (it does when space runs low): ask again, so the
    // card offers the download or says it can't run, not a try that can't work.
    void chromeAiStatus(browserLanguageModel()).then(setStatus);
  };
  const tryIt = () => {
    setTrying(true);
    setProblem(undefined);
    say('Trying it on this computer.');
    connectHere(connections).then(
      (connection) => {
        setTrying(false);
        onConnected(connection);
      },
      (error: unknown) => {
        setTrying(false);
        fail(error);
      },
    );
  };
  const download = () => {
    const api = browserLanguageModel();
    if (!api) return;
    setProblem(undefined);
    setLoaded(0);
    say('Downloading it to this computer.');
    // Chrome starts a download only while handling the person's press, so this comes first.
    downloadChromeAi(api, setLoaded).then(
      () => {
        setLoaded(undefined);
        setStatus('available');
        tryIt();
      },
      (error: unknown) => {
        setLoaded(undefined);
        fail(error);
      },
    );
  };

  if (connected) {
    return (
      <ConnectCard
        {...place}
        title={TITLE}
        line={LINE}
        look="connected"
        inUse="on this computer"
        celebrate={celebrate}
      />
    );
  }
  if (status === 'unsupported') {
    return (
      <ConnectCard
        {...place}
        title={TITLE}
        look="unavailable"
        line="It’s only in Google Chrome. fillfree checked for you."
        note={
          <MoreInfo label="Where it runs">
            Google Chrome 138 or later, on Windows, macOS, Linux or a Chromebook Plus. Chrome on
            phones doesn’t have it, Microsoft Edge has only a preview behind a flag, and Firefox has
            none.
          </MoreInfo>
        }
      />
    );
  }
  if (status === 'unavailable') {
    return (
      <ConnectCard
        {...place}
        title={TITLE}
        look="unavailable"
        line="This computer can’t run it. fillfree checked for you."
        note={
          <MoreInfo label="What it needs">
            Windows 10 or 11, macOS 13 or later, Linux or a Chromebook Plus; 22 GB free on the drive
            with your Chrome profile; and a graphics card with over 4 GB of memory, or 16 GB of RAM
            and 4 CPU cores. <Whole>On-device</Whole> AI has to be on in Chrome’s settings, under AI
            innovations, and the first download needs an unmetered connection.{' '}
            <Value>chrome://on-device-internals</Value> shows where this computer stands.
          </MoreInfo>
        }
      />
    );
  }
  if (status === 'checking') {
    return (
      <ConnectCard {...place} title={TITLE} line="Checking whether this computer can run it." />
    );
  }
  return (
    <ConnectCard
      {...place}
      title={TITLE}
      line={status === 'available' ? LINE : `${LINE} Chrome downloads it to this computer once.`}
      action={
        loaded !== undefined ? (
          <div className={styles['following']}>
            <Progress
              // Once it's all here, Chrome still unpacks it before it can answer.
              headline={loaded < 1 ? 'Downloading.' : 'Getting it ready.'}
              detail={
                loaded < 1
                  ? `${String(Math.round(loaded * 100))}% of Chrome’s built-in AI.`
                  : 'Chrome is unpacking it. This can take a minute.'
              }
              segments={segments(loaded)}
            />
          </div>
        ) : trying ? (
          <p className={styles['doing']}>Trying it on this computer.</p>
        ) : (
          <>
            <Button
              variant="secondary"
              onPress={status === 'available' ? tryIt : download}
              ref={button}
            >
              {status === 'available'
                ? 'Use it'
                : status === 'downloadable'
                  ? 'Download it'
                  : 'Follow the download'}
            </Button>
            {problem !== undefined && <CardProblem problem={problem} />}
          </>
        )
      }
    />
  );
}
