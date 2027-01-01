import { useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Said, StoryFields } from '../../bank/entry';
import { questionOf, type Standing } from '../../bank/standing';
import type { Topic } from '../../engine/classify';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { NotSaved } from '../../errors/NotSaved';
import { logger } from '../../lib/logger';
import type { QueueItem } from '../../queue/item';
import type { QuestionKind } from '../../questions/kind-names';
import { AnswerCard, choicesOf } from '../onboarding/AnswerCard';
import { GroupsCard } from '../onboarding/GroupsCard';
import type { Hook } from '../../research/hooks';
import type { KeptTapKind, OneTapAnswer } from '../panel/seen';
import type { Tapped } from '../panel/TapCard';
import styles from './applications.module.css';
import { OwnCard } from './OwnCard';
import { PieceCard } from './PieceCard';
import { StartStory } from './StartStory';
import { StartTap } from './StartTap';
import { storyKeeping } from './start-telling';
import type { CaptureAsked, CardAsked, OwnAsked, PieceAsked, StartAsks } from './start-questions';
import { figure } from '../../lib/written-in';

/*
 * What the queue asks before it starts (SPEC 4.9), above "Start applying" while the
 * queue is off with jobs up next: the questions only the person can answer that the waiting
 * applications ask, all at once, so the queue can run without stopping to ask. Each is a card
 * at a time, as on "answer once", with the applications asking it. Any can wait for its form,
 * and "Start applying" goes on at any point: what isn't answered is asked as it comes up. Then
 * the pieces their entries lack for the open questions (DESIGN 7), a tap each, and the capture
 * cards, story and tap, as the side panel draws them, inside the step's card.
 */

/** What the step needs: what's asked, read again after each answer, and keeping an answer. */
export interface StartAsking {
  asks: (waiting: readonly QueueItem[]) => Promise<StartAsks>;
  /** Saves an "answer once" answer, as "answer once" saves it. */
  save: (standing: Standing) => Promise<unknown>;
  /** Keeps an answer under a form's words, for the runs to fill (SPEC 4.2). */
  keep: (answer: { question: string; topic: Topic; words: string }) => Promise<unknown>;
  /** Keeps a piece's answer on the entry it's asked of. */
  settle: (piece: PieceAsked, answer: OneTapAnswer) => Promise<unknown>;
  /**
   * What a capture card is told: a story card's, kept in the bank as a story, heard by their AI
   * for its check where one is connected (`StartAsks.canHear`); a tap card's answer, where its
   * kind has a shelf, kept on it as the side panel keeps one (`tapEntry`); a why card's, kept for
   * its application; and a kind turned off. Left out, no capture card is asked.
   */
  telling?: {
    keep: (story: StoryFields, id?: string) => Promise<{ id: string }>;
    hear?: (words: string, told: readonly Said[]) => Promise<readonly string[]>;
    shelve: (given: {
      kind: KeptTapKind;
      words: string;
      taps: readonly string[];
      profileId: string | null;
    }) => Promise<unknown>;
    turnOff: (kind: QuestionKind) => Promise<unknown>;
    /**
     * Keeps a why card's answer for its application alone (`QueueItem.answers`), as a why
     * answers no other job.
     */
    answerFor: (id: string, answer: { question: string; words: string }) => Promise<unknown>;
    /** The hooks in the job's posting at an address, for its why card: none where it can't be read. */
    hooksAt?: (address: string) => Promise<readonly Hook[]>;
  };
}

/** A question the step asks: on its "answer once" card, or in a form's own words. */
type Asking =
  | { key: string; card: CardAsked; from: readonly string[] }
  | { key: string; own: OwnAsked; from: readonly string[] }
  | { key: string; piece: PieceAsked; from: readonly string[] }
  | { key: string; capture: CaptureAsked; from: readonly string[] };

/**
 * The step's questions in the order it asks them: "answer once"'s cards, the forms', the pieces
 * their entries lack, then the capture cards, where it can keep what they tell it: the story
 * cards and the tap cards.
 */
