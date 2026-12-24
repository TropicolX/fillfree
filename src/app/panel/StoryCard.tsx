import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useGrow } from '../../ui/grow';
import { Asked, ForYou } from '../../ui/components/Asked';
import { Button } from '../../ui/components/Button';
import card from '../../ui/components/card.module.css';
import { MoreMenu } from '../../ui/components/Menu';
import moment from '../../ui/components/moment.module.css';
import { Pills } from '../../ui/components/Pills';
import type { PillChoice } from '../../ui/components/pill-choices';
import { SayIt, type Speech } from '../../ui/components/SayIt';
import type { Said, Where } from '../../bank/entry';
import { asksAboutFailure, followUps } from '../../questions/gaps';
import { stepCount, stepsFor, storyFields, type StoryDraft, type StoryStep } from './story';
import { StoryCheck } from './StoryCheck';
import { StoryGaps } from './StoryGaps';
import { NOT_ASKED } from './not-asked';
import { StoryWho } from './StoryWho';
import { unplaced, type Unplaced } from '../../writing/people';
import styles from './story-card.module.css';

/** The spark that's none of the card's own: the person has another moment in mind. */
const ELSE = 'else';

/** The shape of a told story, in the grey of the box before anything is typed. */
/** The most people the card asks about: as the gaps, two at most. */
const MOST_ASKED = 2;

/** The story with each of these said as "someone", where they haven't said who they are. */
function someone(story: StoryDraft, asks: readonly Unplaced[]): StoryDraft {
  const people = story.people ?? [];
  const rest = asks.filter(({ name }) => !people.some((one) => one.name === name));
  return rest.length === 0
    ? story
    : { ...story, people: [...people, ...rest.map(({ name }) => ({ name, as: 'someone' }))] };
}

const EXAMPLE =
  'For example, two of the crew left in launch week, so I ran the handover, and we sailed on time.';

/**
 * The story card (SPEC 4.14; DESIGN 6), for a "time when" question the person has no story for:
 * a spark to think of a moment, where it was, what happened, in their own words, and what the
 * story's missing, found in code. Every step can be skipped, and what they gave is kept as they
 * go (`onKeep`), so leaving half way still helps the next draft. Each step ends in its way on and
 * "Skip"; "I'll type it myself", which leaves at any step, keeping what it was given, for the
 * question's own card to ask it, and "Don't ask me for stories again" are in the menu that ends its
 * title line (DESIGN 7, "One way past a capture card").
 */
