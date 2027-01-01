import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ERRORS, withCode } from '../../errors/errors';
import { Trouble } from '../../errors/Trouble';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import type { NewProfile as Made, TakenOut } from '../../profiles/profiles-repository';
import { Loading, Skeleton } from '../../ui/components/Skeleton';
import { opensLines } from '../../ui/components/glide-rows';
import { showToast, Toasts } from '../../ui/components/Toast';
import { PageBody } from '../PageHead';
import { EmptyProfile } from './EmptyProfile';
import type { NextRole, ProfileName, ProfileWithDoubts } from './changes';
import type { Removed } from './fix-profile';
import { FormPreview } from './FormPreview';
import { NewProfile, type Making } from './NewProfile';
import { doubtsIn, type PanelHandle, ProfilePanel } from './ProfilePanel';
import { missingOf, PARTS } from './missing';
import { ProfilesHead } from './ProfilesHead';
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
  /** Gives a profile a new name; resolves with the profile as it now is. */
  rename: (profileId: string, name: string) => Promise<Profile>;
  /**
   * Deletes a profile and what's kept to it alone, handing forms another where they got it;
   * resolves with all of it, for "Undo", and nothing where it's already gone.
   */
  deleteProfile: (profileId: string) => Promise<TakenOut | undefined>;
  /** Puts back a profile "Delete" took out, as it was. */
  putBack: (taken: TakenOut) => Promise<void>;
  /** What they want next under that profile alone, for a new one to keep too; nothing unsaid. */
  lookingFor: (profileId: string) => Promise<NextRole | undefined>;
  /** Makes a profile; resolves with it as it's kept. */
  make: (made: Made) => Promise<Profile>;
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
  /**
   * Opens setup's resume step: for someone with no profile yet, or, named, for a new profile's
   * "Another resume", read into it.
   */
  addResume: (profileId?: string) => void;
  /**
   * The profile to show first, as the one a visit to setup just read a resume into; left out, the
   * one forms get.
   */
  showFirst?: string;
}

/** What the toast says once a profile is deleted: and, where forms got it, which they get now. */
const deletedWords = ({ inUseNow }: TakenOut) =>
  inUseNow ? `Profile deleted. Forms get ${inUseNow.name} now.` : 'Profile deleted.';

type Shown = ProfileWithDoubts | null | 'unread' | undefined;

/** Whether the page shows that profile. */
const showing = (shown: Shown, profileId: string): shown is ProfileWithDoubts =>
  shown !== null && typeof shown === 'object' && shown.profile.id === profileId;

/**
 * The page's state with `profile` as it now is, where it's the one shown, and its doubts as they
 * are now: a doubt fixed while "Undo" is offered stays fixed once the entry comes back. A change
 * kept after another profile was chosen leaves that one shown.
 */
const withProfile =
  (profile: Profile) =>
  (shown: Shown): Shown =>
    showing(shown, profile.id) ? { ...shown, profile } : shown;

/**
 * The Profiles page (SPEC 4.2; DESIGN.md section 7): the profile in use, in the panel setup's
 * "check your profile" showed it in, each line changed in place and kept at its "Done". What setup
 * left for later stays on the highlighter, with a line saying how much. "New profile" makes
 * another, a copy of the one shown or empty. With more than one, a select shows another, and the one
 * shown can be made the one forms get.
 */
/** A profile's first rows while it loads. */
const LINES = (
  <div className={styles['loading']}>
    <Skeleton type="body" width="long" />
    <Skeleton type="body" width="medium" />
    <Skeleton type="body" width="long" />
  </div>
);