const askingOf = ({ cards, asked, pieces, captures }: StartAsks, tells: boolean): Asking[] => [
  ...cards.map((card) => ({ key: card.topic, card, from: card.from })),
  ...asked.map((own) => ({ key: `own ${own.keptAs}`, own, from: own.from })),
  ...pieces.map((piece) => ({ key: `piece ${piece.oneTap.id}`, piece, from: piece.from })),
  ...captures
    .filter(({ kind, tap }) => tells && (kind === 'a-time-when' || tap !== undefined))
    .map((capture) => ({
      // The same card however many applications come to ask it, as answers are read again.
      key: `capture ${capture.kind} ${capture.kind === 'why' ? capture.from.join() : capture.question}`,
      capture,
      from: capture.from,
    })),
];

/** A capture asked on a tap card, with its kind: not a story card's. */
const tapCardOf = ({ kind, tap }: CaptureAsked) =>
  tap === undefined || kind === 'a-time-when' ? undefined : { kind, tap };

/**
 * Which application asks a why, and of which company where it's known: "Asked by Harbour Pilot at
 * Northwind.", as a why is about the one company.
 */
export function whyAskedBy(
  from: readonly string[],
  titles: ReadonlyMap<string, string>,
  companies: ReadonlyMap<string, string>,
): string {
  const [id] = from;
  const title = id === undefined ? undefined : titles.get(id);
  const company = id === undefined ? undefined : companies.get(id);
  if (title === undefined) return '';
  return company === undefined ? `Asked by ${title}.` : `Asked by ${title} at ${company}.`;
}

/** Which applications ask a question: "Fleet Planner", "… and Dock Scheduler", "… and 3 more". */
export function askedBy(from: readonly string[], titles: ReadonlyMap<string, string>): string {
  const named = from.map((id) => titles.get(id)).filter((title) => title !== undefined);
  const [first, second] = named;
  if (first === undefined) return '';
  if (second === undefined) return `Asked by ${first}.`;
  return named.length === 2
    ? `Asked by ${first} and ${second}.`
    : `Asked by ${first} and ${String(named.length - 1)} more.`;
}

interface BeforeStartProps {
  waiting: readonly QueueItem[];
  /**
   * The company each application is for, by its ID, where it's known: a why card names it, as
   * its question asks about "here".
   */
  companies?: ReadonlyMap<string, string>;
  asking: StartAsking;
  /**
   * Told whether it's still reading what the applications ask. The section says so beside
   * "Start applying", not here above it, so the button doesn't move as the reading ends.
   */
  onChecking?: (checking: boolean) => void;
}

