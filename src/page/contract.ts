import { z } from 'zod';
import type { Fit } from '../engine/fit';
import type { Contract } from '../messaging/protocol';
import { Answered, Document } from '../tracker/record';
import type { EmptyResult } from './fill/empty';
import type { FillResult } from './fill/basics';
import type { PutAway } from './fill/entries';
import type { Blocker, Sent } from './fill/handovers';
import { PersonOnPageSchema } from './person/linkedin-person';
import { JobOnPageSchema } from './posting/job';
import type { EntryLine } from './sites/entries';
import type { Field } from './snapshot/fields';

/**
 * The name of the line fillfree's side panel holds open to a tab while fields are marked on it
 * (`browser.tabs.connect`, which reaches every frame's script). The marks are asked for over the
 * line itself, so none can be shown without one; when it closes, the panel shut or it let go,
 * each frame's script takes its marks off, since a closing panel can't be counted on to say so.
 */
export const MARKS_LINE = 'fillfree-marks';

/**
 * What's asked over that line: the fields to mark in one frame, by the IDs its read gave them,
 * in place of any marked before (`src/page/layer/marks.ts`), and what the auto-apply agent is
 * acting on there now, if anything (DESIGN 7). None of either takes every mark off. The line
 * reaches every frame, and each frame's IDs are its own, so the frame is named.
 */
export const MarksAsked = z.object({
  frame: z.string(),
  ids: z.array(z.string()),
  acting: z.object({ id: z.string(), doing: z.enum(['filling', 'pressing']) }).optional(),
  /**
   * The way on from the form, its submit or its next step's button, ringed as theirs to press and
   * brought into view, once every card is done.
   */
  onward: z.literal(true).optional(),
});

/*
 * What fillfree's own pages ask of its script on a job site (SPEC 2.6: there, it only reads the
 * page and fills what the person asked for). Every answer is checked against its shape before it
 * leaves the page, as every message is.
 */

/** The most characters of words a box that lists what's typed into it is searched for. */
export const MOST_SEARCHED = 200;

const FieldOption = z.object({
  id: z.string().optional(),
  label: z.string(),
  value: z.string(),
  chosen: z.boolean(),
});

/** A job or a school a form has in already, a part at a time (`EntryLine`, in sites/entries.ts). */
const EntryLineSchema = z.array(
  z.object({ label: z.string(), value: z.string() }),
) satisfies z.ZodType<EntryLine>;

/** A field as the page reader reads one (`Field`, in snapshot/fields.ts). */
export const FieldSchema = z.object({
  id: z.string(),
  kind: z.enum([
    'text',
    'email',
    'tel',
    'url',
    'number',
    'date',
    'month',
    'password',
    'longText',
    'select',
    'choice',
    'checkbox',
    'checkboxes',
    'file',
    'combobox',
    'listbox',
    'switch',
    'slider',
    'editable',
  ]),
  label: z.string(),
  group: z.string(),
  hint: z.string(),
  value: z.union([z.string(), z.boolean(), z.array(z.string())]),
  options: z.array(FieldOption),
  required: z.boolean(),
  locked: z.boolean(),
  byDefault: z.literal(true).optional(),
  apart: z.literal(true).optional(),
  lines: z.array(EntryLineSchema).optional(),
  limits: z.object({
    inputType: z.string().optional(),
    autocomplete: z.string().optional(),
    maxLength: z.number().optional(),
    multiple: z.boolean().optional(),
    accept: z.string().optional(),
    min: z.string().optional(),
    max: z.string().optional(),
    format: z.string().optional(),
  }),
}) satisfies z.ZodType<Field>;

/** What to put in a field (`Fit`, in engine/fit.ts): words to type, its options, or boxes. */
const FitSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('text'),
    text: z.string(),
    sure: z.boolean(),
    place: z.object({ city: z.string(), region: z.string(), country: z.string() }).optional(),
    search: z.string().min(1).max(MOST_SEARCHED).optional(),
    school: z.literal(true).optional(),
  }),
  z.object({
    kind: z.literal('option'),
    option: FieldOption,
    sure: z.boolean(),
    other: z.literal(true).optional(),
  }),
  z.object({ kind: z.literal('tick'), sure: z.boolean() }),
  z.object({ kind: z.literal('ticks'), options: z.array(FieldOption).min(1), sure: z.boolean() }),
]) satisfies z.ZodType<Fit>;

/** What happened to a fill (`FillResult`, in fill/fill.ts). */
const FillResultSchema = z.discriminatedUnion('done', [
  z.object({ done: z.literal(true), value: z.string(), other: z.literal(true).optional() }),
  z.object({
    done: z.literal(false),
    why: z.enum(['gone', 'locked', 'filled', 'refused', 'not-yet']),
  }),
]) satisfies z.ZodType<FillResult>;

