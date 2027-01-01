import { useEffect, useId, useRef, useState } from 'react';
import { useGrow } from '../../ui/grow';
import { ToggleButton, ToggleButtonGroup, type Key } from 'react-aria-components';
import { Asked, ForYou } from '../../ui/components/Asked';
import { ChipCheck } from '../../ui/components/ChipCheck';
import { Button } from '../../ui/components/Button';
import { LandsOver, useDraftLanding } from '../../ui/components/DraftLanding';
import { ERRORS } from '../../errors/errors';
import { ErrorCode } from '../../errors/Failure';
import { DraftNote, type DraftBy } from '../panel/DraftNote';
import card from '../../ui/components/card.module.css';
import moment from '../../ui/components/moment.module.css';
import { SayIt, type Speech } from '../../ui/components/SayIt';
import { useScrolled } from './use-scrolled';
import { AREAS, areaTap, ASKS_ABOUT, sentenceOf, WANTS } from './why';
import { LineBox } from '../../ui/components/LineBox';
import styles from '../../ui/components/tap-card.module.css';
import { WaitWords } from '../../ui/components/Waiting';

/** What the person answered: the words that go in, the chips they tapped, and whether they changed
 * the draft. */
export interface WhyAnswer {
  words: string;
  /**
   * What they want, kept for other forms: the words without this job's line; nothing when only that
   * line is left, as the AI wrote it, since it's about this job alone.
   */
  keep: string | undefined;
  taps: string[];
  edited: boolean;
}

