import type { Kept } from '../bank/kept';
import type { BankRepository } from '../bank/repository';
import { companyHere } from '../companies/here';
import type { Theirs } from '../companies/leftover';
import type { Answers } from '../engine/plan';
import type { FilesRepository } from '../files/files-repository';
import type { Profile } from '../profiles/profile';
import type { ProfilesRepository } from '../profiles/profiles-repository';
import { heardOn } from '../questions/heard';
import type { SettingsRepository } from '../storage/settings';

/** Where what the person has told fillfree is kept. */
export interface AnswerSources {
  settings: Pick<SettingsRepository, 'get'>;
  profiles: Pick<ProfilesRepository, 'get' | 'list'>;
  bank: Pick<BankRepository, 'standingAnswers'>;
  /** The files kept to attach to applications; left out where nothing is attached. */
  files?: Pick<FilesRepository, 'resumeOf'>;
}

/** Where the profile in use is read from. */
interface ProfileSources {
  settings: AnswerSources['settings'];
  profiles: Pick<ProfilesRepository, 'get'>;
}

const readInUse = async ({ settings, profiles }: ProfileSources): Promise<Profile | undefined> => {
  const id = await settings.get('profileInUse');
  return id === null ? undefined : profiles.get(id);
};

/** The profile in use, the one forms get; none where there's none, or it can't be read. */
export const profileInUse = (from: ProfileSources): Promise<Profile | undefined> =>
  readInUse(from).catch(() => undefined);

/**
 * What the person has told fillfree, for the engine to fill a form with: the profile their resume
 * was read into, that resume's own file where it was kept, every profile they have (what a years
 * question counts from), the answers they saved on "answer once", and where they can already
 * work. What can't be read is left out, so a form still gets whatever there is; a profile that
 * couldn't be is said to be (`profileUnread`), as one they have isn't one still to add.
 */
export async function answersOf({
  settings,
  profiles,
  bank,
  files,
}: AnswerSources): Promise<Answers> {
  const [inUse, every, saved, workIn] = await Promise.all([
    readInUse({ settings, profiles }).then(
      (profile) => ({ profile }),
      () => ({ profile: undefined, profileUnread: true }),
    ),
    profiles.list().catch(() => []),
    bank.standingAnswers().catch(() => []),
    settings.get('workIn').catch(() => null),
  ]);
  const { profile } = inUse;
  // The profile's own resume, as the file it was read from, for a form that asks for one.
  const kept =
    profile === undefined ? undefined : await files?.resumeOf(profile.id).catch(() => undefined);
  const resume =
    kept === undefined ? {} : { resume: { name: kept.name, type: kept.type, data: kept.data } };
  return { ...inUse, profiles: every, saved, workIn, ...resume };
}

/**
 * What the person has told fillfree, with the answers they kept from forms, for their AI's runs,
 * the side panel's and the queue's: a question they've answered on another form goes in as their
 * own, rather than the run stopping to ask it again (`Answers.kept`). The side panel's own fill
 * reads them afresh at each look, as it reads them for its cards. What can't be read is left out.
 */
export async function answersWithKept(
  sources: AnswerSources & { bank: Pick<BankRepository, 'standingAnswers' | 'keptAnswers'> },
): Promise<Answers> {
  const [answers, kept] = await Promise.all([
    answersOf(sources),
    sources.bank.keptAnswers().catch(() => []),
  ]);
  return { ...answers, kept };
}

/**
 * A queued application's answers: what the person has told fillfree, with where fillfree found
 * its job, where it came from the feed, and the company it's for (SPEC 4.14's company names):
 * its job's, else only its board's own name for it. A kept answer that names another company has
 * that name swapped, or is left for the person where this one's name isn't known.
 */
export function queuedAnswers(
  told: Answers,
  {
    address,
    job,
    theirs,
    own,
  }: {
    address: string;
    job?: { company: string; source: string } | undefined;
    /** Whose names count, where they can be read, for the check before anything is sent. */
    theirs?: Theirs | undefined;
    /** The answers the person gave for this application alone (`QueueItem.answers`). */
    own?: readonly Kept[] | undefined;
  },
): Answers {
  const heard = job === undefined ? undefined : heardOn(job.source);
  const company = companyHere(address, { job: job?.company });
  return {
    ...withOwn(told, own),
    ...(heard === undefined ? {} : { heard }),
    ...(company === undefined ? {} : { company }),
    ...(theirs === undefined ? {} : { theirs }),
  };
}

/**
 * The answers for one queued application, with those the person gave for it alone first among
 * the kept, so its run fills them before any kept from another form under the same words.
 */
export const withOwn = (answers: Answers, own: readonly Kept[] = []): Answers =>
  own.length === 0 ? answers : { ...answers, kept: [...own, ...(answers.kept ?? [])] };
