import type { UsageApplication } from '../../ai/usage-log';
import type { Hook } from '../../research/hooks';
import { voiceLines } from '../../writing/voice';
import type { Answering } from '../../writing/write';
import type { Desk } from './desk';
import type { PanelServices } from './seen';
import type { Tapped } from './TapCard';
import type { StoryAsking } from './telling';
import { voicing } from './voice-now';
import { whyAnswering, type PartWords } from './why-here';

/** What a why card gives its draft: the question, what they tapped and ticked, and their line. */
export interface WhyNote {
  question: string;
  tapped: Tapped;
  line: string;
  /** The hooks the card offers, in its order: only those they ticked are sent. */
  hooks: readonly Hook[];
  /** What they said for each part of the question what drew them can't answer, by the part. */
  said?: PartWords;
  /** The field's own limit on its length, where it has one. */
  maxLength?: number | undefined;
  /** What the form says under the question, whose rules the draft keeps too. */
  hint?: string | undefined;
}

/**
 * The why card's draft on their AI (SPEC 4.14's why; DESIGN 6, "Tap cards"): one request, checked
 * in code (`writeAnswer`), from what drew them (never the pay), their line and the hooks they
 * ticked, written as they write and polished as they chose, both read afresh as it's asked. It
 * gives the words, or nothing where it's stopped or has too much to send, and rejects where the
 * request fails or isn't taken: either way the card then writes its own, in code. Its request is
 * logged against the application, where there's one.
 */
export function noting(
  desk: Pick<Desk, 'held'>,
  write: NonNullable<PanelServices['write']>,
  read: () => Promise<Pick<StoryAsking, 'entries' | 'chosen' | 'polish'> | undefined>,
  changes?: PanelServices['changes'],
) {
  const { voiceNow } = voicing(desk, changes);
  return async (
    note: WhyNote,
    asked: { signal: AbortSignal; application?: UsageApplication | undefined },
  ): Promise<string | undefined> => {
    const stopped = () => asked.signal.aborted;
    const now = await read().catch(() => undefined);
    const { found } = await voiceNow(now?.entries);
    const voice = voiceLines(found, now?.chosen);
    let why: Answering;
    try {
      why = whyAnswering(note.question, note.tapped, note.line, note.hooks, note.said);
    } catch {
      // A line longer than the bank's notes hold: nothing is sent, and the card writes its own.
      return undefined;
    }
    const answering = {
      ...why,
      ...(note.maxLength === undefined ? {} : { maxLength: note.maxLength }),
      ...(note.hint === undefined || note.hint === '' ? {} : { hint: note.hint }),
      ...(now === undefined ? {} : { polish: now.polish }),
      ...(voice.length === 0 ? {} : { voice }),
    };
    if (stopped()) return undefined;
    const checked = await write(answering, {
      signal: asked.signal,
      ...(asked.application === undefined ? {} : { application: asked.application }),
    });
    if (checked?.ok === true) return checked.words;
    // One stopped meanwhile settled the card already, which takes nothing after.
    if (stopped()) return undefined;
    throw new Error(
      checked === undefined ? 'The request for it failed.' : 'The draft didn’t pass the checks.',
    );
  };
}

/** Writes a why card's draft on their AI (`noting`). */
export type Noting = ReturnType<typeof noting>;
