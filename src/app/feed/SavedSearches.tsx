import { useCallback, useEffect, useRef } from 'react';
import { Button as AriaButton, Label, Tag, TagGroup, TagList } from 'react-aria-components';
import { ERRORS, withCode } from '../../errors/errors';
import {
  MOST_SAVED,
  type NotRestored,
  type NotSaved,
  type SavedSearch,
  searchOf,
} from '../../jobs/saved-searches';
import type { JobSearch } from '../../jobs/search';
import { showToast } from '../../ui/components/Toast';
import type { Live } from '../live';
import type { AskedJobs } from './asked-jobs';
import styles from './search.module.css';
import { useAnswer } from './use-answer';
import { figure } from '../../lib/written-in';

/** The searches the person saved, kept read, and the ways to change them. */
export interface SavedSearchServices {
  saved: Live<readonly SavedSearch[]>;
  /** Keeps a search under a name, and gives it as kept, or why it wasn't. */
  save: (name: string, search: JobSearch) => Promise<SavedSearch | NotSaved>;
  /** Takes one out, and gives where it was; nothing where it's gone already. */
  remove: (id: string) => Promise<number | undefined>;
  /** Puts one taken out back where it was; or gives why it wasn't. */
  restore: (search: SavedSearch, at: number) => Promise<NotRestored | undefined>;
}

const NONE_YET: ReadonlyMap<string, number> = new Map();

/** What "Undo" says where something else changed meanwhile, so it puts nothing back. */
const FULL_AGAIN = `${String(MOST_SAVED)} searches are saved now, so this one stays removed.`;
const NAME_TAKEN = 'Another search has its name now, so this one stays removed.';

/**
 * The saved searches over the fields, with how many jobs each finds that came since the last
 * look; nothing where none is saved. One removed says so on a toast with "Undo".
 */
export function YourSearches({
  searches,
  saved,
  inUse,
  jobs,
  focus,
  onFocus,
  onUse,
  onEmptied,
}: {
  searches: SavedSearchServices;
  saved: readonly SavedSearch[];
  inUse: string | undefined;
  jobs: AskedJobs;
  /** One to focus once it's shown, by its ID. */
  focus: string | undefined;
  onFocus: (id: string | undefined) => void;
  onUse: (search: SavedSearch) => void;
  /** Once the last is removed, as focus can't go to another. */
  onEmptied: () => void;
}) {
  const ask = useCallback(
    async (jobs: AskedJobs) => {
      const fresh = await jobs.freshFor(saved.map(searchOf));
      return new Map(saved.map(({ id }, at) => [id, fresh[at] ?? 0]));
    },
    [saved],
  );
  const newIn = useAnswer(jobs, ask)?.is ?? NONE_YET;
  if (saved.length === 0) return null;
  const remove = async (gone: SavedSearch) => {
    let at: number | undefined;
    try {
      at = await searches.remove(gone.id);
    } catch {
      showToast({ text: withCode(ERRORS.searchUnremoved) });
      return;
    }
    if (saved.length === 1) onEmptied();
    // Already gone, as from another tab: there's nothing to put back.
    if (at === undefined) return;
    const back = at;
    // Where it can't be put back, the toast says so, and its "Undo" tries again.
    const undo = async () => {
      let why: NotRestored | undefined;
      try {
        why = await searches.restore(gone, back);
      } catch {
        showToast({ text: withCode(ERRORS.searchUnrestored), undo });
        return;
      }
      // Saved again meanwhile, it's there already; otherwise, why it isn't.
      if (why === 'full') showToast({ text: FULL_AGAIN });
      else if (why === 'name-taken') showToast({ text: NAME_TAKEN });
      else if (why === undefined) onFocus(gone.id);
    };
    showToast({ text: 'Search removed.', undo });
  };
  return (
    <SavedSearchPills
      saved={saved}
      inUse={inUse}
      newIn={newIn}
      focus={focus}
      onFocused={() => {
        onFocus(undefined);
      }}
      onUse={onUse}
      onRemove={(gone) => void remove(gone)}
    />
  );
}

/**
 * The searches the person saved (DESIGN 7, "The Jobs page's search"), under "Your searches": a
 * pill each, its name and how many jobs it finds came since the last look. Pressing one is that
 * search; the one in use is on the highlighter. Each has its own remove button ("Remove Designer,
 * London"), and Delete removes a focused one, as React Aria's tag group gives.
 */
function SavedSearchPills({
  saved,
  inUse,
  newIn,
  focus,
  onFocused,
  onUse,
  onRemove,
}: {
  saved: readonly SavedSearch[];
  /** The one that's the search now, by its ID. */
  inUse: string | undefined;
  /** How many jobs each finds that came since the last look, by its ID. */
  newIn: ReadonlyMap<string, number>;
  /** One to focus once it's shown, as one just saved is. */
  focus: string | undefined;
  onFocused: () => void;
  onUse: (search: SavedSearch) => void;
  onRemove: (search: SavedSearch) => void;
}) {
  const group = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (focus === undefined) return;
    const pill = group.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(focus)}"]`);
    if (pill === null || pill === undefined) return;
    pill.focus();
    onFocused();
  }, [focus, saved, onFocused]);
  const find = (keys: 'all' | Iterable<unknown>) => {
    if (keys === 'all') return undefined;
    const [key] = keys;
    return saved.find(({ id }) => id === key);
  };
  return (
    <TagGroup
      ref={group}
      className={styles['saved']}
      selectionMode="single"
      disallowEmptySelection
      selectedKeys={inUse === undefined ? [] : [inUse]}
      onSelectionChange={(keys) => {
        const chosen = find(keys);
        if (chosen !== undefined) onUse(chosen);
      }}
      onRemove={(keys) => {
        const gone = find(keys);
        if (gone !== undefined) onRemove(gone);
      }}
    >
      <Label className={styles['savedLabel']}>Your searches</Label>
      {/* A pill is drawn again only as its search changes, unless it's told what else it says. */}
      <TagList className={styles['savedList']} items={saved} dependencies={[newIn]}>
        {(search) => {
          const fresh = newIn.get(search.id) ?? 0;
          return (
            <Tag id={search.id} textValue={search.name} className={styles['savedPill']}>
              <span className={styles['savedWords']}>{search.name}</span>
              {fresh > 0 && <span className={styles['newCount']}>{`${figure(fresh)} new`}</span>}
              {/* Named with this and then the pill's own name ("Remove Designer, London"). */}
              <AriaButton slot="remove" className={styles['savedRemove']} aria-label="Remove">
                <svg viewBox="0 0 24 24" strokeWidth="2.6" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                </svg>
              </AriaButton>
            </Tag>
          );
        }}
      </TagList>
    </TagGroup>
  );
}
