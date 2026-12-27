import { studiedAt } from '../boards/posting';
import { fieldsOf } from './read';
import { linesOn } from './sites/entries';
import type { Field } from './snapshot/fields';
import type { ElementIds } from './snapshot/ids';

/*
 * A form of several pages at one address: "Next" puts the next page's questions where the last
 * page's were, with nothing loaded and no new address (Workday's steps, LinkedIn's Easy Apply).
 * The browser reports nothing, so fillfree's script on the page watches for it and tells
 * fillfree's own pages, never the page (SPEC 2.6). Watching adds nothing to the page.
 */

/** How the page is watched, in milliseconds. */
export interface Pace {
  /** How long the page is to be still before it's read: a page drawn over a few frames is whole by then. */
  still?: number;
  /** The longest a page that keeps changing goes unread. */
  atMost?: number;
  /** The address of the page watched, which can change with no load. */
  address?: () => string;
}

/**
 * Watches `root` for another page of its form in place of the last, once fillfree has read it
 * (`read`, with the IDs of the fields read). Each time the page has been still a moment, it's read
 * again, and `turned` is called where most of the fields of the page it measures from are gone or
 * hidden and there are others: none counts as most of none, so a form that comes where there was
 * none counts too. A question added beside the others (a follow-up to an answer), a list opened,
 * or fields gone with nothing in their place is no new page. On a board, what's beside the
 * application counts for nothing, as the panel leaves it out there (`ownFields`): a posting can
 * have a box of the site's own, which stays as the form comes beside it. On any other site a form
 * can be split over several, so all count. Returns what records a read, and what stops the watch.
 *
 * A form that takes jobs one at a time (`sites/entries.ts`) is told of too as the person puts one
 * away: its fields go and nothing comes in their place, but there's room for the next. That's
 * measured from the newest read of any kind, so one a run put away and read after isn't told.
 *
 * What it measures from is the page as the panel's newest look read it, and then each page it
 * has told of. Each look's read says when the look began (`at`). A read older than the newest
 * is a look the panel dropped: as a page loads it looks several times and keeps only the newest,
 * and an older one that read the page after it turned would have hidden the turn. A newer
 * one is what the panel shows: a form that came after a first look found none is no turn once
 * the panel has looked again. A read that says no time isn't a look, as a run's and an
 * answer's aren't, and doesn't move it: a page that turned while a run read it is still told. A
 * moment when the page is still doesn't move it either: a turn that shows both pages for a
 * moment, as a slide does, would be lost once the old page went.
 */
export function watchTurns(
  root: Document | Element,
  ids: ElementIds,
  turned: () => void,
  { still = 300, atMost = 1_000, address = () => location.href }: Pace = {},
): {
  read: (fields: readonly Pick<Field, 'id' | 'apart'>[], at?: number) => void;
  fromNothing: () => void;
  stop: () => void;
} {
  let known: readonly string[] = [];
  /** Every field there was then, those left out as beside the application too: none is new after. */
  let seen: readonly string[] = [];
  /** How many jobs and schools were in, on a form that takes them one at a time. */
  let linesIn = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let since: number | undefined;

  const linesNow = () => {
    const at = address();
    return URL.canParse(at) ? linesOn(root, new URL(at).hostname) : 0;
  };

  /** Those a turn is measured from, by their IDs. */
  const counted = (fields: readonly Pick<Field, 'id' | 'apart'>[]) => {
    const onBoard = studiedAt(address()) !== undefined;
    return fields.filter(({ apart }) => !onBoard || apart !== true).map(({ id }) => id);
  };

  const look = () => {
    timer = undefined;
    since = undefined;
    const fields = fieldsOf(root, ids);
    const now = counted(fields);
    const gone = known.filter((id) => !now.includes(id)).length;
    const mostGone = known.length === 0 || gone * 2 > known.length;
    const lines = linesNow();
    const oneIn = lines > linesIn;
    if (!oneIn && (!mostGone || now.every((id) => seen.includes(id)))) return;
    linesIn = lines;
    known = now;
    seen = fields.map(({ id }) => id);
    turned();
  };

  const observer = new MutationObserver(() => {
    const at = performance.now();
    since ??= at;
    clearTimeout(timer);
    timer = setTimeout(look, at - since >= atMost ? 0 : still);
  });

  const observe = () => {
    observer.observe(root, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'aria-hidden', 'open'],
    });
  };

  let newest: number | undefined;
  return {
    read: (fields, at) => {
      linesIn = linesNow();
      if (at === undefined || (newest !== undefined && at < newest)) return;
      // Nothing is watched before the panel has read the page: until then there's nothing to compare.
      const first = newest === undefined;
      newest = at;
      known = counted(fields);
      seen = fields.map(({ id }) => id);
      if (first) observe();
    },
    /**
     * Watches as if the panel had read the page and found no form, before any look of the
     * panel's: a form here now, or one that comes, is told. For a frame that came after the
     * panel looked, which no look has read; the panel's first look then measures as ever.
     */
    fromNothing: () => {
      if (newest !== undefined) return;
      newest = 0;
      known = [];
      observe();
      clearTimeout(timer);
      timer = setTimeout(look, still);
    },
    stop: () => {
      observer.disconnect();
      clearTimeout(timer);
    },
  };
}
