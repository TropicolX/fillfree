import type { AddedEntry } from '../../engine/in-turn';
import type { Answers, Step } from '../../engine/plan';
import type { FieldOption } from '../../page/snapshot/fields';
import type { Applying, PanelServices, Seen } from './seen';
import type { AddButton } from '../../page/fill/adds';

/*
 * What the panel's controller holds of the page beside it, and what each thing it does there is
 * handed to do it with. `application.ts` makes one: looking and running live there, and
 * answering a card, opening a list and undoing a run each in a file of their own.
 */
export interface Desk {
  formIn: PanelServices['formIn'];
  keepResume: PanelServices['keepResume'];
  keepAnswer: PanelServices['keepAnswer'];
  records: PanelServices['records'];
  now: () => Date;
  wait: (ms: number) => Promise<void>;

  /** What's on show now, asked afresh after anything that may have changed it. */
  seen: () => Seen;
  show: (next: Seen) => void;
  /** Whether something is being done on the page now. Asked afresh each time. */
  busy: () => boolean;
  /**
   * Does one thing on the page, with nothing else done there meanwhile. If the page went from
   * under it (closed, or loaded again), or the tab beside changed while it was at it, looks at
   * what's there now. Says whether what it did stands: nothing has been looked at afresh since.
   */
  alone: (work: () => Promise<void>) => Promise<boolean>;
  /**
   * Looks at what's beside the panel. A form it finds is shown as `shown` has it, where given, so
   * what's to be said of it is there from the first.
   */
  lookNow: (shown?: (found: Applying) => Applying) => Promise<void>;

  // What's held of this visit to the page. Each starts afresh at every look.

  /** The answers the plan on screen was made with. */
  held: Answers | undefined;
  /**
   * Whether the person has pressed anything in the panel for this page. Until they have, the
   * panel only reads the page: it opens no list there (SPEC 4.7: nothing before they say).
   */
  began: boolean;
  /**
   * The choices of the lists opened on this visit, by field ID; none, where a list gave none. A
   * read of the page gives a shut list no choices, so what opening it showed is kept here.
   */
  known: Map<string, readonly FieldOption[]>;
  /**
   * What a run on this visit put in, in order: each field's ID and what the fill said it held.
   * An undo takes out those, and only those: an answer given on a card is the person's.
   */
  put: [id: string, was: string][];
  /**
   * The jobs and schools a run on this visit put into a form that takes them one at a time, in
   * order, for an undo to take out. One the person had begun is theirs, and isn't here.
   */
  added: AddedEntry[];
  /**
   * The answers given on cards on this visit, the last one last: each question as it was asked,
   * and what the fill said its field held. The last can be gone back to and changed.
   */
  answered: { step: Step; was: string }[];
  /** The form's own add buttons, as the last look read them. */
  adds: readonly AddButton[];
}
