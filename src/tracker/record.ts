import { z } from 'zod';

/*
 * The tracker's record of an application (SPEC 4.11, 2.4): the application's page, the job it's
 * for where fillfree knows it, where it stands, what went with it, and the exact answers the form
 * held. The agent keeps one for every application it touches.
 */

/** An address of a web page: never a script's, a file's or anything else's. */
export const WebAddress = z.url({ protocol: /^https?$/ }).max(2000);
const Moment = z.number().int().nonnegative();

/** Where an application stands, as the tracker's board has its columns (SPEC 4.11). */
export const STAGES = [
  'saved',
  'applied',
  'screening',
  'interviewing',
  'offer',
  'rejected',
  'withdrawn',
] as const;
export type Stage = (typeof STAGES)[number];

/** A move the person made on the board: the stage it went to, and when. */
export const Move = z.object({ to: z.enum(STAGES), at: Moment });
export type Move = z.infer<typeof Move>;

/** As many moves as a record keeps: the latest, as its history shows them. */
export const MOST_MOVES = 200;

/**
 * Where an answer came from, as the agent read it (SPEC 2.4: "every answer shows which entry it
 * came from"): their profile, "answer once" (`saved`), an answer kept from a form, with the
 * company its words named, or where fillfree found the job; else new.
 */
export const Came = z.object({
  from: z.enum(['new', 'profile', 'saved', 'kept', 'job']),
  company: z.string().min(1).max(300).optional(),
});
export type Came = z.infer<typeof Came>;

/**
 * One question the form asked, and the answer it held: the form's own words for both, and where
 * the answer came from, where it's known. A record kept before that has none.
 */
export const Answered = z.object({
  question: z.string().min(1).max(1000),
  answer: z.string().max(10_000),
  came: Came.optional(),
});
export type Answered = z.infer<typeof Answered>;

/** A document that went with an application: what it was, and its file's name. */
export const Document = z.object({
  kind: z.enum(['resume', 'cover-letter']),
  name: z.string().min(1).max(255),
});

/**
 * Something left to do on an application (SPEC 4.11's next steps): its words, the day it's due
 * where they gave one ("2026-12-18", a day on the calendar with no time or zone), when it was
 * added, and when it was done.
 */
export const Step = z.object({
  id: z.string().min(1),
  words: z.string().trim().min(1).max(500),
  due: z.iso.date().optional(),
  at: Moment,
  doneAt: Moment.optional(),
});
export type Step = z.infer<typeof Step>;

/** Someone on an application: their name, what they do, and each way to reach them they gave. */
export const Contact = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(200),
  role: z.string().trim().min(1).max(200).optional(),
  email: z.email().max(320).optional(),
  phone: z.string().trim().min(1).max(50).optional(),
  link: WebAddress.optional(),
});
export type Contact = z.infer<typeof Contact>;

/** The most characters kept of the line they wrote of what drew them to a job. */
export const MOST_WHY_LINE = 1000;

/**
 * What drew them to a job (SPEC 4.14's why), asked as it's saved: the chips they tapped, by their
 * words, "The pay" with them where tapped (kept for their own tracking, never written into an
 * answer), and the line they wrote. Kept for that application alone, as a why is each company's.
 */
export const Why = z.object({
  drew: z.array(z.string().min(1).max(100)).max(20),
  line: z.string().trim().max(MOST_WHY_LINE),
});
export type Why = z.infer<typeof Why>;

/** As much as an application keeps of its own: its note's characters, its steps, its contacts. */
export const MOST_NOTES = 20_000;
export const MOST_STEPS = 100;
export const MOST_CONTACTS = 50;

export const ApplicationRecord = z.object({
  id: z.string().min(1),
  createdAt: Moment,
  updatedAt: Moment,
  /**
   * The application's own page, where its form was filled; for one added by hand, the link to
   * its posting they gave, or none. One record a page.
   */
  address: WebAddress.optional(),
  /** The application's title, as its page gives it, or as they gave it adding it by hand. */
  title: z.string().max(300),
  /** The job it's for, where fillfree knows it. */
  jobId: z.string().min(1).optional(),
  /**
   * The company it's for, by the name fillfree puts in answers for it, where it knew one: so
   * another application at the company finds what they were told (SPEC 2.4).
   */
  company: z.string().min(1).max(300).optional(),
  /**
   * The resume profile it went under, by its id and its name then, where fillfree knew one: so a
   * later application at the company under another profile can say which (SPEC 4.14: "you
   * applied here as a technical writer in March").
   */
  profile: z.object({ id: z.string().min(1), name: z.string().min(1).max(80) }).optional(),
  stage: z.enum(STAGES).default('saved'),
  /**
   * Each move the person made on the board, the latest last, for the application's history. A
   * record kept before has none.
   */
  moves: z.array(Move).max(MOST_MOVES).default([]),
  /**
   * Who filled it last: fillfree's agent, or the person with fillfree's panel. None for a job
   * saved before anything was filled.
   */
  by: z.enum(['agent', 'panel']).optional(),
  documents: z.array(Document).max(10).default([]),
  /**
   * Each question that held an answer, as the form held them when last read: what it said, for
   * the person to see before an interview (SPEC 2.4: "what you told them").
   */
  answers: z.array(Answered).max(300).default([]),
  /** When it was sent, where fillfree saw it go or the person said they sent it. */
  sentAt: Moment.optional(),
  /**
   * Who sent it: fillfree's agent, or the person, who said so ("I sent it"). One kept before this
   * with `sentAt` was the agent's, the only one that set it then.
   */
  sentBy: z.enum(['agent', 'person']).optional(),
  /** What drew them to the job, where they said as they saved it. */
  why: Why.optional(),
  /** What the person wrote about it on its page: one note, as a notepad is. */
  notes: z.string().max(MOST_NOTES).default(''),
  /** What's left to do on it, and what's done, in the order they were added. */
  steps: z.array(Step).max(MOST_STEPS).default([]),
  /** The people on it, in the order they were added. */
  contacts: z.array(Contact).max(MOST_CONTACTS).default([]),
  /** Added by hand on the Applications page, at the stage they gave it. */
  byHand: z.object({ stage: z.enum(STAGES) }).optional(),
  /** Imported from a CSV on the Applications page, at the stage it was given. */
  imported: z.object({ stage: z.enum(STAGES) }).optional(),
  /** What the day's totals have counted of it (SPEC 2.9), so a move back and on counts once. */
  totalled: z
    .object({ sent: z.literal(true).optional(), offer: z.literal(true).optional() })
    .optional(),
});
export type ApplicationRecord = z.infer<typeof ApplicationRecord>;
export type RecordInput = Omit<z.input<typeof ApplicationRecord>, 'id' | 'createdAt' | 'updatedAt'>;
/** What's kept of the application at a page: with its page, as all but one added by hand are. */
export type RecordAtPage = RecordInput & { address: string };

/**
 * An application by name where nothing better is known: the title its page gave, else its page's
 * site ("jobs.example.com").
 */
export function applicationName({
  title,
  address,
}: Pick<ApplicationRecord, 'title' | 'address'>): string {
  if (title.trim() !== '' || address === undefined) return title.trim();
  try {
    return new URL(address).host;
  } catch {
    return address;
  }
}
