import { useEffect, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { ERRORS, withCode } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import type { Unsure } from '../../resume/parse';
import type { ResumeSummary } from '../../resume/summary';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { at } from '../../ui/components/moment';
import { opensLines } from '../../ui/components/glide-rows';
import { showToast, Toasts } from '../../ui/components/Toast';
import moment from '../../ui/components/moment.module.css';
import type { Removed } from '../profile/fix-profile';
import { doubtsIn, ProfilePanel, type Removing } from '../profile/ProfilePanel';
import { useEnterToContinue } from './enter';
import styles from './profile-step.module.css';
import { StepPage } from './StepPage';

/**
 * Onboarding's step 3, "check your profile" (SPEC 4.1): the profile the resume filled, then
 * "looks right", which vouches for all of it, and "fix these later", which goes on and leaves the
 * doubts for later.
 */
export function ProfileStep({
  profile,
  unsure,
  onLooksRight,
  saving = false,
  unsaved = false,
  onLater,
  onFix,
  onRemove,
}: {
  profile: Profile;
  unsure: readonly Unsure[];
  onLooksRight: () => void;
  /** While "looks right" is being kept, and where it couldn't be. */
  saving?: boolean;
  unsaved?: boolean;
  onLater: () => void;
  /** Keeps the person's fix of a doubt; the profile and the doubts then come in fixed. */
  onFix?: (field: string, values: Record<string, string>) => Promise<void>;
  /** Takes an entry out of the profile; the profile then comes in without it. */
  onRemove?: (target: Removing) => Promise<void>;
}) {
  const looksRight = useRef<HTMLButtonElement>(null);
  const count = doubtsIn(profile, unsure).length;
  return (
    // The card and the buttons under it: a line that opens in the card takes them with it.
    <div ref={opensLines} className={styles['step']} data-glide-rows>
      <ProfilePanel
        profile={profile}
        unsure={unsure}
        {...(onFix === undefined ? {} : { onFix })}
        {...(onRemove === undefined ? {} : { onRemove })}
        onwards={looksRight}
      />
      <div className={`${styles['actions'] ?? ''} ${moment['up'] ?? ''}`} {...at(2)}>
        <Button
          variant="primary"
          isPending={saving}
          working="Saving"
          onPress={onLooksRight}
          ref={looksRight}
        >
          Looks right
        </Button>
        {count > 0 && (
          <Button variant="link" onPress={onLater}>
            Fix these later
          </Button>
        )}
        {unsaved && (
          <Failure error={ERRORS.profileUnsaved} className={styles['problem']} step="onboarding" />
        )}
      </div>
    </div>
  );
}

const infoIcon = (
  <svg
    width="14"
    height="14"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2.2"
    strokeLinecap="round"
    aria-hidden="true"
  >
    <circle cx="12" cy="12" r="9" />
    <path d="M12 11v5M12 8h.01" />
  </svg>
);

/**
 * The profile step's page: the profile the resume filled, read before anything shows, so nothing
 * moves as it arrives; the title counts what needs a look ("check these 3."). Enter is "looks
 * right".
 */
export function CheckProfile({
  profiles,
  summary,
  bar,
  beside,
  onLooksRight,
  onLater,
  missing,
  onFix,
  onRemove,
  onRestore,
}: {
  profiles: Pick<ProfilesRepository, 'get'>;
  summary: ResumeSummary;
  bar: ReactNode;
  /** What setup has given fillfree so far, beside the title: first setup only. */
  beside?: ReactNode;
  /** Keeps that what was read is right, and goes on; rejects where it can't be kept. */
  onLooksRight: () => Promise<unknown>;
  onLater: () => void;
  /** What shows when the profile the resume filled is gone. */
  missing: ReactNode;
  /** Keeps a fix and drops its doubt; resolves with the profile as it now is. */
  onFix: (field: string, values: Record<string, string>) => Promise<Profile>;
  /** Takes an entry out; resolves with the profile without it and the entry, or nothing if it's gone. */
  onRemove: (field: string) => Promise<{ profile: Profile; removed: Removed } | undefined>;
  /** Puts a removed entry back where it was; resolves with the profile as it now is. */
  onRestore: (removed: Removed) => Promise<Profile>;
}) {
  /** Undefined while it's read; null when it's gone. */
  const [profile, setProfile] = useState<Profile | null>();
  const [unread, setUnread] = useState(false);
  useEffect(() => {
    let shown = true;
    profiles.get(summary.profileId).then(
      (found) => {
        if (shown) setProfile(found ?? null);
      },
      () => {
        if (shown) setUnread(true);
      },
    );
    return () => {
      shown = false;
    };
  }, [profiles, summary.profileId]);
  const [vouching, setVouching] = useState<'saving' | 'unsaved'>();
  const looksRight = () => {
    if (vouching === 'saving') return;
    setVouching('saving');
    onLooksRight().then(
      () => {
        setVouching(undefined);
      },
      (error: unknown) => {
        logger.error('Onboarding: “Looks right” wasn’t kept', error);
        setVouching('unsaved');
      },
    );
  };
  useEnterToContinue(looksRight, Boolean(profile));
  // As a fix lands, the title's old count fades out and the new one in (SPEC 4.1's small
  // moment), as the highlight finishes wiping off what was fixed (420 ms), so the number never
  // says it's fixed while it's still marked; the old one leaves
  // the page once the new one is in.
  const [before, setBefore] = useState<number>();
  const count = profile ? doubtsIn(profile, summary.unsure).length : 0;
  useEffect(() => {
    if (before === undefined || before === count) return;
    const gone = setTimeout(() => {
      setBefore(undefined);
    }, 800);
    return () => {
      clearTimeout(gone);
    };
  }, [before, count]);
  if (profile === null) return missing;
  if (unread) {
    return (
      <StepPage bar={bar} title="check your profile.">
        <Trouble page error={ERRORS.profileUnread} step="onboarding" />
      </StepPage>
    );
  }
  if (profile === undefined) return null;
  const number =
    before !== undefined && before !== count ? (
      <span key={`${String(before)}-${String(count)}`} className={styles['count']}>
        <span aria-hidden="true" className={moment['out']} {...at(3)}>
          {`${String(before)}.`}
        </span>
        <span className={moment['in']} {...at(4)}>{`${String(count)}.`}</span>
      </span>
    ) : (
      `${String(count)}.`
    );
  return (
    <StepPage
      bar={bar}
      {...(beside !== undefined && { beside })}
      title={
        count > 0 ? (
          <>
            {count === 1 ? 'check this' : 'check these'}{' '}
            <Highlighter size="step" sweepAt={0}>
              {number}
            </Highlighter>
          </>
        ) : (
          <>
            nothing to{' '}
            <Highlighter size="step" sweepAt={0}>
              check.
            </Highlighter>
          </>
        )
      }
      lead={
        count > 0
          ? 'This is what fillfree read from your resume. Only the highlighted bits need a look.'
          : 'This is what fillfree read from your resume.'
      }
      footer={
        <>
          {infoIcon}
          fillfree never adds anything that isn’t in your resume.
        </>
      }
    >
      <ProfileStep
        profile={profile}
        unsure={summary.unsure}
        onLooksRight={looksRight}
        saving={vouching === 'saving'}
        unsaved={vouching === 'unsaved'}
        onLater={onLater}
        onFix={async (field, values) => {
          setBefore(count);
          setProfile(await onFix(field, values));
        }}
        onRemove={async ({ field, line, name }) => {
          const taken = await onRemove(field);
          if (taken === undefined) return;
          setBefore(count);
          setProfile(taken.profile);
          const undo = async () => {
            let back: Profile;
            try {
              back = await onRestore(taken.removed);
            } catch (error) {
              logger.error('Profile: a line removed couldn’t be put back', error);
              showToast({ text: withCode(ERRORS.lineUnreturned), undo, back: 'It’s back.' });
              return;
            }
            // Back where it was, its "Edit" (or its "Fix") has focus. The line is drawn at once,
            // so it takes focus before the toast closes and the region hands focus back.
            flushSync(() => {
              setProfile(back);
            });
            document
              .querySelector<HTMLElement>(
                `[data-edit="${CSS.escape(line)}"], [data-fix^="${CSS.escape(line)}."]`,
              )
              ?.focus();
          };
          showToast({ text: `Removed ${name}.`, undo, back: 'It’s back.' });
        }}
      />
      <Toasts />
    </StepPage>
  );
}