/** What happened to an emptying (`EmptyResult`, in fill/empty.ts). */
const EmptyResultSchema = z.discriminatedUnion('done', [
  z.object({ done: z.literal(true) }),
  z.object({
    done: z.literal(false),
    why: z.enum(['gone', 'locked', 'changed', 'not-yet']),
    at: z.string().optional(),
  }),
]) satisfies z.ZodType<EmptyResult>;

/** The messages the script on a job site answers. */
export const PageContract = {
  /**
   * The page's questions as they stand now, in the order a person sees them, with the name this
   * frame's script answers under: a message about one of these fields is addressed to it.
   */
  readPage: {
    /**
     * `at` is when the panel's look began, by its clock. A look the panel has overtaken may read
     * after a newer one, and only the newest look is what it shows. A run's or an answer's read
     * leaves it out.
     */
    request: z.object({ at: z.number().optional() }),
    response: z.object({
      frame: z.string(),
      title: z.string(),
      fields: z.array(FieldSchema),
      /** The frame's own page's address: a board's, where fillfree's script runs. */
      address: z.string(),
    }),
  },
  /**
   * Fills one question, named by the ID `readPage` gave it, with what the plan fitted to it. One
   * at a time, so whoever asks can pace a run, tell of each field as it goes, and stop. `over`
   * is what an earlier fill said the field held, given when the person changes an answer of
   * theirs that fillfree put in: the new one goes in only where the field still holds exactly
   * that. Without it, a field that holds anything is left alone.
   */
  fillField: {
    request: z.object({ id: z.string(), fit: FitSchema, over: z.string().optional() }),
    response: FillResultSchema,
  },
  /**
   * Ticks one question's box, or the named boxes of its group ("tick all that apply"), as a
   * person does, at their own press on a card: no run asks this. Answered as a fill is: done
   * with what the field then holds, or why not. A box that's ticked, or a group with any box
   * ticked, is left alone: nothing of the person's is ever changed.
   */
  tickBoxes: {
    request: z.object({ id: z.string(), boxes: z.array(FieldOption).min(1).optional() }),
    response: FillResultSchema,
  },
  /**
   * Attaches a file to one question's file input, as choosing it there does. The file comes as
   * its name, its media type and its bytes in base64, since a message is plain data. Answered as
   * a fill is: done with the file's name, or why not.
   */
  attachFile: {
    request: z.object({
      id: z.string(),
      file: z.object({
        name: z.string().min(1).max(255),
        type: z.string().max(255),
        data: z.base64(),
      }),
    }),
    response: FillResultSchema,
  },
  /**
   * The choices of one question's list. For a custom list that holds none until it's opened, the
   * script opens it, reads them and shuts it, so this acts on the page: it's asked only in a run
   * the person started. Any other field answers with the options it was read with.
   */
  readChoices: {
    request: z.object({ id: z.string() }),
    response: z.object({ options: z.array(FieldOption) }),
  },
  /**
   * What a box that lists what's typed into it offers for some words, as the person would see
   * it: the words are typed, the list read once it has answered, and the words taken out
   * again, so nothing is filled. This acts on the page: it's asked only at the person's press.
   * A box that's locked, holds something, or isn't a typeahead offers nothing.
   */
  lookUp: {
    request: z.object({ id: z.string(), words: z.string().trim().min(1).max(MOST_SEARCHED) }),
    response: z.object({ options: z.array(FieldOption) }),
  },
  /**
   * Takes out of one question's field what fillfree put in, for an undo: `was` is what the fill
   * said the field held. Done only where it still holds exactly that: a field the person has
   * changed since is theirs, and is left as it is.
   */
  emptyField: {
    request: z.object({ id: z.string(), was: z.string() }),
    response: EmptyResultSchema,
  },
  /**
   * The form's own buttons that add a group of questions ("Add Work Experience"), each with the
   * words for what it adds: the rest of its name, or the heading it's under.
   */
  readAdds: {
    request: z.object({}),
    response: z.object({
      adds: z.array(
        z.object({
          id: z.string(),
          section: z.string(),
          lines: z.array(EntryLineSchema).optional(),
        }),
      ),
    }),
  },
  /**
   * Presses one of those buttons, named by the ID `readAdds` gave it, and waits for its new
   * questions: done with what it adds, or why not. This acts on the page, so it's asked only in
   * a run the person started, to make room for a job or a school their profile holds.
   */
  pressAdd: {
    request: z.object({ id: z.string() }),
    response: FillResultSchema,
  },
  /**
   * Puts away the job or school that's open, on a form that takes them one at a time, with the
   * form's own button ("Update"): done with the line it's shown as then and the section that's in,
   * or why it's still open. It's named by the ID of one of its fields, and asked only in a run the
   * person started, once its fields are filled. It never sends the form.
   */
  putAway: {
    request: z.object({ id: z.string() }),
    response: z.discriminatedUnion('done', [
      z.object({ done: z.literal(true), section: z.string(), line: EntryLineSchema }),
      z.object({ done: z.literal(false), why: z.enum(['gone', 'refused']) }),
    ]) satisfies z.ZodType<PutAway>,
  },
  /**
   * Takes out a job or a school a run put away, for an undo, with its line's own button: only
   * where a line still says exactly what that one's did. One the person has changed is theirs.
   */
  takeOut: {
    request: z.object({ section: z.string(), line: EntryLineSchema }),
    response: EmptyResultSchema,
  },
  /**
   * The buttons and links the auto-apply agent may press, as a person sees them, each with its
   * name, whether it's locked, whether pressing it may send the application, and whether that's in
   * a form beside the application's (`actionsOf`).
   * None on LinkedIn, where the agent never works (SPEC 2.4).
   */
  readActions: {
    request: z.object({}),
    response: z.object({
      actions: z.array(
        z.object({
          id: z.string(),
          role: z.enum(['button', 'link']),
          label: z.string(),
          locked: z.boolean(),
          submits: z.boolean(),
          apart: z.literal(true).optional(),
        }),
      ),
    }),
  },
  /**
   * Presses one of those, named by the ID `readActions` gave it, as a person's click does: done
   * with its name, or why not. Asked only by an agent run the person started, under its policy;
   * refused on LinkedIn, whatever asks.
   */
  pressAction: {
    request: z.object({ id: z.string() }),
    response: FillResultSchema,
  },
  /** Scrolls the page most of a window's height, for an agent run; refused on LinkedIn. */
  scrollPage: {
    request: z.object({ direction: z.enum(['up', 'down']) }),
    response: z.object({ done: z.boolean() }),
  },
  /**
   * Scrolls one field, by the ID a read gave it, to the middle of the window and flashes its
   * ring, at the person's press of "Show me" on the agent's card: whether it's on the page to
   * show. Refused on LinkedIn.
   */
  showField: {
    request: z.object({ id: z.string() }),
    response: z.object({ shown: z.boolean() }),
  },
  /**
   * What the page puts in the way that only the person gets past, if anything (`blockerOf`): a
   * bot check to answer, an account to make or sign in to, or an email to verify. Only read:
   * nothing tries to get past it.
   */
  readBlocker: {
    request: z.object({}),
    response: z.object({
      blocker: z.enum(['bot-check', 'account', 'verify-email']).optional(),
    }) satisfies z.ZodType<{ blocker?: Blocker }>,
  },
  /**
   * Whether the application went, as the page shows it after its submit was pressed (`sentOf`):
   * words that say so, the form back with its errors, or nothing that says.
   */
  readSent: {
    request: z.object({}),
    response: z.object({ sent: z.enum(['sent', 'not-sent', 'unknown']) satisfies z.ZodType<Sent> }),
  },
  /**
   * The job the page shows and its address, read at the person's press to save it (SPEC 4.11):
   * on LinkedIn, the job open there, at its own page's address (`postingOn`). No job where nothing
   * on the page reads as one. Asked of a tab's own page, not the frames in it.
   */
  readPosting: {
    request: z.object({}),
    response: z.object({ job: JobOnPageSchema.exactOptional(), address: z.string() }),
  },
  /**
   * Who someone's LinkedIn page is of and its own address, read at the person's press to keep
   * them as a contact (SPEC 4.10, 2.4): their name and headline (`personOn`). No one where nothing
   * on the page reads as someone. Asked of a tab's own page.
   */
  readPerson: {
    request: z.object({}),
    response: z.object({ person: PersonOnPageSchema.exactOptional(), address: z.string() }),
  },
} satisfies Contract;

