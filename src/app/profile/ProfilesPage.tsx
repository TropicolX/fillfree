import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import { Failure } from '../../errors/Failure';
import { ERRORS, withCode } from '../../errors/errors';
import type { Profile } from '../../profiles/profile';
import { Highlighter } from '../../ui/components/Brand';
import { Skeleton } from '../../ui/components/Skeleton';
import { EmptyState } from '../../ui/components/States';
import { showToast, Toasts } from '../../ui/components/Toast';
import type { ProfileName, ProfileWithDoubts } from './changes';
import type { Removed } from './fix-profile';
import { doubtsIn, ProfilePanel } from './ProfilePanel';
import { ProfileSwitch } from './ProfileSwitch';
import styles from './profiles-page.module.css';

/** What the Profiles page reads profiles with, and keeps each change to them with. */
export interface ProfileServices {
  /** The profile in use and the doubts left open in it; null where there's none. */
  read: () => Promise<ProfileWithDoubts | null>;
  /** Every profile's id and name, in the order they were made. */
  list: () => Promise<readonly ProfileName[]>;
  /** A profile and the doubts left open in it; null where it's gone. */
  open: (profileId: string) => Promise<ProfileWithDoubts | null>;
  /** Makes a profile the one forms get. */
  putInUse: (profileId: string) => Promise<void>;
  /** Keeps a change to a field; resolves with the profile and its doubts as they now are. */
  fix: (
    profileId: string,
    field: string,
    values: Record<string, string>,
  ) => Promise<ProfileWithDoubts>;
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

type Shown = ProfileWithDoubts | null | 'unread' | undefined;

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
 * left for later stays on the highlighter, with a line saying how much. With more than one profile,
 * a select shows another, and the one shown can be made the one forms get.
 */
export function ProfilesPage({
  read,
  list,
  open,
  putInUse,
  fix,
  remove,
  restore,
  addResume,
}: ProfileServices) {
  /** Undefined while it's read; null with no profile; "unread" where it can't be read. */
  const [shown, setShown] = useState<Shown>();
  /** Every profile, and the one forms get. */
  const [listed, setListed] = useState<{ names: readonly ProfileName[]; inUse: string }>();
  useEffect(() => {
    let reading = true;
    Promise.all([read(), list()]).then(
      ([inUse, names]) => {
        if (!reading) return;
        setShown(inUse);
        setListed(inUse === null ? undefined : { names, inUse: inUse.profile.id });
      },
      () => {
        if (reading) setShown('unread');
      },
    );
    return () => {
      reading = false;
    };
  }, [read, list]);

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
      {listed !== undefined && listed.names.length > 1 && (
        <ProfileSwitch
          names={listed.names}
          shown={profile.id}
          inUse={listed.inUse}
          onShow={async (profileId) => {
            const opened = await open(profileId).catch(() => null);
            if (opened === null) showToast({ text: withCode(ERRORS.profileUnopened) });
            else setShown(opened);
          }}
          onUse={async () => {
            try {
              await putInUse(profile.id);
            } catch {
              showToast({ text: withCode(ERRORS.profileUnused) });
              return false;
            }
            setListed({ ...listed, inUse: profile.id });
            return true;
          }}
        />
      )}
      <div className={styles['profile']}>
        {count > 0 && <p className={styles['toCheck']}>{toCheck(count)}</p>}
        <ProfilePanel
          // Another profile shown starts with every line closed.
          key={profile.id}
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
