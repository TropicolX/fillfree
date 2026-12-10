import { useId, useState } from 'react';
import { Button } from '../../ui/components/Button';
import { paragraphs } from '../applications/answer-words';
import type { ToldHere } from './seen';
import { toldHeading, toldLine } from './told-words';
import styles from './told-them.module.css';

/*
 * What they told this company before (SPEC 2.4; DESIGN 6, "What you told them"): one quiet line
 * under the status line, and the answers each application sent held, opened from it. Nothing here
 * goes in the form.
 */
export function ToldThem({ told, now }: { told: ToldHere; now: Date }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const said = told.sent.some(({ answers }) => answers.length > 0);
  return (
    <div className={styles['told']}>
      <div className={styles['line']}>
        <p className={styles['words']}>{toldLine(told.company, told.sent, now, told.profileId)}</p>
        {said && (
          <Button
            variant="link"
            aria-expanded={open}
            {...(open && { 'aria-controls': `${id}-sent` })}
            onPress={() => {
              setOpen(!open);
            }}
          >
            {open ? 'Hide what you told them' : 'See what you told them'}
          </Button>
        )}
      </div>
      {open && (
        <div id={`${id}-sent`} className={styles['sent']}>
          {told.sent.map((sent, at) => (
            <section
              key={at}
              className={styles['application']}
              aria-labelledby={`${id}-${String(at)}`}
            >
              <h2 id={`${id}-${String(at)}`} className={styles['heading']}>
                {toldHeading(sent, now, told.profileId)}
              </h2>
              <dl className={styles['answers']}>
                {sent.answers.map(({ question, answer }, index) => (
                  <div key={index} className={styles['answer']}>
                    <dt className={styles['question']}>{question}</dt>
                    <dd className={styles['said']}>
                      {paragraphs(answer).map((words, line) => (
                        <p key={line} className={styles['paragraph']}>
                          {words}
                        </p>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
