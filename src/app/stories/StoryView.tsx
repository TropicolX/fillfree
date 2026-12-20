import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import type { BankEntry } from '../../bank/entry';
import { PIECES, storyPieces, strengthWords } from '../../questions/gaps';
import { Button } from '../../ui/components/Button';
import { TargetBar } from '../../ui/components/Progress';
import { Skeleton } from '../../ui/components/Skeleton';
import { useThingTitle } from '../PageHead';
import { hrefOf } from '../router';
import { storyRow } from './story-rows';
import type { StoryChanges } from './changes';
import { StoryEditor } from './StoryEditor';
import { StoryMerge } from './StoryMerge';
import { StoryFigures } from './StoryFigures';
import { StoryPeople } from './StoryPeople';
import { StoryPieces } from './StoryPieces';
import { StoryPrivate } from './StoryPrivate';
import { StoryThemes } from './StoryThemes';
import { shortDay } from '../short-day';
import { usedIn, type Applications, type UsedIn } from './used-in';
import styles from './stories.module.css';
import { ERRORS } from '../../errors/errors';
import { ErrorCode } from '../../errors/Failure';

/*
 * A story seen whole, on the Stories page at its own address (SPEC 4.14's "view"): its name,
 * where it happened, how strong it is, their words, the facts they confirmed, how it ended, the
 * themes it's a good answer for, which the person sets here, its four parts and how to add those
 * it's missing, and the applications it was used in. "Edit story" changes its name, words and
 * facts in place of the parts (`StoryEditor`), as "Add to my story" does from the end of their
 * words, and "Merge another story" makes another story it was told as part of it (`StoryMerge`).
 */

/** The story open, or that it's still being read, or that there's none at its address. */
export type Opened = BankEntry | 'loading' | 'gone';

export function StoryView({
  story,
  others,
  heading,
  applications,
  changes,
  onDelete,
  known = [],
}: {
  story: Opened;
  /** The person's other stories, newest first, one of which can be merged into it. */
  others: readonly BankEntry[];
  /** Its heading, which takes focus as the story opens from the list. */
  heading: Ref<HTMLHeadingElement>;
  /** What names the applications it was used in. */
  applications: Applications;
  /** Saves what the person changes in it. */
  changes: StoryChanges;
  /** Deletes it, failing where it couldn't. */
  onDelete: (story: BankEntry) => Promise<void>;
  /** What the profile in use names, and its skills: never one of its people. */
  known?: readonly string[];
}) {
  const named = useId();
  const titled = useThingTitle(heading);
  return (
    <article className={styles['whole']} aria-labelledby={named}>
      <a className={styles['back']} href={hrefOf('stories')}>
        <svg className={styles['chevron']} viewBox="0 0 24 24" aria-hidden="true">
          <path d="M14.5 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        <span data-words>Back to your stories</span>
      </a>
      {story === 'loading' ? (
        <div className={styles['loading']} aria-busy="true" aria-label="Loading the story">
          <h2 id={named} ref={titled} tabIndex={-1} className={styles['name']}>
            <Skeleton type="body" width="medium" />
          </h2>
          <Skeleton type="body" width="long" />
        </div>
      ) : story === 'gone' ? (
        <div className={styles['named']}>
          <h2 id={named} ref={titled} tabIndex={-1} className={styles['name']}>
            That story isn’t here
          </h2>
          <p className={styles['none']}>It may have been deleted.</p>
        </div>
      ) : (
        <Whole
          key={story.id}
          story={story}
          others={others}
          named={named}
          heading={titled}
          applications={applications}
          changes={changes}
          onDelete={onDelete}
          known={known}
        />
      )}
    </article>
  );
}