const check = (
  <svg className={styles['check']} viewBox="0 0 24 24" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

/**
 * The why card (SPEC 4.1, step 7; 4.14): a question about what the person wants, answered with taps
 * and a line of their own rather than typed out. "Write it" turns them into a draft they can change
 * before it goes in; code writes it, so it works with no AI. "Use this" hands the answer on.
 */
export function WhyCard({
  question,
  takeFocus = false,
  saved,
  write,
  wait = 15_000,
  speech,
  onUse,
  onSkip,
}: {
  /** The form's own words, in their own case. */
  question: string;
  /** It's the first thing left for the person, so its first chip takes focus as it arrives. */
  takeFocus?: boolean;
  /**
   * Once its answer is used: whether it was saved for next time, which the card then says, or
   * `'form'` when it's in the form with nothing of theirs to keep.
   */
  saved?: boolean | 'form' | undefined;
  /**
   * Writes the draft from the taps and line: the person's AI where one is connected (SPEC 4.1,
   * step 7: "the draft appears"), or else code. Without it, code writes it here. `signal` aborts
   * it: when the person would rather not wait, when it takes too long, or when the card goes.
   */
  write?:
    | ((
        taps: string[],
        line: string,
        signal: AbortSignal,
      ) => Promise<{ words: string; by: DraftBy; forJob?: string | undefined }>)
    | undefined;
  /** How long the card waits for a written draft before writing its own, in milliseconds. */
  wait?: number;
  /** The browser's recognition, where it would hear and the yes, so the line can be said. */
  speech?: Speech | undefined;
  onUse: (answer: WhyAnswer) => void;
  /** The person would rather type the answer into the form themselves, so the card goes. */
  onSkip?: (() => void) | undefined;
}) {
  const title = useId();
  const asked = useId();
  const lineId = useId();
  const draftId = useId();
  const followId = useId();
  const [taps, setTaps] = useState<Set<Key>>(new Set());
  // What their mission or impact is about, from the follow-up: kept if they untap and tap again.
  const [area, setArea] = useState<Key | null>(null);
  const [line, setLine] = useState('');
  // The draft while it's shown, and the words code wrote, to tell an edit.
  // With the line tying a want to this job, if the AI wrote one: on the form, not kept for others.
  const [draft, setDraft] = useState<{
    words: string;
    written: string;
    by: DraftBy;
    forJob?: string | undefined;
  }>();
  // A draft being written, by the person's AI: the card says so in words while it waits, and the
  // person can stop waiting.
  const [writing, setWriting] = useState(false);
  const stopWriting = useRef<() => void>(undefined);
  useEffect(
    () => () => {
      stopWriting.current?.();
    },
    [],
  );
  const [empty, setEmpty] = useState(false);
  // A mission or an impact says nothing until it says what it's about, so the card asks, once
  // (SPEC 4.14: it asks only for what's missing, mostly with taps). It asks as a step of its own,
  // after "Write it": asked under the chips as one was tapped, it made the card taller than its
  // panel, and the chips scrolled the person's taps and the line out of sight.
  const asking = ASKS_ABOUT.find((id) => taps.has(id));
  const [about, setAbout] = useState(false);
  // A step taking another's place comes in from the right, and the taps brought back from the left.
  const [back, setBack] = useState(false);
  const tapped = [
    ...WANTS.map(({ id }) => id).filter((id) => taps.has(id)),
    ...(asking !== undefined && area !== null ? [areaTap(String(area))] : []),
  ];
  // Each side of the card takes focus as it appears, once the person has moved between them.
  const moved = useRef(false);
  const draftBox = useRef<HTMLTextAreaElement>(null);
  useGrow(draftBox, draft?.words);
  // A draft just written lands over its box, where motion is wanted.
  const landing = useDraftLanding();
  const lineBox = useRef<HTMLTextAreaElement>(null);
  const firstChip = useRef<HTMLButtonElement>(null);
  const firstArea = useRef<HTMLButtonElement>(null);
  const showing = draft !== undefined ? 'draft' : about && asking !== undefined ? 'about' : 'taps';
  useEffect(() => {
    if (!moved.current) return;
    const first = { draft: draftBox, about: firstArea, taps: firstChip }[showing];
    first.current?.focus();
  }, [showing]);
  useEffect(() => {
    if (takeFocus) firstChip.current?.focus();
  }, [takeFocus]);
  // What the card offers scrolls inside it when the card has less room than it needs, its
  // question above and its buttons below staying put.
  const [choices, scrolled] = useScrolled();
  const heading = (
    <>
      <ForYou as="h3" id={title} />
      <Asked as="p" id={asked} answered={showing === 'about'}>
        {question}
      </Asked>
    </>
  );
  if (saved !== undefined) {
    const said = (
      <p role="status" className={styles['saved']}>
        {saved === 'form' ? (
          'It’s in the form. It’s about this job alone, so nothing is kept for next time.'
        ) : saved ? (
          <>
            <span className={`${styles['savedMark'] ?? ''} ${moment['pop'] ?? ''}`}>{check}</span>
            Saved. fillfree will use this when a form asks what you want.
          </>
        ) : (
          ERRORS.whyKept.words
        )}
      </p>
    );
    return (
      <section className={card['card']} aria-labelledby={title} data-ground="attention">
        {heading}
        {saved === false ? (
          <div className={styles['unkept']}>
            {said}
            <ErrorCode error={ERRORS.whyKept} step="onboarding" />
          </div>
        ) : (
          said
        )}
      </section>
    );
  }
  /** Writes the draft from the taps and the line: the person's AI where there is one, else code. */
  const writeIt = (words: string) => {
    moved.current = true;
    if (write === undefined) {
      setDraft({ words, written: words, by: 'taps' });
      landing.start();
      return;
    }
    // Whichever comes first: the draft, the person stopping it, the wait running out, or a
    // failure. All but the draft leave the card to write it itself, and stop the request; the last
    // two are said.
    const stop = new AbortController();
    let settled = false;
    const settle = (drafted: { words: string; by: DraftBy; forJob?: string | undefined }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stopWriting.current = undefined;
      setWriting(false);
      setDraft({
        words: drafted.words,
        written: drafted.words,
        by: drafted.by,
        forJob: drafted.forJob,
      });
      landing.start();
    };
    const timer = setTimeout(() => {
      settle({ words, by: 'taps, not the AI' });
      stop.abort();
    }, wait);
    stop.signal.addEventListener('abort', () => {
      settle({ words, by: 'taps' });
    });
    stopWriting.current = () => {
      stop.abort();
    };
    setWriting(true);
    void write(tapped, line, stop.signal).then(settle, () => {
      settle({ words, by: 'taps, not the AI' });
    });
  };
  // While the person's AI writes: words where the button was, and the way to stop waiting.
  const writingIt = (
    <div className={styles['writing']}>
      <p role="status">
        <WaitWords>Writing it</WaitWords>
      </p>
      <Button
        variant="link"
        onPress={() => {
          stopWriting.current?.();
        }}
      >
        Write it without AI
      </Button>
    </div>
  );
  // What scrolls, in the step with the chips and the step that follows it. Each step is its own (its
  // key), so its box starts at its top: one box for both kept the first step's scroll, and the
  // second step's question began out of sight above its answers.
  const box = {
    ref: choices,
    className: styles['choices'],
    'data-scrolls': scrolled.scrolls ? '' : undefined,
    'data-above': scrolled.above ? '' : undefined,
    'data-below': scrolled.below ? '' : undefined,
  };
  if (draft === undefined && showing === 'about') {
    return (
      <section
        className={`${card['card'] ?? ''} ${styles['fits'] ?? ''}`}
        data-ground="attention"
        aria-labelledby={title}
        data-fits=""
      >
        {heading}
        <div key="about" className={`${styles['step'] ?? ''} ${moment['onward'] ?? ''}`}>
          <div {...box}>
            <div className={styles['follow']}>
              {/* What they're asked now, so it's the headline. */}
              <Asked as="p" id={followId}>
                {asking === 'mission' ? 'Which mission?' : 'Impact on what?'}
              </Asked>
              <ToggleButtonGroup
                selectionMode="single"
                selectedKeys={area === null ? [] : [area]}
                onSelectionChange={(keys) => {
                  setArea([...keys][0] ?? null);
                }}
                aria-labelledby={followId}
                className={styles['chips']}
              >
                {AREAS.map(({ id, label }, index) => (
                  <ToggleButton
                    key={id}
                    id={id}
                    className={styles['chip']}
                    {...(index === 0 ? { ref: firstArea } : {})}
                  >
                    <ChipCheck />
                    {label}
                  </ToggleButton>
                ))}
              </ToggleButtonGroup>
            </div>
          </div>
          <div className={styles['actions']}>
            {writing ? (
              writingIt
            ) : (
              <>
                {/* With one picked or with none: "a mission I believe in" still says something. */}
                <Button
                  variant="primary"
                  onPress={() => {
                    writeIt(sentenceOf(tapped, line));
                  }}
                >
                  Write it
                </Button>
                <span className={styles['skip']}>
                  <Button
                    variant="link"
                    onPress={() => {
                      moved.current = true;
                      setBack(true);
                      setAbout(false);
                    }}
                  >
                    Back
                  </Button>
                </span>
              </>
            )}
          </div>
        </div>
      </section>
    );
  }
  if (draft === undefined) {
    return (
      <section
        className={`${card['card'] ?? ''} ${styles['fits'] ?? ''}`}
        data-ground="attention"
        aria-labelledby={title}
        data-fits=""
      >
        {heading}
        <div
          key="taps"
          className={`${styles['step'] ?? ''} ${back ? (moment['back'] ?? '') : ''}`.trim()}
        >
          <div {...box}>
            <ToggleButtonGroup
              selectionMode="multiple"
              selectedKeys={taps}
              onSelectionChange={(keys) => {
                setTaps(keys);
                setEmpty(false);
              }}
              aria-labelledby={asked}
              className={styles['chips']}
            >
              {WANTS.map(({ id, label }, index) => (
                <ToggleButton
                  key={id}
                  id={id}
                  className={styles['chip']}
                  {...(index === 0 ? { ref: firstChip } : {})}
                >
                  <ChipCheck />
                  {label}
                </ToggleButton>
              ))}
            </ToggleButtonGroup>
            <label htmlFor={lineId} className={styles['label']}>
              In your own words (optional)
            </label>
            {/* The line said rather than typed (SPEC 4.1, step 7: "an optional spoken line"): the
              microphone in the end of the box it fills, and what it says under the box. */}
            <SayIt
              speech={speech}
              look="icon"
              value={line}
              onChange={(said) => {
                setLine(said);
                setEmpty(false);
              }}
              onType={() => {
                lineBox.current?.focus();
              }}
            >
              {({ trigger, states }) => (
                <>
                  <div className={styles['line']}>
                    <LineBox
                      box={lineBox}
                      words={line}
                      id={lineId}
                      className={`${styles['box'] ?? ''} ${styles['grows'] ?? ''}`}
                      value={line}
                      onChange={(event) => {
                        setLine(event.target.value);
                        setEmpty(false);
                      }}
                    />
                    {trigger}
                  </div>
                  {states}
                </>
              )}
            </SayIt>
          </div>
          <div className={styles['actions']}>
            {empty && (
              <p role="alert" className={styles['error']}>
                Tap one, or write a line.
              </p>
            )}
            {writing ? (
              writingIt
            ) : (
              <Button
                variant="primary"
                onPress={() => {
                  const words = sentenceOf(tapped, line);
                  if (words === '') {
                    setEmpty(true);
                    return;
                  }
                  // What a mission or an impact is about is asked first, as the card's next step.
                  if (asking !== undefined) {
                    moved.current = true;
                    setAbout(true);
                    return;
                  }
                  writeIt(words);
                }}
              >
                Write it
              </Button>
            )}
            {!writing && onSkip !== undefined && (
              // Beside "Write it", so the choice is there as the card arrives: taps, or their own typing.
              <span className={styles['skip']}>
                <Button variant="link" onPress={onSkip}>
                  I’ll type it myself
                </Button>
              </span>
            )}
          </div>
        </div>
      </section>
    );
  }
  return (
    <section
      className={`${card['card'] ?? ''} ${styles['fits'] ?? ''}`}
      data-ground="attention"
      aria-labelledby={title}
      data-fits=""
    >
      {heading}
      <div key="draft" className={`${styles['step'] ?? ''} ${moment['onward'] ?? ''}`}>
        <label htmlFor={draftId} className={styles['label']}>
          The answer
        </label>
        <textarea
          ref={draftBox}
          id={draftId}
          className={`${styles['box'] ?? ''} ${styles['gives'] ?? ''} ${landing.under}`}
          rows={4}
          value={draft.words}
          onChange={(event) => {
            setDraft({ ...draft, words: event.target.value });
            setEmpty(false);
          }}
        />
        <LandsOver landing={landing} box={draftBox} words={draft.words} look={styles['box']} />
        <DraftNote
          by={draft.by}
          className={styles['note']}
          again={
            draft.words === draft.written
              ? () => {
                  setDraft(undefined);
                  writeIt(draft.written);
                }
              : undefined
          }
        />
        <div className={styles['actions']} inert={landing.writing}>
          {empty && (
            <p role="alert" className={styles['error']}>
              Write something, or change your taps.
            </p>
          )}
          <Button
            variant="primary"
            onPress={() => {
              const words = draft.words.trim();
              if (words === '') {
                setEmpty(true);
                return;
              }
              // This job's line stays on this form; what's kept is what they want, unless they made
              // the line their own.
              const { forJob } = draft;
              const mine =
                forJob !== undefined && words.endsWith(forJob)
                  ? words.slice(0, words.length - forJob.length).trim()
                  : words;
              onUse({
                words,
                keep: mine === '' ? undefined : mine,
                taps: tapped,
                edited: words !== draft.written,
              });
            }}
          >
            Use this
          </Button>
          <Button
            variant="secondary"
            onPress={() => {
              setBack(true);
              setDraft(undefined);
              setAbout(false);
              setEmpty(false);
            }}
          >
            Change my taps
          </Button>
        </div>
      </div>
    </section>
  );
}