/** How long after the person's press its page, or the next in its tab, is watched for a send. */
export const HAND_WAIT = 30_000;

/**
 * What the script on a board's page tells the background of the person's own send of an
 * application, and asks it (SPEC 4.11, `src/page/hand-sends.ts`). The background keeps the press
 * for the tab: a submit that moves the tab on takes the page it was pressed on with it.
 */
export const HandSends = {
  /**
   * They pressed a button that may send the application, on this page, under its title, with
   * what its form held then.
   */
  pressedSend: {
    request: z.object({
      address: z.string(),
      title: z.string(),
      documents: z.array(Document).max(10),
      answers: z.array(Answered).max(300),
    }),
    response: z.undefined(),
  },
  /** How many milliseconds more this page is watched, from a press before it in the tab. */
  watchFor: {
    request: z.object({}),
    response: z.object({ for: z.number() }),
  },
  /** The page said the application went, after a press in its tab. */
  sawSent: {
    request: z.object({}),
    response: z.undefined(),
  },
} satisfies Contract;

/**
 * What the script on a job site tells fillfree's own pages unasked, through the extension's
 * messages and never the page's: only that the form in its frame (by the name it answers under)
 * has another page in place of the one read last, at the same address (`src/page/turns.ts`), so
 * a side panel showing that form reads it again.
 */
export const PageNews = {
  turned: {
    request: z.object({ frame: z.string() }),
    response: z.undefined(),
  },
} satisfies Contract;
