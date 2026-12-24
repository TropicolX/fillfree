import { useId, useState, type ReactNode } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { Pills } from '../../ui/components/Pills';
import { followUps, PIECE_NAMES, PIECES, piecesIn, type Piece } from '../../questions/gaps';
import { ComesIn, type Way } from './ComesIn';
import { ENDINGS, NO_IDEA, NOT_SURE, UNITS, unitOf, type StoryDraft } from './story';
import type { GapPlace } from './story-places';
import styles from './story-card.module.css';

/** The gaps' questions answered in a box, and what's in each. */
export type GapBoxes = Readonly<Record<'part' | 'amount', string>>;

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
 * The list holds what it has and what's asked here, so each dot is a question still to come on
 * this step, the one asked now marked, and one passed without an answer a dash: a piece it won't
 * ask about would be a gap with no way to fill it. The card says which question is on show, and
 * keeps what they answer.
 */
export function StoryGaps({
  story,
  place,
  way,
  ending,
  unit: picked,
  boxes,
  onType,
  onPick,
  onSend,
  foot,
  lead,
}: {
  story: StoryDraft;
  /** The question on show. */
  place: GapPlace;
  /** Which way they came to it, from another here; left out where it came with the step. */
  way: Way | undefined;
  /** The ending's pill they picked, and the figure's, where they have. */
  ending: string | undefined;
  unit: string | undefined;
  boxes: GapBoxes;
  onType: (box: keyof GapBoxes, typed: string) => void;
  onPick: (id: string) => void;
  /** A box's question answered with what's in it. */
  onSend: () => void;
  /** The card's foot, under each question, given its way on where it has one. */
  foot: (on?: ReactNode) => ReactNode;
  /** A question's way on, its only button: the primary pill, but inside another card. */
  lead: 'primary' | 'secondary';
}) {
  const asked = useId();
  // What it had as this step came, so a piece given here is seen ticked off.
  const [had] = useState(() => piecesOf(story));
  const has = piecesOf(story);
  const asks = followUps(story.words ?? '');
  const ask = place === 'amount' ? 'number' : place;
  const listed = PIECES.filter((piece) => has.has(piece) || asks.includes(piece));
  // Asked and passed without an answer ("Not sure", an empty "Next").
  const passed = new Set(asks.slice(0, asks.indexOf(ask)).filter((piece) => !has.has(piece)));
  const unit = unitOf(picked);

  return (
    <>
      <ul className={styles['pieces']} aria-label="What your story has">
        {listed.map((piece) => (
          <li
            key={piece}
            className={styles['piece']}
            data-has={has.has(piece) || undefined}
            data-given={(has.has(piece) && !had.has(piece)) || undefined}
            data-passed={passed.has(piece) || undefined}
            aria-current={piece === ask ? 'step' : undefined}
          >
            <span className={styles['mark']} aria-hidden="true">
              {has.has(piece) ? (
                <svg className={styles['check']} viewBox="0 0 24 24" strokeWidth="3">
                  <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              ) : passed.has(piece) ? (
                <svg className={styles['dash']} viewBox="0 0 4 1">
                  <rect width="4" height="1" rx="0.5" />
                </svg>
              ) : (
                <svg className={styles['dot']} viewBox="0 0 2 2">
                  <circle cx="1" cy="1" r="1" />
                </svg>
              )}
            </span>
            {PIECE_NAMES[piece]}
            <VisuallyHidden>
              {has.has(piece) ? ': said' : passed.has(piece) ? ': left out' : ': not yet'}
            </VisuallyHidden>
          </li>
        ))}
      </ul>
      {/* The first comes with the step; each after it as the step itself does. */}
      <ComesIn key={place} way={way}>
        {place === 'part' && (
          <>
            <p id={asked} className={styles['prompt']}>
              What was your part?
            </p>
            <Field
              aria-labelledby={asked}
              grows
              value={boxes.part}
              onChange={(typed) => {
                onType('part', typed);
              }}
              placeholder="For example, I redid the rota"
            />
            {foot(
              <Button variant={lead} onPress={onSend}>
                Next
              </Button>,
            )}
          </>
        )}
        {place === 'ending' && (
          <>
            <p id={asked} className={styles['prompt']}>
              How did it end?
            </p>
            <Pills
              choices={[...ENDINGS.map(({ words }) => words), NOT_SURE].map((words) => ({
                id: words,
                words,
              }))}
              labelledBy={asked}
              picked={ending}
              holds
              onPick={onPick}
            />
            {foot()}
          </>
        )}
        {place === 'number' && (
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
              picked={picked}
              holds
              onPick={onPick}
            />
            {foot()}
          </>
        )}
        {place === 'amount' && unit !== undefined && (
          <>
            <p id={asked} className={styles['prompt']}>
              {unit.asks}
            </p>
            <Field
              aria-labelledby={asked}
              value={boxes.amount}
              onChange={(typed) => {
                onType('amount', typed);
              }}
              placeholder={`For example, ${unit.example}`}
            />
            {foot(
              <Button variant={lead} onPress={onSend}>
                Add it
              </Button>,
            )}
          </>
        )}
      </ComesIn>
    </>
  );
}
