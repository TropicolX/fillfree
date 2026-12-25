import type { KeptInterview, KeptInterviews } from '../../calendars/kept-interviews';
import type { JobsRepository } from '../../jobs/jobs-repository';
import { logger } from '../../lib/logger';
import { ApplicationRecord, type Contact } from '../../tracker/record';
import type { RecordsRepository } from '../../tracker/records-repository';
import { type Card, cardOf } from '../applications/board';
import { live, type Live } from '../live';

/*
 * The Interviews page's interviews (DESIGN 7, "Interviews"): every one kept, each with the
 * application it's on, read again as a calendar's read finds more or takes one away, and how
 * many calendars there are, which says what the page says while it has none.
 */

/** An application, named as its card on the board names it. */
export type Named = Pick<Card, 'id' | 'title' | 'company'>;

/** An interview, with the application it's on. */
export interface Listed {
  interview: KeptInterview;
  application: Named;
  /** The application's contacts, who name the people in it. */
  contacts: readonly Contact[];
}

export interface InterviewsRead {
  listed: readonly Listed[];
  /** Those whose title only says they're interviews, on no application ("Not on your board"). */
  unplaced: readonly KeptInterview[];
  /**
   * The applications past Saved, the most recently changed first, to put an interview on ("Which
   * application?", "Change application", "Add an interview").
   */
  applications: readonly Named[];
  /** How many calendars they've added. */
  calendars: number;
}

/**
 * The applications an interview on `application` can be on, in the order they're offered: the one
 * it's on first where it's not among them, as a Saved one isn't.
 */
export const offeredFor = (application: Named, applications: readonly Named[]): readonly Named[] =>
  applications.some(({ id }) => id === application.id)
    ? applications
    : [application, ...applications];

export interface InterviewsReadDeps {
  kept: Pick<KeptInterviews, 'all'>;
  records: Pick<RecordsRepository, 'list'>;
  jobs: Pick<JobsRepository, 'get'>;
  /** The calendars added in Settings. */
  calendars: () => Promise<readonly unknown[]>;
}

/**
 * Every interview kept, with its application, and those on none. One whose application is gone
 * (deleted since, or not readable) is left out: there's nothing to name it by or open.
 */
export async function readInterviews({
  kept,
  records,
  jobs,
  calendars,
}: InterviewsReadDeps): Promise<InterviewsRead> {
  const [interviews, added, rows] = await Promise.all([kept.all(), calendars(), records.list()]);
  const unplaced = interviews.filter(({ recordId }) => recordId === undefined);
  // The most recently changed first, as the repository lists them.
  const onBoard = rows.flatMap((row) => {
    const read = ApplicationRecord.safeParse(row);
    return read.success ? [read.data] : [];
  });
  const on = new Set(interviews.flatMap(({ recordId }) => recordId ?? []));
  const named = new Map(
    await Promise.all(
      onBoard
        .filter(({ id, stage }) => on.has(id) || stage !== 'saved')
        .map(async (record) => {
          const job = record.jobId === undefined ? undefined : await jobs.get(record.jobId);
          const { title, company } = cardOf(record, job);
          const application = {
            id: record.id,
            title,
            ...(company === undefined ? {} : { company }),
          };
          return [record.id, { application, contacts: record.contacts }] as const;
        }),
    ),
  );
  const listed = interviews.flatMap((interview) => {
    const its = interview.recordId === undefined ? undefined : named.get(interview.recordId);
    return its === undefined ? [] : [{ interview, ...its }];
  });
  const applications = onBoard.flatMap(({ id, stage }) =>
    stage === 'saved' ? [] : (named.get(id)?.application ?? []),
  );
  return { listed, unplaced, applications, calendars: added.length };
}

/**
 * The page's interviews, kept read: nothing until they're first read, "unread" while they can't
 * be before then. A failed read is read again a moment later (`live`); each run of failures is
 * logged once.
 */
export function interviewsRead(
  deps: InterviewsReadDeps,
  retry?: number,
): Live<InterviewsRead | 'unread' | undefined> {
  let failing = false;
  return live<InterviewsRead | 'unread' | undefined>(
    async () => {
      try {
        const read = await readInterviews(deps);
        failing = false;
        return read;
      } catch (error) {
        if (!failing) logger.error('Interviews: the interviews couldn’t be read', error);
        failing = true;
        throw error;
      }
    },
    undefined,
    { failed: { value: 'unread' }, ...(retry === undefined ? {} : { retry }) },
  );
}
