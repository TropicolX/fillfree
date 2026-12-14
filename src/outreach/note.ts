import { flat } from '../ai/backed';
import { ProviderError } from '../ai/errors';
import { findPlantedInstructions, type PlantedInstruction } from '../ai/planted-instructions';
import { askedIn, heldFor } from '../letters/letter';
import { flagsIn } from '../letters/held';
import { withoutTellTales } from '../letters/tell-tales';
import type { Profile } from '../profiles/profile';
import { MOST_PLANTED } from '../tailoring/tailor';
import type { Flag } from '../tailoring/traced';
import type { Ask } from '../writing/rewrite';
import { noteRequest, type NoteOf } from './note-request';

/*
 * A note to someone at the company (SPEC 4.10; DESIGN 7, "Writing to them"): written by their AI
 * in one request (`noteRequest`), its tell-tales rewritten in a light request, then held to what's
 * true as a letter's opening is, and flagged where it isn't. Code puts the greeting and the
 * sign-off round it, so the names in it are always right. Nothing is kept: it's theirs to send.
 */

/**
 * A note as it's shown: its subject, the message whole, what in it isn't true, and the lines of
 * the posting it was written from that are written for an AI, which weren't followed.
 */
export interface Note {
  subject: string;
  message: string;
  flags: Flag[];
  planted: PlantedInstruction[];
}

/** The longest subject kept: one far past eight words isn't a subject. */
export const MOST_SUBJECT = 150;

/** Titles said before a surname: "Hi Dr Mensah," and never "Hi Dr,". */
const TITLE = /^(?:dr|mr|mrs|ms|mx|prof|professor)\.?$/iu;

/** "Hi Ama,": the first of their names, or a title with the last. */
export function greetingOf(name: string): string {
  const [first = '', ...rest] = flat(name).split(' ');
  const last = rest.at(-1);
  const called = TITLE.test(first) && last !== undefined ? `${first} ${last}` : first;
  return `Hi ${called},`;
}

/** Their first name, as their profile gives it, to sign with: empty where it gives none. */
export const signOffOf = (profile: Profile): string =>
  flat(profile.contact.fullName).split(' ')[0] ?? '';

/** The message whole: the greeting, their AI's sentences, and their first name under them. */
export const messageOf = (name: string, words: string, profile: Profile): string =>
  [greetingOf(name), words, signOffOf(profile)].filter((part) => part !== '').join('\n\n');

/**
 * A note to `name`, written by their AI (`ask`, run where they chose to), its tell-tales rewritten
 * (`withoutTellTales`), then checked: its subject and sentences each held to all that's known and
 * the job, as a letter's opening is (`heldFor`). Undefined where there's nothing of theirs to
 * write from, and nothing is asked. A request that fails, or gives no words, fails here: they
 * asked, so they're told. A subject left empty is the role's name.
 */
export async function writeNote(of: NoteOf, name: string, ask: Ask): Promise<Note | undefined> {
  const request = noteRequest(of);
  if (request === undefined) return undefined;
  const found = await ask(request.task);
  const words = flat(found.words);
  if (words === '') throw new ProviderError('invalid-output', 'The note came back empty.');
  const [kept = words] = await withoutTellTales([{ words }], of.profile, request.sent, ask, 'note');
  const subject = (flat(found.subject) || flat(of.job.title)).slice(0, MOST_SUBJECT);
  const held = heldFor({ part: 'opening' }, of, request.sent.posting, askedIn(of));
  const flags = [...flagsIn(subject, held), ...flagsIn(kept, held)].filter(
    (flag, at, all) => all.findIndex(({ what }) => what === flag.what) === at,
  );
  const planted = findPlantedInstructions([
    { source: 'job posting', text: request.sent.posting },
  ]).slice(0, MOST_PLANTED);
  return { subject, message: messageOf(name, kept, of.profile), flags, planted };
}
