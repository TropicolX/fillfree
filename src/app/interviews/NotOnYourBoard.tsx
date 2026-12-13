import { useId } from 'react';
import type { KeptInterview } from '../../calendars/kept-interviews';
import type { ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import parts from '../applications/application.module.css';
import { InterviewCard } from '../applications/Interviews';

/*
 * "Not on your board" (DESIGN 7, "The Interviews page"): the events whose titles say they're
 * interviews but that name no application on the board, each with "Not an interview". Who's in
 * one is counted, as there's no application whose contacts would name them.
 */

export function NotOnYourBoard({
  interviews,
  now,
  failed,
  onDismiss,
}: {
  /** In the order they're shown. */
  interviews: readonly KeptInterview[];
  now: number;
  /** A dismissal that wasn't kept, said under the part. */
  failed: ErrorEntry | undefined;
  onDismiss: (interview: KeptInterview) => void;
}) {
  const named = useId();
  return (
    <section className={parts['part']} aria-labelledby={named}>
      <h2 id={named} tabIndex={-1} className={parts['partTitle']}>
        Not on your board
      </h2>
      <ul className={parts['interviews']}>
        {interviews.map((interview) => (
          <InterviewCard
            key={interview.uid}
            interview={interview}
            contacts={[]}
            now={now}
            more={
              <Button
                variant="link"
                // Said with the event's title, as every card has the same words.
                aria-label={`Not an interview: ${interview.title}`}
                onPress={() => {
                  onDismiss(interview);
                }}
              >
                Not an interview
              </Button>
            }
          />
        ))}
      </ul>
      {failed !== undefined && (
        <Failure error={failed} step="interviews" className={parts['problem']} />
      )}
    </section>
  );
}
