import { useId, useState } from 'react';
import type { Ask } from '../../agent/loop';
import { Button } from '../../ui/components/Button';
import styles from './asked-fields.module.css';

/** The most fields the card lists: the rest are counted under them. */
const MOST = 5;

/**
 * "Not on the page", where "Show me" was: the press took the button away, and the keyboard's place
 * with it, so the words take it, which has a screen reader say them.
 */
function takeThePlace(words: HTMLElement | null) {
  if (words !== null && document.activeElement === document.body) words.focus();
}

/**
 * What a run stopped for the person to answer, on its card (DESIGN 6, "The agent's stop for the
 * person's answers"), or an undo left in: each field in the page's order, one row each, quoted in
 * the form's own words, five at most with the rest counted, as every one is ringed on the page
 * while the card shows; or, where its AI named no field on the page, its words, said to be its
 * own, so they're never taken for the form's. "Show me" at a row's end brings its field into view
 * on the page; where it's gone from the page, the row says so in its place.
 */
export function AskedFields({
  ask,
  onShow,
}: {
  ask: Ask;
  /** Shows the person a field on the page, by its ID: whether it's still there. */
  onShow: (id: string) => Promise<boolean>;
}) {
  const named = useId();
  // The fields "Show me" found gone, for this stop alone: a new stop asks afresh.
  const [gone, setGone] = useState<{ ask: Ask; ids: ReadonlySet<string> }>({
    ask,
    ids: new Set(),
  });
  const goneHere = gone.ask === ask ? gone.ids : new Set<string>();
  if ('said' in ask) {
    return (
      <div className={styles['said']}>
        <span className={styles['whose']}>In your AI’s words</span>
        <p className={styles['words']}>{ask.said}</p>
      </div>
    );
  }
  const shown = ask.fields.slice(0, MOST);
  const more = ask.fields.length - shown.length;
  const show = (id: string) => {
    void onShow(id).then((there) => {
      if (there) return;
      setGone((was) => ({ ask, ids: new Set([...(was.ask === ask ? was.ids : []), id]) }));
    });
  };
  return (
    <div className={styles['asked']}>
      <ul className={styles['fields']}>
        {shown.map(({ id, words }, at) => (
          <li key={id} className={styles['field']}>
            <span id={`${named}-${String(at)}`} className={styles['question']}>
              “{words}”
            </span>
            {goneHere.has(id) ? (
              <span
                ref={takeThePlace}
                tabIndex={-1}
                aria-describedby={`${named}-${String(at)}`}
                className={styles['gone']}
              >
                Not on the page
              </span>
            ) : (
              <Button
                variant="link"
                aria-describedby={`${named}-${String(at)}`}
                onPress={() => {
                  show(id);
                }}
              >
                Show me
              </Button>
            )}
          </li>
        ))}
      </ul>
      {more > 0 && <p className={styles['more']}>And {String(more)} more, ringed on the page.</p>}
    </div>
  );
}
