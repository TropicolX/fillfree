import { useId, useMemo } from 'react';
import type { Ask } from '../../agent/loop';
import { NAMED_ERRORS, named } from '../../errors/errors';
import { ErrorCode } from '../../errors/Failure';
import type { SiteName } from '../../report/report';
import card from '../../ui/components/card.module.css';
import { AskedFields } from './AskedFields';
import { quoted } from './run-words';
import type { LeftIn } from './seen';

/**
 * What an undo couldn't take out of the page (DESIGN 7, "An undo that left fields in"): the
 * person's to change, so said on the card of what needs them, "Still filled in" in its title's
 * place. The error's words, then each field in the form's words with "Show me", as the agent's
 * stop card has them, each ringed on the page while it shows; then the code's line.
 */
export function StillFilledIn({
  left,
  site,
  onShow,
}: {
  /** The undo's own list, kept as it is while the undo stands. */
  left: readonly LeftIn[];
  site?: SiteName;
  /** Shows the person a field on the page, by its ID: whether it's still there. */
  onShow: (id: string) => Promise<boolean>;
}) {
  const title = useId();
  // One for each undo, so a field "Show me" found gone is said so until the next.
  const ask = useMemo(() => {
    const [head, ...tail] = left;
    if (head === undefined) return undefined;
    return {
      fields: [
        { id: head.id, words: head.asked },
        ...tail.map(({ id, asked }) => ({ id, words: asked })),
      ],
    } satisfies Ask;
  }, [left]);
  if (ask === undefined) return null;
  const error = named(
    NAMED_ERRORS.notTakenOut,
    ask.fields.length === 1
      ? `“${quoted(ask.fields[0].words)}”`
      : `these ${String(left.length)} fields`,
  );
  return (
    <section className={card['card']} aria-labelledby={title} data-ground="attention">
      <h3 id={title} className={card['title']}>
        Still filled in
      </h3>
      <p role="status" className={card['question']}>
        {error.words}
      </p>
      <AskedFields ask={ask} onShow={onShow} />
      <ErrorCode error={error} step="form" {...(site === undefined ? {} : { site })} />
    </section>
  );
}
