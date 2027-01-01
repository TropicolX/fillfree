import { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { BankEntry } from '../../bank/entry';
import { ERRORS, withCode } from '../../errors/errors';
import { Trouble } from '../../errors/Trouble';
import type { Profile } from '../../profiles/profile';
import { practiceRound } from '../../questions/practice';
import type { StoryTheme } from '../../questions/themes';
import moment from '../../ui/components/moment.module.css';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { showToast, Toasts } from '../../ui/components/Toast';
import { useSpeech } from '../../ui/components/use-speech';
import { namedOn } from '../../writing/people';
import type { Live } from '../live';
import { whichBrowser } from '../onboarding/pin-words';
import { Back } from '../Back';
import { PageBody, PageHead } from '../PageHead';
import { hrefOf, useOpen } from '../router';
import { linesOf } from './behind';
import { coveredOnes } from './next-to-tell';
import type { StoryChanges } from './changes';
import { StoriesHead, startId, type Start } from './StoriesHead';
import { storyRow } from './story-rows';
import { commonId, StoryCoverage } from './StoryCoverage';
import { StoryView } from './StoryView';
import type { Applications } from './used-in';
import { keptWords, WayIn, type Stocking, type Way } from './WayIn';
import styles from './stories.module.css';
import { figure } from '../../lib/written-in';

/*
 * The Stories page (DESIGN 7, "The Stories head"; SPEC 4.14's "your stories" page): a head with
 * how many of the common questions have a story, the one to tell next and the ways to add
 * stories; under it the common questions, then the stories the person told fillfree beyond their
 * resume, newest first, read again as they keep more. A way in shows alone in their place, as
 * does a story opened whole, at its own address ("#/stories/<id>") so back and bookmarks work.
 */

/** The stories' rows as they're read, and standing still where they can't be. */
const LINES = (
  <div className={styles['loading']}>
    <Skeleton type="body" width="long" />
    <Skeleton type="small" width="medium" />
  </div>
);

export function StoriesPage({
  stories,
  stocking,
  applications,
  changes,
}: {
  stories: Live<readonly BankEntry[] | 'unread' | undefined>;
  stocking: Stocking;
  /** What names the applications a story was used in. */
  applications: Applications;
  /** Saves what the person changes in a story. */
  changes: StoryChanges;
}) {
  const read = useSyncExternalStore(stories.subscribe, stories.value);
  const kept = typeof read === 'object' ? read : undefined;
  // One for the page, so a yes to the browser hearing them holds for every way in on it.
  const speech = useSpeech(whichBrowser());
  const base = useId();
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
        showToast({ text: withCode(ERRORS.deleteUndone), undo, back: 'It’s back.' });
      }
    };
    showToast({ text: 'Story deleted.', undo, back: 'It’s back.' });
  };

  const [profile, setProfile] = useState<{ read: Profile | undefined }>();
  useEffect(() => {
    let live = true;
    stocking.profile().then(
      (read) => {
        if (live) setProfile({ read });
      },
      () => {
        if (live) setProfile({ read: undefined });
      },
    );
    return () => {
      live = false;
    };
  }, [stocking]);
  // What the profile in use names, and its skills: never one of a story's people.
  const known = useMemo(
    () => [...namedOn(profile?.read), ...(profile?.read?.skills ?? []).map(({ name }) => name)],
    [profile],
  );
  // The resume's lines with no story yet, which "From your resume" asks about.
  const lines =
    profile === undefined || kept === undefined ? undefined : linesOf(profile.read, kept);

  const [way, setWay] = useState<Way>();
  const [rounds, setRounds] = useState(0);
  const [said, setSaid] = useState('');
  // Which common questions were covered as the last way in started, or as a story was opened from
  // the page, so one covered there shows it on the way back. A story opened over a way still under
  // way leaves it for that way.
  const [coveredBefore, setCoveredBefore] = useState<readonly StoryTheme[]>();
  const [wasOpen, setWasOpen] = useState(open !== undefined);
  if (wasOpen !== (open !== undefined)) {
    setWasOpen(!wasOpen);
    if (!wasOpen && way === undefined)
      setCoveredBefore(kept === undefined ? undefined : coveredOnes(kept));
  }
  // Whether the page is back from a way in, so it comes in from the left, as the step before does
  // in the panel (DESIGN 5.4); a page opened, or back from a story, is just there.
  const [back, setBack] = useState(false);
  if (open !== undefined && back) setBack(false);
  // The control that started the way under way, which the keyboard goes back to, and where it goes
  // where that's gone, the first of them there; and what the way kept, said once the head is back,
  // so it's heard to change.
  const startedBy = useRef<{ from: string; else: readonly string[] }>(undefined);
  const told = useRef<string>(undefined);
  const start = (begin: Start, from: string, otherwise: readonly string[]) => {
    startedBy.current = { from, else: otherwise };
    setSaid('');
    setCoveredBefore(kept === undefined ? undefined : coveredOnes(kept));
    if (begin === 'resume') setWay({ from: 'resume', lines: lines ?? [] });
    else if (begin === 'writing') setWay({ from: 'writing' });
    else if (begin === 'practice') {
      setWay({ from: 'practice', questions: practiceRound(rounds) });
      setRounds(rounds + 1);
    } else setWay({ from: 'theme', ...begin });
  };
  const done = (count: number) => {
    if (way !== undefined) told.current = keptWords(count, way);
    setBack(true);
    setWay(undefined);
  };
  // Back from a way in, the keyboard goes to what started it; where that's gone (every line told,
  // a question covered), from the head to "Bring one in", where its link has folded into it now
  // there are stories, or else to the head's main action; from a common question's, to their title.
  useEffect(() => {
    const started = startedBy.current;
    if (way !== undefined || started === undefined) return;
    startedBy.current = undefined;
    [started.from, ...started.else]
      .map((id) => document.getElementById(id))
      .find((each) => each !== null)
      ?.focus();
    const words = told.current ?? '';
    told.current = undefined;
    setSaid(words);
  }, [way, base]);

  // Where they can't be read, the page says so in their place, and over a story's own page the
  // way back is kept.
  if (read === 'unread') {
    const trouble = <Trouble page error={ERRORS.storiesUnread} step="stories" lines={LINES} />;
    return open === undefined ? (
      <>
        <PageHead title="Stories" band />
        <PageBody>{trouble}</PageBody>
      </>
    ) : (
      <PageBody one="Stories">
        <Back to={hrefOf('stories')}>Back to your stories</Back>
        {trouble}
      </PageBody>
    );
  }
  const alone = open !== undefined || way !== undefined;
  return (
    <>
      {/* A story's own page in the list's place, its head over its body (DESIGN 7, "A thing's
          head"); the list's body kept under it, hidden, so a way in part told is still there on
          the way back. */}
      {open !== undefined ? (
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
      ) : (
        !alone && (
          <StoriesHead
            kept={kept}
            resume={lines === undefined ? undefined : lines.length > 0}
            said={said}
            base={base}
            onStart={(begin, from) => {
              start(begin, from, [startId(base, 'bring'), startId(base, 'main')]);
            }}
          />
        )
      )}
      <PageBody
        hidden={open !== undefined}
        {...(open === undefined && way !== undefined && { one: 'Stories' })}
      >
        {way !== undefined && <WayIn way={way} stocking={stocking} speech={speech} onDone={done} />}
        {!alone && (
          <div className={`${styles['page'] ?? ''} ${back ? (moment['back'] ?? '') : ''}`.trim()}>
            {kept !== undefined && (
              <StoryCoverage
                kept={kept}
                base={base}
                before={coveredBefore}
                onTell={(theme, question, from) => {
                  start({ theme, question }, from, [commonId(base)]);
                }}
              />
            )}
            <section className={styles['kept']} aria-labelledby={heading}>
              <h2 id={heading} ref={yours} tabIndex={-1} className={styles['title']}>
                Your stories
                {kept !== undefined && kept.length > 0 && (
                  <span className={styles['count']}>{figure(kept.length)}</span>
                )}
              </h2>
              {kept === undefined ? (
                <Loading label="Loading your stories">{LINES}</Loading>
              ) : kept.length === 0 ? (
                <p className={styles['none']}>
                  None yet. Stories you keep above, or in the side panel, show up here.
                </p>
              ) : (
                <ul ref={list} className={styles['list']}>
                  {kept.map((entry) => {
                    const { id, title, meta, on } = storyRow(entry);
                    return (
                      <li key={id}>
                        <a className={styles['open']} href={hrefOf('stories', id)} data-own-focus>
                          <span className={styles['text']}>
                            <span className={styles['story']}>{title}</span>
                            {meta !== '' && <span className={styles['meta']}>{meta}</span>}
                          </span>
                          {on !== '' && <span className={styles['on']}>{on}</span>}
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
            <p className={styles['note']}>
              Kept on this device. With an AI connected, your AI reads what you tell or paste here,
              to find the stories and their facts.
            </p>
          </div>
        )}
      </PageBody>
      <Toasts />
    </>
  );
}
