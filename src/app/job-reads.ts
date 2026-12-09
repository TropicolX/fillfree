import { postingParts, type PostingPart } from '../boards/description';
import { postingAt, type Posting } from '../boards/posting';
import { companyReader } from '../companies/here';
import { postingName } from '../research/hooks';
import { noAiAsked } from '../research/no-ai';
import { readOnce } from './panel/read-once';

/**
 * What fillfree reads of the job at an application's address, the same in the side panel and in
 * the queue: its posting, read from its board once, or again after a read that gave nothing; the
 * company the application is for (SPEC 4.14's company names), its job's where the tracker knows
 * it, else the name its posting gives it; and the posting's sentence asking applicants not to
 * use AI (SPEC 2.4), read in code.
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
    return posting === undefined
      ? undefined
      : noAiAsked(posting.parts.flatMap(({ headings, lines }) => [...headings, ...lines]));
  };
  return { postingFor, companyAt, noAiAskedAt };
}
