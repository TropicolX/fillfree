import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import type { BankEntry } from '../../bank/entry';
import { Skeleton } from '../../ui/components/Skeleton';
import { showToast, Toasts } from '../../ui/components/Toast';
import { useSpeech } from '../../ui/components/use-speech';
import type { Live } from '../live';
import { whichBrowser } from '../onboarding/pin-words';
import { hrefOf, useOpen } from '../router';
import { AddStory, type Stocking } from './AddStory';
import { storyRow } from './story-rows';
import type { StoryChanges } from './changes';
import { StoryCoverage } from './StoryCoverage';
import { StoryView } from './StoryView';
import type { Applications } from './used-in';
import styles from './stories.module.css';
import { namedOn } from '../../writing/people';
import { ERRORS, withCode } from '../../errors/errors';

/*
 * The Stories page (DESIGN 7; SPEC 4.14's "your stories" page): the stories the person told
 * fillfree beyond their resume, newest first, read again as they keep more; above them, stocking
 * up's ways in, then the common questions they cover. A story opens whole in place of them, at its
 * own address ("#/stories/<id>"), so back and bookmarks work for it.
 */

export function StoriesPage({
  stories,
  stocking,
  applications,
  changes,
}: {
  stories: Live<readonly BankEntry[] | undefined>;
  stocking: Stocking;
  /** What names the applications a story was used in. */
  applications: Applications;
  /** Saves what the person changes in a story. */
  changes: StoryChanges;
}) {
  const kept = useSyncExternalStore(stories.subscribe, stories.value);
  // One for the page, so a yes to the browser hearing them holds for every way in on it.
  const speech = useSpeech(whichBrowser());
  const heading = useId();
  const open = useOpen();
  const named = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const yours = useRef<HTMLHeadingElement>(null);
  const before = useRef(open);
  // The story just deleted, whose row focus can't go back to; and one put back by "Undo", whose
  // row takes focus once the bank has it again.
  const deleted = useRef<string>(undefined);
  const restored = useRef<string>(undefined);
  // The story being deleted, shown as it was until the page is back on the list: the bank's live
  // read leaves it out as soon as the delete starts, so it would show as gone in between.
  const [leaving, setLeaving] = useState<BankEntry>();
  const rowOf = (id: string) =>
    list.current?.querySelector<HTMLElement>(`a[href="${CSS.escape(hrefOf('stories', id))}"]`);

  // Opening a story from the list puts focus on its name; going back puts it on the story's row,
  // where they were, or on "Your stories" where the story was deleted. A page opened at a story's
  // address leaves focus to the dashboard's heading.
  useEffect(() => {
    const was = before.current;
    before.current = open;
    if (was === open) return;
    if (open !== undefined) named.current?.focus();
    else if (was !== undefined && was === deleted.current) {
      deleted.current = undefined;
      yours.current?.focus();
    } else if (was !== undefined) rowOf(was)?.focus();
  }, [open]);
  useEffect(() => {
    const back = restored.current;
    if (back === undefined) return;
    const row = rowOf(back);
    if (row === undefined || row === null) return;
    restored.current = undefined;
    row.focus();
  }, [kept]);

  const remove = async (story: BankEntry) => {
    setLeaving(story);
    try {
      await changes.delete(story.id);
    } finally {
      setLeaving(undefined);
    }
    deleted.current = story.id;
    location.hash = hrefOf('stories');
    // Where it can't be put back, the toast says so, and its "Undo" tries again.
    const undo = async () => {
      restored.current = story.id;
      try {
        await changes.restore(story);
      } catch {
        restored.current = undefined;
        showToast({ text: withCode(ERRORS.deleteUndone), undo });
      }
    };
    showToast({ text: 'Story deleted.', undo });
  };

  // What the profile in use names, and its skills: never one of a story's people.
  const [known, setKnown] = useState<readonly string[]>([]);
  useEffect(() => {
    let live = true;
    stocking.profile().then(
      (profile) => {
        if (live)
          setKnown([...namedOn(profile), ...(profile?.skills ?? []).map(({ name }) => name)]);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [stocking]);
  return (
    <>
      {open !== undefined && (
        <StoryView
          story={
            kept === undefined
              ? 'loading'
              : (kept.find(({ id }) => id === open) ?? (leaving?.id === open ? leaving : 'gone'))
          }
          others={kept?.filter(({ id }) => id !== open) ?? []}
          heading={named}
          applications={applications}
          onDelete={remove}
          changes={changes}
          known={known}
        />
      )}
      <div className={styles['page']} hidden={open !== undefined}>
        <p className={styles['lead']}>
          What happened, at work and beyond, in your words. fillfree answers “tell us about a time”
          questions from these.
        </p>
        {kept !== undefined && (
          <>
            <AddStory stocking={stocking} kept={kept} speech={speech} />
            <StoryCoverage kept={kept} hear={stocking.hear} keep={stocking.keep} speech={speech} />
          </>
        )}
        <section className={styles['kept']} aria-labelledby={heading}>
          <h2 id={heading} ref={yours} tabIndex={-1} className={styles['title']}>
            Your stories
            {kept !== undefined && kept.length > 0 && (
              <span className={styles['count']}>{kept.length.toLocaleString()}</span>
            )}
          </h2>
          {kept === undefined ? (
            <div className={styles['loading']} aria-busy="true" aria-label="Loading your stories">
              <Skeleton type="body" width="long" />
              <Skeleton type="small" width="medium" />
            </div>
          ) : kept.length === 0 ? (
            <p className={styles['none']}>
              None yet. Stories you keep above, or in the side panel, show up here.
            </p>
          ) : (
            <ul ref={list} className={styles['list']}>
              {kept.map((entry) => {
                const { id, title, meta } = storyRow(entry);
                return (
                  <li key={id} className={styles['row']}>
                    <a className={styles['open']} href={hrefOf('stories', id)}>
                      <span className={styles['text']}>
                        <span className={styles['story']}>{title}</span>
                        {meta !== '' && <span className={styles['meta']}>{meta}</span>}
                      </span>
                      <svg className={styles['chevron']} viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M9.5 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </a>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
      <Toasts />
    </>
  );
}
