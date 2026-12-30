import { z } from 'zod';
import { PostingPartSchema, type Markup } from '../boards/description';
import type { Contract } from '../messaging/protocol';

/*
 * What fillfree's offscreen document answers, in Chrome and Edge: a posting's markup, read into
 * its parts. That takes a page's HTML parser, and Chrome's background is a service worker, which
 * has none. The background fetches the posting itself; the document only reads what it's given.
 */

/** The name the offscreen document listens under, so no other page of fillfree's answers for it. */
export const OFFSCREEN = 'offscreen';

const MarkupSchema = z.object({
  markup: z.string(),
  under: z.array(z.string()).readonly().exactOptional(),
  escaped: z.literal(true).exactOptional(),
  flat: z.literal(true).exactOptional(),
}) satisfies z.ZodType<Markup>;

export const OffscreenContract = {
  /** Pieces of a posting's markup, read into parts in order, as `partsHere` reads them. */
  partsOf: {
    request: z.object({ pieces: z.array(MarkupSchema).readonly() }),
    response: z.array(PostingPartSchema),
  },
} satisfies Contract;
