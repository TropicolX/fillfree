import { type Ref, useId, type ReactNode } from 'react';
import { changedWords, type Run } from '../../tailoring/changed-words';
import type { Change } from '../../tailoring/changes';
import type { Flag } from '../../tailoring/traced';
import type { Profile } from '../../profiles/profile';
import { ButtonLink } from '../../ui/components/Button';
import { Switch } from '../../ui/components/Choice';
import { hrefOf } from '../router';
import styles from './tailoring-changes.module.css';
import { flagWords, groupsOf, lineOf, orderWords } from './tailoring-words';

/*
 * A tailoring's changes on the Documents page for a job, for the person to take or leave one by
 * one: grouped as the resume runs, each beside what it changes, the words it says differently on
 * the highlighter, the posting's words it answers under it, and why a line was flagged. Each has
 * one switch; nothing else changes when it's pressed.
 */
export function TailoringChanges({
  profile,
  changes,
  on,
  stories,
  onChoose,
  heading,
}: {
  profile: Profile;
  changes: readonly Change[];
  /** Whether each change is in use, by its place in `changes`. */
  on: readonly boolean[];
  /** Each story's name, by its entry's id; a story gone since has none. */
  stories: ReadonlyMap<string, string>;
  /** Every change's switch, with the one pressed changed. */
  onChoose: (on: boolean[]) => void;
  /** "Changes", for the keyboard to be taken to when lines join them. */
  heading?: Ref<HTMLHeadingElement>;
}) {
  const id = useId();
  const inUse = changes.filter((_, at) => on[at] === true).length;
  return (
    <section className={styles['changes']} aria-labelledby={`${id}-title`}>
      <div className={styles['head']}>
        <h2 id={`${id}-title`} ref={heading} tabIndex={-1} className={styles['title']}>
          Changes
        </h2>
        <p className={styles['count']}>
          {inUse} of {changes.length} in use
        </p>
      </div>
      <p className={styles['help']}>
        A change that says something your profile doesn’t, or comes from your stories, starts off.
      </p>
      <div className={styles['grid']}>
        {/* Each row names its own two for a screen reader, and on a narrow screen for all. */}
        <div className={styles['columns']} aria-hidden="true">
          <span>Yours</span>
          <span>For this job</span>
        </div>
        {groupsOf(profile, changes).map((group) => (
          // A heading each, not a landmark each: there can be a dozen parts.
          <div key={group.key} className={styles['group']}>
            <h3 className={styles['groupName']}>{group.name}</h3>
            <ul className={styles['rows']}>
              {group.rows.map(({ at, change }) => (
                <li key={at} className={styles['row']}>
                  <ChangeRow
                    change={change}
                    profile={profile}
                    stories={stories}
                    newId={`${id}-new-${String(at)}`}
                  />
                  <div className={styles['use']}>
                    <Switch
                      isSelected={on[at] === true}
                      onChange={(chosen) => {
                        onChoose(
                          changes.map((_, other) => (other === at ? chosen : on[other] === true)),
                        );
                      }}
                      aria-describedby={`${id}-new-${String(at)}`}
                    >
                      Use this
                    </Switch>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </section>
  );
}

/** One change: what's theirs, and what it is for this job. */
function ChangeRow({
  change,
  profile,
  stories,
  newId,
}: {
  change: Change;
  profile: Profile;
  stories: ReadonlyMap<string, string>;
  newId: string;
}) {
  if (change.kind === 'order') {
    return (
      <>
        <Yours>
          <p className={styles['line']}>Your order</p>
        </Yours>
        <ForThisJob>
          <p id={newId} className={styles['line']}>
            <Marked runs={orderWords(change, profile)} />
          </p>
        </ForThisJob>
      </>
    );
  }
  if (change.kind === 'story') {
    const name = stories.get(change.entry);
    return (
      <>
        <Yours>
          <p className={styles['line']}>New, from your stories</p>
          {name !== undefined && (
            <span className={styles['story']}>
              <ButtonLink variant="link" href={hrefOf('stories', change.entry)}>
                {name}
              </ButtonLink>
            </span>
          )}
        </Yours>
        <ForThisJob>
          {/* All of it is new, so none of it is marked. */}
          <p id={newId} className={styles['line']}>
            {change.words}
          </p>
          <Answers passage={change.answers} flags={change.flags} />
        </ForThisJob>
      </>
    );
  }
  const was = lineOf(profile, change.at) ?? '';
  return (
    <>
      <Yours>
        <p className={styles['line']}>{was}</p>
      </Yours>
      <ForThisJob>
        <p id={newId} className={styles['line']}>
          <Marked runs={changedWords(was, change.words)} />
        </p>
        <Answers passage={change.answers} flags={change.flags} />
      </ForThisJob>
    </>
  );
}

function Yours({ children }: { children: ReactNode }) {
  return (
    <div className={styles['yours']}>
      <p className={styles['name']}>Yours</p>
      {children}
    </div>
  );
}

function ForThisJob({ children }: { children: ReactNode }) {
  return (
    <div className={styles['forThisJob']}>
      <p className={styles['name']}>For this job</p>
      {children}
    </div>
  );
}

/** Runs of words, the marked ones on the highlighter as a `mark`, so they're heard as new too. */
function Marked({ runs }: { runs: readonly Run[] }) {
  return runs.map(({ words, marked }, at) =>
    marked ? (
      <mark key={at} className={styles['newWords']}>
        {words}
      </mark>
    ) : (
      words
    ),
  );
}

/** The posting's words a line answers, muted; then why it was flagged, a line each. */
function Answers({ passage, flags }: { passage: string; flags: readonly Flag[] }) {
  return (
    <>
      <p className={styles['passage']}>Answers “{passage}”</p>
      {flags.length > 0 && (
        <ul className={styles['flags']}>
          {flags.map((flag) => {
            const words = flagWords(flag);
            return (
              <li key={words} className={styles['flag']}>
                <svg
                  className={styles['flagIcon']}
                  viewBox="0 0 24 24"
                  strokeWidth="2.2"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="9.5" />
                  <path d="M12 7.5v5.5M12 16.5v.01" strokeLinecap="round" />
                </svg>
                {words}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
