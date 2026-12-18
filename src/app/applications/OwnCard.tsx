import { useRef, useState, type RefObject } from 'react';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { Pills } from '../../ui/components/Pills';
import { Select } from '../../ui/components/Select';
import { keysFor } from '../onboarding/AnswerCard';
import answerOnce from '../onboarding/answer-once.module.css';
import { ANSWER_FIRST, PICK_FIRST, problemWith } from '../panel/cards';
import styles from './applications.module.css';
import type { OwnAsked } from './start-questions';

/*
 * A question a form asks in its own words, asked before the queue starts (SPEC 4.9): its
 * choices as pills, from a list where there are more than eight, or words in a box,
 * as the side panel's card takes them. Its answer is kept under its words for the runs to fill,
 * so the card says so before it's answered, as the panel's does (DESIGN 6). It's laid out as
 * "answer once"'s card is, beside which it's asked.
 */
export function OwnCard({
  asked,
  question,
  picked,
  onAnswer,
  onLater,
}: {
  asked: OwnAsked;
  question: RefObject<HTMLHeadingElement | null>;
  /** The pill being saved, which plays the small moment. */
  picked: string | undefined;
  /** Keeps the answer: its words, and the pill it was, where it was one. */
  onAnswer: (words: string, pill?: string) => void;
  onLater: () => void;
}) {
  const { field, ask } = asked;
  const [chosen, setChosen] = useState<string | null>(null);
  const [words, setWords] = useState('');
  const [problem, setProblem] = useState<string>();
  const nothing = ask.with === 'list' ? chosen === null : words.trim() === '';
  // "Save" pressed with nothing to save: said under the box till something's in it.
  const [early, setEarly] = useState(false);
  if (early && !nothing) setEarly(false);
  const form = useRef<HTMLFormElement>(null);
  // Words this form's field can't take say so here, as on the panel's card, before any is kept.
  const save = (answer: string) => {
    const wrong = problemWith({ field, topic: asked.topic, by: 'person', why: asked.why }, answer);
    if (wrong === undefined) onAnswer(answer.trim());
    else setProblem(wrong);
  };
  return (
    <>
      <h4 id="the-question" ref={question} tabIndex={-1} className={answerOnce['sectionQuestion']}>
        {field.label}
      </h4>
      {ask.with === 'buttons' ? (
        <Pills
          labelledBy="the-question"
          choices={ask.choices.map(({ label }, index) => ({ id: String(index), words: label }))}
          picked={picked}
          landing={picked !== undefined}
          onPick={(pill) => {
            const choice = ask.choices[Number(pill)];
            if (choice !== undefined) onAnswer(choice.label, pill);
          }}
        />
      ) : (
        // The browser's own checks stay off: the form's field is the judge of an answer.
        <form
          className={styles['own']}
          noValidate
          ref={form}
          onSubmit={(event) => {
            event.preventDefault();
            if (nothing) {
              setEarly(true);
              form.current
                ?.querySelector<HTMLElement>(ask.with === 'list' ? 'button' : 'textarea, input')
                ?.focus();
              return;
            }
            save(ask.with === 'list' ? (ask.choices[Number(chosen)]?.label ?? '') : words);
          }}
        >
          {ask.with === 'list' ? (
            <Select
              aria-labelledby="the-question"
              options={ask.choices.map(({ label }, index) => ({ id: String(index), label }))}
              value={chosen}
              {...(early ? { error: PICK_FIRST } : {})}
              onChange={(key) => {
                setChosen(key === null ? null : String(key));
              }}
            />
          ) : (
            <Field
              aria-labelledby="the-question"
              multiline={ask.lines === 'several'}
              type={ask.type === 'number' ? 'text' : ask.type}
              {...(ask.type === 'number' ? { inputMode: 'decimal' as const } : {})}
              value={words}
              {...(problem !== undefined
                ? { error: problem }
                : early
                  ? { error: ANSWER_FIRST }
                  : {})}
              onChange={(typed) => {
                setWords(typed);
                setProblem(undefined);
              }}
            />
          )}
          <div>
            {/* Secondary, as "answer once"'s own "Save": the page's one primary is Start. Pressed
                with nothing to save, it says so, as that one does. */}
            <Button variant="secondary" type="submit">
              Save
            </Button>
          </div>
        </form>
      )}
      <p className={answerOnce['note']}>Your answer is saved for next time.</p>
      <div className={answerOnce['foot']}>
        <Button variant="link" onPress={onLater}>
          Ask me when it comes up
        </Button>
        {ask.with === 'buttons' && (
          <span className={answerOnce['keys']}>{keysFor(ask.choices.length)}</span>
        )}
      </div>
    </>
  );
}
