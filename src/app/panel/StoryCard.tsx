import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useGrow } from '../../ui/grow';
import { Asked, ForYou } from '../../ui/components/Asked';
import { Button } from '../../ui/components/Button';
import card from '../../ui/components/card.module.css';
import { MoreMenu } from '../../ui/components/Menu';
import { Pills } from '../../ui/components/Pills';
import type { PillChoice } from '../../ui/components/pill-choices';
import { SayIt, type Speech } from '../../ui/components/SayIt';
import type { Said, Where } from '../../bank/entry';
import { asksAboutFailure, piecesIn } from '../../questions/gaps';
import { ComesIn } from './ComesIn';
import { heardOnce } from './heard-once';
import { NOT_SURE, storyFields, unitOf, withPiece, type StoryDraft } from './story';
import {
  countAt,
  isBefore,
  isGap,
  placeAfter,
  placeBefore,
  placesFor,
  type Place,
} from './story-places';
import { StoryCheck } from './StoryCheck';
import { StoryGaps, type GapBoxes } from './StoryGaps';
import { NOT_ASKED } from './not-asked';
import { StoryWho } from './StoryWho';
import { unplaced, type Unplaced } from '../../writing/people';
import styles from './story-card.module.css';

/** The spark that's none of the card's own: the person has another moment in mind. */
const ELSE = 'else';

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

/** Someone in the story said as this, in place of what they were said as before. */
function saying(story: StoryDraft, name: string, as: Said['as']): StoryDraft {
  const people = story.people ?? [];
  return withPiece(
    story,
    'people',
    people.some((one) => one.name === name)
      ? people.map((one) => (one.name === name ? { name, as } : one))
      : [...people, { name, as }],
  );
}

/** The pills they've picked, by the place that asked. */
type Picks = Partial<Record<'spark' | 'where' | 'ending' | 'number', string>>;

/** Where the card is, the place it came from, and what was heard before where that's the check. */
interface Walk {
  place: Place;
  from?: Place;
  heard?: readonly string[];
}

/** The shape of a told story, in the grey of the box before anything is typed. */
const EXAMPLE =
  'For example, two of the crew left in launch week, so I ran the handover, and we sailed on time.';