export function ProfilesPage({
  read,
  list,
  open,
  putInUse,
  rename,
  deleteProfile,
  putBack,
  lookingFor,
  make,
  fix,
  remove,
  restore,
  addResume,
  showFirst,
}: ProfileServices) {
  /** Undefined while it's read; null with no profile; "unread" where it can't be read. */
  const [shown, setShown] = useState<Shown>();
  /** Every profile, and the one forms get. */
  const [listed, setListed] = useState<{ names: readonly ProfileName[]; inUse: string }>();
  /** The profile last chosen in the select: one chosen before it and read after isn't shown. */
  const chosen = useRef<string>(undefined);
  const page = useRef<HTMLDivElement>(null);
  /** The profile shown, for the head's "Check the first one". */
  const panel = useRef<PanelHandle>(null);
  /** "New profile" while it's open, with what they want next under the one shown. */
  const [asking, setAsking] = useState<{ lookingFor: NextRole | undefined }>();
  /**
   * Reads every profile again, as a delete or its "Undo" changes them, and shows `showing`, else
   * the one forms get.
   */
  const reread = async (showing?: string) => {
    const [inUse, names] = await Promise.all([read(), list()]);
    const shownNow =
      showing === undefined || showing === inUse?.profile.id
        ? inUse
        : ((await open(showing)) ?? inUse);
    chosen.current = shownNow?.profile.id;
    flushSync(() => {
      setShown(shownNow);
      setListed(inUse === null ? undefined : { names, inUse: inUse.profile.id });
    });
  };
  /** Focus on the select, or on the page's title where one profile is left and there's none. */
  const focusSwitch = () => {
    (
      page.current?.querySelector<HTMLElement>(`.${CSS.escape(styles['switch'] ?? '')} button`) ??
      document.querySelector<HTMLElement>('h1')
    )?.focus();
  };
  /** Opens "New profile", offering what they want next under the one shown where they've said. */
  const startNew = async (shownId: string) => {
    const said = await lookingFor(shownId).catch(() => undefined);
    setAsking({ lookingFor: said });
  };
  /**
   * Makes it, then shows it with focus on the select; forms get the one they did, as a form half
   * filled isn't changed under them, and the line under the select says so. One for another
   * resume goes on to setup's resume step for it, which comes back here showing it.
   */
  const makeFrom = async (from: string, { name, start, nextRole }: Making) => {
    const made = await make({
      name,
      ...(start === 'copy' && { copyOf: from }),
      ...(nextRole !== undefined && { nextRole }),
    });
    if (start === 'resume') {
      addResume(made.id);
      return;
    }
    await reread(made.id).catch(() => {
      setShown('unread');
    });
    flushSync(() => {
      setAsking(undefined);
    });
    focusSwitch();
  };
  useEffect(() => {
    let reading = true;
    Promise.all([
      read(),
      list(),
      // One that can't be read, or is gone, leaves the one forms get shown.
      showFirst === undefined ? null : open(showFirst).catch(() => null),
    ]).then(
      ([inUse, names, first]) => {
        if (!reading) return;
        const shownNow = inUse === null ? null : (first ?? inUse);
        chosen.current = shownNow?.profile.id;
        setShown(shownNow);
        setListed(inUse === null ? undefined : { names, inUse: inUse.profile.id });
      },
      () => {
        if (reading) setShown('unread');
      },
    );
    return () => {
      reading = false;
    };
  }, [read, list, open, showFirst]);

  const nothing = () => undefined;
  if (shown === null) {
    return (
      <>
        <ProfilesHead
          shown="none"
          onCheck={nothing}
          onNew={nothing}
          // Into the one forms get: there's none yet, so it's that one.
          onAdd={() => {
            addResume();
          }}
        />
        <PageBody>
          <EmptyProfile />
        </PageBody>
      </>
    );
  }
  if (shown === 'unread') {
    return (
      <>
        <ProfilesHead shown="unread" onCheck={nothing} onNew={nothing} onAdd={nothing} />
        <PageBody>
          <Trouble page error={ERRORS.profileUnread} step="profiles" lines={LINES} />
        </PageBody>
      </>
    );
  }
  if (shown === undefined) {
    return (
      <>
        <ProfilesHead shown="loading" onCheck={nothing} onNew={nothing} onAdd={nothing} />
        <PageBody>
          <Loading label="Loading your profile">{LINES}</Loading>
        </PageBody>
      </>
    );
  }
  const { profile, unsure } = shown;
  return (
    <>
      <ProfilesHead
        shown={{
          toCheck: doubtsIn(profile, unsure).length,
          profiles: listed?.names.length ?? 1,
          filled: PARTS - missingOf(profile).length,
        }}
        onCheck={() => {
          panel.current?.fixFirst();
        }}
        onNew={() => void startNew(profile.id)}
        onAdd={nothing}
      />
      <PageBody>
        <div ref={page} className={styles['page']}>
          {listed !== undefined && listed.names.length > 1 && (
            <ProfileSwitch
              names={listed.names}
              shown={profile.id}
              inUse={listed.inUse}
              onShow={async (profileId) => {
                chosen.current = profileId;
                const opened = await open(profileId).catch(() => null);
                if (chosen.current !== profileId) return;
                if (opened === null) {
                  chosen.current = profile.id;
                  showToast({ text: withCode(ERRORS.profileUnopened) });
                } else setShown(opened);
              }}
              onUse={async () => {
                try {
                  await putInUse(profile.id);
                } catch {
                  showToast({ text: withCode(ERRORS.profileUnused) });
                  return false;
                }
                setListed((now) => now && { ...now, inUse: profile.id });
                return true;
              }}
              onRename={async (name) => {
                const renamed = await rename(profile.id, name);
                setShown(withProfile(renamed));
                setListed(
                  (now) =>
                    now && {
                      ...now,
                      names: now.names.map((each) =>
                        each.id === renamed.id ? { ...each, name: renamed.name } : each,
                      ),
                    },
                );
              }}
              onDelete={async () => {
                const gone = profile.id;
                let taken: TakenOut | undefined;
                try {
                  taken = await deleteProfile(gone);
                } catch {
                  showToast({ text: withCode(ERRORS.profileUndeleted) });
                  return;
                }
                await reread().catch(() => {
                  setShown('unread');
                });
                focusSwitch();
                // Already gone, as from another tab: there's nothing to put back.
                if (taken === undefined) return;
                const back = taken;
                // Where it can't be put back, the toast says so, and its "Undo" tries again.
                const undo = async () => {
                  try {
                    await putBack(back);
                  } catch {
                    showToast({
                      text: withCode(ERRORS.profileUnrestored),
                      undo,
                      back: 'It’s back.',
                    });
                    return;
                  }
                  await reread(gone).catch(() => {
                    setShown('unread');
                  });
                  focusSwitch();
                };
                showToast({ text: deletedWords(taken), undo, back: 'It’s back.' });
              }}
            />
          )}
          <NewProfile
            isOpen={asking !== undefined}
            shown={profile.name}
            names={listed?.names.map(({ name }) => name) ?? [profile.name]}
            lookingFor={asking?.lookingFor}
            onMake={(making) => makeFrom(profile.id, making)}
            onClose={() => {
              setAsking(undefined);
            }}
          />
          <div ref={opensLines} className={styles['profile']} data-glide-rows>
            <ProfilePanel
              handle={panel}
              // Another profile shown starts with every line closed.
              key={profile.id}
              framed={false}
              whole
              profile={profile}
              unsure={unsure}
              onFix={async (field, values) => {
                const fixed = await fix(profile.id, field, values);
                setShown((now) => (showing(now, profile.id) ? fixed : now));
              }}
              onRemove={async ({ field, line, name }) => {
                const taken = await remove(profile.id, field);
                if (taken === undefined) return;
                setShown(withProfile(taken.profile));
                const undo = async () => {
                  let back: Profile;
                  try {
                    back = await restore(profile.id, taken.removed);
                  } catch (error) {
                    logger.error('Profile: a line removed couldn’t be put back', error);
                    showToast({ text: withCode(ERRORS.lineUnreturned), undo, back: 'It’s back.' });
                    return;
                  }
                  flushSync(() => {
                    setShown(withProfile(back));
                  });
                  // Put back after another profile was chosen, it's there when this one is again.
                  if (chosen.current !== profile.id) return;
                  // Back where it was, its "Edit" has focus, taken before the toast closes and the
                  // region hands focus back.
                  document
                    .querySelector<HTMLElement>(
                      `[data-edit="${CSS.escape(line)}"], [data-fix^="${CSS.escape(line)}."]`,
                    )
                    ?.focus();
                };
                showToast({ text: `Removed ${name}.`, undo, back: 'It’s back.' });
              }}
            />
          </div>
          <div className={styles['side']}>
            <FormPreview profile={profile} />
          </div>
        </div>
      </PageBody>
      <Toasts />
    </>
  );
}