function Whole({
  story,
  others,
  named,
  heading,
  applications,
  changes,
  onDelete,
  known,
}: {
  story: BankEntry;
  others: readonly BankEntry[];
  named: string;
  heading: Ref<HTMLHeadingElement>;
  applications: Applications;
  changes: StoryChanges;
  onDelete: (story: BankEntry) => Promise<void>;
  known: readonly string[];
}) {
  const { title } = storyRow(story);
  // Where the editor's open from: its name, from "Edit story", or their words, to add to them.
  const [editing, setEditing] = useState<'name' | 'words'>();
  // Leaving the editor, saved or not, puts focus back on the button that opened it, where they
  // were: on "Edit story" in place of "Add to my story" once the story as saved has all four
  // parts, as that button goes.
  const edit = useRef<HTMLButtonElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const left = useRef<'edit' | 'add'>(undefined);
  useEffect(() => {
    const to = left.current;
    if (editing !== undefined || to === undefined) return;
    left.current = undefined;
    (to === 'add' ? add : edit).current?.focus();
  }, [editing]);
  const done = useCallback(
    (saved?: Pick<BankEntry, 'label' | 'words' | 'facts'>) => {
      const whole =
        saved !== undefined && storyPieces({ ...saved, taps: story.taps }).size === PIECES.length;
      left.current = editing === 'words' && !whole ? 'add' : 'edit';
      setEditing(undefined);
    },
    [editing, story.taps],
  );
  // Leaving a merge puts focus back on "Merge another story", or on the story's name once the
  // two are one, as what it says has changed.
  const [merging, setMerging] = useState(false);
  const mergeButton = useRef<HTMLButtonElement>(null);
  const mergeLeft = useRef<'cancelled' | 'merged'>(undefined);
  useEffect(() => {
    const how = mergeLeft.current;
    if (merging || how === undefined) return;
    mergeLeft.current = undefined;
    if (how === 'merged') document.getElementById(named)?.focus();
    else mergeButton.current?.focus();
  }, [merging, named]);
  const merged = useCallback((made: boolean) => {
    mergeLeft.current = made ? 'merged' : 'cancelled';
    setMerging(false);
  }, []);
  return (
    <>
      <div className={styles['heading']}>
        <div className={styles['named']}>
          <h2 id={named} ref={heading} tabIndex={-1} className={styles['name']}>
            {title}
          </h2>
          {story.where !== null && <p className={styles['meta']}>{story.where.name}</p>}
          <Strength story={story} />
        </div>
        {editing === undefined && !merging && (
          <Button
            variant="secondary"
            ref={edit}
            onPress={() => {
              setEditing('name');
            }}
          >
            Edit story
          </Button>
        )}
      </div>
      {editing !== undefined ? (
        <StoryEditor
          story={story}
          changes={changes}
          onDone={done}
          onDelete={() => onDelete(story)}
          from={editing}
        />
      ) : merging ? (
        <StoryMerge story={story} others={others} changes={changes} onDone={merged} />
      ) : (
        <Parts
          story={story}
          known={known}
          applications={applications}
          changes={changes}
          mergeButton={mergeButton}
          add={add}
          onAdd={() => {
            setEditing('words');
          }}
          {...(others.length > 0 && {
            onMerge: () => {
              setMerging(true);
            },
          })}
        />
      )}
    </>
  );
}

/**
 * How strong it is (SPEC 4.14's strength bar; DESIGN 7, "A head says how far you've come"): a
 * segment for each of the four pieces a story needs, those it has done, and what it's missing in
 * words beside them, found in code with no model asked.
 */
function Strength({ story }: { story: BankEntry }) {
  const has = storyPieces(story);
  return (
    <div className={styles['strength']}>
      <span className={styles['strengthBar']}>
        <TargetBar done={has.size} of={PIECES.length} />
      </span>
      <p className={styles['strengthWords']}>{strengthWords(has)}</p>
    </div>
  );
}

/**
 * Its parts as it's read: their words, its facts, how it ended, its themes, its four parts, where
 * it was used, and the way to merge another story into it, where there's another.
 */