/**
 * The story card (SPEC 4.14; DESIGN 6), for a "time when" question the person has no story for:
 * a spark to think of a moment, where it was, what happened, in their own words, and what the
 * story's missing, found in code. Every step can be skipped, and what they gave is kept as they
 * go (`onKeep`), so leaving half way still helps the next draft. Each step ends in its way on,
 * "Back" to the question before it, with what they gave there still in it (DESIGN 7, "A story's
 * waits show the story, and each step has a way back"), and "Skip"; "I'll type it myself", which leaves at any step, keeping what it was given, for the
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
  /**
   * The card is done with: `kept` says whether anything was. The step it ended on stays on show,
   * past pressing, while what it was told is saved, for the question's own card to take its place.
   */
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
  const [{ place, from, heard }, setWalk] = useState<Walk>({ place: 'spark' });
  // Done with: the step it ended on stays as it is until what comes next takes its place.
  const [done, setDone] = useState(false);
  const isDone = useRef(false);
  const [story, setStory] = useState<StoryDraft>({});
  const [words, setWords] = useState('');
  const [picks, setPicks] = useState<Picks>({});
  const [boxes, setBoxes] = useState<GapBoxes>({ part: '', amount: '' });
  // Who to ask about, once they've told it and before it's heard, where there's someone to ask.
  const [asks, setAsks] = useState<readonly Unplaced[]>([]);
  const [hearing] = useState(heardOnce);
  const body = useRef<HTMLDivElement>(null);
  const tellBox = useRef<HTMLTextAreaElement>(null);
  useGrow(tellBox, words);
  const asking = useRef<HTMLHeadingElement>(null);
  // The story as last kept, so moving on never keeps it twice, whatever the state has caught up to.
  const latest = useRef<StoryDraft>(story);
  // Its question takes the keyboard as it's shown where the card before it was just answered, as
  // the question's own card does (AskCard).
  useEffect(() => {
    if (takeFocus) asking.current?.focus();
  }, [takeFocus]);
  // Each question takes the keyboard as it comes, once the person has moved on from the first: on
  // what they gave it, where they've been here before.
  const been = from !== undefined;
  const wentBack = from !== undefined && isBefore(place, from);
  useEffect(() => {
    if (!been) return;
    const first = (which: string) => body.current?.querySelector<HTMLElement>(which);
    const theirs = first('[data-picked]') ?? (wentBack ? first('textarea, input') : undefined);
    (theirs ?? first('button, textarea, input'))?.focus();
  }, [place, been, wentBack]);

  const kept = (next: StoryDraft) => Object.values(next).some((value) => value !== undefined);

  /** Keeps the story as it now is, and says so. */
  const keep = (next: StoryDraft) => {
    latest.current = next;
    setStory(next);
    onKeep(next);
  };

  /** What was heard in the story, where it's been heard: undefined where it's still to be. */
  const heardIn = (next: StoryDraft) => hearing.known(storyFields(next).words, next.people ?? []);

  /** The places the story as it now is gets asked at: the check, where there's something to check. */
  const askedAt = (next: StoryDraft, unit = picks.number, people = asks) =>
    placesFor({
      story: next,
      people: people.length,
      unit,
      checks: hear !== undefined && storyFields(next).words !== '' && heardIn(next)?.length !== 0,
    });

  const goTo = (next: StoryDraft, at: Place) => {
    const known = at === 'check' ? heardIn(next) : undefined;
    setWalk({
      place: at,
      from: place,
      ...(known === undefined ? {} : { heard: known }),
    });
  };

  /** The card's work is over: nothing in it is pressed again, nor heard from. */
  const finish = () => {
    isDone.current = true;
    setDone(true);
  };

  /** Keeps what this question was given, if anything, and moves to the next one asked, or closes. */
  const onward = (
    next: StoryDraft,
    {
      past = place,
      unit,
      people,
    }: { past?: Place; unit?: string | undefined; people?: readonly Unplaced[] } = {},
  ) => {
    // A check still being heard as they skipped it has nothing more to say.
    if (isDone.current) return;
    if (next !== latest.current) keep(next);
    const at = placeAfter(past, askedAt(next, unit, people));
    if (at !== undefined) {
      goTo(next, at);
      return;
    }
    finish();
    onClose(kept(next));
  };

  /** What's in the box as the story's words, and who in it to ask about before their AI hears it. */
  const telling = (): { told: StoryDraft; people: readonly Unplaced[] } => {
    const said = words.trim();
    const people = hear === undefined ? [] : unplaced([said], known);
    // Someone placed already and still in it stays as they said; one no longer in it goes.
    const placed = story.people?.filter(({ name }) => people.some((one) => one.name === name));
    let told = withPiece(story, 'words', said === '' ? undefined : said);
    told = withPiece(told, 'people', placed?.length === 0 ? undefined : placed);
    // A piece they've since put in the story itself isn't said again after it.
    const says = piecesIn(said);
    if (says.has('part')) told = withPiece(told, 'part', undefined);
    if (says.has('ending')) told = withPiece(told, 'ending', undefined);
    if (says.has('number')) told = withPiece(told, 'figure', undefined);
    return { told, people };
  };

  /** "Next" on the box: who's in it is asked first, two at most, where there's an AI to hear it. */
  const tell = () => {
    const { told, people } = telling();
    // Past the second, a name nothing marks as someone's is said as "someone".
    const rest = people.slice(MOST_ASKED).filter(({ sure }) => !sure);
    const asked = people.slice(0, MOST_ASKED);
    setAsks(asked);
    onward(someone(told, rest), { people: asked });
  };

  /** One of a question's pills, picked: what it gives the story, and what it takes the place of. */
  const pick = (at: keyof Picks, id: string) => {
    setPicks({ ...picks, [at]: id });
    if (at === 'spark') {
      onward(withPiece(story, 'spark', id === ELSE ? undefined : sparks[Number(id)]));
    } else if (at === 'where') onward(withPiece(story, 'where', wheres.whereOf(id)));
    else if (at === 'ending') {
      onward(withPiece(story, 'ending', id === NOT_SURE ? undefined : id));
    } else {
      // A figure is of its unit: another one's is asked afresh.
      const same = id === picks.number;
      if (!same) setBoxes({ ...boxes, amount: '' });
      onward(same ? story : withPiece(story, 'figure', undefined), { unit: id });
    }
  };

  /** A gap's box, sent: what's in it, or nothing where it's empty. */
  const send = () => {
    if (place === 'part') {
      const part = boxes.part.trim();
      onward(withPiece(story, 'part', part === '' ? undefined : part));
      return;
    }
    const amount = boxes.amount.trim();
    const figure = amount === '' ? undefined : unitOf(picks.number)?.as(amount);
    onward(withPiece(story, 'figure', figure));
  };

  /**
   * "I'll type it myself": what it was given is kept, with a name not yet answered said as
   * "someone", as Skip has it. What's typed and not yet sent with "Next" is kept too, as it's what
   * they'd go on to type, and with no one asked who's who, every name in it that an AI would hear
   * is "someone".
   */
  const typeIt = () => {
    const { told, people } =
      place === 'tell' && words.trim() !== '' ? telling() : { told: latest.current, people: asks };
    const next = someone(told, people);
    if (next !== latest.current) keep(next);
    finish();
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
  const onItsWay = place !== 'spark';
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

  if (done && inside !== undefined) return null;

  const count = countAt(place, story, hear !== undefined);
  // A step's way on, where it's its only button, is the primary pill, but inside another card.
  const lead = inside === undefined ? 'primary' : 'secondary';
  const who = place === 'who-1' ? asks[0] : place === 'who-2' ? asks[1] : undefined;
  const said = story.people?.find(({ name }) => name === who?.name);

  /** Whether each question has been answered, as it may be where they've gone back to it. */
  const answered: Readonly<Record<Place, boolean>> = {
    spark: picks.spark !== undefined,
    where: picks.where !== undefined,
    tell: story.words !== undefined,
    'who-1': said !== undefined,
    'who-2': said !== undefined,
    part: story.part !== undefined,
    ending: story.ending !== undefined || picks.ending === NOT_SURE,
    // Its unit alone, too, as its pill is filled: its amount is the next question.
    number: picks.number !== undefined,
    amount: story.figure !== undefined,
    check: false,
  };
  const given = answered[place];

  /** "Skip" passes the question on show, and "Keep it" one they've answered, as it is. */
  const pass = () => {
    // Who's who skipped: each name not yet answered is said as "someone".
    if (who !== undefined && !given) onward(someone(latest.current, asks), { past: 'who-2' });
    // A figure kept is kept whole: its amount isn't asked again.
    else if (place === 'number' && story.figure !== undefined) onward(story, { past: 'amount' });
    else onward(story);
  };
  const before = placeBefore(place, askedAt(story));
  /** The foot of the question on show: its way on, where it has one, "Back", and what passes it. */
  const foot = (on?: ReactNode) => (
    <div className={styles['ways']} data-links={on === undefined || undefined}>
      {on}
      {/* Together where there's no room beside its way on, never one of them alone on a line. */}
      <div className={styles['past']}>
        {before !== undefined && (
          <Button
            variant="link"
            onPress={() => {
              goTo(story, before);
            }}
          >
            Back
          </Button>
        )}
        {/* An answer in its box is kept with its way on: "Keep it" beside that would say it twice. */}
        {!(given && on !== undefined) && (
          <Button variant="link" onPress={pass}>
            {given ? 'Keep it' : inside === undefined ? 'Skip' : 'Skip this step'}
          </Button>
        )}
      </div>
    </div>
  );
  const way = from === undefined ? undefined : wentBack ? 'back' : 'onward';
  const Frame = inside === undefined ? 'section' : 'div';
  return (
    <Frame
      {...(inside === undefined
        ? {
            className: card['card'],
            'aria-labelledby': `${title} ${asked}`,
            'data-ground': 'attention',
            inert: done,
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
      {/* Each step after the first comes in from the right, as the one before it was answered, and
          one they go back to from the left. The gaps are one step, with its list. */}
      <ComesIn
        ref={body}
        key={isGap(place) ? 'gaps' : place}
        way={way}
        data-leads={(inside === undefined && onItsWay) || undefined}
      >
        {place === 'spark' && (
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
              picked={picks.spark}
              holds
              onPick={(id) => {
                pick('spark', id);
              }}
            />
            {foot()}
          </>
        )}
        {place === 'where' && (
          <>
            <p id={prompt} className={styles['prompt']}>
              Where was it?
            </p>
            <Pills
              choices={wheres.choices}
              labelledBy={prompt}
              picked={picks.where}
              holds
              onPick={(id) => {
                pick('where', id);
              }}
            />
            {foot()}
          </>
        )}
        {who !== undefined && (
          <StoryWho
            ask={who}
            said={said}
            onPick={(as) => {
              onward(saying(story, who.name, as));
            }}
            foot={foot()}
          />
        )}
        {place === 'tell' && (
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
            {foot(
              <Button variant="secondary" onPress={tell}>
                Next
              </Button>,
            )}
          </>
        )}
        {isGap(place) && (
          <StoryGaps
            story={story}
            place={place}
            way={from !== undefined && isGap(from) ? way : undefined}
            ending={answered.ending ? picks.ending : undefined}
            unit={picks.number}
            boxes={boxes}
            onType={(box, typed) => {
              setBoxes({ ...boxes, [box]: typed });
            }}
            onPick={(id) => {
              pick(place === 'ending' ? 'ending' : 'number', id);
            }}
            onSend={send}
            foot={foot}
            lead={lead}
          />
        )}
        {place === 'check' && hear !== undefined && (
          <StoryCheck
            words={storyFields(story).words}
            hear={(said, people) => hearing.hear(said, people, hear)}
            {...(heard === undefined ? {} : { heard })}
            onFix={hearing.fix}
            story={story}
            onDone={onward}
            lead={lead}
            foot={foot}
          />
        )}
      </ComesIn>
    </Frame>
  );
}
