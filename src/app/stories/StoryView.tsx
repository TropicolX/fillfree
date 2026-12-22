import { useCallback, useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import type { BankEntry } from '../../bank/entry';
import { PIECES, storyPieces, strengthWords, type Piece } from '../../questions/gaps';
import { Button } from '../../ui/components/Button';
import { TargetBar } from '../../ui/components/Progress';
import { Skeleton } from '../../ui/components/Skeleton';
import { HeadWays, useThingTitle } from '../PageHead';
import { ThingHead, ThingPage, WayHeld } from '../ThingHead';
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
 * A story seen whole, on the Stories page at its own address (SPEC 4.14's "view"), as DESIGN 7
 * draws a thing's page ("A thing's head"): its head on the brand ground says its name, where it
 * happened and how strong it is, with "Add to my story", which opens the editor at the end of their
 * words, and "Edit story", which opens it on its name (`StoryEditor`). Its body under it: their
 * words, the facts they confirmed, how it ended, the themes it's a good answer for, which the
 * person sets here, its four parts, the applications it was used in, and "Merge another story",
 * which makes another story it was told as part of it (`StoryMerge`).
 */

/** The story open, or that it's still being read, or that there's none at its address. */
export type Opened = BankEntry | 'loading' | 'gone';

const BACK = { href: hrefOf('stories'), words: 'Back to your stories' };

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
  const shown = typeof story === 'object' ? story : undefined;
  // Where the editor's open from: its name, from "Edit story", or their words, to add to them.
  const [editing, setEditing] = useState<'name' | 'words'>();
  const [merging, setMerging] = useState(false);
  // Another story opened in its place starts as it's read, not as this one was being changed.
  const [seen, setSeen] = useState(shown?.id);
  if (seen !== shown?.id) {
    setSeen(shown?.id);
    setEditing(undefined);
    setMerging(false);
  }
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
  const taps = shown?.taps;
  const done = useCallback(
    (saved?: Pick<BankEntry, 'label' | 'words' | 'facts'>) => {
      const whole =
        saved !== undefined && storyPieces({ ...saved, taps: taps ?? [] }).size === PIECES.length;
      left.current = editing === 'words' && !whole ? 'add' : 'edit';
      setEditing(undefined);
    },
    [editing, taps],
  );
  // Leaving a merge puts focus back on "Merge another story", or on the story's name once the
  // two are one, as what it says has changed.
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
  // One head, and one title in it, while it's read and once it is, so focus given the title as
  // the page opens stays.
  const head =
    shown !== undefined
      ? wholeHead(
          shown,
          editing !== undefined || merging ? undefined : (
            <StoryWays story={shown} edit={edit} add={add} onEdit={setEditing} />
          ),
        )
      : story === 'loading'
        ? {
            // The head's shape, line for line, so nothing under it moves once it's read.
            title: (
              <>
                <VisuallyHidden>Loading the story</VisuallyHidden>
                <Skeleton type="head" width="medium" />
              </>
            ),
            facts: <Skeleton type="lead" width="short" />,
            progress: (
              <div className={styles['strength']}>
                <span className={styles['strengthBar']}>
                  <TargetBar done={0} of={PIECES.length} />
                </span>
                <span className={styles['strengthHeld']}>
                  <Skeleton type="small" width="long" />
                </span>
              </div>
            ),
            ways: <WayHeld />,
          }
        : { title: 'That story isn’t here', facts: <p>It may have been deleted.</p> };
  return (
    <ThingPage
      page="Stories"
      named={named}
      head={<ThingHead back={BACK} titleId={named} titleRef={titled} {...head} />}
    >
      {shown === undefined ? undefined : editing !== undefined ? (
        <StoryEditor
          key={shown.id}
          story={shown}
          changes={changes}
          onDone={done}
          onDelete={() => onDelete(shown)}
          from={editing}
        />
      ) : merging ? (
        <StoryMerge
          key={shown.id}
          story={shown}
          others={others}
          changes={changes}
          onDone={merged}
        />
      ) : (
        <Parts
          key={shown.id}
          story={shown}
          known={known}
          applications={applications}
          changes={changes}
          mergeButton={mergeButton}
          {...(others.length > 0 && {
            onMerge: () => {
              setMerging(true);
            },
          })}
        />
      )}
    </ThingPage>
  );
}

/** A story's head once it's read: its name, where it happened and how strong it is. */
function wholeHead(story: BankEntry, ways: ReactNode) {
  const has = storyPieces(story);
  return {
    title: storyRow(story).title,
    ...(story.where !== null && { facts: <p>{story.where.name}</p> }),
    progress: <Strength has={has} />,
    ...(ways !== undefined && { ways }),
  };
}

/**
 * Its ways while it's not being changed: "Add to my story" the white pill while it's missing a
 * part, with "or Edit story" after it, and "Edit story" the pill once it has all four.
 */
function StoryWays({
  story,
  edit,
  add,
  onEdit,
}: {
  story: BankEntry;
  /** "Edit story", which focus comes back to as the editor closes from its name. */
  edit: Ref<HTMLButtonElement>;
  /** "Add to my story", which focus comes back to as the editor closes from their words. */
  add: Ref<HTMLButtonElement>;
  /** Opens the editor: on its name, or at the end of their words. */
  onEdit: (from: 'name' | 'words') => void;
}) {
  const editStory = (look: 'cta' | 'link') => (
    <Button
      variant={look}
      ref={edit}
      onPress={() => {
        onEdit('name');
      }}
    >
      Edit story
    </Button>
  );
  return storyPieces(story).size < PIECES.length ? (
    <HeadWays
      main={
        <Button
          variant="cta"
          ref={add}
          onPress={() => {
            onEdit('words');
          }}
        >
          Add to my story
        </Button>
      }
      others={editStory('link')}
    />
  ) : (
    <HeadWays main={editStory('cta')} />
  );
}

/**
 * How strong it is (SPEC 4.14's strength bar; DESIGN 7, "A head says how far you've come"): a
 * segment for each of the four pieces a story needs, those it has done, and its line beside them,
 * how many it has in the ground's text and what it's missing in its muted text, found in code with
 * no model asked.
 */
function Strength({ has }: { has: ReadonlySet<Piece> }) {
  const [count, more] = strengthWords(has);
  return (
    <div className={styles['strength']}>
      <span className={styles['strengthBar']}>
        <TargetBar done={has.size} of={PIECES.length} />
      </span>
      <p className={styles['strengthWords']}>
        <span className={styles['strengthCount']}>{count}</span>
        {more !== undefined && <> {more}</>}
      </p>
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
  onMerge,
}: {
  story: BankEntry;
  /** What the profile in use names, and its skills: never one of the story's people. */
  known: readonly string[];
  applications: Applications;
  changes: StoryChanges;
  mergeButton: Ref<HTMLButtonElement>;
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
        <StoryPieces story={story} />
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
