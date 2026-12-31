import type { Offer } from '../../ai/offer';
import type { NoRoute } from '../../ai/router';
import { payWords } from '../feed/read-words';

/* The words of writing to someone on an application (DESIGN 7, "Writing to them"). */

/** The part's heading: "Write to Ama Mensah". */
export const noteHeading = (name: string): string => `Write to ${name}`;

const WRITES =
  'Your AI writes a short note to them from this job and what drew you to it, in your voice.';

/** What asking their AI to write the note does, and who pays. */
export const noteWords = (offer: Offer): string => `${WRITES} ${payWords(offer)}`;

/** Why none of their AIs writes the note, and what one would do, as a letter says it. */
export function noteWithoutAi(why: NoRoute): string {
  switch (why) {
    case 'none-connected':
      return 'With an AI connected, fillfree writes them a short note from this job, in your voice.';
    case 'signed-out':
      return 'Your AI is signed out. Connect it again and it can write them a note, in your voice.';
    case 'needs-stronger':
      return 'Your AI is for small tasks. A stronger one could write them a note, in your voice.';
    case 'needs-structured':
    case 'needs-search':
    case 'too-large':
      return 'None of your AIs can write this note. Another one could.';
    case 'all-spent':
      return (
        'Your free AIs have used up today’s allowance. Once one is back, it can write this ' +
        'note, in your voice.'
      );
  }
}

export const NOTHING_FOR_A_NOTE =
  'Your profile and stories don’t say enough about you for a note yet.';

/** In the button's place while their AI writes it. */
export const WRITING_NOTE = 'Writing it…';

/** Under the note's buttons, once it's written. */
export const SENT_FROM_GMAIL = 'Nothing is sent until you send it from Gmail.';

/** Copies the message, their edits in it: named for what it copies, beside two fields. */
export const COPY_MESSAGE = 'Copy message';

/** The page's toast, once the message is on the clipboard. */
export const MESSAGE_COPIED = 'Message copied.';