export function StoryCard({
  question,
  sparks,
  wheres,
  onKeep,
  onClose,
  onType,
  takeFocus = false,
  hear,
  known = [],
  onNotAsked,
  speech,
  inside,
}: {
  /** The form's own words, in their own case. */
  question: string;
  /** Three sparks tuned to the question (`sparksFor`); "Something else" is added after them. */
  sparks: readonly string[];
  /** Where it could have been (`wheresFrom`). */
  wheres: { choices: readonly PillChoice[]; whereOf: (id: string) => Where | undefined };
  /** Keeps the story so far: called after each step with all of it. */
  onKeep: (story: StoryDraft) => void;
  /** The card is done with: `kept` says whether anything was. */
  onClose: (kept: boolean) => void;
  /**
   * "I'll type it myself": the card is left before its last step, what it was given kept. Left
   * out where there's no card of the question's own to type it on.
   */
  onType?: () => void;
  /** Whether its question takes the keyboard as it's shown, after a card just answered. */
  takeFocus?: boolean;
  /**
   * What the person's AI hears in the story, held to their words, for the check of the facts.
   * Left out with no AI, and the step is too.
   */
  hear?: (words: string, told: readonly Said[]) => Promise<readonly string[]>;
  /**
   * What the profile in use names, and its skills: never asked about as someone, as "Harbour
   * Ferries asked me" and "I used Python" aren't.
   */
  known?: readonly string[];
  /** "Don't ask me for stories again"; left out where the kind can't be turned off. */
  onNotAsked?: () => void;
  /**
   * Where the browser would hear them, for telling the story out loud (SPEC 4.14's talking); left
   * out where it can't, and it's typed.
   */
  speech?: Speech | undefined;
  /**
   * Where it's drawn inside another card, as on the queue's step before it starts (DESIGN 7): that
   * card's heading for the question in place of its own, its menu at the end of it, and the words
   * of `onType`'s way out. Its Skip reads "Skip this step" there, so it isn't taken for that
   * card's "Skip this question".
   * Done, it's drawn no more: what comes next takes its place.
   */
  inside?: { heading: ReactNode; leave: string };
}) {
  const title = useId();
  const asked = useId();
  const prompt = useId();
  const told = useId();
  const steps = stepsFor(hear !== undefined);
  const [step, setStep] = useState<StoryStep | 'closed'>('spark');
  const [story, setStory] = useState<StoryDraft>({});
  const [words, setWords] = useState('');
  // How many questions its gaps still ask, the one on show included.
  const [gapsLeft, setGapsLeft] = useState(0);
  // Who to ask about, once they've told it and before it's heard, where there's someone to ask.
  const [who, setWho] = useState<readonly Unplaced[]>();
  const body = useRef<HTMLDivElement>(null);
  const tellBox = useRef<HTMLTextAreaElement>(null);
  useGrow(tellBox, words);
  const asking = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  // The story as last kept, so moving on never keeps it twice, whatever the state has caught up to.
  const latest = useRef<StoryDraft>(story);
  // Its question takes the keyboard as it's shown where the card before it was just answered, as
  // the question's own card does (AskCard).
  useEffect(() => {
    if (takeFocus) asking.current?.focus();
  }, [takeFocus]);
  // Each step takes the keyboard as it comes, once the person has moved on from the first.
  useEffect(() => {
    if (!moved.current) return;
    body.current?.querySelector<HTMLElement>('button, textarea, input')?.focus();
  }, [step]);

  const kept = (next: StoryDraft) => Object.values(next).some((value) => value !== undefined);

  /** Keeps the story as it now is, and says so. */
  const keep = (next: StoryDraft) => {
    latest.current = next;
    setStory(next);
    onKeep(next);
  };

  /** Keeps what this step gave, if anything, and moves to the next step or closes. */
  const onward = (next: StoryDraft) => {
    moved.current = true;
    if (next !== latest.current) keep(next);
    let at = step === 'closed' ? steps.length : steps.indexOf(step) + 1;
    // A story that has every piece, or says nothing, has no gaps to ask about.
    if (steps[at] === 'gaps' && followUps(next.words ?? '').length === 0) at += 1;
    // A story not told has nothing to hear.
    if (steps[at] === 'check' && storyFields(next).words === '') at += 1;
    const following = steps[at];
    if (following !== undefined) {
      if (following === 'gaps') setGapsLeft(followUps(next.words ?? '').length);
      setStep(following);
      return;
    }
    setStep('closed');
    onClose(kept(next));
  };

  /**
   * "I'll type it myself": what it was given is kept, with a name not yet answered said as
   * "someone", as Skip has it. What's typed and not yet sent with "Next" is kept too, as it's what
   * they'd go on to type, and with no one asked who's who, every name in it that an AI would hear
   * is "someone".
   */
  const typeIt = () => {
    const said = words.trim();
    if (step === 'tell' && who !== undefined) keep(someone(latest.current, who));
    else if (step === 'tell' && said !== '') {
      const next = { ...latest.current, words: said };
      keep(someone(next, hear === undefined ? [] : unplaced([said], known, next.people)));
    }
    setStep('closed');
    onType?.();
  };

  // The rarer ways past the question, kept out of the step's own foot.
  const rarer = [
    ...(onType === undefined
      ? []
      : [{ id: 'type', label: inside?.leave ?? 'I’ll type it myself' }]),
    ...(onNotAsked === undefined ? [] : [{ id: 'not', label: NOT_ASKED['a-time-when'] }]),
  ];
  const menu = rarer.length > 0 && (
    <MoreMenu
      label="More for this question"
      items={rarer}
      onAction={(id) => {
        if (id === 'type') typeIt();
        else onNotAsked?.();
      }}
    />
  );

  // As the question's own card has them (AskCard), so the panel's headings and the question's
  // lines stay as they were when one card takes the other's place. Its title line ends with where
  // it is among its steps, as a step row ends with what's left in it: one count on the card, never
  // a second bar under the form's (DESIGN 7, "The panel's working views are calm"), and then
  // `end`, the menu.
  // Past its first step, what the step asks is the headline, and the form's question the line over
  // it.
  const onItsWay = step !== 'spark' && step !== 'closed';
  const heading = (count?: string, end?: ReactNode) => (
    <>
      <div className={card['head']}>
        <ForYou id={title} />
        {count !== undefined && <p className={styles['count']}>{count}</p>}
        {end}
      </div>
      <Asked id={asked} heading={asking} answered={onItsWay}>
        {question}
      </Asked>
    </>
  );

  if (step === 'closed') {
    if (inside !== undefined) return null;
    return (
      <section
        className={card['card']}
        aria-labelledby={`${title} ${asked}`}
        data-ground="attention"
      >
        {heading()}
        <p role="status" className={styles['closed']}>
          {kept(story)
            ? 'Saved what you told me. It helps the next draft.'
            : 'Nothing saved. You can answer it on the form.'}
        </p>
      </section>
    );
  }

  const count = stepCount(step, steps, gapsLeft);
  // A step's way on, where it's its only button, is the primary pill, but inside another card.
  const lead = inside === undefined ? 'primary' : 'secondary';
  // Passes the step it's on: beside the step's way on, or under its taps.
  const skipWords = inside === undefined ? 'Skip' : 'Skip this step';
  const skip = (
    <Button
      variant="link"
      onPress={() => {
        // Who's who skipped: each name not yet answered is said as "someone".
        if (step === 'tell' && who !== undefined) {
          setWho(undefined);
          onward(someone(latest.current, who));
        } else onward(story);
      }}
    >
      {skipWords}
    </Button>
  );
  const Frame = inside === undefined ? 'section' : 'div';
  return (
    <Frame
      {...(inside === undefined
        ? {
            className: card['card'],
            'aria-labelledby': `${title} ${asked}`,
            'data-ground': 'attention',
          }
        : { className: styles['inside'] })}
    >
      {/* Inside another card, as on the queue's step, there's no title line: the menu ends the
          question's line, and the count is its own line under it. */}
      {inside === undefined ? (
        heading(count, menu)
      ) : (
        <>
          <div className={card['head']}>
            {inside.heading}
            {menu}
          </div>
          <p className={styles['count']}>{count}</p>
        </>
      )}
      {/* Each step after the first comes in from the right, as the one before it was answered. */}
      <div
        ref={body}
        key={step}
        data-leads={(inside === undefined && onItsWay) || undefined}
        className={`${styles['step'] ?? ''} ${step === 'spark' ? '' : (moment['onward'] ?? '')}`.trim()}
      >
        {step === 'spark' && (
          <>
            <p id={prompt} className={styles['prompt']}>
              Which comes to mind?
            </p>
            <Pills
              choices={[
                ...sparks.map((spark, index) => ({ id: String(index), words: spark })),
                { id: ELSE, words: 'Something else' },
              ]}
              labelledBy={prompt}
              holds
              onPick={(id) => {
                const spark = id === ELSE ? undefined : sparks[Number(id)];
                onward(spark === undefined ? story : { ...story, spark });
              }}
            />
            <div className={styles['ways']}>{skip}</div>
          </>
        )}
        {step === 'where' && (
          <>
            <p id={prompt} className={styles['prompt']}>
              Where was it?
            </p>
            <Pills
              choices={wheres.choices}
              labelledBy={prompt}
              holds
              onPick={(id) => {
                const where = wheres.whereOf(id);
                onward(where === undefined ? story : { ...story, where });
              }}
            />
            <div className={styles['ways']}>{skip}</div>
          </>
        )}
        {step === 'tell' && who !== undefined && (
          <StoryWho
            asks={who}
            story={story}
            onGive={keep}
            onDone={(next) => {
              setWho(undefined);
              onward(next);
            }}
            skip={skip}
          />
        )}
        {step === 'tell' && who === undefined && (
          <>
            <label htmlFor={told} className={styles['prompt']}>
              Tell me what happened, like you’d tell a friend.
            </label>
            <p className={styles['hint']}>30 seconds is plenty, and rough numbers are fine.</p>
            {asksAboutFailure(question) && (
              <p className={styles['hint']}>
                It’s fine if it went wrong. How you handled it is the point.
              </p>
            )}
            {/* Telling it out loud is the big button, and the box under it an equal way in
                (DESIGN 6's story card). */}
            <SayIt
              speech={speech}
              prominent
              value={words}
              onChange={setWords}
              onType={() => {
                tellBox.current?.focus();
              }}
            />
            <textarea
              ref={tellBox}
              id={told}
              className={styles['box']}
              placeholder={EXAMPLE}
              value={words}
              onChange={(event) => {
                setWords(event.target.value);
              }}
            />
            {/* "Next" is the microphone's secondary, as voice comes first here. */}
            <div className={styles['ways']}>
              <Button
                variant="secondary"
                onPress={() => {
                  const said = words.trim();
                  const next = said === '' ? story : { ...story, words: said };
                  // Who the people in it are, before their AI hears it: none asked with no AI.
                  const asks = hear === undefined ? [] : unplaced([said], known, next.people);
                  if (asks.length === 0) onward(next);
                  else {
                    // Past the second, a name nothing marks as someone's is said as "someone".
                    keep(
                      someone(
                        next,
                        asks.slice(MOST_ASKED).filter(({ sure }) => !sure),
                      ),
                    );
                    setWho(asks.slice(0, MOST_ASKED));
                  }
                }}
              >
                Next
              </Button>
              {skip}
            </div>
          </>
        )}
        {step === 'gaps' && (
          <StoryGaps
            story={story}
            onGive={keep}
            onNext={() => {
              setGapsLeft((left) => left - 1);
            }}
            onDone={onward}
            lead={lead}
            skipWords={skipWords}
          />
        )}
        {step === 'check' && hear !== undefined && (
          <StoryCheck
            words={storyFields(story).words}
            hear={hear}
            story={story}
            onDone={onward}
            lead={lead}
            skip={skip}
          />
        )}
      </div>
    </Frame>
  );
}
