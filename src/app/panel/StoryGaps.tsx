import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { Pills } from '../../ui/components/Pills';
import { followUps, PIECES, piecesIn, type Piece } from '../../questions/gaps';
import type { StoryDraft } from './story';
import styles from './story-card.module.css';

/** What the story has, a piece each, as its checklist names them (DESIGN 6). */
const LABELS: Readonly<Record<Piece, string>> = {
  situation: 'What was going on',
  part: 'Your part',
  ending: 'How it ended',
  number: 'A number',
};

/** How it ended, as SPEC 4.14 offers it; "Not sure" keeps nothing. */
const ENDINGS = [
  'Shipped on time',
  'Late but better',
  'It didn’t work and I learned something',
] as const;
const NOT_SURE = 'Not sure';

/** What a rough figure is of, each with its question and the shape of one in its box. */
const UNITS = [
  { id: '%', words: '%', asks: 'How much?', example: '12', as: (value: string) => `${value}%` },
  {
    id: 'time',
    words: 'Time',
    asks: 'How long?',
    example: '3 weeks',
    as: (value: string) => value,
  },
  {
    id: 'money',
    words: 'Money',
    asks: 'How much?',
    example: '£2,000',
    as: (value: string) => value,
  },
  {
    id: 'people',
    words: 'People',
    asks: 'How many?',
    example: '4',
    as: (value: string) => `${value} people`,
  },
] as const;
const NO_IDEA = 'no-idea';

/** The pieces a story has: in its words, or given on this step. */
const piecesOf = (story: StoryDraft): ReadonlySet<Piece> => {
  const has = new Set(piecesIn(story.words ?? ''));
  if (story.part !== undefined) has.add('part');
  if (story.ending !== undefined) has.add('ending');
  if (story.figure !== undefined) has.add('number');
  return has;
};

/**
 * The story card's gaps (SPEC 4.14; DESIGN 6): what the story has, ticked off piece by piece,
 * and a tap question for each piece it's missing, two at most, found in code from their words.
 * Each answer joins the story as it's given (`onGive`).
 */
export function StoryGaps({
  story,
  onGive,
  onDone,
  lead,
  skip,
}: {
  story: StoryDraft;
  onGive: (next: StoryDraft) => void;
  /** Done with the gaps, with the story as it now is. */
  onDone: (story: StoryDraft) => void;
  /** A question's way on, its only button: the primary pill, but inside another card. */
  lead: 'primary' | 'secondary';
  /** The card's "Skip", beside each question's way on, or under its taps. */
  skip: ReactNode;
}) {
  const asked = useId();
  const [asks] = useState(() => followUps(story.words ?? ''));
  const [at, setAt] = useState(0);
  const [unit, setUnit] = useState<(typeof UNITS)[number]>();
  const [typed, setTyped] = useState('');
  const has = piecesOf(story);
  const ask = asks[at];
  // Each question takes the keyboard as it comes, as each of the card's steps does (the card
  // gives the first its focus), and so does the box a unit asks for.
  const questions = useRef<HTMLDivElement>(null);
  const moved = useRef(false);
  useEffect(() => {
    if (!moved.current) return;
    questions.current?.querySelector<HTMLElement>('button, input')?.focus();
  }, [at, unit]);

  const next = (given?: StoryDraft) => {
    moved.current = true;
    if (given !== undefined) onGive(given);
    setTyped('');
    setUnit(undefined);
    if (at + 1 < asks.length) setAt(at + 1);
    else onDone(given ?? story);
  };

  return (
    <>
      <ul className={styles['pieces']} aria-label="What your story has">
        {PIECES.map((piece) => (
          <li key={piece} className={styles['piece']} data-has={has.has(piece) || undefined}>
            <span className={styles['mark']} aria-hidden="true">
              {has.has(piece) && (
                <svg className={styles['check']} viewBox="0 0 24 24" strokeWidth="3">
                  <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </span>
            {LABELS[piece]}
            <VisuallyHidden>{has.has(piece) ? ': said' : ': not yet'}</VisuallyHidden>
          </li>
        ))}
      </ul>
      <div ref={questions} className={styles['step']}>
        {ask === 'part' && (
          <>
            <p id={asked} className={styles['prompt']}>
              What was your part?
            </p>
            <Field
              aria-labelledby={asked}
              value={typed}
              onChange={setTyped}
              placeholder="For example, I redid the rota"
            />
            <div className={styles['ways']}>
              <Button
                variant={lead}
                onPress={() => {
                  const part = typed.trim();
                  next(part === '' ? undefined : { ...story, part });
                }}
              >
                Next
              </Button>
              {skip}
            </div>
          </>
        )}
        {ask === 'ending' && (
          <>
            <p id={asked} className={styles['prompt']}>
              How did it end?
            </p>
            <Pills
              choices={[...ENDINGS, NOT_SURE].map((words) => ({ id: words, words }))}
              labelledBy={asked}
              onPick={(ending) => {
                next(ending === NOT_SURE ? undefined : { ...story, ending });
              }}
            />
            <div className={styles['ways']}>{skip}</div>
          </>
        )}
        {ask === 'number' && unit === undefined && (
          <>
            <p id={asked} className={styles['prompt']}>
              Roughly how much?
            </p>
            <Pills
              choices={[
                ...UNITS.map(({ id, words }) => ({ id, words })),
                { id: NO_IDEA, words: 'No idea' },
              ]}
              labelledBy={asked}
              onPick={(id) => {
                const picked = UNITS.find((each) => each.id === id);
                if (picked === undefined) next();
                else {
                  moved.current = true;
                  setUnit(picked);
                }
              }}
            />
            <div className={styles['ways']}>{skip}</div>
          </>
        )}
        {ask === 'number' && unit !== undefined && (
          <>
            <p id={asked} className={styles['prompt']}>
              {unit.asks}
            </p>
            <Field
              aria-labelledby={asked}
              value={typed}
              onChange={setTyped}
              placeholder={`For example, ${unit.example}`}
            />
            <div className={styles['ways']}>
              <Button
                variant={lead}
                onPress={() => {
                  const value = typed.trim();
                  next(value === '' ? undefined : { ...story, figure: unit.as(value) });
                }}
              >
                Add it
              </Button>
              {skip}
            </div>
          </>
        )}
      </div>
    </>
  );
}
