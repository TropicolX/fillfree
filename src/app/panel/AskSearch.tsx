import { useRef, useState, type ReactNode } from 'react';
import { otherAmong } from '../../engine/schools';
import { MOST_SEARCHED } from '../../page/contract';
import type { FieldOption } from '../../page/snapshot/fields';
import { Button } from '../../ui/components/Button';
import card from '../../ui/components/card.module.css';
import { Field } from '../../ui/components/Field';
import { SEARCH_FIRST } from './cards';
import { quoted } from './run-words';
import styles from './ask-card.module.css';

/** The most of what a search found that a card shows: past it, more words find theirs sooner. */
const MOST_FOUND = 10;

interface AskSearchProps {
  /** The ID of the card's question, which names the box. */
  asked: string;
  /** Whether a search or a pick is on its way: the card takes no other meanwhile. */
  going: boolean;
  /** "Skip". */
  skip: ReactNode;
  /** What was answered the last time a form asked this, where fillfree kept it. */
  last?: string;
  /** Their school, where the list is one of schools that didn't have it by its name. */
  school?: string;
  /** What the last search of this box found: the words searched, and what the box listed. */
  found?: { words: string; options: readonly FieldOption[] };
  /** Searches the box on the page for these words. */
  onSearch: (words: string) => void;
  /** Where a result was picked, its place in what was found: it fills in, seen taken. */
  taken?: number;
  /** Puts in the one picked from what was found, at its place there. */
  onPick: (choice: FieldOption, place: number) => void;
  /**
   * What was answered, where this is an answer gone back to. Such a box can't be changed from
   * here: the page refuses to type over what it holds, since a lookup that finds nothing would
   * clear it. So the card says what was answered, and where to change it.
   */
  given?: string;
}

/**
 * What a card for a box that lists only what's typed into it holds under its question (Ashby's
 * location box, say). The person's words are searched in the form's own box, which the card says
 * before they press, and what it lists comes back as answers to pick from, one a row, since
 * places run long. A pick goes in by the same words. A search that finds nothing says so, with
 * the words, so they can try others.
 */
export function AskSearch({
  asked,
  going,
  skip,
  last,
  school,
  found,
  onSearch,
  taken,
  onPick,
  given,
}: AskSearchProps) {
  const [words, setWords] = useState(found?.words ?? last ?? '');
  // "Search" pressed with the box empty, said under it till something's typed.
  const [early, setEarly] = useState(false);
  const form = useRef<HTMLFormElement>(null);
  if (given !== undefined) {
    return (
      <>
        <p className={card['caption']}>
          You answered “{given}”. To change it, change it in the form’s own box on the page.
        </p>
        <div className={styles['foot']}>{skip}</div>
      </>
    );
  }
  const labels = found?.options.map(({ label }) => label) ?? [];
  // A list of schools' "Other" is offered under what's found, and isn't one of them.
  const other = school === undefined ? undefined : otherAmong(labels);
  const many = labels.length - (other === undefined ? 0 : 1);
  const shown = (found?.options ?? []).flatMap((choice, place) =>
    place < MOST_FOUND || place === other ? [{ choice, place }] : [],
  );
  // Under the box: what searching does, until it's done; then what it found.
  const said =
    found === undefined
      ? last === undefined
        ? 'fillfree types this into the form’s own box to search it.'
        : 'What you answered last time is in the box. Search for it, or change it first.'
      : many === 0
        ? `Nothing found for “${quoted(found.words)}”. Try other words${other === undefined ? '' : `, or pick “${labels[other] ?? ''}”`}.`
        : many > MOST_FOUND
          ? `Found ${String(many)}, and these are the first ${String(MOST_FOUND)}. Type more of it to find yours.`
          : `Found ${String(many)}. Pick yours, or search again.`;

  return (
    <>
      <form
        ref={form}
        className={styles['search']}
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          if (going) return;
          if (words.trim() !== '') {
            onSearch(words);
            return;
          }
          setEarly(true);
          form.current?.querySelector('input')?.focus();
        }}
      >
        <Field
          aria-labelledby={asked}
          value={words}
          // As many as the page's box is searched for: past it the search would be refused.
          maxLength={MOST_SEARCHED}
          isDisabled={going}
          {...(early ? { error: SEARCH_FIRST } : {})}
          onChange={(typed) => {
            setWords(typed);
            setEarly(false);
          }}
        />
        {/* Waiting only while a search is on its way, or what it found goes in: pressed with the box
            empty, it says so. */}
        <Button
          variant="secondary"
          type="submit"
          isDisabled={going && taken !== undefined}
          isPending={going && taken === undefined}
          working="Searching"
        >
          Search
        </Button>
      </form>
      {shown.length > 0 && (
        <div
          role="group"
          aria-label={`What the form found for “${found?.words ?? ''}”`}
          className={card['answers']}
          data-stacked
        >
          {shown.map(({ choice, place }) => (
            <Button
              // A form may word two results alike, so each is told apart by its place.
              key={place}
              variant="answer"
              isDisabled={going}
              picked={taken === place}
              onPress={() => {
                onPick(choice, place);
              }}
            >
              {choice.label}
            </Button>
          ))}
        </div>
      )}
      {/* Said aloud as it changes: a search's outcome comes back with no other sign. */}
      <p className={card['caption']} aria-live="polite">
        {said}
      </p>
      <div className={styles['foot']}>{skip}</div>
    </>
  );
}
