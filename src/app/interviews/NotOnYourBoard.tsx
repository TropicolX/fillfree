import { useId } from 'react';
import type { KeptInterview } from '../../calendars/kept-interviews';
import type { ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { CountChip } from '../../ui/components/CountChip';
import { Select } from '../../ui/components/Select';
import parts from '../applications/application.module.css';
import { applicationWords } from '../applications/due-steps';
import { InterviewCard } from '../applications/Interviews';
import type { Named } from './interviews-read';

/*
 * "Not on your board" (DESIGN 7, "The Interviews page"): the events whose titles say they're
 * interviews but that name no application on the board, each with "Which application?" and "Not
 * an interview". Who's in one is counted, as there's no application whose contacts would name
 * them.
 */

export function NotOnYourBoard({
  interviews,
  applications,
  now,
  failed,
  onChoose,
  onDismiss,
}: {
  /** In the order they're shown. */
  interviews: readonly KeptInterview[];
  /** Those it can be put on, in the order they're offered; with none, there's nothing to choose. */
  applications: readonly Named[];
  now: number;
  /** A choice or a dismissal that wasn't kept, said under the part. */
  failed: ErrorEntry | undefined;
  onChoose: (interview: KeptInterview, application: Named) => void;
  onDismiss: (interview: KeptInterview) => void;
}) {
  const options = applications.map((application) => ({
    id: application.id,
    label: applicationWords(application),
  }));
  const named = useId();
  return (
    <section className={parts['part']} aria-labelledby={named}>
      <h2 tabIndex={-1} className={parts['partTitle']}>
        {/* The part is named by its title alone; its heading says how many too. */}
        <span id={named}>Not on your board</span> <CountChip count={interviews.length} />
      </h2>
      <ul className={parts['interviews']}>
        {interviews.map((interview) => (
          <InterviewCard
            key={interview.uid}
            interview={interview}
            contacts={[]}
            now={now}
            choice={
              applications.length > 0 && (
                <div className={parts['interviewChoice']}>
                  <Select
                    label="Which application?"
                    options={options}
                    // Nothing shows as chosen: once it's kept, the card goes to its place.
                    value={null}
                    onChange={(id) => {
                      const chosen = applications.find((each) => each.id === id);
                      if (chosen !== undefined) onChoose(interview, chosen);
                    }}
                  />
                </div>
              )
            }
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
