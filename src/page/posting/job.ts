import { z } from 'zod';
import { PostingPartSchema, type PostingPart } from '../../boards/description';
import { Pay, Workplace, type Facts } from '../../jobs/facts';

/** A job as the page it's saved from gives it. */
export interface JobOnPage {
  title: string;
  /** None as `''`. */
  company: string;
  /** None as `''`. */
  place: string;
  facts: Facts;
  /** Its description, in parts under its headings. */
  parts: PostingPart[];
  /** Whether the page's own data gave it, or the page's words. */
  from: 'data' | 'page';
}

/** A job as the page it's saved from gives it, as it's checked where it comes from the page. */
export const JobOnPageSchema = z.object({
  title: z.string(),
  company: z.string(),
  place: z.string(),
  facts: z.object({
    postedAt: z.number().exactOptional(),
    workplace: Workplace.exactOptional(),
    pay: Pay.exactOptional(),
  }),
  parts: z.array(PostingPartSchema),
  from: z.enum(['data', 'page']),
}) satisfies z.ZodType<JobOnPage>;
