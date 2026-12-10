import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Said, StoryFields } from '../../bank/entry';
import { questionOf, type Standing } from '../../bank/standing';
import type { Topic } from '../../engine/classify';
import type { QueueItem } from '../../queue/item';
import type { QuestionKind } from '../../questions/kind-names';
import { AnswerCard, choicesOf } from '../onboarding/AnswerCard';
import type { OneTapAnswer } from '../panel/seen';
import styles from './applications.module.css';
import { OwnCard } from './OwnCard';
import { PieceCard } from './PieceCard';
import { StartStory } from './StartStory';
import { storyKeeping } from './start-telling';
import type { CaptureAsked, CardAsked, OwnAsked, PieceAsked, StartAsks } from './start-questions';

/*
 * What the queue asks before it starts (SPEC 4.9), above "Start applying" while the
 * queue is off with jobs up next: the questions only the person can answer that the waiting
 * applications ask, all at once, so the queue can run without stopping to ask. Each is a card
 * at a time, as on "answer once", with the applications asking it. Any can wait for its form,
 * and "Start applying" goes on at any point: what isn't answered is asked as it comes up. Then
 * the pieces their entries lack for the open questions (DESIGN 7), a tap each, and the story
 * cards, as the side panel draws them, inside the step's card.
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
   * What a story card is told, kept in the bank as a story, heard by their AI for its check where
   * one is connected (`StartAsks.canHear`), and a kind turned off. Left out, no story card is
   * asked.
   */
  telling?: {
    keep: (story: StoryFields, id?: string) => Promise<{ id: string }>;
    hear?: (words: string, told: readonly Said[]) => Promise<readonly string[]>;
    turnOff: (kind: QuestionKind) => Promise<unknown>;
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
 * their entries lack, then the story cards, where it can keep a story.
 */
const askingOf = ({ cards, asked, pieces, captures }: StartAsks, tells: boolean): Asking[] => [
  ...cards.map((card) => ({ key: card.topic, card, from: card.from })),
  ...asked.map((own) => ({ key: `own ${own.keptAs}`, own, from: own.from })),
  ...pieces.map((piece) => ({ key: `piece ${piece.oneTap.id}`, piece, from: piece.from })),
  ...captures
    .filter(({ kind }) => tells && kind === 'a-time-when')
    .map((capture) => ({
      // The same card however many applications come to ask it, as answers are read again.
      key: `capture ${capture.kind} ${capture.kind === 'why' ? capture.from.join() : capture.question}`,
      capture,
      from: capture.from,
    })),
];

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

export function BeforeStart({
  waiting,
  asking,
  onChecking,
}: {
  waiting: readonly QueueItem[];
  asking: StartAsking;
  /**
   * Told whether it's still reading what the applications ask. The section says so beside
   * "Start applying", not here above it, so the button doesn't move as the reading ends.
   */
  onChecking?: (checking: boolean) => void;
}) {
  const heading = useId();
  const [asks, setAsks] = useState<StartAsks>();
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
        setPicking(undefined);
      },
      // Unread, nothing is asked here: each application asks as it comes up.
      () => {
        if (!gone) setAsks({ cards: [], asked: [], pieces: [], captures: [] });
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
  if (now === undefined) return null;
  const titles = new Map(waiting.map(({ id, title }) => [id, title]));
  const picked = picking?.key === now.key ? picking.choice : undefined;
  // Kept, the questions are read again, and what it answers goes; not, it can be picked again.
  // A form whose choices the answer doesn't fit still asks it in the same words: it's not asked
  // again here, where a second answer would only take the first's place.
  const keeping = (choice: string, kept: Promise<unknown>) => {
    moved.current = true;
    const { key } = now;
    setPicking({ key, choice });
    kept.then(
      () => {
        setDone((then) => [...then, key]);
        setAnswered((times) => times + 1);
      },
      () => {
        setPicking(undefined);
      },
    );
  };
  const later = () => {
    moved.current = true;
    setDone((then) => [...then, now.key]);
  };
  // Done with, a story card goes, and once what it was told is kept, the questions are read
  // again, for any other it answers.
  const told = () => {
    moved.current = true;
    const { key } = now;
    setDone((then) => [...then, key]);
    void stories?.kept(key).then(() => {
      setAnswered((times) => times + 1);
    });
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
    <section className={styles['before']} aria-labelledby={heading}>
      <h3 id={heading} className={styles['groupTitle']}>
        Before fillfree starts
        <span className={styles['count']}>{open.length.toLocaleString()}</span>
      </h3>
      <p className={styles['beforeLine']}>
        Only you can answer these. Answer them now and fillfree won’t stop to ask.
      </p>
      <div className={styles['ask']}>
        {'card' in now ? (
          <AnswerCard
            key={now.key}
            topic={now.card.topic}
            face={{ ...questionOf(now.card.topic), note: undefined }}
            choices={choicesOf(now.card.topic)}
            picked={picked}
            question={question}
            heading="h4"
            onAnswer={(standing) => {
              keeping(standing.choice, asking.save(standing));
            }}
            onLater={later}
            onDeclineAll={undefined}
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
              moved.current = true;
              setDone((then) => [...then, now.key]);
              void telling?.turnOff(now.capture.kind).then(() => {
                setAnswered((times) => times + 1);
              });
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
              keeping(pill ?? words, asking.keep({ question: keptAs, topic, words }));
            }}
            onLater={later}
          />
        )}
        <p className={styles['asked']}>{askedBy(now.from, titles)}</p>
      </div>
    </section>
  );
}