function Parts({
  story,
  known,
  applications,
  changes,
  mergeButton,
  add,
  onAdd,
  onMerge,
}: {
  story: BankEntry;
  /** What the profile in use names, and its skills: never one of the story's people. */
  known: readonly string[];
  applications: Applications;
  changes: StoryChanges;
  mergeButton: Ref<HTMLButtonElement>;
  /** "Add to my story", under its four parts. */
  add: Ref<HTMLButtonElement>;
  /** Opens the editor in their words. */
  onAdd: () => void;
  /** Opens the merge, where there's another story to merge. */
  onMerge?: () => void;
}) {
  const facts = story.facts.filter(({ confirmed }) => confirmed);
  const words = story.words.trim();
  return (
    <div className={styles['parts']}>
      <div className={styles['partsMain']}>
        <Part title="In your words">
          {words === '' ? (
            <p className={styles['none']}>Not told yet.</p>
          ) : (
            <p className={styles['words']}>{words}</p>
          )}
        </Part>
        <Part title="Facts">
          {facts.length === 0 ? (
            <p className={styles['none']}>None yet.</p>
          ) : (
            <ul className={styles['facts']}>
              {facts.map(({ id, text }) => (
                <li key={id}>{text}</li>
              ))}
            </ul>
          )}
        </Part>
        {story.taps.length > 0 && (
          <Part title="How it ended">
            <p className={styles['words']}>{story.taps.join(', ')}</p>
          </Part>
        )}
        <StoryThemes story={story} changes={changes} />
      </div>
      <div className={styles['partsSide']}>
        <StoryPieces story={story} add={add} onAdd={onAdd} />
        <StoryPeople story={story} known={known} changes={changes} />
        <StoryPrivate story={story} changes={changes} />
        <StoryFigures story={story} changes={changes} />
        <Part title="Used in">
          <Uses uses={story.uses} applications={applications} />
        </Part>
        {onMerge !== undefined && (
          <Part title="Told it twice?">
            <div className={styles['told']}>
              <p className={styles['note']}>
                Merge another story into this one, so an answer can draw on both.
              </p>
              <Button variant="secondary" ref={mergeButton} onPress={onMerge}>
                Merge another story
              </Button>
            </div>
          </Part>
        )}
      </div>
    </div>
  );
}

/**
 * The applications a story was used in, the latest first, each with the day; read from the
 * tracker as the story opens, and again as it's used.
 */
function Uses({ uses, applications }: { uses: BankEntry['uses']; applications: Applications }) {
  const [read, setRead] = useState<readonly (UsedIn & { day: string })[] | 'failed'>();
  useEffect(() => {
    if (uses.length === 0) return;
    let open = true;
    usedIn(uses, applications).then(
      (found) => {
        const now = Date.now();
        if (open) setRead(found.map((use) => ({ ...use, day: shortDay(use.at, now) })));
      },
      () => {
        if (open) setRead('failed');
      },
    );
    return () => {
      open = false;
    };
  }, [uses, applications]);
  // None to read: said at once, with no skeleton before it.
  const used = uses.length === 0 ? [] : read;
  if (used === undefined) {
    return (
      <div aria-busy="true" aria-label="Loading where it was used">
        <Skeleton type="body" width="medium" />
      </div>
    );
  }
  if (used === 'failed') {
    return (
      <>
        <p className={styles['none']}>{ERRORS.usesRead.words}</p>
        <ErrorCode error={ERRORS.usesRead} step="stories" />
      </>
    );
  }
  if (used.length === 0) {
    return (
      <p className={styles['none']}>
        Not used yet. When fillfree uses it in an answer, the application shows here.
      </p>
    );
  }
  return (
    <ul className={styles['uses']}>
      {used.map(({ id, name, day }) => (
        <li key={id} className={styles['use']}>
          <span>{name}</span>
          <span className={styles['meta']}>{day}</span>
        </li>
      ))}
    </ul>
  );
}

/** A part of the story under its own small heading. */
function Part({ title, children }: { title: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section className={styles['part']} aria-labelledby={heading}>
      <h3 id={heading} className={styles['title']}>
        {title}
      </h3>
      {children}
    </section>
  );
}
