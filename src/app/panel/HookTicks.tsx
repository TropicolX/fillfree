import { useContext, useEffect, useId, useRef } from 'react';
import type { PlantedInstruction } from '../../ai/planted-instructions';
import { NAMED_ERRORS } from '../../errors/errors';
import { ErrorCode, ShownAt } from '../../errors/Failure';
import { hookKey } from '../../research/ai-hooks';
import type { Hook } from '../../research/hooks';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import styles from '../../ui/components/tap-card.module.css';
import { WaitWords, Waiting } from '../../ui/components/Waiting';
import { Refused } from '../../ui/components/States';
import { HookList, NOTE, PlantedLines, PostingPlanted, useLineAfterPress } from './HookParts';
import { SearchSource, type SearchStep } from './SearchSource';

export type { SearchStep } from './SearchSource';

/** The company's hooks a why card offers, or that it's still reading the posting for them. */
export type Hooks = readonly Hook[] | 'reading';

/**
 * Where reading the company's own site is (SPEC 4.14 with 2.7; DESIGN 6): a question until it's
 * pressed, which asks the browser first where fillfree may not read the site yet; then reading
 * it; then what it gave, or that the browser said no or the site couldn't be read.
 */
export type SiteStep = { domain: string } & (
  | { step: 'ask'; allowed: boolean }
  | { step: 'reading' }
  | { step: 'read'; hooks: readonly Hook[]; planted: readonly PlantedInstruction[] }
  | { step: 'refused' }
  | { step: 'failed' }
);

/** A source's hooks none listed before it offer, however cased, spaced or quoted (`hookKey`). */
const newOf = (hooks: readonly Hook[], before: readonly Hook[]): Hook[] => {
  const offered = new Set(before.map(({ words }) => hookKey(words)));
  return hooks.filter(({ words }) => !offered.has(hookKey(words)));
};

const postingHooks = (hooks: Hooks | undefined) =>
  hooks === undefined || hooks === 'reading' ? [] : hooks;

/**
 * The site's hooks a why card offers: none the posting offers already, as a tick is kept by a
 * hook's words and an answer would say it twice.
 */
export function siteHooks(hooks: Hooks | undefined, site: SiteStep | undefined): readonly Hook[] {
  return site?.step === 'read' ? newOf(site.hooks, postingHooks(hooks)) : [];
}

/** The search's hooks a why card offers: none the posting or the site offers already. */
export function searchHooks(
  hooks: Hooks | undefined,
  site: SiteStep | undefined,
  search: SearchStep | undefined,
): readonly Hook[] {
  return search?.step === 'read'
    ? newOf(search.hooks, [...postingHooks(hooks), ...siteHooks(hooks, site)])
    : [];
}

/**
 * The company's site as a source (DESIGN 6): its question, then one line while it's read, then
 * its hooks under where they're from, in the same place. The line takes the keyboard as the
 * button goes, and says each change. A no at the browser brings the question back, with why
 * under its button, which takes the keyboard back with it said.
 */
function SiteSource({
  site,
  hooks,
  first,
  labelledBy,
  ownLabel,
  onSite,
  ticked,
  onTick,
}: {
  site: SiteStep;
  /** Its hooks to tick, once it's read (`siteHooks`). */
  hooks: readonly Hook[];
  /** Whether its list is the first in the section, which says that only ticks go in. */
  first: boolean;
  /** The section's label, where the posting's list or its reading line has it over them. */
  labelledBy: string | undefined;
  /** The id its own label takes, where it has the section's label as the first list to come. */
  ownLabel: string;
  onSite: () => void;
  ticked: ReadonlySet<string>;
  onTick: (key: string, on: boolean) => void;
}) {
  const question = useId();
  const why = useId();
  const said = useId();
  const shown = useContext(ShownAt);
  const { line, pressed } = useLineAfterPress(site.step);
  const again = useRef<HTMLButtonElement>(null);
  const before = useRef(site.step);
  useEffect(() => {
    const was = before.current;
    before.current = site.step;
    // Back from reading, where the keyboard went with the line: not where it's been moved since.
    const lost = document.activeElement === null || document.activeElement === document.body;
    if (was === 'reading' && site.step === 'refused' && lost) again.current?.focus();
  }, [site.step]);
  const { domain } = site;

  if (site.step === 'ask' || site.step === 'refused') {
    // Only a site fillfree may not read yet is asked for, so a no is to that question.
    const allowed = site.step === 'ask' && site.allowed;
    const refused = site.step === 'refused';
    return (
      <div className={styles['source']}>
        <p id={question} className={styles['label']}>
          {allowed ? `Read ${domain} for more to tick?` : `Allow fillfree on ${domain}?`}
        </p>
        <p id={why} className={styles['from']}>
          {allowed
            ? 'Their home page and the pages their posting links to.'
            : 'To read their home page and the pages their posting links to, for more to tick.'}
        </p>
        <div>
          <NeedsInternet alone>
            <Button
              ref={again}
              variant="secondary"
              aria-describedby={refused ? `${question} ${why} ${said}` : `${question} ${why}`}
              onPress={() => {
                pressed();
                onSite();
              }}
            >
              {allowed ? 'Read it' : 'Allow'}
            </Button>
          </NeedsInternet>
        </div>
        {refused && (
          <Refused id={said} title={`You didn’t allow ${domain}.`}>
            fillfree hasn’t read it. To read it, try again and say yes when your browser asks.
          </Refused>
        )}
      </div>
    );
  }
  const words = {
    reading: <WaitWords>{`Reading ${domain}`}</WaitWords>,
    read:
      hooks.length > 0
        ? `From ${domain}.${first ? ` ${NOTE}` : ''}`
        : `Nothing more on ${domain} to tick.`,
    failed: NAMED_ERRORS.siteUnread.words(domain),
  }[site.step];
  return (
    <div className={styles['source']}>
      {/* Where nothing above has the section's label, its list does, as the first to come. */}
      {hooks.length > 0 && labelledBy === undefined && (
        <p id={ownLabel} className={styles['label']}>
          Which of these matter to you?
        </p>
      )}
      {hooks.length > 0 && (
        <HookList
          hooks={hooks}
          labelledBy={labelledBy ?? ownLabel}
          describedBy={said}
          ticked={ticked}
          onTick={onTick}
        />
      )}
      <div className={styles['said']}>
        <p id={said} ref={line} role="status" tabIndex={-1} className={styles['from']}>
          {words}
        </p>
        {site.step === 'failed' && (
          <>
            <div>
              <NeedsInternet alone>
                <Button
                  variant="secondary"
                  aria-describedby={said}
                  onPress={() => {
                    pressed();
                    onSite();
                  }}
                >
                  Try again
                </Button>
              </NeedsInternet>
            </div>
            <ErrorCode error={NAMED_ERRORS.siteUnread} {...shown} />
          </>
        )}
      </div>
      {site.step === 'read' && <PlantedLines planted={site.planted} on={() => domain} />}
    </div>
  );
}