export function BeforeStart({
  waiting,
  companies = new Map(),
  asking,
  onChecking,
}: BeforeStartProps) {
  const heading = useId();
  const shown = useContext(ShownAt);
  const [asks, setAsks] = useState<StartAsks>();
  const [unread, setUnread] = useState(false);
  // What the card asking now couldn't save, by its key, and the way to save it again.
  const [unsaved, setUnsaved] = useState<{ key: string; again: () => Promise<void> }>();
  // Read again after each answer, so a question it answers, in any form's words, goes.
  const [answered, setAnswered] = useState(0);
  // Answered or left on this visit, by their keys: not asked again here, though a form may
  // still ask one, as its run will.
  const [done, setDone] = useState<readonly string[]>([]);
  const [picking, setPicking] = useState<{ key: string; choice: string }>();
  // The pieces whose last tap couldn't be kept, by their keys: each says so till it's kept.
  const [failed, setFailed] = useState<readonly string[]>([]);
  const question = useRef<HTMLHeadingElement>(null);
  const moved = useRef(false);
  // The tap card whose answer is being kept, by its key: pressed again meanwhile, it isn't kept
  // twice.
  const keepingTaps = useRef<string>(undefined);
  // What each story card has been told, kept as it's told.
  const telling = asking.telling;
  const stories = useMemo(
    () => (telling === undefined ? undefined : storyKeeping(telling.keep)),
    [telling],
  );
  // Read again as the waiting applications change, as the queue is read again: the section keeps
  // the same list between.
  useEffect(() => {
    let gone = false;
    asking.asks(waiting).then(
      (found) => {
        if (gone) return;
        setAsks(found);
        setUnread(false);
        setPicking(undefined);
      },
      // Unread, nothing is asked here: each application asks as it comes up.
      (error: unknown) => {
        logger.warn('Applications: what the waiting applications ask couldn’t be read', error);
        if (gone) return;
        setAsks({ cards: [], asked: [], pieces: [], captures: [] });
        setUnread(true);
      },
    );
    return () => {
      gone = true;
    };
  }, [asking, waiting, answered]);
  const checking = asks === undefined;
  useEffect(() => {
    onChecking?.(checking);
  }, [onChecking, checking]);
  // Gone, it isn't reading for anyone any more.
  useEffect(
    () => () => {
      onChecking?.(false);
    },
    [onChecking],
  );
  const tells = asking.telling !== undefined;
  const open =
    asks === undefined ? [] : askingOf(asks, tells).filter(({ key }) => !done.includes(key));
  const [now] = open;
  // Once one is answered or left, the next card's question takes focus, as on "answer once".
  useEffect(() => {
    if (moved.current) question.current?.focus();
  }, [now?.key]);
  if (now === undefined) {
    return unread ? <Failure error={ERRORS.asksUnread} role="status" {...shown} /> : null;
  }
  const titles = new Map(waiting.map(({ id, title }) => [id, title]));
  const addresses = new Map(waiting.map(({ id, address }) => [id, address]));
  const tapping = 'capture' in now ? tapCardOf(now.capture) : undefined;
  const picked = picking?.key === now.key ? picking.choice : undefined;
  // Kept, the questions are read again, and what it answers goes; not, its card says so.
  // A form whose choices the answer doesn't fit still asks it in the same words: it's not asked
  // again here, where a second answer would only take the first's place.
  const keeping = async (choice: string, keep: () => Promise<unknown>): Promise<void> => {
    moved.current = true;
    const { key } = now;
    setPicking({ key, choice });
    await saving(key, keep);
  };
  const saving = async (key: string, keep: () => Promise<unknown>): Promise<void> => {
    try {
      await keep();
    } catch (error) {
      logger.error('Applications: an answer given before the start wasn’t saved', error);
      // It stays as they picked it, and says so, to be tried again or answered another way.
      setUnsaved({ key, again: () => saving(key, keep) });
      return;
    }
    setUnsaved(undefined);
    setDone((then) => [...then, key]);
    setAnswered((times) => times + 1);
  };
  const later = () => {
    moved.current = true;
    setUnsaved(undefined);
    setDone((then) => [...then, now.key]);
  };
  // Done with, a story card goes once what it was told is kept, and the questions are read again,
  // for any other it answers.
  const told = () => {
    moved.current = true;
    const { key } = now;
    void saving(key, () => stories?.kept(key) ?? Promise.resolve());
  };
  // A tap card's answer, kept under the question's words for every run asking it alike, and on
  // its kind's shelf where it has one, as the side panel keeps it; a why, for its application
  // alone. Kept, it goes as an answer on "answer once" does; not, the card stays with their
  // draft, to use again.
  const keepTaps = (capture: CaptureAsked, words: string, tapped: Tapped) => {
    const { key } = now;
    if (keepingTaps.current === key) return;
    keepingTaps.current = key;
    const { question: asked, kind, topic, from } = capture;
    const [only] = from;
    const keep = async () => {
      if (kind === 'why') {
        if (only === undefined || telling === undefined) {
          throw new Error('There’s no application to keep it for.');
        }
        await telling.answerFor(only, { question: asked, words });
        return;
      }
      await asking.keep({ question: asked, topic, words });
      if (kind !== 'how-you-work' && kind !== 'about-you') return;
      const taps = Object.values(tapped).flat();
      const profileId = asks?.profile?.id ?? null;
      // Kept on its shelf or not, the answer is kept for the runs.
      await telling?.shelve({ kind, words, taps, profileId }).catch(() => undefined);
    };
    void keeping(words, keep).finally(() => {
      if (keepingTaps.current === key) keepingTaps.current = undefined;
    });
  };
  // "Don't ask me this kind again": the card goes, and the questions are read again without it.
  const turnOff = (kind: QuestionKind) => {
    moved.current = true;
    void saving(now.key, () => telling?.turnOff(kind) ?? Promise.resolve());
  };
  // Kept, the piece goes and the questions are read again, for what it answers; not, it says so.
  const settling = (piece: PieceAsked, answer: OneTapAnswer) => {
    moved.current = true;
    const { key } = now;
    return asking.settle(piece, answer).then(
      () => {
        setFailed((then) => then.filter((each) => each !== key));
        setDone((then) => [...then, key]);
        setAnswered((times) => times + 1);
      },
      () => {
        setFailed((then) => (then.includes(key) ? then : [...then, key]));
      },
    );
  };
  return (
    <section data-glide className={styles['before']} aria-labelledby={heading}>
      <h3 id={heading} className={styles['groupTitle']}>
        Before fillfree starts
        <span className={styles['count']}>{figure(open.length)}</span>
      </h3>
      <p className={styles['beforeLine']}>
        Only you can answer these. Answer them now and fillfree won’t stop to ask.
      </p>
      <div className={styles['ask']}>
        {'card' in now && now.card.topic === 'ethnicity' ? (
          <GroupsCard
            key={now.key}
            question={question}
            heading="h4"
            onAnswer={(standing) => {
              void keeping(standing.choice, () => asking.save(standing));
            }}
            onLater={later}
            onDeclineAll={undefined}
          />
        ) : 'card' in now ? (
          <AnswerCard
            key={now.key}
            topic={now.card.topic}
            face={{ ...questionOf(now.card.topic), note: undefined }}
            choices={choicesOf(now.card.topic)}
            picked={picked}
            question={question}
            heading="h4"
            onAnswer={(standing) => {
              void keeping(standing.choice, () => asking.save(standing));
            }}
            onLater={later}
            onDeclineAll={undefined}
          />
        ) : 'capture' in now && tapping !== undefined ? (
          <StartTap
            key={now.key}
            question={now.capture.question}
            kind={tapping.kind}
            tap={tapping.tap}
            heading={question}
            posting={tapping.kind === 'why' ? addresses.get(now.from[0] ?? '') : undefined}
            hooksAt={telling?.hooksAt}
            onUse={({ words, tapped }) => {
              keepTaps(now.capture, words, tapped);
            }}
            onDone={later}
            onNotAsked={() => {
              turnOff(now.capture.kind);
            }}
          />
        ) : 'capture' in now ? (
          <StartStory
            key={now.key}
            question={now.capture.question}
            profile={asks?.profile}
            heading={question}
            hear={asks?.canHear === true ? telling?.hear : undefined}
            onKeep={(draft) => {
              void stories?.keep(now.key, now.capture.question, draft);
            }}
            onDone={told}
            onNotAsked={() => {
              turnOff(now.capture.kind);
            }}
          />
        ) : 'piece' in now ? (
          <PieceCard
            key={now.key}
            question={now.piece.question}
            oneTap={{ ...now.piece.oneTap, failed: failed.includes(now.key) }}
            heading={question}
            onAnswer={(answer) => settling(now.piece, answer)}
            onSkip={later}
          />
        ) : (
          <OwnCard
            key={now.key}
            asked={now.own}
            question={question}
            picked={picked}
            onAnswer={(words, pill) => {
              const { keptAs, topic } = now.own;
              void keeping(pill ?? words, () => asking.keep({ question: keptAs, topic, words }));
            }}
            onLater={later}
          />
        )}
        {unsaved?.key === now.key && <NotSaved again={unsaved.again} {...shown} />}
        <p className={styles['asked']}>
          {tapping?.kind === 'why'
            ? whyAskedBy(now.from, titles, companies)
            : askedBy(now.from, titles)}
        </p>
      </div>
    </section>
  );
}
