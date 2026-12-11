import { browser } from 'wxt/browser';
import { partsHere, postingParts, type Markup, type PostingPart } from '../boards/description';
import type { Posting } from '../boards/posting';
import { createClient } from '../messaging/protocol';
import { runtimeTransport } from '../messaging/transports';
import { OFFSCREEN, OffscreenContract } from './contract';

/** What reading markup from the background takes, given apart so a test can stand in. */
export interface ReaderDeps {
  /** Whether a page's HTML parser is here: Firefox's background is a page, Chrome's isn't. */
  parsesHere: boolean;
  /** Whether the offscreen document is open. */
  isOpen: () => Promise<boolean>;
  open: () => Promise<void>;
  /** The offscreen document's read of the markup. */
  ask: (pieces: readonly Markup[]) => Promise<PostingPart[]>;
  /** The read where the parser is here; `partsHere` unless a test says otherwise. */
  read?: (pieces: readonly Markup[]) => PostingPart[];
}

/**
 * A posting's markup read into parts, as the side panel reads it (`partsHere`), wherever the
 * parser is: here, or in the offscreen document, opened once for every read that needs it. A read
 * that fails looks again next time, and opens it again where it was closed.
 */
export function markupReader({ parsesHere, isOpen, open, ask, read = partsHere }: ReaderDeps) {
  let opened: Promise<void> | undefined;
  return async (pieces: readonly Markup[]): Promise<PostingPart[]> => {
    if (parsesHere) return read(pieces);
    const opening = (opened ??= (async () => {
      if (!(await isOpen())) await open();
    })());
    try {
      await opening;
      return await ask(pieces);
    } catch (error) {
      // Only its own: a later read may have begun opening it again already.
      if (opened === opening) opened = undefined;
      throw error;
    }
  };
}

let shared: ((pieces: readonly Markup[]) => Promise<PostingPart[]>) | undefined;

/**
 * The background's read of a posting's markup: here in Firefox, off-screen in Chrome and Edge.
 * One for the whole background, so the feed and the side panel's asks never open the document
 * twice.
 */
export function backgroundMarkupReader(): (pieces: readonly Markup[]) => Promise<PostingPart[]> {
  if (shared !== undefined) return shared;
  const send = createClient(OffscreenContract, runtimeTransport, { to: OFFSCREEN });
  shared = markupReader({
    parsesHere: typeof DOMParser !== 'undefined',
    isOpen: async () =>
      (await browser.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] })).length > 0,
    open: () =>
      browser.offscreen.createDocument({
        url: browser.runtime.getURL('/offscreen.html'),
        reasons: ['DOM_PARSER'],
        justification: 'Reads job postings from their boards, which takes an HTML parser.',
      }),
    ask: (pieces) => send('partsOf', { pieces }),
  });
  return shared;
}

/**
 * The background's read of a posting's words (`postingParts`): fetched here, where a test's
 * stand-in board answers, and read with `backgroundMarkupReader`.
 */
export function backgroundPostingParts(): (posting: Posting) => Promise<PostingPart[] | undefined> {
  const parse = backgroundMarkupReader();
  return (posting) => postingParts(posting, fetch, parse);
}
