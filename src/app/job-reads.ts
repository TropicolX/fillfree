import { postingParts, type PostingPart } from '../boards/description';
import { postingAt, type Posting } from '../boards/posting';
import { companyReader } from '../companies/here';
import { jobOfTitle } from '../companies/job-named';
import { logger } from '../lib/logger';
import { languageOf } from '../questions/language';
import { postingName } from '../research/hooks';
import { postingText } from '../research/ai-hooks';
import { noAiAsked } from '../research/no-ai';
import { tellsStory } from '../writing/telling/tell';
import type { Answering } from '../writing/write';
import { readOnce } from './panel/read-once';

/** What an application is called: by its page's title, which a board writes the company in too, or its job's own. */
export type Called = { page: string } | { job: string };

/**
 * What fillfree reads of the job at an application's address, the same in the side panel and in
 * the queue: its posting, read from its board once, or again after a read that gave nothing; the
 * company the application is for (SPEC 4.14's company names), its job's where the tracker knows
 * it, else the name its posting gives it; the posting's sentence asking applicants not to use
 * AI (SPEC 2.4), read in code; and what a draft is given of the job (`withPostingAt`).
 */
export function jobReads({
  recordAt,
  jobAt,
  read = postingParts,
}: {
  /** The tracker's record of the application at an address, for the job it's for. */
  recordAt: (address: string) => Promise<{ jobId?: string | undefined } | undefined>;
  jobAt: (jobId: string) => Promise<{ company: string } | undefined>;
  /** A posting's words from its board; `postingParts` unless a test says otherwise. */
  read?: (posting: Posting) => Promise<PostingPart[] | undefined>;
}) {
  const postingFor = readOnce(async (address: string) => {
    const posting = postingAt(address);
    const company = posting?.company;
    if (posting === undefined || company === undefined) return undefined;
    const parts = await read(posting);
    return parts === undefined ? undefined : { company, parts };
  });
  const companyAt = companyReader({
    recordAt,
    jobAt,
    postingNamed: async (address) => {
      const posting = await postingFor(address);
      return posting === undefined ? undefined : postingName(posting.parts, posting.company);
    },
  });
  const noAiAskedAt = async (address: string) => {
    const posting = await postingFor(address);
    return posting === undefined ? undefined : noAiAsked(wordsOf(posting.parts));
  };
  /** The job an application's page is for, as a story's request shows it: none where nothing's known. */
  const jobOf = async (
    address: string,
    called: Called,
    parts: readonly PostingPart[] | undefined,
  ) => {
    const company = await companyAt(address);
    const named =
      'job' in called
        ? { title: called.job, company: undefined }
        : jobOfTitle(called.page, address, company?.names);
    const job = {
      title: named.title,
      company: company?.name ?? named.company ?? '',
      posting: parts === undefined ? '' : postingText(parts),
    };
    return Object.values(job).every((words) => words === '') ? undefined : job;
  };
  /**
   * A draft at an application's page (its address, and what it's called), given what's known of its
   * job. A story's and one from a card's taps have the job, for the request to show who's reading
   * (SPEC 4.14). Any has its
   * posting where the question's own words can't tell its language ("Answers are in the language of
   * the question or posting"): "Erzähl uns von dir." on a posting in German is answered in German.
   * Code tells the language from it. Where a note's question tells its own, there's no page, or the
   * posting can't be read, the draft is as it was.
   */
  const withPostingAt = async (
    answering: Answering,
    address: string | undefined,
    called: Called = { page: '' },
  ): Promise<Answering> => {
    const asksLanguage = languageOf(answering.question) === undefined;
    const showsJob = tellsStory(answering) || answering.tapped !== undefined;
    if (address === undefined || (!asksLanguage && !showsJob)) return answering;
    const parts = await postingFor(address).then(
      (posting) => posting?.parts,
      (error: unknown) => {
        logger.warn('Drafts: the job’s posting wasn’t read for an answer', error);
        return undefined;
      },
    );
    const job = showsJob ? await jobOf(address, called, parts) : undefined;
    return {
      ...answering,
      ...(job === undefined ? {} : { shown: { ...answering.shown, job } }),
      ...(parts === undefined || !asksLanguage ? {} : { posting: wordsOf(parts).join('\n') }),
    };
  };
  return { postingFor, companyAt, noAiAskedAt, withPostingAt };
}

export type JobReads = ReturnType<typeof jobReads>;

/** A posting's words: each part's headings, then its lines. */
const wordsOf = (parts: readonly PostingPart[]) =>
  parts.flatMap(({ headings, lines }) => [...headings, ...lines]);
