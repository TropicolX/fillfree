import { useId, useState } from 'react';
import type { Answered, ApplicationRecord } from '../../tracker/record';
import { Button } from '../../ui/components/Button';
import styles from './applications.module.css';
import { bySource, freshLine, paragraphs, sameLine, sortedAnswers } from './answer-words';
import { DOCUMENT_NAMES } from './application-parts';

/*
 * What an application ready to submit holds, under its row (SPEC 2.4's "Reviewing many at once";
 * DESIGN 7, "A ready row's answers"): the files in its form, each by what it is, as the
 * application's page names them once it's sent; its new answers in full, their words on the
 * highlighter, so the person can read many before sending them; and folded under them, the
 * answers the same as they approved before, under where they came from. Nothing here changes an
 * answer.
 */
export function ReadyAnswers({
  answers,
  documents = [],
}: {
  answers: readonly Answered[];
  documents?: ApplicationRecord['documents'] | undefined;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const { fresh, same } = sortedAnswers(answers);
  if (documents.length === 0 && fresh.length === 0 && same.length === 0) return null;
  return (
    <div className={styles['answers']}>
      {documents.length > 0 && (
        <div className={styles['files']}>
          {documents.map(({ kind, name }, index) => (
            <p key={index} className={styles['file']}>
              {DOCUMENT_NAMES[kind]}: {name}
            </p>
          ))}
        </div>
      )}
      {fresh.length > 0 && (
        <div className={styles['fresh']} role="group" aria-labelledby={`${id}-fresh`}>
          <p id={`${id}-fresh`} className={styles['freshLine']}>
            {freshLine(fresh.length)}
          </p>
          <dl className={styles['answerList']}>
            {fresh.map(({ question, answer }, index) => (
              <div key={index} className={styles['answer']}>
                <dt className={styles['question']}>{question}</dt>
                <dd className={styles['said']}>
                  {paragraphs(answer).map((words, at) => (
                    <p key={at} className={styles['paragraph']}>
                      <mark className={styles['newWords']}>{words}</mark>
                    </p>
                  ))}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
      {same.length > 0 && (
        <div className={styles['same']} role="group" aria-labelledby={`${id}-same`}>
          <div className={styles['sameLine']}>
            <p id={`${id}-same`} className={styles['sameWords']}>
              {sameLine(same.length)}
            </p>
            <Button
              variant="link"
              aria-expanded={open}
              {...(open && { 'aria-controls': `${id}-same-list` })}
              onPress={() => {
                setOpen(!open);
              }}
            >
              {open ? 'Hide them' : 'Show them'}
            </Button>
          </div>
          {open && (
            <div id={`${id}-same-list`} className={styles['sources']}>
              {bySource(same).map(({ words, answers: theirs }, at) => (
                <div
                  key={words}
                  className={styles['source']}
                  role="group"
                  aria-labelledby={`${id}-from-${String(at)}`}
                >
                  <p id={`${id}-from-${String(at)}`} className={styles['from']}>
                    {words}
                  </p>
                  <dl className={styles['answerList']}>
                    {theirs.map(({ question, answer }, index) => (
                      <div key={index} className={styles['answer']}>
                        <dt className={styles['question']}>{question}</dt>
                        <dd className={styles['said']}>{answer}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
