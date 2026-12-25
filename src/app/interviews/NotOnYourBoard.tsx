import { useId } from 'react';
import type { KeptInterview } from '../../calendars/kept-interviews';
import type { ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { Select } from '../../ui/components/Select';
import parts from '../applications/application.module.css';
import { applicationWords } from '../applications/due-steps';
import { InterviewCard } from '../applications/Interviews';
import type { Named } from './interviews-read';

/*
 * "Not on your board" (DESIGN 7, "The Interviews page"): the events whose titles say they're
 * interviews but that name no application on the board, each with "Add it to your applications",
 * as most often it's of one that isn't there; "Choose an application" where it is, under another
 * name; and "Not an interview". Its "Which application?" is there only while its list is open.
 * Who's in one is counted, as there's no application whose contacts would name them.
 */

export function NotOnYourBoard({
  interviews,
  applications,
  now,
  choosing,
  failed,
  onAdd,
  onOpen,
  onChoose,
  onClose,
  onDismiss,
}: {
  /** In the order they're shown. */
  interviews: readonly KeptInterview[];
  /** Those it can be put on, in the order they're offered; with none, there's nothing to choose. */
  applications: readonly Named[];
  now: number;
  /** The interview whose "Which application?" is open. */
  choosing: string | undefined;
  /** A choice or a dismissal that wasn't kept, said under the part. */
  failed: ErrorEntry | undefined;
  onAdd: (interview: KeptInterview) => void;
  onOpen: (interview: KeptInterview) => void;
  onChoose: (interview: KeptInterview, application: Named) => void;
  /** Its list closed, after a choice or without one. */
  onClose: () => void;
  onDismiss: (interview: KeptInterview) => void;
}) {
  const options = applications.map((application) => ({
    id: application.id,
    label: applicationWords(application),
  }));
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
            choice={
              choosing === interview.uid && (
                <div className={parts['interviewChoice']}>
                  <Select
                    label="Which application?"
                    options={options}
                    // Nothing shows as chosen: once it's kept, the card goes to its place.
                    value={null}
                    defaultOpen
                    onChange={(id) => {
                      const chosen = applications.find((each) => each.id === id);
                      if (chosen !== undefined) onChoose(interview, chosen);
                    }}
                    onOpenChange={(open) => {
                      if (!open) onClose();
                    }}
                  />
                </div>
              )
            }
            more={
              // Each said with the event's title, as every card has the same words.
              <>
                <span className={parts['addIt']}>
                  <Button
                    variant="secondary"
                    aria-label={`Add it to your applications: ${interview.title}`}
                    onPress={() => {
                      onAdd(interview);
                    }}
                  >
                    Add it to your applications
                  </Button>
                </span>
                {applications.length > 0 && (
                  <Button
                    variant="link"
                    aria-label={`Choose an application: ${interview.title}`}
                    onPress={() => {
                      onOpen(interview);
                    }}
                  >
                    Choose an application
                  </Button>
                )}
                <Button
                  variant="link"
                  aria-label={`Not an interview: ${interview.title}`}
                  onPress={() => {
                    onDismiss(interview);
                  }}
                >
                  Not an interview
                </Button>
              </>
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
