import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { PlantedInstruction } from '../../ai/planted-instructions';
import { ToggleButton, ToggleButtonGroup, type Key } from 'react-aria-components';
import { Asked, ForYou } from '../../ui/components/Asked';
import { ChipCheck } from '../../ui/components/ChipCheck';
import { hookKey } from '../../research/ai-hooks';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { LandsOver, useDraftLanding } from '../../ui/components/DraftLanding';
import card from '../../ui/components/card.module.css';
import { MoreMenu } from '../../ui/components/Menu';
import moment from '../../ui/components/moment.module.css';
import type { PillChoice } from '../../ui/components/pill-choices';
import { SayIt, type Speech } from '../../ui/components/SayIt';
import { LineBox } from '../../ui/components/LineBox';
import styles from '../../ui/components/tap-card.module.css';
import { WaitWords } from '../../ui/components/Waiting';
import { useGrow } from '../../ui/grow';
import { logger } from '../../lib/logger';
import {
  HookTicks,
  searchHooks,
  siteHooks,
  type Hooks,
  type SearchStep,
  type SiteStep,
} from './HookTicks';
import { DraftNote, type DraftBy } from './DraftNote';
import { PartBox } from './PartBox';
import { NOT_ASKED } from './not-asked';
import type { TapKind } from './seen';
import { HOOKS, type PartWords } from './why-here';

/** One tap question on a tap card: its prompt, its chips, and whether more than one is picked. */
export interface TapQuestion {
  id: string;
  prompt: string;
  choices: readonly PillChoice[];
  many: boolean;
  /**
   * The choices picked as the card opens, by ID, where fillfree knows the answer already: the
   * skill check's span from the resume. They can tap it off, or pick another.
   */
  picked?: readonly string[];
  /**
   * A line under the chips, in the muted small type: where what's picked comes from ("2 years on
   * your resume"), or what a chip does ("The pay stays out of your answer.").
   */
  note?: string;
  /**
   * Whether the prompt only asks the card's question again in other words ("What drew you to it?"
   * under "Why do you want to work here?"). It's shown only where the question asks something
   * else too, to say which part the chips answer; else the chips are named by the question.
   */
  restates?: boolean;
}

/** The most letters a chip has and still sits two to a row in the panel at its narrowest. */
export const LONG_CHIP = 20;

/** What was tapped, by question, as each chip's words. */
export type Tapped = Readonly<Record<string, readonly string[]>>;

/**
 * A tap card (SPEC 4.14's capture cards that aren't a story; DESIGN 6): one to three tap
 * questions, the company's hooks to tick on a why card, an optional line, and "Write it", which
 * turns them into a draft they can change and then use. Onboarding's why card is its pattern,
 * with its styles and words: on a why card their AI writes the draft where they have one, with
 * "Writing it" meanwhile and the way to stop waiting. A question that takes one answer gives the
 * keyboard to the next as it's tapped. "I'll type it myself" is its way out: the question's own
 * card then asks it.
 */
