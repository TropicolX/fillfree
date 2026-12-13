import type { z } from 'zod';
import type { AgentElement } from '../agent/action';
import { oneLine } from '../agent/view';
import type { Answered, Document } from './record';

/*
 * What a form held, as the tracker keeps it with its application (SPEC 2.4, "what you told
 * them"): each question that held an answer, whoever put it in, and the resume and cover letter
 * attached as its documents.
 */

/** Roles that are pressed, not answered: never an answer, whatever they say. */
export const PRESSED = new Set(['button', 'link']);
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

/** What a form held: its documents and its answers. */
export interface Held {
  documents: z.infer<typeof Document>[];
  answers: Answered[];
}

/**
 * What the form held, as the elements read from it say: each question that held an answer, and
 * the resume and cover letter attached. A box left unticked isn't an answer, and a password is
 * never kept.
 */
export function heldOn(elements: readonly AgentElement[]): Held {
  // A question with no words can't be kept: the record needs its words. A password is never
  // kept: the record is plain text, in every backup.
  const answered = elements.filter(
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
  return {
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
  };
}
