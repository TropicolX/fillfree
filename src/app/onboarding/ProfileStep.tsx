import { type ReactNode, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { ERRORS, withCode } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import type { ProfilesRepository } from '../../profiles/profiles-repository';
import { FILLED_BY_AI } from '../../resume/ai-fill';
import type { Unsure } from '../../resume/parse';
import type { ResumeSummary } from '../../resume/summary';
import { Highlighter } from '../../ui/components/Brand';
import { Button } from '../../ui/components/Button';
import { opensLines } from '../../ui/components/glide-rows';
import { at, timeOf } from '../../ui/components/moment';
import moment from '../../ui/components/moment.module.css';
import { showToast, Toasts } from '../../ui/components/Toast';
import { Waiting } from '../../ui/components/Waiting';
import type { Removed } from '../profile/fix-profile';
import { doubtsIn, ProfilePanel, type Removing } from '../profile/ProfilePanel';
import desk from './desk.module.css';
import { useEnterToContinue } from './enter';
import { OwnPaper } from './OwnPaper';
import styles from './profile-step.module.css';
import { Acts, StepPage } from './StepPage';
import step from './step.module.css';

/** What there is to check, and whose it is: what fillfree doubted, and what their AI filled in. */
function leadFor(doubts: readonly Unsure[], isRead: boolean): string {
  if (doubts.length === 0) {
    return isRead
      ? 'This is what fillfree read from your resume. It added nothing of its own.'
      : 'This is what fillfree fills your forms with. You can change any of it.';
  }
  const isOne = doubts.length === 1;
  const added = doubts.filter(({ reason }) => reason === FILLED_BY_AI).length;
  if (added === 0) return `The yellow ${isOne ? 'part is' : 'parts are'} what it wasn’t sure of.`;
  if (added === doubts.length) return `Your AI filled ${isOne ? 'it' : 'them'} in, in blue.`;
  return 'Yellow is what fillfree wasn’t sure of. Blue is what your AI filled in.';
}

/**
 * What's left to check in the profile their resume filled, each to fix in place, and “Looks right”,
 * which vouches for all of it. The rest of it is on the desk, and “Change something else” opens all
 * of it here to change.
 */
export function ProfileStep({
  profile,
  unsure,
  onLooksRight,
  saving = false,
  unsaved = false,
  hasFixed = false,
  onLater,
  onFix,
  onRemove,
  onTyping,
}: {
  profile: Profile;
  unsure: readonly Unsure[];
  onLooksRight: () => void;
  /** While "Looks right" is being kept, and where it couldn't be. */
  saving?: boolean;
  unsaved?: boolean;
  /** Whether something was put right on this visit. */
  hasFixed?: boolean;
  onLater: () => void;
  /** Keeps the person's fix of a doubt; the profile and the doubts then come in fixed. */
  onFix: (field: string, values: Record<string, string>) => Promise<void>;
  /** Takes an entry out of the profile; the profile then comes in without it. */
  onRemove: (target: Removing) => Promise<void>;
  /** The profile with what's being typed, for the paper that follows it. */
  onTyping: (profile: Profile | undefined) => void;
}) {
  const looksRight = useRef<HTMLButtonElement>(null);
  const [isWhole, setWhole] = useState(false);
  const count = doubtsIn(profile, unsure).length;
  return (
    // The card and the buttons under it: a line that opens in the card takes them with it.
    <div
      ref={opensLines}
      className={`${styles['step'] ?? ''} ${step['comes'] ?? ''}`}
      data-glide-rows
    >
      <ProfilePanel
        profile={profile}
        unsure={unsure}
        onlyDoubts={!isWhole}
        onFix={onFix}
        onRemove={onRemove}
        onTyping={onTyping}
        onwards={looksRight}
      />
      <div className={styles['actions']}>
        <Button
          variant="primary"
          big
          isPending={saving}
          working="Saving"
          onPress={onLooksRight}
          ref={looksRight}
        >
          {/* With nothing asked of them, there's nothing to vouch for. */}
          {count > 0 || hasFixed ? 'Looks right' : 'Continue'}
        </Button>
        {count > 0 && (
          <Button variant="link" big onPress={onLater}>
            Fix these later
          </Button>
        )}
        <Button
          variant="link"
          big
          aria-expanded={isWhole}
          onPress={() => {
            setWhole((shown) => !shown);
          }}
        >
          {isWhole ? 'Show less' : count > 0 ? 'Change something else' : 'Change something'}
        </Button>
        {unsaved && (
          <Failure error={ERRORS.profileUnsaved} className={styles['problem']} step="onboarding" />
        )}
      </div>
    </div>
  );
}

/** Setup's details step where there's none of theirs to check: what it says, and the ways on. */
export const NoDetails = ({
  bar,
  title,
  lead,
  children,
}: {
  bar: ReactNode;
  title: string;
  lead: ReactNode;
  /** The ways on, its one main button first. */
  children: ReactNode;
}) => (
  <StepPage bar={bar} title={title} lead={lead} desk={<OwnPaper className={desk['own']} />}>
    <Acts>{children}</Acts>
  </StepPage>
);

/**
 * Setup's details step (SPEC 4.1, step 3): the profile their resume filled, on their own paper with
 * what fillfree doubts marked, and the same lines beside it to fix (DESIGN.md section 7, "Setup on
 * their own paper"). The title counts what needs a look ("check these 3."). The paper follows what
 * they type, letter by letter, and a line they take out lifts off it. Enter is "Looks right".
 */
export function CheckProfile({
  profiles,
  own,
  summary,
  isRead = true,
  bar,
  onLooksRight,
  onLater,
  missing,
  onFix,
  onRemove,
  onRestore,
}: {
  profiles: Pick<ProfilesRepository, 'get'>;
  /** The profile as it was last read, to show at once while it's read again. */
  own?: Profile | undefined;
  /** Which profile it is, and what's doubted in it. */
  summary: Pick<ResumeSummary, 'profileId' | 'unsure'>;
  /** Whether it was read from a resume, and not typed in by hand. */
  isRead?: boolean;
  bar: ReactNode;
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
  const [profile, setProfile] = useState<Profile | null | undefined>(
    own?.id === summary.profileId ? own : undefined,
  );
  const [unread, setUnread] = useState(false);
  /** As it would be with what's being typed; the paper follows it. */
  const [typed, setTyped] = useState<Profile>();
  /** As it was before the entry just taken out, which is lifting off the paper. */
  const [lifting, setLifting] = useState<{ from: Profile; field: string }>();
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
  useEffect(() => {
    if (lifting === undefined) return;
    const gone = setTimeout(
      () => {
        setLifting(undefined);
      },
      timeOf('--duration-slow', 320),
    );
    return () => {
      clearTimeout(gone);
    };
  }, [lifting]);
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
  /** Whether something was put right on this visit, so none left to check is news. */
  const [hasFixed, setHasFixed] = useState(false);
  const doubts = profile ? doubtsIn(profile, summary.unsure) : [];
  const count = doubts.length;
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
      <StepPage
        key="unread"
        bar={bar}
        title="check your details."
        desk={<OwnPaper className={desk['own']} />}
      >
        <div className={styles['unread']}>
          <Trouble error={ERRORS.profileUnread} step="onboarding" />
        </div>
      </StepPage>
    );
  }
  if (profile === undefined) {
    return (
      <StepPage
        key="reading"
        bar={bar}
        title="check your details."
        lead={<Waiting>Reading your details</Waiting>}
        desk={<OwnPaper className={desk['own']} isComing />}
      />
    );
  }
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
      key="check"
      bar={bar}
      title={
        count > 0 ? (
          <>
            {count === 1 ? 'check this' : 'check these'}{' '}
            <Highlighter key="count" size="setup" sweepAt={0}>
              {number}
            </Highlighter>
          </>
        ) : hasFixed ? (
          <>
            nothing left to{' '}
            <Highlighter key="none" size="setup" sweepAt={4}>
              check.
            </Highlighter>
          </>
        ) : (
          'nothing to check.'
        )
      }
      lead={leadFor(doubts, isRead)}
      desk={
        <OwnPaper
          className={desk['own']}
          profile={lifting?.from ?? typed ?? profile}
          unsure={summary.unsure}
          lifting={lifting?.field}
          isTyped={typed !== undefined}
        />
      }
    >
      <ProfileStep
        profile={profile}
        unsure={summary.unsure}
        onLooksRight={looksRight}
        saving={vouching === 'saving'}
        unsaved={vouching === 'unsaved'}
        hasFixed={hasFixed}
        onLater={onLater}
        onTyping={setTyped}
        onFix={async (field, values) => {
          setBefore(count);
          const fixed = await onFix(field, values);
          setHasFixed(true);
          setProfile(fixed);
        }}
        onRemove={async ({ field, line, name }) => {
          const taken = await onRemove(field);
          if (taken === undefined) return;
          setBefore(count);
          setHasFixed(true);
          setLifting({ from: profile, field: line });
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
