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
import type { UsageApplication } from '../../ai/usage-log';
import type { BankEntry } from '../../bank/entry';
import type { PostingPart } from '../../boards/description';
import type { Job } from '../../jobs/job';
import type { KeptPosting } from '../../jobs/postings';
import { logger } from '../../lib/logger';
import { writeNote, type Note } from '../../outreach/note';
import {
  NOTE_OUTPUT_TOKENS,
  NOTE_TASK,
  noteRequest,
  type NoteOf,
} from '../../outreach/note-request';
import type { Profile } from '../../profiles/profile';
import { ApplicationRecord, type Contact } from '../../tracker/record';
import type { RecordsRepository } from '../../tracker/records-repository';
import type { Ask } from '../../writing/rewrite';
import { whyDraft } from '../panel/why-here';
import { cardOf } from './board';

/*
 * Writing to someone on an application (SPEC 4.10; DESIGN 7, "Writing to them"): what asking
 * their AI for a note would be, said before anything is sent, and at their press the note, from
 * the application as it's kept then. Each request is logged against the application. Nothing is
 * kept: the note is theirs to send from Gmail.
 */

/** What writing to them would be, or why it can't be. */
export interface NoteHere {
  /** What asking their AI to write it would be, where an AI of theirs can. */
  offer?: Offer;
  /** Why none of their AIs can write it now. */
  why?: NoRoute;
  /** Where nothing of theirs says enough to write from. */
  nothing?: true;
}

export interface WritingToThem {
  /**
   * What writing to a contact on an application would be, with nothing sent: none where the
   * application, the contact or their email is gone.
   */
  open: (id: string, contactId: string) => Promise<NoteHere | undefined>;
  /**
   * Asks their AI to write the note as `offered`, until `signal` stops it. A request that fails,
   * fails here, one past its time as a timeout; an offer that has changed since (another AI, or a
   * price said higher), nothing left to write from, or the application or contact gone, fails as
   * `OfferChanged`, with nothing sent.
   */
  write: (id: string, contactId: string, offered: Offer, signal?: AbortSignal) => Promise<Note>;
}

/** What a note is to and from, as it's read now. */
interface Read {
  of: NoteOf;
  contact: Contact & { email: string };
  application?: UsageApplication;
}

export function writingToThem({
  records,
  inUse,
  profile,
  profiles,
  entries,
  job,
  posting,
  postingAt,
  voice,
  ais,
  models,
  ask,
  takesAtMost,
  now = () => new Date(),
}: OfferFrom & {
  records: Pick<RecordsRepository, 'get'>;
  /** The profile in use, for an application that went under none, or one that's gone. */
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
  /** A posting's words from its employer's board, by the application's address (`jobReads`). */
  postingAt: (address: string) => Promise<{ parts: readonly PostingPart[] } | undefined>;
  /** How they write under a profile, as a request says it (`voiceLines`). */
  voice: (profile: Profile, entries: readonly BankEntry[]) => Promise<readonly string[]>;
  /** Runs a request on their AI (`runOnYourAi`), stopped by `signal`, logged against `application`. */
  ask: <T>(task: Task<T>, signal: AbortSignal, application?: UsageApplication) => Promise<T>;
  /** The longest their AI may take, retries and all, in milliseconds. */
  takesAtMost: number;
  now?: () => Date;
}): WritingToThem {
  /** The posting's words: the feed's, else its board's at the application's address. */
  const partsOf = async (record: ApplicationRecord): Promise<readonly PostingPart[]> => {
    try {
      const kept = record.jobId === undefined ? undefined : await posting(record.jobId);
      if (kept !== undefined && kept.parts.length > 0) return kept.parts;
      if (record.address === undefined) return [];
      return (await postingAt(record.address))?.parts ?? [];
    } catch (error) {
      // Written from all else they've said; the posting gives it only the job's own words.
      logger.warn('Applications: an application’s posting couldn’t be read for a note', error);
      return [];
    }
  };

  /** What a note to a contact on an application is to and from, with how they write. */
  const readFor = async (id: string, contactId: string): Promise<Read | undefined> => {
    const parsed = ApplicationRecord.safeParse(await records.get(id));
    if (!parsed.success) return undefined;
    const record = parsed.data;
    const contact = record.contacts.find((each) => each.id === contactId);
    if (contact?.email === undefined) return undefined;
    const went = record.profile === undefined ? undefined : await profile(record.profile.id);
    const [theirs, all, bank, found, parts] = await Promise.all([
      went ?? inUse(),
      profiles(),
      entries(),
      record.jobId === undefined ? undefined : job(record.jobId),
      partsOf(record),
    ]);
    if (theirs === undefined) return undefined;
    const lines = await voice(theirs, bank).catch((error: unknown) => {
      logger.warn('Applications: how they write couldn’t be read for a note', error);
      return [];
    });
    const card = cardOf(record, found);
    const of: NoteOf = {
      job: { title: card.title, company: card.company ?? '', place: found?.place ?? '' },
      parts,
      profile: theirs,
      profiles: all,
      entries: bank,
      now: now(),
      voice: lines,
      role: contact.role,
      applied: record.stage !== 'saved',
      why: record.why === undefined ? '' : whyDraft({ drew: record.why.drew }, record.why.line),
    };
    return {
      of,
      contact: { ...contact, email: contact.email },
      ...(record.address === undefined
        ? {}
        : { application: { address: record.address, title: record.title } }),
    };
  };

  /**
   * Their AI asked at a press: the note's request only while its offer is still the one shown,
   * and each request past the time limit, or stopped by `signal`, said as what it was.
   */
  const pressed = (offered: Offer, read: Read, signal?: AbortSignal): Ask => {
    const late = AbortSignal.timeout(takesAtMost);
    const stop = signal === undefined ? late : AbortSignal.any([late, signal]);
    return async (task) => {
      if (task.name === NOTE_TASK) {
        const offer = await offerFor(task.needs, NOTE_OUTPUT_TOKENS, { ais, models });
        if (offer === undefined || !noDearer(offer, offered)) throw new OfferChanged(offer);
      }
      return ask(task, stop, read.application).catch((error: unknown) => {
        throw late.aborted ? new ProviderError('timeout', 'The note took too long.') : error;
      });
    };
  };

  return {
    open: async (id, contactId) => {
      const read = await readFor(id, contactId);
      if (read === undefined) return undefined;
      const request = noteRequest(read.of);
      return request === undefined
        ? { nothing: true }
        : await offerOrWhy(request.task.needs, NOTE_OUTPUT_TOKENS, { ais, models });
    },

    write: async (id, contactId, offered, signal) => {
      const read = await readFor(id, contactId);
      if (read === undefined) throw new OfferChanged(undefined);
      const note = await writeNote(read.of, read.contact.name, pressed(offered, read, signal));
      if (note === undefined) throw new OfferChanged(undefined);
      return note;
    },
  };
}
