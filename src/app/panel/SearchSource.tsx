import { useContext, useId } from 'react';
import type { PlantedInstruction } from '../../ai/planted-instructions';
import { ERRORS } from '../../errors/errors';
import { ErrorCode, ShownAt } from '../../errors/Failure';
import type { Hook } from '../../research/hooks';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import styles from '../../ui/components/tap-card.module.css';
import { WaitWords } from '../../ui/components/Waiting';
import { HookList, NOTE, PlantedLines, useLineAfterPress } from './HookParts';

/**
 * Where a web search for the company is (SPEC 4.14; DESIGN 6): a question until it's pressed,
 * saying whose account pays and, where the provider's price list says, about how much; then
 * searching; then what it gave, or that it didn't work. `name` is the company's, as its posting
 * writes it.
 */
export type SearchStep = { name: string } &
  /** `account`: whose account the search goes on, by its provider's name. */
  (
    | { step: 'ask'; account: string; price?: number | undefined }
    | { step: 'searching' }
    | { step: 'read'; hooks: readonly Hook[]; planted: readonly PlantedInstruction[] }
    /** With what another try costs, as the first was asked. */
    | { step: 'failed'; account: string; price?: number | undefined }
  );

/**
 * The search's button: what its searches cost, in US cents to a tenth, said before it runs, or
 * just "Search" where they cost nothing. What their AI charges to read the pages can't be known
 * before, so it's "about".
 */
export const searchButton = (price: number | undefined, words = 'Search'): string =>
  price === undefined ? words : `${words}, about ${String(Math.round(price * 1000) / 10)}¢`;

/**
 * A web search as a source (DESIGN 6): its question, then one line while it searches, then its
 * hooks, each with the site it's on, under where they're from, in the same place. The line takes
 * the keyboard as the button goes, and says each change.
 */
export function SearchSource({
  search,
  hooks,
  first,
  labelledBy,
  onSearch,
  ticked,
  onTick,
}: {
  search: SearchStep;
  /** Its hooks to tick, once it's read: none another source offers already (`searchHooks`). */
  hooks: readonly Hook[];
  /** Whether its list is the first in the section, which says that only ticks go in. */
  first: boolean;
  /** The section's label, where a list above or the posting's reading line has it over them. */
  labelledBy: string | undefined;
  onSearch: () => void;
  ticked: ReadonlySet<string>;
  onTick: (key: string, on: boolean) => void;
}) {
  const question = useId();
  const why = useId();
  const said = useId();
  const own = useId();
  const shown = useContext(ShownAt);
  const { line, pressed } = useLineAfterPress(search.step);

  if (search.step === 'ask') {
    return (
      <div className={styles['source']}>
        <p id={question} className={styles['label']}>
          Search the web for {search.name}?
        </p>
        <p id={why} className={styles['from']}>
          Your AI does the search, and your {search.account} account pays for it. Only what the
          pages it finds say is kept.
        </p>
        <div>
          <NeedsInternet alone>
            <Button
              variant="secondary"
              aria-describedby={`${question} ${why}`}
              onPress={() => {
                pressed();
                onSearch();
              }}
            >
              {searchButton(search.price)}
            </Button>
          </NeedsInternet>
        </div>
      </div>
    );
  }
  const words = {
    searching: <WaitWords>Searching the web</WaitWords>,
    read:
      hooks.length > 0
        ? `From a web search.${first ? ` ${NOTE}` : ''}`
        : 'The search found nothing more to tick.',
    failed: ERRORS.searchFailed.words,
  }[search.step];
  return (
    <div className={styles['source']}>
      {/* Where nothing above has the section's label, its list does, as the first to come. */}
      {hooks.length > 0 && labelledBy === undefined && (
        <p id={own} className={styles['label']}>
          Which of these matter to you?
        </p>
      )}
      {hooks.length > 0 && (
        <HookList
          hooks={hooks}
          labelledBy={labelledBy ?? own}
          describedBy={said}
          ticked={ticked}
          onTick={onTick}
        />
      )}
      <div className={styles['said']}>
        <p id={said} ref={line} role="status" tabIndex={-1} className={styles['from']}>
          {words}
        </p>
        {search.step === 'failed' && (
          <>
            <div>
              <NeedsInternet alone>
                <Button
                  variant="secondary"
                  aria-describedby={said}
                  onPress={() => {
                    pressed();
                    onSearch();
                  }}
                >
                  {searchButton(search.price, 'Try again')}
                </Button>
              </NeedsInternet>
            </div>
            <ErrorCode error={ERRORS.searchFailed} {...shown} />
          </>
        )}
      </div>
      {search.step === 'read' && <PlantedLines planted={search.planted} />}
    </div>
  );
}