export function TapCard({
  kind,
  question,
  asks,
  lineLabel = 'In your own words (optional)',
  startLine = '',
  longLine = false,
  emptyWords = 'Tap one, or write a line.',
  write,
  writeByAi,
  takeFocus = false,
  onUse,
  onType,
  onNotAsked,
  speech,
  hooks,
  planted,
  site,
  onSite,
  search,
  onSearch,
  parts = [],
  leftOut,
  inside,
}: {
  /** The form's own words, in their own case. */
  question: string;
  asks: readonly TapQuestion[];
  /** What the line asks for, where the kind wants something other than their own words. */
  lineLabel?: string;
  /** The line as the card opens, where they wrote it already: a why's, as they saved the job. */
  startLine?: string;
  /** Whether the line is the answer's heart, in a box of two lines that grows, not one. */
  longLine?: boolean;
  /** What "Write it" says with nothing to write from. */
  emptyWords?: string;
  /**
   * The draft from the taps, the line and what they said in each part's box, in code: empty where
   * they say nothing to write from.
   */
  write: (tapped: Tapped, line: string, said: PartWords) => string;
  /**
   * Their AI's draft, where it writes the card's (a why card's): the words, or nothing where it
   * can't, and the card shows its own from `write`. `signal` aborts it, as they'd rather not wait
   * or the card goes.
   */
  writeByAi?:
    | ((
        tapped: Tapped,
        line: string,
        said: PartWords,
        signal: AbortSignal,
      ) => Promise<string | undefined>)
    | undefined;
  /** Whether its question takes the keyboard as it's shown, after a card just answered. */
  takeFocus?: boolean;
  /**
   * The draft, as they left it, with what they tapped, their line, and the draft as it was
   * written, so what they changed of it is known.
   */
  onUse: (answer: { words: string; tapped: Tapped; line: string; drafted: string }) => void;
  /** They'd rather write it themselves. */
  onType: () => void;
  /** The kind it asks, which the way to stop it names ("Don't ask me how I work again"). */
  kind: TapKind;
  /** The way to stop the kind; left out where the kind can't be turned off. */
  onNotAsked?: () => void;
  /**
   * Where the browser would hear them, for saying the line rather than typing it (SPEC 4.14's
   * talking); left out where it can't, and the line is typed.
   */
  speech?: Speech | undefined;
  /**
   * The company's hooks, for a why card (DESIGN 6): ticked between the taps and the line, and put
   * in what was tapped under `HOOKS`. Left out on every other kind.
   */
  hooks?: Hooks | undefined;
  /** The lines in the job's posting written for an AI, shown under its hooks, never followed. */
  planted?: readonly PlantedInstruction[] | undefined;
  /**
   * Reading the company's own site for more hooks, on a why card where fillfree knows the site and
   * an AI is connected (DESIGN 6); its hooks are ticked as the posting's are, after them.
   */
  site?: SiteStep | undefined;
  /** Pressed on the site's question. */
  onSite?: (() => void) | undefined;
  /**
   * A web search for the company, on a why card where their AI's search quotes the pages it finds
   * (DESIGN 6); its hooks are ticked as the others are, after the site's.
   */
  search?: SearchStep | undefined;
  /** Pressed on the search's question. */
  onSearch?: (() => void) | undefined;
  /**
   * Parts of the question its taps don't answer, on a why card (DESIGN 6, "A part what drew them
   * can't answer"): each a box of its own after the line, labelled with the part.
   */
  parts?: readonly string[];
  /** What the draft's card says of the parts it leaves for them: empty where it leaves none. */
  leftOut?: ((tapped: Tapped, line: string, said: PartWords) => string) | undefined;
  /**
   * Where it's drawn inside another card, as on the queue's step before it starts (DESIGN 7): that
   * card's heading for the question in place of its own, and the words of `onType`'s way out. Its
   * buttons are secondary there, as that page's one primary is its own.
   */
  inside?: { heading: ReactNode; leave: string };
}) {
  const title = useId();
  const asked = useId();
  const lineId = useId();
  const draftId = useId();
  const prefix = useId();
  // What each question opens with picked, as the card first shows: never put back as they tap.
  const [picked, setPicked] = useState<Readonly<Record<string, ReadonlySet<Key>>>>(() =>
    Object.fromEntries(
      asks.flatMap(({ id, picked: already }) =>
        already === undefined ? [] : [[id, new Set<Key>(already)]],
      ),
    ),
  );
  // The hooks they ticked, by their key (`hookKey`), kept as they go to the draft and back.
  const [ticks, setTicks] = useState<ReadonlySet<string>>(new Set());
  const [line, setLine] = useState(startLine);
  // What they said in each part's box, by its part.
  const [said, setSaid] = useState<PartWords>({});
  const lineBox = useRef<HTMLTextAreaElement>(null);
  // A long line's box opens two lines tall; a short one's is one line, and each grows.
  useGrow(lineBox, longLine ? line : undefined);
  const [draft, setDraft] = useState<string>();
  // The taps brought back from the draft: they come in from the left, as a step gone back to does.
  const [back, setBack] = useState(false);
  // The draft as "Write it" wrote it, before any change of theirs, and who did.
  const [written, setWritten] = useState('');
  const [by, setBy] = useState<DraftBy>('taps');
  // A draft their AI is writing: the card says so in words, and they can stop waiting.
  const [writing, setWriting] = useState(false);
  const stopWriting = useRef<() => void>(undefined);
  useEffect(
    () => () => {
      stopWriting.current?.();
    },
    [],
  );
  const [empty, setEmpty] = useState(false);
  const asking = useRef<HTMLHeadingElement>(null);
  const draftBox = useRef<HTMLTextAreaElement>(null);
  // Their AI's draft runs to a few sentences: all of it shows, without scrolling the box.
  useGrow(draftBox, draft);
  // A draft just written lands over its box, where motion is wanted.
  const landing = useDraftLanding();
  const body = useRef<HTMLDivElement>(null);
  const moved = useRef(false);

  useEffect(() => {
    if (takeFocus) asking.current?.focus();
  }, [takeFocus]);
  // The draft, and the taps again, take the keyboard as they come, once the person has moved on.
  const showing = draft === undefined ? 'taps' : 'draft';
  useEffect(() => {
    if (!moved.current) return;
    if (showing === 'draft') draftBox.current?.focus();
    else body.current?.querySelector<HTMLElement>('button')?.focus();
  }, [showing]);

  /**
   * What was tapped, as the chips' words, in the order each question offers them, and the hooks
   * ticked, in the card's order, where it offers them.
   */
  const tapped: Tapped = {
    ...Object.fromEntries(
      asks.map(({ id, choices }) => [
        id,
        choices.filter((choice) => picked[id]?.has(choice.id) === true).map(({ words }) => words),
      ]),
    ),
    ...(hooks === undefined
      ? {}
      : {
          [HOOKS]: [
            ...(hooks === 'reading' ? [] : hooks),
            ...siteHooks(hooks, site),
            ...searchHooks(hooks, site, search),
          ].flatMap(({ words }) => (ticks.has(hookKey(words)) ? [words] : [])),
        }),
  };

  // The way to stop the kind, rarer than the way past it beside "Write it": in a menu at the
  // end of the title line, as the story card has it (DESIGN 7, "One way past a capture card").
  // Not over a draft, as it would go with the card.
  const menu = onNotAsked !== undefined && draft === undefined && (
    <MoreMenu
      label="More for this question"
      items={[{ id: 'not', label: NOT_ASKED[kind] }]}
      onAction={onNotAsked}
    />
  );
  const heading =
    inside === undefined ? (
      <>
        <div className={card['head']}>
          <ForYou id={title} />
          {menu}
        </div>
        <Asked id={asked} heading={asking}>
          {question}
        </Asked>
      </>
    ) : (
      <div className={card['head']}>
        {inside.heading}
        {menu}
      </div>
    );
  // Its own card, or laid out as one inside another's.
  const Frame = inside === undefined ? 'section' : 'div';
  const framing =
    inside === undefined
      ? {
          className: card['card'],
          'aria-labelledby': `${title} ${asked}`,
          'data-ground': 'attention',
        }
      : { className: styles['inside'] };
  const lead = inside === undefined ? 'primary' : 'secondary';
  /** Shows a draft to change, as it was written. */
  const showDraft = (words: string, by: DraftBy) => {
    setWritten(words);
    setBy(by);
    setDraft(words);
    landing.start();
  };
  /**
   * "Write it": the draft from the taps and the line, their AI's where it writes it, else code's.
   * Whichever comes first, their AI's words, a failure or their stopping it, settles it; all but
   * the words leave code's draft, and stop the request; a failure is said.
   */
  const writeIt = () => {
    const words = write(tapped, line.trim(), said);
    if (words === '') {
      setEmpty(true);
      return;
    }
    moved.current = true;
    if (writeByAi === undefined) {
      showDraft(words, 'taps');
      return;
    }
    const stop = new AbortController();
    let settled = false;
    const settle = (wrote: string | undefined, failed = false) => {
      if (settled) return;
      settled = true;
      stopWriting.current = undefined;
      setWriting(false);
      const theirs = wrote?.trim() ?? '';
      if (theirs !== '') showDraft(theirs, 'ai');
      else showDraft(words, failed ? 'taps, not the AI' : 'taps');
    };
    stop.signal.addEventListener('abort', () => {
      settle(undefined);
    });
    stopWriting.current = () => {
      stop.abort();
    };
    setWriting(true);
    // The keyboard stays on the card, at its question, while the button it pressed is gone.
    asking.current?.focus();
    void writeByAi(tapped, line.trim(), said, stop.signal).then(
      (wrote) => {
        settle(wrote);
      },
      (error: unknown) => {
        if (!settled) logger.warn('Panel: the AI couldn’t write a card’s draft', error);
        settle(undefined, true);
      },
    );
  };

  if (draft !== undefined) {
    const left = leftOut?.(tapped, line.trim(), said) ?? '';
    return (
      <Frame {...framing}>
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
            value={draft}
            onChange={(event) => {
              setDraft(event.target.value);
              setEmpty(false);
            }}
          />
          <LandsOver landing={landing} box={draftBox} words={draft} look={styles['box']} />
          <DraftNote
            by={by}
            className={styles['note']}
            again={
              draft === written
                ? () => {
                    setDraft(undefined);
                    writeIt();
                  }
                : undefined
            }
          />
          {left !== '' && <p className={styles['note']}>{left}</p>}
          <div className={styles['actions']} inert={landing.writing}>
            {empty && (
              <p role="alert" className={styles['error']}>
                Write something, or change your taps.
              </p>
            )}
            <Button
              variant={lead}
              onPress={() => {
                const words = draft.trim();
                if (words === '') {
                  setEmpty(true);
                  return;
                }
                onUse({ words, tapped, line: line.trim(), drafted: written });
              }}
            >
              Use this
            </Button>
            <Button
              variant="secondary"
              onPress={() => {
                moved.current = true;
                setBack(true);
                setDraft(undefined);
                setEmpty(false);
              }}
            >
              Change my taps
            </Button>
          </div>
        </div>
      </Frame>
    );
  }

  return (
    <Frame {...framing}>
      {heading}
      <div
        key="taps"
        className={`${styles['step'] ?? ''} ${back ? (moment['back'] ?? '') : ''}`.trim()}
      >
        <div ref={body} className={styles['taps']}>
          {asks.map(({ id, prompt, choices, many, note, restates = false }, at) => {
            // A prompt that asks the card's question again goes, unless it says which part.
            const prompted = !restates || parts.length > 0;
            return (
              <div key={id} className={styles['tapQuestion']}>
                {prompted && (
                  <p id={`${prefix}-${id}`} className={styles['label']}>
                    {prompt}
                  </p>
                )}
                <ToggleButtonGroup
                  selectionMode={many ? 'multiple' : 'single'}
                  selectedKeys={picked[id] ?? new Set()}
                  onSelectionChange={(keys) => {
                    setPicked({ ...picked, [id]: keys });
                    setEmpty(false);
                    // One answer taken: the next question has the keyboard.
                    const next = asks[at + 1];
                    if (!many && keys.size > 0 && next !== undefined) {
                      requestAnimationFrame(() => {
                        body.current
                          ?.querySelector<HTMLElement>(`[data-asks="${next.id}"] button`)
                          ?.focus();
                      });
                    }
                  }}
                  {...(prompted
                    ? { 'aria-labelledby': `${prefix}-${id}` }
                    : { 'aria-label': question })}
                  {...(note === undefined ? {} : { 'aria-describedby': `${prefix}-${id}-note` })}
                  className={styles['chips']}
                  data-long={choices.some(({ words }) => words.length > LONG_CHIP) || undefined}
                  data-asks={id}
                >
                  {choices.map((choice) => (
                    <ToggleButton key={choice.id} id={choice.id} className={styles['chip']}>
                      <ChipCheck />
                      {choice.words}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
                {note !== undefined && (
                  <p id={`${prefix}-${id}-note`} className={styles['from']}>
                    {note}
                  </p>
                )}
              </div>
            );
          })}
          {hooks !== undefined && (
            <HookTicks
              hooks={hooks}
              planted={planted}
              site={site}
              onSite={onSite}
              search={search}
              onSearch={onSearch}
              ticked={ticks}
              onTick={(key, on) => {
                const next = new Set(ticks);
                if (on) next.add(key);
                else next.delete(key);
                setTicks(next);
                setEmpty(false);
              }}
            />
          )}
          <label htmlFor={lineId} className={styles['label']}>
            {lineLabel}
          </label>
          {/* The line said rather than typed: the microphone in the end of the box it fills, and
            what it says under the box, as onboarding's why card has it. */}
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
                  {longLine ? (
                    <textarea
                      ref={lineBox}
                      id={lineId}
                      className={`${styles['box'] ?? ''} ${styles['gives'] ?? ''}`}
                      rows={2}
                      value={line}
                      onChange={(event) => {
                        setLine(event.target.value);
                        setEmpty(false);
                      }}
                    />
                  ) : (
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
                  )}
                  {trigger}
                </div>
                {states}
              </>
            )}
          </SayIt>
          {parts.map((part) => (
            <PartBox
              key={part}
              part={part}
              value={said[part] ?? ''}
              onChange={(words) => {
                setSaid({ ...said, [part]: words });
                setEmpty(false);
              }}
              speech={speech}
            />
          ))}
        </div>
        <div className={styles['actions']}>
          {empty && (
            <p role="alert" className={styles['error']}>
              {emptyWords}
            </p>
          )}
          {writing ? (
            // While their AI writes: words where the button was, and the way to stop waiting.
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
          ) : (
            <>
              <NeedsInternet ai where={writeByAi !== undefined}>
                <Button variant={lead} onPress={writeIt}>
                  Write it
                </Button>
              </NeedsInternet>
              <span className={styles['skip']}>
                <Button variant="link" onPress={onType}>
                  {inside?.leave ?? 'I’ll type it myself'}
                </Button>
              </span>
            </>
          )}
        </div>
      </div>
    </Frame>
  );
}