/**
 * The company's hooks on the why card (SPEC 4.14, "Company research for "why us""; DESIGN 6):
 * each to tick where it's true for them, none ticked to start, with where it came from. A hook
 * their AI found is its few words over the passage they rest on; a hook in the posting's own
 * words is that sentence, in quotes, as it's the company speaking. Under where they're from, or
 * alone where it gave none, the lines in the posting written for an AI that their AI read. While
 * the posting is read, one line says so. Then, where an AI is connected, a question for each other source: the company's
 * site where fillfree knows it, then a web search where their AI's search quotes its pages.
 * "Which of these matter to you?" is over the first list, or the posting's reading line: where
 * the posting gave nothing, the questions stand alone until a list comes. With no hooks, no line
 * written for an AI and no question, nothing.
 */
export function HookTicks({
  hooks,
  planted = [],
  site,
  onSite,
  search,
  onSearch,
  ticked,
  onTick,
}: {
  hooks: Hooks;
  /** The lines in the posting written for an AI, under where its hooks are from. */
  planted?: readonly PlantedInstruction[] | undefined;
  site?: SiteStep | undefined;
  /** Pressed on the site's question: asks the browser where needed, then reads the site. */
  onSite?: (() => void) | undefined;
  search?: SearchStep | undefined;
  /** Pressed on the search's question: runs the search on their AI. */
  onSearch?: (() => void) | undefined;
  /**
   * The hooks ticked, by their key (`hookKey`): a hook ticked on a later source's list stays
   * ticked where the posting's, read after, offers it in other words.
   */
  ticked: ReadonlySet<string>;
  onTick: (key: string, on: boolean) => void;
}) {
  const label = useId();
  const siteLabel = useId();
  const note = useId();
  const reading = site !== undefined && onSite !== undefined;
  const searching = search !== undefined && onSearch !== undefined;
  if (hooks === 'reading' && !reading && !searching) {
    return <Waiting>Reading their job posting</Waiting>;
  }
  const nothing = hooks !== 'reading' && hooks.length === 0 && planted.length === 0;
  if (nothing && !reading && !searching) return null;
  const listed = hooks !== 'reading' && hooks.length > 0;
  const titled = hooks === 'reading' || listed;
  const fromSite = reading ? siteHooks(hooks, site) : [];
  return (
    <div className={styles['tapQuestion']}>
      {titled && (
        <p id={label} className={styles['label']}>
          Which of these matter to you?
        </p>
      )}
      {hooks === 'reading' && <Waiting>Reading their job posting</Waiting>}
      {listed && (
        <>
          <HookList
            hooks={hooks}
            labelledBy={label}
            describedBy={note}
            ticked={ticked}
            onTick={onTick}
          />
          <p id={note} className={styles['from']}>
            From their job posting. {NOTE}
          </p>
        </>
      )}
      <PostingPlanted planted={planted} />
      {reading && (
        <SiteSource
          site={site}
          hooks={fromSite}
          first={!listed}
          labelledBy={titled ? label : undefined}
          ownLabel={siteLabel}
          onSite={onSite}
          ticked={ticked}
          onTick={onTick}
        />
      )}
      {searching && (
        <SearchSource
          search={search}
          hooks={searchHooks(hooks, reading ? site : undefined, search)}
          first={!listed && fromSite.length === 0}
          labelledBy={titled ? label : fromSite.length > 0 ? siteLabel : undefined}
          onSearch={onSearch}
          ticked={ticked}
          onTick={onTick}
        />
      )}
    </div>
  );
}
