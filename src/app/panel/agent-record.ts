import type { AgentElement } from '../../agent/action';
import type { Ending } from '../../agent/loop';
import { mayStart } from '../../agent/policy';
import { oneLine } from '../../agent/view';
import type { RecordInput } from '../../tracker/record';

/*
 * The tracker's record of an application the agent worked on (SPEC 4.9, 2.4): from
 * the run's last reading of the form, never one taken after it, as a submit takes the page on to
 * its confirmation and the answers with it.
 */

/** What the page showed when the run last read it. */
export interface LastSeen {
  address: string;
  elements: readonly AgentElement[];
}

/** A reading of the page as the run takes it, with what's in the way, if anything. */
type Reading = LastSeen & { blocker?: unknown };

/** Roles that are pressed, not answered: never an answer, whatever they say. */
const PRESSED = new Set(['button', 'link']);
/** Roles whose value is ticked or not: one left unticked isn't an answer. */
const TICKED = new Set(['checkbox', 'switch']);
/** What a file's field asks for, by its words, where it's a document the record knows. */
const COVER_LETTER = /cover/i;
const RESUME = /r[eé]sum[eé]|\bcv\b|curriculum vitae/i;

/** The document a file's field holds, or nothing where it's another file (a transcript). */
const kindOf = (label: string) =>
  COVER_LETTER.test(label) ? 'cover-letter' : RESUME.test(label) ? 'resume' : undefined;

/** A secret, by its field's kind or words: never kept, however it was typed in. */
const SECRET = /\bpass(?:word|code)\b/i;

/**
 * Whether a reading stands for the form in the record: one the run works on, with something to
 * answer. A job's posting before its form, or a page after it, only links and buttons, never
 * does; nor does a page the run stops at before working on it, a bot check, a sign-in or
 * LinkedIn.
 */
export const standsForForm = ({ address, elements, blocker }: Reading) =>
  blocker === undefined && mayStart(address).ok && elements.some(({ role }) => !PRESSED.has(role));

/**
 * The record of the application, as the form held it when last read: each question that held
 * an answer, whoever put it in, and the resume and cover letter attached as its documents. A box
 * left unticked isn't an answer, and a password is never kept. Sent, it stands as applied, from
 * when it went.
 */
export function recordOf(
  seen: LastSeen,
  title: string,
  ending: Ending | undefined,
  now: () => number = Date.now,
): RecordInput {
  // A question with no words can't be kept: the record needs its words. A password is never
  // kept: the record is plain text, in every backup.
  const answered = seen.elements.filter(
    ({ role, label, value }) =>
      !PRESSED.has(role) &&
      role !== 'password' &&
      !SECRET.test(label) &&
      oneLine(label) !== '' &&
      value !== undefined &&
      value !== '' &&
      !(TICKED.has(role) && value === 'not ticked'),
  );
  const documents = answered.filter(
    ({ role, label }) => role === 'file' && kindOf(label) !== undefined,
  );
  const sent = ending?.why === 'sent';
  return {
    address: seen.address,
    title: title.trim().slice(0, 300),
    by: 'agent',
    documents: documents.slice(0, 10).map(({ label, value = '' }) => ({
      kind: kindOf(label) ?? 'resume',
      name: value.slice(0, 255),
    })),
    // Any other file is an answer: the question, and the file's name.
    answers: answered
      .filter((each) => !documents.includes(each))
      .slice(0, 300)
      .map(({ label, value = '', came }) => ({
        question: oneLine(label).slice(0, 1000),
        answer: value.slice(0, 10_000),
        ...(came === undefined ? {} : { came }),
      })),
    ...(sent ? { stage: 'applied' as const, sentAt: now(), sentBy: 'agent' as const } : {}),
  };
}
