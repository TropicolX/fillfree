import { useId, type ReactNode, type Ref } from 'react';
import { PRACTICE_EMPLOYER, PRACTICE_POSTING, SUBMIT } from './practice';
import styles from './practice-form.module.css';

const NONE: ReadonlySet<string> = new Set();

/**
 * What fillfree marks on the form: the controls it filled on this visit, the one it's writing now,
 * the one it asks about, and what's the person's to do next.
 */
interface Marks {
  filled: ReadonlySet<string>;
  writing: string | undefined;
  asked: string | undefined;
  turn: string | undefined;
}

/**
 * Where a control sits, so that as fillfree fills it the ring shows round it and the highlighter
 * flashes over it (SPEC 4.1's big moment). While the panel's card asks the person for it, it's
 * marked in the card's own yellow, drawn beside the control, never on it.
 */
function Slot({ id, marks, children }: { id: string; marks: Marks; children: ReactNode }) {
  const asked = marks.asked === id;
  const isTheirTurn = marks.turn === id;
  return (
    <div
      className={styles['slot']}
      data-filled={marks.filled.has(id) ? '' : undefined}
      data-writing={marks.writing === id ? '' : undefined}
      data-asked={asked ? '' : undefined}
      data-turn={isTheirTurn ? '' : undefined}
    >
      {children}
      {/* The card's name on a tag, so the mark and the card read as one thing; with no card, the
          words a real form's button gets (marks.ts). A mark on the page, not part of its form: the
          panel says it to screen readers. */}
      {(asked || isTheirTurn) && (
        <span className={styles['askedTag']} aria-hidden="true">
          {asked ? 'One for you' : 'Your turn'}
        </span>
      )}
    </div>
  );
}

/** One of the form's boxes, written as an employer's page writes it: a label, then its input. */
function Box({
  label,
  marks,
  type = 'text',
}: {
  label: string;
  marks: Marks;
  type?: 'text' | 'email' | 'tel' | 'url';
}) {
  const id = useId();
  return (
    <div className={styles['question']}>
      <label htmlFor={id} className={styles['label']}>
        {label}
      </label>
      <Slot id={id} marks={marks}>
        <input id={id} type={type} className={styles['input']} />
      </Slot>
    </div>
  );
}

/**
 * The practice run's application (SPEC 4.1, step 7): a made-up employer's form, written as an
 * ordinary one is, in plain HTML with sentence-case labels, so fillfree's form engine reads and
 * fills it as it would a real one. Nothing in it goes anywhere: submitting it only moves onboarding
 * on. The questions are ones most resumes and "answer once" can answer, and one only the person
 * can: what they're looking for next.
 */
export function PracticeForm({
  job,
  filled = NONE,
  writing,
  asked,
  turn,
  onInput,
  onSubmit,
  ref,
}: {
  job: string;
  /** The IDs of the controls fillfree has filled on this visit, each shown filling as it's added. */
  filled?: ReadonlySet<string>;
  /** The ID of the control fillfree is writing now, which alone has its ring (DESIGN 7). */
  writing?: string | undefined;
  /** The ID of the control the panel's card asks the person for, while it asks. */
  asked?: string | undefined;
  /** What's theirs to do next, with no card asking it: a control's ID, or `SUBMIT`. */
  turn?: string | undefined;
  /** Something in it changed: fillfree filled a field, or the person typed or chose. */
  onInput?: (event: Event) => void;
  onSubmit: () => void;
  /** The form itself, for fillfree's engine to read and fill. */
  ref?: Ref<HTMLFormElement>;
}) {
  const title = useId();
  const sponsorship = useId();
  const nextRole = useId();
  const marks = { filled, writing, asked, turn };
  return (
    <form
      ref={ref}
      className={styles['form']}
      data-theme="light"
      aria-labelledby={title}
      // The practice checks nothing: what's in it is the person's to judge, as on a real form.
      noValidate
      onInput={(event) => {
        onInput?.(event.nativeEvent);
      }}
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
    >
      <div className={styles['head']}>
        <div className={styles['job']}>
          <span className={styles['employer']}>{PRACTICE_EMPLOYER}</span>
          <h2 id={title} className={styles['title']}>
            {job}
          </h2>
        </div>
        <span className={styles['tag']}>Practice. Nothing is sent anywhere.</span>
      </div>
      {/* What the job is like, as an employer's form shows its posting above the questions. */}
      <p className={styles['posting']}>{PRACTICE_POSTING}</p>
      <div className={styles['pairs']}>
        <Box label="First name" marks={marks} />
        <Box label="Last name" marks={marks} />
        <Box label="Email" type="email" marks={marks} />
        <Box label="Phone" type="tel" marks={marks} />
        <Box label="City" marks={marks} />
        <Box label="LinkedIn profile" type="url" marks={marks} />
        <Box label="Current company" marks={marks} />
        <Box label="Current title" marks={marks} />
      </div>
      <div className={styles['question']}>
        <label htmlFor={sponsorship} className={styles['label']}>
          Will you now or in the future need visa sponsorship to work in the UK?
        </label>
        <Slot id={sponsorship} marks={marks}>
          <select id={sponsorship} className={styles['input']} defaultValue="">
            <option value="">Select…</option>
            <option>Yes</option>
            <option>No</option>
          </select>
        </Slot>
      </div>
      <div className={styles['question']}>
        <label htmlFor={nextRole} className={styles['label']}>
          What are you looking for in your next role?
        </label>
        <Slot id={nextRole} marks={marks}>
          <textarea id={nextRole} className={styles['input']} rows={3} />
        </Slot>
      </div>
      <div className={styles['send']}>
        <Slot id={SUBMIT} marks={marks}>
          <button type="submit" className={styles['submit']}>
            Submit application
          </button>
        </Slot>
      </div>
    </form>
  );
}
