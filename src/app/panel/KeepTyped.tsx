import { useContext, useEffect, useId, useRef, useState } from 'react';
import { CheckboxGroup } from 'react-aria-components';
import { NAMED_ERRORS, named } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { Checkbox } from '../../ui/components/Choice';
import { FieldMessage } from '../../ui/components/Field';
import { TICK_FIRST } from './cards';
import type { OfferState } from './StoryOffer';
import type { TypedAnswer } from './typed-answers';
import styles from './keep-typed.module.css';

interface KeepTypedProps {
  /** The answers typed on the page, in the form's order (`typedIn`). */
  offers: readonly TypedAnswer[];
  /** "Keep them": those ticked, kept as a card's answers are; fails where one wasn't. */
  onKeep: (chosen: readonly TypedAnswer[]) => Promise<void>;
  /** "No thanks": the block goes, not to be offered again for this send. */
  onDrop: () => void;
}

/** What a kept answer said last time, under it, as a card says it. */
const lastWords = ({ last }: TypedAnswer) =>
  last === undefined ? undefined : `Last time you answered “${last}”.`;

/** The check before an answer that's kept, as "Keep this as a story?" has. */
function Check() {
  return (
    <svg className={styles['check']} viewBox="0 0 24 24" strokeWidth="2.2" aria-hidden="true">
      <path d="M5 12.5l4.5 4.5L19 7.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/**
 * A question and the answer typed to it, the answer cut at three lines (read out whole), and
 * what was kept before where it said otherwise, until this one is kept in its place.
 */
function Said({ offer, kept }: { offer: TypedAnswer; kept: boolean }) {
  const last = kept ? undefined : lastWords(offer);
  return (
    <span className={styles['words']}>
      <span className={styles['question']}>{offer.question}</span>
      <span className={styles['answer']}>{offer.words}</span>
      {last !== undefined && <span className={styles['last']}>{last}</span>}
    </span>
  );
}

/**
 * "Keep your answers for next time?" (SPEC 4.2; DESIGN 7, "Answers typed on the page"): what the
 * person typed on a form's own page to questions fillfree left them, offered once they sent it
 * themselves, under the line that it's kept at Applied. A quiet block, as "Keep this as a story?"
 * is. Each answer is ticked to keep; one alone has no box. Kept, it says so with a check by each
 * answer kept, and its heading takes the keyboard, as the button pressed is gone. While it's being
 * kept, neither button does anything.
 */
export function KeepTyped({ offers, onKeep, onDrop }: KeepTypedProps) {
  const heading = useId();
  const shown = useContext(ShownAt);
  const title = useRef<HTMLHeadingElement>(null);
  const [state, setState] = useState<OfferState>('offered');
  const [ticked, setTicked] = useState<ReadonlySet<string>>(
    () => new Set(offers.map(({ question }) => question)),
  );
  const one = offers.length === 1;
  const chosen = offers.filter(({ question }) => one || ticked.has(question));
  const kept = state === 'kept';
  const keeping = state === 'keeping';
  // "Keep them" pressed with none ticked: said under the answers till one is.
  const [early, setEarly] = useState(false);
  const boxes = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (kept) title.current?.focus();
  }, [kept]);

  const keep = () => {
    if (chosen.length === 0) {
      setEarly(true);
      boxes.current?.querySelector('input')?.focus();
      return;
    }
    setState('keeping');
    onKeep(chosen).then(
      () => {
        setState('kept');
      },
      () => {
        setState('failed');
      },
    );
  };

  return (
    <section className={styles['offer']} aria-labelledby={heading} aria-busy={keeping}>
      <h2 id={heading} ref={title} tabIndex={-1} className={styles['title']}>
        {kept
          ? 'Kept for next time'
          : one
            ? 'Keep your answer for next time?'
            : 'Keep your answers for next time?'}
      </h2>
      {kept || one ? (
        <ul className={styles['answers']}>
          {(kept ? chosen : offers).map((offer) => (
            <li key={offer.question} className={styles['said']}>
              {kept && <Check />}
              <Said offer={offer} kept={kept} />
            </li>
          ))}
        </ul>
      ) : (
        <CheckboxGroup
          ref={boxes}
          aria-labelledby={heading}
          className={styles['answers']}
          value={[...ticked]}
          isDisabled={keeping}
          isInvalid={early}
          onChange={(now) => {
            setTicked(new Set(now));
            setEarly(false);
          }}
        >
          {offers.map((offer) => (
            // The question and its answer are the box's words: the whole row ticks it, and
            // it's read out as what's kept.
            <Checkbox key={offer.question} long value={offer.question}>
              <Said offer={offer} kept={false} />
            </Checkbox>
          ))}
          <FieldMessage error={TICK_FIRST} />
        </CheckboxGroup>
      )}
      {!kept && (
        <>
          <p className={styles['why']}>
            {`fillfree offers ${one ? 'it' : 'them'} when a form asks the same.`}
          </p>
          {state === 'failed' && (
            <Failure
              error={named(NAMED_ERRORS.typedUnkept, one ? 'it' : 'them')}
              className={styles['failed']}
              {...shown}
            />
          )}
          <div className={styles['actions']}>
            {/* Pressed with none ticked, it says so: a disabled button couldn't say why. */}
            <Button variant="secondary" isPending={keeping} working="Keeping" onPress={keep}>
              {one ? 'Keep it' : 'Keep them'}
            </Button>
            <Button variant="link" isDisabled={keeping} onPress={onDrop}>
              No thanks
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
