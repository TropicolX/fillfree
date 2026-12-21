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
  left: readonly [LeftIn, ...LeftIn[]];
  site?: SiteName;
  /** Shows the person a field on the page, by its ID: whether it's still there. */
  onShow: (id: string) => Promise<boolean>;
}) {
  const title = useId();
  const [first, ...rest] = left;
  const error = named(
    NAMED_ERRORS.notTakenOut,
    rest.length === 0 ? `“${quoted(first.asked)}”` : `these ${String(left.length)} fields`,
  );
  // One for each undo, so a field "Show me" found gone is said so until the next.
  const ask = useMemo<Ask>(() => {
    const [head, ...tail] = left;
    return {
      fields: [
        { id: head.id, words: head.asked },
        ...tail.map(({ id, asked }) => ({ id, words: asked })),
      ],
    };
  }, [left]);
  return (
    <section className={card['card']} aria-labelledby={title} data-theme="light">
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
