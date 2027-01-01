import { useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Button as IconButton } from 'react-aria-components';
import { ERRORS, type ErrorEntry } from '../../errors/errors';
import { ErrorCode, ShownAt, type Shown } from '../../errors/Failure';
import { Button } from './Button';
import {
  installSpeech,
  listen,
  type Hearing,
  type Problem,
  type RecognitionClass,
} from '../../speech/hear';
import styles from './say-it.module.css';
import { WaitWords } from './Waiting';

/**
 * What went wrong, and what to do, in the person's words, with a code where the browser or its
 * speech service failed. A microphone they blocked, nothing said, and no microphone at all are
 * theirs, with no code.
 */
const PROBLEMS: Record<Problem | 'install', Pick<ErrorEntry, 'words'> & { code?: string }> = {
  'not-allowed': {
    words:
      'fillfree can’t use the microphone. Allow it for fillfree in your browser’s settings, or type it.',
  },
  service: ERRORS.speechRefused,
  'no-speech': { words: 'Didn’t catch anything. Try again, or type it.' },
  'no-microphone': { words: 'No microphone found. Type it instead.' },
  network: ERRORS.speechUnreached,
  other: ERRORS.speechFailed,
  install: ERRORS.speechPackMissing,
};

/** What fillfree keeps of what they say, said while it listens. */
export const KEPT = 'fillfree keeps your words, never the sound.';

/** What went wrong, said as it happens, and its code under it where it has one. */
function ProblemLine({
  problem: { words, code },
  at,
}: {
  problem: Pick<ErrorEntry, 'words'> & { code?: string };
  at: Shown;
}) {
  return (
    <>
      <p role="alert" className={styles['problem']}>
        {words}
      </p>
      {code !== undefined && <ErrorCode error={{ code }} {...at} />}
    </>
  );
}

/** What a refused microphone says where it can be allowed elsewhere (`Speech.allow`). */
const ALLOW_ELSEWHERE =
  'fillfree can’t use the microphone here yet. Allow it once in Settings, or type it.';

/** Where the person would be heard, said before anything listens. */
function askWords(hearing: Hearing): string {
  if (hearing.kind === 'download') {
    return 'Chrome can hear you on this device, after a one-time download of about 60 MB.';
  }
  if (hearing.kind === 'cloud') {
    const browser = hearing.by === 'Microsoft' ? 'Edge' : 'Chrome';
    return `${browser} turns what you say into words on ${hearing.by}’s servers.`;
  }
  return '';
}

const micIcon = (
  <svg className={styles['icon']} viewBox="0 0 24 24" aria-hidden="true">
    <rect x="9" y="3" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21" />
  </svg>
);

type State =
  | { now: 'idle' }
  /** The first press: where they'd be heard, before anything listens. */
  | { now: 'asking' }
  | { now: 'downloading' }
  | { now: 'listening' }
  | { now: 'problem'; problem: Problem | 'install' };

/**
 * Speech for a box: the browser's recognition and where it would hear, and the person's yes to
 * that. Whoever shows the box keeps the yes, so it holds for the visit: a box shown again doesn't
 * ask again.
 */
export interface Speech {
  Class: RecognitionClass;
  hearing: Hearing;
  /** They've said yes on this visit, to the download or to a company's servers. */
  agreed: boolean;
  /** They say yes to a company's servers, or the download they said yes to is done. */
  onAgreed: () => void;
  /**
   * Where the browser refuses the microphone here and it can be allowed elsewhere, as Chrome's
   * side panel can't ask but a fillfree tab can: opens that place (Settings' "Microphone").
   */
  allow?: () => void;
}

/** Its button, and what it says under the box, for whoever lays out the box to place. */
export interface SayItParts {
  /** "Say it", or "Stop" while it listens; nothing without speech. */
  trigger: ReactNode;
  /** Where they'd be heard, what's happening, or what went wrong; nothing without speech. */
  states: ReactNode;
}

/** Its parts one under the other, where nothing lays them out. */
const stacked = ({ trigger, states }: SayItParts) => (
  <div className={styles['say']}>
    {trigger}
    {states}
  </div>
);

