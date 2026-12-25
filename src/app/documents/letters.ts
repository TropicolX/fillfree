import { ProviderError } from '../../ai/errors';
import {
  noDearer,
  offerFor,
  OfferChanged,
  offerOrWhy,
  type Offer,
  type OfferFrom,
} from '../../ai/offer';
import type { NoRoute } from '../../ai/router';
import type { Task } from '../../ai/run-task';
import type { BankEntry } from '../../bank/entry';
import { readKey } from '../../jobs/fit/kept-reads';
import type { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { asksForLetter } from '../../letters/asks-for-letter';
import { type Frame, frameOf } from '../../letters/frame';
import {
  KeptLetter,
  type KeptLetters,
  type KeptParagraph,
  type ToKeep,
} from '../../letters/kept-letters';
import { type Paragraph, writeAgain, writeLetter } from '../../letters/letter';
import {
  AGAIN_OUTPUT_TOKENS,
  AGAIN_TASK,
  againRequest,
  LETTER_OUTPUT_TOKENS,
  LETTER_TASK,
  letterRequest,
  type LetterOf,
} from '../../letters/request';
import { letterChange } from '../../letters/letter-change';
import { logger } from '../../lib/logger';
import type { Profile } from '../../profiles/profile';
import type { NewDraftChange } from '../../writing/draft-change';
import type { Ask } from '../../writing/rewrite';
import type { Changed } from '../../writing/write';
import { startsOf, type Start } from './letter-starts';
import { hasWords } from './letter-words';

/*
 * A cover letter for a job, for its page: as they left it, or its frame from code and a paragraph
 * of their own to write in; what asking their AI to write it would be, said before anything is
 * sent; and at their press, the letter their AI writes, or one paragraph written again, checked
 * and kept. A request carries on when they leave the page, and one asked again while it runs is
 * the same request. What was there before is the page's to put back.
 */

/** A job's letter for a profile, as its page shows it. */
export interface LetterHere {
  /** The letter as kept; or, where none is, its frame and an empty paragraph of their own. */
  letter: KeptLetter;
  /** Whether it's kept: a letter of their own is kept once they type in it. */
  kept: boolean;
  /** Whether the posting or the profile has changed since it was written. */
  changed: boolean;
  /** What asking their AI to write it would be, where an AI of theirs can. */
  offer?: Offer;
  /** What writing one of its paragraphs again would be, where one is their AI's. */
  again?: Offer;
  /** Why none of their AIs can write it now. */
  why?: NoRoute;
  /** Where the profile says nothing a letter could be written from. */
  nothing?: true;
  /** Lines it can start with while it has no words, from what they've told fillfree. */
  starts: readonly Start[];
  /** The letter their AI is writing now, where it's being asked for. */
  writing?: Promise<KeptLetter>;
  /** The paragraphs being written again now, by where they are. */
  rewriting: ReadonlyMap<number, Promise<KeptParagraph>>;
}

/** What a job's detail says of its letter, for the profile in use. */
export interface LetterWayIn {
  profileId: string;
  /** The letter kept for the job, where one is. */
  kept?: KeptLetter;
  /** What asking their AI to write it would be, where none is kept and an AI of theirs can. */
  offer?: Offer;
  /** Whether its posting asks for a cover letter. */
  asked: boolean;
}

/** A job with a letter written for it, as the Documents page lists it. */
export interface LetterForAJob {
  jobId: string;
  /** The job's title and company, as the feed has them now. */
  title: string;
  company: string;
  /** When the letter was written, in milliseconds. */
  at: number;
}

export interface Letters {
  /**
   * A job's letter for a profile, the one in use unless another is named. None where there's
   * nothing to write to: the job, its posting's words or the profile gone.
   */
  open: (jobId: string, profileId?: string) => Promise<LetterHere | undefined>;
  /**
   * Asks their AI to write the letter as `offered`, and keeps it in place of what was there, its
   * frame from code again; joins a request already running for the job and profile. A request
   * that fails, fails here, one past its time as a timeout, and an offer that has changed since
   * (another AI, or a price said higher), or nothing left to write from, fails as `OfferChanged`,
   * with nothing sent.
   */
  write: (jobId: string, profileId: string, offered: Offer) => Promise<KeptLetter>;
  /**
   * Asks their AI to write the paragraph at `at` again as `offered`, from the letter as it's kept
   * now, and keeps it in its place; joins a request already running for it. Fails as `write`
   * does, and as `OfferChanged` where there's no paragraph of their AI's there now.
   */
  again: (jobId: string, profileId: string, at: number, offered: Offer) => Promise<KeptParagraph>;
  /**
   * Keeps their words as they type, the frame's and each paragraph's: a letter of their own is
   * kept now. False where they can't be kept.
   */
  edit: (
    jobId: string,
    profileId: string,
    words: { frame: Frame; words: readonly string[] },
  ) => Promise<boolean>;
  /** Puts a paragraph back where it was, as Undo does; false where it can't be. */
  putBack: (
    jobId: string,
    profileId: string,
    at: number,
    paragraph: KeptParagraph,
  ) => Promise<boolean>;
  /** Keeps a letter as it was before it was written again, as Undo does; false where it can't. */
  restore: (letter: KeptLetter) => Promise<boolean>;
  /**
   * What a job's detail says of its letter, for the profile in use, without keeping anything:
   * none where there's nothing to write to.
   */
  wayIn: (jobId: string) => Promise<LetterWayIn | undefined>;
  /**
   * Every job with a letter of theirs for this profile that's still in the feed, newest first: one
   * with none of their words yet is still to write.
   */
  forJobs: (profile: Profile) => Promise<LetterForAJob[]>;
}

/** A paragraph that couldn’t be kept in its place, logged; it’s still theirs for this visit. */
const unplaced = (error: unknown): false => {
  logger.warn('Documents: a paragraph couldn’t be kept in its place', error);
  return false;
};

/** Words that couldn’t be kept over the letter kept, logged; kept as a new one where none is. */
const unedited = (error: unknown): false => {
  logger.warn('Documents: a cover letter’s words couldn’t be kept over it', error);
  return false;
};

export function letters({
  inUse,
  profile,
  profiles,
  entries,
  job,
  posting,
  voice,
  changes,
  learn,
  ais,
  models,
  ask,
  takesAtMost,
  kept,
  now = () => new Date(),
}: OfferFrom & {
  /** The profile in use. */
  inUse: () => Promise<Profile | undefined>;
  /** A profile by its id; none where it's gone. */
  profile: (profileId: string) => Promise<Profile | undefined>;
  /** Every profile, as what's true of the person is all of them. */
  profiles: () => Promise<readonly Profile[]>;
  /** Every entry in the bank. */
  entries: () => Promise<readonly BankEntry[]>;
  /** A job in the feed. */
  job: (jobId: string) => Promise<Job | undefined>;
  /** A job's posting as the feed keeps it. */
  posting: (jobId: string) => Promise<KeptPosting | undefined>;
  /** How they write under a profile, as a request says it (`voiceLines`). */
  voice: (profile: Profile, entries: readonly BankEntry[]) => Promise<readonly string[]>;
  /** Their last letters under a profile, as fillfree wrote them and as they left them. */
  changes: (profileId: string) => Promise<readonly Changed[]>;
  /** Keeps what they've made of a job's letter as a change; none forgets it (`keepLetter`). */
  learn: (jobId: string, profileId: string, change: NewDraftChange | undefined) => Promise<void>;
  /** Runs a request on their AI (`runOnYourAi`), stopped by `signal`. */
  ask: <T>(task: Task<T>, signal: AbortSignal) => Promise<T>;
  /** The longest their AI may take, retries and all, in milliseconds. */
  takesAtMost: number;
  kept: Pick<KeptLetters, 'of' | 'ofProfile' | 'keep' | 'edit' | 'place'>;
  now?: () => Date;
}): Letters {
  /** Letters being written, by the job and the profile. */
  const writing = new Map<string, Promise<KeptLetter>>();
  /** Paragraphs being written again, by the job and the profile, then by where they are. */
  const rewriting = new Map<string, Map<number, Promise<KeptParagraph>>>();
  /** The last change to each letter, by the job and the profile, for the next to wait on. */
  const changing = new Map<string, Promise<unknown>>();

  /**
   * Runs `change` on a letter once every change to it asked for before has run, so each is kept
   * in the order it was asked for, however long one takes.
   */
  function inTurn<T>(jobId: string, profileId: string, change: () => Promise<T>): Promise<T> {
    const key = readKey(jobId, profileId);
    const mine = (changing.get(key) ?? Promise.resolve()).then(change);
    const settled = mine.catch(() => undefined);
    changing.set(key, settled);
    void settled.then(() => {
      if (changing.get(key) === settled) changing.delete(key);
    });
    return mine;
  }

  /** What a job's letter is to and from: the job, a posting with words, and a profile. */
  const letterOf = async (jobId: string, profileId?: string) => {
    const [theirs, found, read, all, bank] = await Promise.all([
      profileId === undefined ? inUse() : profile(profileId),
      job(jobId),
      posting(jobId),
      profiles(),
      entries(),
    ]);
    if (theirs === undefined || found === undefined || read === undefined) return undefined;
    if (read.parts.length === 0) return undefined;
    const of: LetterOf = {
      job: { title: found.title, company: found.company, place: found.place },
      parts: read.parts,
      profile: theirs,
      profiles: all,
      entries: bank,
      now: now(),
    };
    return { of, stamp: read.stamp };
  };

  /** What's sent of how they write, with the rest, as a request is about to be made. */
  const told = async (of: LetterOf): Promise<LetterOf> => {
    const [lines, letters] = await Promise.all([
      voice(of.profile, of.entries).catch((error: unknown) => {
        logger.warn('Documents: how they write couldn’t be read for a letter', error);
        return [];
      }),
      changes(of.profile.id).catch((error: unknown) => {
        logger.warn('Documents: the changes made to letters couldn’t be read', error);
        return [];
      }),
    ]);
    return { ...of, voice: lines, changes: letters };
  };

  /** A letter of this job for this profile, with its frame from code and `paragraphs`. */
  const letterFor = (
    jobId: string,
    { of, stamp }: { of: LetterOf; stamp: string },
    paragraphs: readonly KeptParagraph[],
    planted: ToKeep['planted'] = [],
  ): ToKeep => ({
    jobId,
    profileId: of.profile.id,
    posting: stamp,
    profile: of.profile.updatedAt,
    at: of.now.getTime(),
    job: of.job,
    frame: frameOf(of.job, of.profile, of.now),
    paragraphs: [...paragraphs],
    planted,
  });

  /** A paragraph of their own to write in, as a letter starts where their AI doesn't write it. */
  const theirOwn: KeptParagraph = { words: '', flags: [] };

  /** A paragraph their AI wrote, as it's kept: its words as written beside the words they keep. */
  const keptOf = ({ words, from, flags }: Paragraph): KeptParagraph => ({
    words,
    from,
    flags,
    written: words,
  });

  /** Keeps it; where it can't be kept, it's still theirs for this visit. */
  const keeping = (letter: ToKeep): Promise<KeptLetter> =>
    kept.keep(letter).catch((error: unknown) => {
      logger.warn('Documents: a cover letter couldn’t be kept', error);
      return KeptLetter.parse({ ...letter, key: readKey(letter.jobId, letter.profileId) });
    });

  /**
   * Their AI asked at a press: the request that was priced (`named`) only while its offer is
   * still the one shown (`still`), and each request past the time limit said as the wait it was.
   */
  const pressed = (
    offered: Offer,
    named: string,
    outputTokens: number,
    still: (now: Offer, shown: Offer) => boolean,
  ): Ask => {
    const late = AbortSignal.timeout(takesAtMost);
    return async (task) => {
      if (task.name === named) {
        const offer = await offerFor(task.needs, outputTokens, { ais, models });
        if (offer === undefined || !still(offer, offered)) throw new OfferChanged(offer);
      }
      return ask(task, late).catch((error: unknown) => {
        throw late.aborted ? new ProviderError('timeout', 'The letter took too long.') : error;
      });
    };
  };

  /**
   * Keeps what the letter now says of how they write, as it is kept: a change to it, or none.
   * Where it can't be read again or the change can't be kept, the letter is kept all the same,
   * and only its change is missed.
   */
  const learning = async (jobId: string, profileId: string): Promise<void> => {
    try {
      const read = await letterOf(jobId, profileId);
      const found = read && (await kept.of(jobId, read.of.profile, read.stamp));
      if (found === undefined) return;
      await learn(jobId, profileId, letterChange(found.letter));
    } catch (error) {
      logger.warn('Documents: what a change to a letter teaches couldn’t be kept', error);
    }
  };

  /** Runs `asked` once for `key` in `running`, so a press while it runs joins it. */
  function once<K, T>(running: Map<K, Promise<T>>, key: K, asked: () => Promise<T>): Promise<T> {
    const already = running.get(key);
    if (already !== undefined) return already;
    const made = asked();
    running.set(key, made);
    const done = () => {
      running.delete(key);
    };
    made.then(done, done);
    return made;
  }

  return {
    open: async (jobId, profileId) => {
      const read = await letterOf(jobId, profileId);
      if (read === undefined) return undefined;
      const key = readKey(jobId, read.of.profile.id);
      const found = await kept.of(jobId, read.of.profile, read.stamp);
      const letter =
        found?.letter ?? KeptLetter.parse({ ...letterFor(jobId, read, [theirOwn]), key });
      // Priced as it would be sent: with how they write and their last letters.
      const of = await told(read.of);
      const request = letterRequest(of);
      const whole =
        request === undefined
          ? { nothing: true as const }
          : await offerOrWhy(request.task.needs, LETTER_OUTPUT_TOKENS, { ais, models });
      // Writing a paragraph again costs about the same for any of them: priced on the first.
      const first = letter.paragraphs.findIndex(({ from }) => from !== undefined);
      const from = letter.paragraphs[first]?.from;
      const one =
        from === undefined
          ? undefined
          : againRequest(
              of,
              letter.paragraphs.map(({ words }) => words),
              first,
              from,
            );
      const again =
        one === undefined
          ? undefined
          : await offerFor(one.task.needs, AGAIN_OUTPUT_TOKENS, { ais, models });
      const asking = writing.get(key);
      return {
        letter,
        kept: found !== undefined,
        changed: found?.changed ?? false,
        starts: startsOf(read.of, jobId),
        ...whole,
        ...(again === undefined ? {} : { again }),
        ...(asking === undefined ? {} : { writing: asking }),
        rewriting: new Map(rewriting.get(key)),
      };
    },

    write: (jobId, profileId, offered) =>
      once(writing, readKey(jobId, profileId), async () => {
        const read = await letterOf(jobId, profileId);
        if (read === undefined) throw new OfferChanged(undefined);
        const of = await told(read.of);
        const written = await writeLetter(
          of,
          // It sends what they made of their letters, this one's too, so its price moves as they
          // edit it.
          pressed(offered, LETTER_TASK, LETTER_OUTPUT_TOKENS, noDearer),
        );
        if (written === undefined) throw new OfferChanged(undefined);
        const letter = letterFor(jobId, read, written.paragraphs.map(keptOf), written.planted);
        return inTurn(jobId, profileId, () => keeping(letter));
      }),

    again: (jobId, profileId, at, offered) => {
      const key = readKey(jobId, profileId);
      const running = rewriting.get(key) ?? new Map<number, Promise<KeptParagraph>>();
      rewriting.set(key, running);
      return once(running, at, async () => {
        const read = await letterOf(jobId, profileId);
        const found = read && (await kept.of(jobId, read.of.profile, read.stamp));
        const was = found?.letter.paragraphs[at];
        if (read === undefined || found === undefined || was?.from === undefined) {
          throw new OfferChanged(undefined);
        }
        const of = await told(read.of);
        const letter = found.letter.paragraphs.map(({ words, from }) => ({
          words,
          // A paragraph of their own is in the letter as it is now, and isn't written from.
          from: from ?? { part: 'profile' as const },
        }));
        const paragraph = await writeAgain(
          of,
          letter,
          at,
          // It sends the letter as they're typing it, so its price moves as they type.
          pressed(offered, AGAIN_TASK, AGAIN_OUTPUT_TOKENS, noDearer),
        );
        if (paragraph === undefined) throw new OfferChanged(undefined);
        const placed = keptOf(paragraph);
        // Where it can't be kept, it's still theirs for this visit.
        await inTurn(jobId, profileId, async () => {
          if (await kept.place(jobId, profileId, at, placed).catch(unplaced)) {
            await learning(jobId, profileId);
          }
        });
        return placed;
      });
    },

    edit: (jobId, profileId, { frame, words }) =>
      inTurn(jobId, profileId, async () => {
        if (await kept.edit(jobId, profileId, { frame, words }).catch(unedited)) {
          await learning(jobId, profileId);
          return true;
        }
        // None kept yet: their own letter, kept with its first words.
        const read = await letterOf(jobId, profileId);
        if (read === undefined || (await kept.of(jobId, read.of.profile, read.stamp))) {
          return false;
        }
        if (words.length !== 1) return false;
        return kept
          .keep({ ...letterFor(jobId, read, [{ ...theirOwn, words: words[0] ?? '' }]), frame })
          .then(
            () => true,
            (error: unknown) => {
              logger.error('Documents: a cover letter of their own couldn’t be kept', error);
              return false;
            },
          );
      }),

    putBack: (jobId, profileId, at, paragraph) =>
      inTurn(jobId, profileId, async () => {
        const placed = await kept.place(jobId, profileId, at, paragraph).catch(unplaced);
        if (placed) await learning(jobId, profileId);
        return placed;
      }),

    restore: ({ key: _key, ...letter }) =>
      inTurn(letter.jobId, letter.profileId, async () => {
        const restored = await kept.keep(letter).then(
          () => true,
          (error: unknown) => {
            logger.error('Documents: a cover letter couldn’t be put back as it was', error);
            return false;
          },
        );
        if (restored) await learning(letter.jobId, letter.profileId);
        return restored;
      }),

    wayIn: async (jobId) => {
      const read = await letterOf(jobId);
      if (read === undefined) return undefined;
      // What they typed is kept as they leave the letter's page, so it's waited for here.
      await changing.get(readKey(jobId, read.of.profile.id));
      const found = await kept.of(jobId, read.of.profile, read.stamp);
      // A letter with none of their words yet is still to write, as the detail says it.
      const written = found !== undefined && hasWords(found.letter);
      // Priced as the letter's page prices it; why there's no offer is said there.
      const request = written ? undefined : letterRequest(await told(read.of));
      const routed =
        request === undefined
          ? undefined
          : await offerOrWhy(request.task.needs, LETTER_OUTPUT_TOKENS, { ais, models });
      return {
        profileId: read.of.profile.id,
        ...(found === undefined ? {} : { kept: found.letter }),
        ...(routed !== undefined && 'offer' in routed ? { offer: routed.offer } : {}),
        asked: asksForLetter(read.of.parts),
      };
    },

    forJobs: async (theirs) => {
      // What they typed is kept as they leave a letter's page, so it's waited for here.
      await Promise.all(changing.values());
      const listed = await Promise.all(
        (await kept.ofProfile(theirs.id)).filter(hasWords).map(async (each) => {
          const found = await job(each.jobId);
          // A job gone from the feed has no page to go to.
          if (found === undefined) return [];
          return [{ jobId: each.jobId, title: found.title, company: found.company, at: each.at }];
        }),
      );
      return listed.flat();
    },
  };
}
