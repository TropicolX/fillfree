import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { Failure } from '../../errors/Failure';
import { ERRORS } from '../../errors/errors';
import type { Profile } from '../../profiles/profile';
import { Highlighter } from '../../ui/components/Brand';
import { Skeleton } from '../../ui/components/Skeleton';
import { EmptyState } from '../../ui/components/States';
import { showToast, Toasts } from '../../ui/components/Toast';
import type { InUse } from './changes';
import type { Removed } from './fix-profile';
import { doubtsIn, ProfilePanel } from './ProfilePanel';
import styles from './profiles-page.module.css';

/** What the Profiles page reads the profile in use with, and keeps each change to it with. */
export interface ProfileServices {
  /** The profile in use and the doubts left open in it; null where there's none. */
  read: () => Promise<InUse | null>;
  /** Keeps a change to a field; resolves with the profile and its doubts as they now are. */
  fix: (profileId: string, field: string, values: Record<string, string>) => Promise<InUse>;
  /** Takes an entry out; resolves with the profile without it and the entry, if it was there. */
  remove: (
    profileId: string,
    field: string,
  ) => Promise<{ profile: Profile; removed: Removed } | undefined>;
  /** Puts a removed entry back where it was; resolves with the profile as it now is. */
  restore: (profileId: string, removed: Removed) => Promise<Profile>;
  /** Opens setup's resume step, for someone with no profile yet. */
  addResume: () => void;
}

/** "2 of these need a look. They’re on the highlighter." */
const toCheck = (count: number) =>
  count === 1
    ? '1 of these needs a look. It’s on the highlighter.'
    : `${count.toLocaleString()} of these need a look. They’re on the highlighter.`;

type Shown = InUse | null | 'unread' | undefined;

/**
 * The page's state with `profile` in place of the one shown, and its doubts as they are now: a
 * doubt fixed while "Undo" is offered stays fixed once the entry comes back.
 */
const withProfile =
  (profile: Profile) =>
  (shown: Shown): Shown =>
    shown !== null && typeof shown === 'object' ? { ...shown, profile } : shown;

/**
 * The Profiles page (SPEC 4.2; DESIGN.md section 7): the profile in use, in the panel setup's
 * "check your profile" showed it in, each line changed in place and kept at its "Done". What setup
 * left for later stays on the highlighter, with a line saying how much.
 */
export function ProfilesPage({ read, fix, remove, restore, addResume }: ProfileServices) {
  /** Undefined while it's read; null with no profile; "unread" where it can't be read. */
  const [shown, setShown] = useState<Shown>();
  useEffect(() => {
    let open = true;
    read().then(
      (inUse) => {
        if (open) setShown(inUse);
      },
      () => {
        if (open) setShown('unread');
      },
    );
    return () => {
      open = false;
    };
  }, [read]);

  if (shown === null) {
    return (
      <EmptyState
        title={
          <>
            no profile <Highlighter size="title">yet.</Highlighter>
          </>
        }
        action={{ label: 'add your resume', onPress: addResume }}
      >
        fillfree fills in forms from your resume. add it and check what it read.
      </EmptyState>
    );
  }
  const lead = (
    <p className={styles['lead']}>
      What fillfree fills in for you on application forms. Change it here and the next form gets it.
    </p>
  );
  if (shown === 'unread') {
    return (
      <div className={styles['page']}>
        {lead}
        <Failure error={ERRORS.profileUnread} className={styles['problem']} step="profiles" />
      </div>
    );
  }
  if (shown === undefined) {
    return (
      <div className={styles['page']}>
        {lead}
        <div className={styles['loading']} aria-busy="true" aria-label="Loading your profile">
          <Skeleton type="body" width="long" />
          <Skeleton type="body" width="medium" />
          <Skeleton type="body" width="long" />
        </div>
      </div>
    );
  }
  const { profile, unsure } = shown;
  const count = doubtsIn(profile, unsure).length;
  return (
    <div className={styles['page']}>
      {lead}
      <div className={styles['profile']}>
        {count > 0 && <p className={styles['toCheck']}>{toCheck(count)}</p>}
        <ProfilePanel
          framed={false}
          whole
          profile={profile}
          unsure={unsure}
          onFix={async (field, values) => {
            setShown(await fix(profile.id, field, values));
          }}
          onRemove={async ({ field, line, name }) => {
            const taken = await remove(profile.id, field);
            if (taken === undefined) return;
            setShown(withProfile(taken.profile));
            showToast({
              text: `Removed ${name}.`,
              undo: async () => {
                const back = await restore(profile.id, taken.removed);
                // Back where it was, its "Edit" has focus, taken before the toast closes and the
                // region hands focus back.
                flushSync(() => {
                  setShown(withProfile(back));
                });
                document
                  .querySelector<HTMLElement>(
                    `[data-edit="${CSS.escape(line)}"], [data-fix^="${CSS.escape(line)}."]`,
                  )
                  ?.focus();
              },
            });
          }}
        />
      </div>
      <Toasts />
    </div>
  );
}