/**
 * "Say it" (SPEC 4.14's "talk instead of type"), beside a box the person can type in: their words
 * go into it as they're heard, after anything they typed. It hears on this device where it can.
 * Where it can only after a download, or only on a company's servers, the first press says so and
 * waits for a yes; nothing listens before. Typing always works, and without speech there's no
 * button at all. Its button and what it says come as two parts (`children`), so a card can set the
 * button on the box's own line and what it says under it. With `look="icon"` the button is the
 * microphone alone, named for screen readers, for inside a box's end where its words won't fit.
 */
export function SayIt({
  speech,
  value,
  onChange,
  onType,
  look = 'words',
  prominent = false,
  isDisabled = false,
  children = stacked,
}: {
  /** The browser's recognition, where it would hear and the yes; or nothing where it can't. */
  speech: Speech | undefined;
  /** What's in the box now, which the words are added after. */
  value: string;
  onChange: (value: string) => void;
  /** The person would rather type: the box takes focus. */
  onType: () => void;
  look?: 'words' | 'icon';
  /**
   * The step's main way in, so "Say it" is its primary button (DESIGN 6's story card: "the big
   * button"). "Stop" stays a secondary one, as its red mark reads poorly on the primary colour.
   */
  prominent?: boolean;
  /**
   * While the box's words are going in: it stops listening and can't be pressed, so nothing heard
   * then rewrites what went in.
   */
  isDisabled?: boolean;
  children?: (parts: SayItParts) => ReactNode;
}) {
  const [state, setState] = useState<State>({ now: 'idle' });
  const stopping = useRef<() => void>(undefined);
  const firstChoice = useRef<HTMLButtonElement>(null);
  // What it last put in the box while listening. Anything else there means the person typed: their
  // typing takes over, and listening stops, so their words are never written over.
  const ours = useRef<string>(undefined);
  // The listening now, if any. A stopped one's late results and end belong to it alone: they never
  // reach the box or the listening after it.
  const session = useRef<object>(undefined);
  // Whether the card is still there: a download that finishes after it's gone starts nothing.
  const alive = useRef(false);
  // The box as it is now, for listening that starts after a wait, such as a download, during which
  // the person may have typed.
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  });
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      stopping.current?.();
    };
  }, []);
  useEffect(() => {
    if (ours.current !== undefined && value !== ours.current) stopping.current?.();
  }, [value]);
  // Whether the box's words are going in, for a listening that would start after a wait.
  const disabled = useRef(isDisabled);
  useEffect(() => {
    disabled.current = isDisabled;
    if (isDisabled) stopping.current?.();
  }, [isDisabled]);
  useEffect(() => {
    if (state.now === 'asking') firstChoice.current?.focus();
  }, [state.now]);
  // What it says shows under the box, which can be past the foot of a card that scrolls: it comes
  // into view as it's said, so "Listening…" is never out of sight while it listens. One of the
  // three is there at a time: where they'd be heard, what's happening, or what went wrong.
  const saying = useRef<HTMLElement>(null);
  const at = useContext(ShownAt);
  const place = (element: HTMLElement | null) => {
    if (element !== null) saying.current = element;
  };
  useEffect(() => {
    if (state.now !== 'idle') saying.current?.scrollIntoView({ block: 'nearest' });
  }, [state.now]);
  if (speech === undefined || speech.hearing.kind === 'none') {
    return children({ trigger: null, states: null });
  }
  const { Class, hearing, agreed, onAgreed } = speech;
  const local = hearing.kind !== 'cloud';

  const start = () => {
    if (disabled.current) {
      setState({ now: 'idle' });
      return;
    }
    const now = latest.current;
    const before = now.trim();
    const mine = {};
    session.current = mine;
    ours.current = now;
    setState({ now: 'listening' });
    const current = () => session.current === mine;
    // Done with this listening: stopped, ended, or taken over by typing. Nothing it hears after
    // goes in.
    const done = () => {
      session.current = undefined;
      ours.current = undefined;
      stopping.current = undefined;
    };
    const listening = listen(Class, {
      local,
      onWords: (words) => {
        if (!current()) return;
        const next = before === '' ? words : `${before} ${words}`;
        ours.current = next;
        onChange(next);
      },
      onProblem: (problem) => {
        if (current()) setState({ now: 'problem', problem });
      },
      onEnd: () => {
        if (!current()) return;
        done();
        setState((now) => (now.now === 'listening' ? { now: 'idle' } : now));
      },
    });
    stopping.current = () => {
      if (!current()) return;
      done();
      listening.stop();
      setState((now) => (now.now === 'listening' ? { now: 'idle' } : now));
    };
  };
  const yes = () => {
    if (hearing.kind !== 'download') {
      onAgreed();
      start();
      return;
    }
    setState({ now: 'downloading' });
    void installSpeech(Class).then((got) => {
      // The pack is on the device even if the box has gone, so the yes holds for the next one.
      if (got) onAgreed();
      if (!alive.current) return;
      if (got) start();
      else setState({ now: 'problem', problem: 'install' });
    });
  };
  // Nothing starts once the words are going in: a choice of where to be heard still open, or a
  // download waiting to listen, shows as at the start, and `start` begins nothing.
  const shown: State =
    isDisabled && (state.now === 'asking' || state.now === 'downloading') ? { now: 'idle' } : state;
  const listening = shown.now === 'listening';

  // Said as it changes, to screen readers from a live region always there; seen only when there's
  // something to say, so a quiet box has nothing under it. While it listens, it says the sound is
  // never kept: only the words reach the box (SPEC 4.14: "the audio is thrown away as soon as it's
  // text, and the card says so").
  const said = listening
    ? `Listening ${hearing.kind === 'cloud' ? `on ${hearing.by}’s servers` : 'on this device'}… ${KEPT}`
    : shown.now === 'downloading'
      ? 'Getting Chrome’s speech pack'
      : '';
  const press = () => {
    if (shown.now === 'downloading') return;
    if (listening) {
      stopping.current?.();
      return;
    }
    if (hearing.kind === 'device' || agreed) start();
    else setState({ now: 'asking' });
  };
  const trigger =
    look === 'icon' ? (
      <IconButton
        className={styles['inside']}
        aria-label={listening ? 'Stop' : 'Say it'}
        isDisabled={isDisabled}
        onPress={press}
      >
        {listening ? <span className={styles['stopMark']} aria-hidden="true" /> : micIcon}
      </IconButton>
    ) : (
      <Button
        variant={prominent && !listening ? 'primary' : 'secondary'}
        isDisabled={isDisabled}
        onPress={press}
      >
        {/* Both words in one place, the one not said hidden, so the button keeps its width as it
            turns to "Stop" and the box beside it doesn't move. */}
        <span className={styles['labels']}>
          <span className={styles['label']} data-shown={listening ? undefined : ''}>
            {micIcon}
            Say it
          </span>
          <span className={styles['label']} data-shown={listening ? '' : undefined}>
            <span className={styles['stopMark']} aria-hidden="true" />
            Stop
          </span>
        </span>
      </Button>
    );
  const states = (
    <>
      {shown.now === 'asking' && (
        <div ref={place} className={styles['ask']} role="group" aria-label="Where you’d be heard">
          <p className={styles['words']}>{askWords(hearing)}</p>
          <div className={styles['choices']}>
            <Button variant="secondary" ref={firstChoice} onPress={yes}>
              {hearing.kind === 'download' ? 'Download, then talk' : 'Talk'}
            </Button>
            <Button
              variant="link"
              onPress={() => {
                setState({ now: 'idle' });
                onType();
              }}
            >
              Type instead
            </Button>
          </div>
        </div>
      )}
      {said !== '' && (
        <p ref={place} aria-hidden="true" className={styles['status']}>
          {shown.now === 'downloading' ? <WaitWords>{said}</WaitWords> : said}
        </p>
      )}
      <p role="status" className={styles['spoken']}>
        {said}
      </p>
      {shown.now === 'problem' &&
        (shown.problem === 'not-allowed' && speech.allow !== undefined ? (
          <div ref={place} className={styles['problemWith']}>
            <p role="alert" className={styles['problem']}>
              {ALLOW_ELSEWHERE}
            </p>
            <Button variant="link" onPress={speech.allow}>
              Allow the microphone
            </Button>
          </div>
        ) : (
          <div ref={place} className={styles['problemWith']}>
            <ProblemLine problem={PROBLEMS[shown.problem]} at={at} />
          </div>
        ))}
    </>
  );
  return children({ trigger, states });
}
