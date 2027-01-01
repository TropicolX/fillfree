import type { GivenInterview, InterviewsByHand } from '../../calendars/interviews-by-hand';
import { ERRORS } from '../../errors/errors';
import { givenOf, interviewOf } from './add-interview';
import { InterviewDialog, InterviewForm } from './InterviewForm';
import { type Listed, type Named, offeredFor } from './interviews-read';

/**
 * "Edit the interview" (DESIGN 7, "What's next leads: Interviews and an application"): what they
 * gave of one they added, to change.
 */
export function EditInterview({
  isOpen,
  listed: { interview, application },
  applications,
  edit,
  onSaved,
  onClose,
  now,
}: {
  isOpen: boolean;
  listed: Pick<Listed, 'interview' | 'application'>;
  /** The applications it can be for, in the order they're offered. */
  applications: readonly Named[];
  /** Keeps what's changed: false where it's gone meanwhile. Rejects where it can't be kept. */
  edit: InterviewsByHand['edit'];
  /** Told what it is now, once that's saved, or it was gone. */
  onSaved: (given: GivenInterview) => void;
  onClose: () => void;
  now?: () => number;
}) {
  return (
    <InterviewDialog title="Edit the interview" isOpen={isOpen} onClose={onClose}>
      <InterviewForm
        start={givenOf(interview, application.id)}
        applications={offeredFor(application, applications)}
        submit="Save"
        working="Saving"
        save={async (given) => {
          const changed = interviewOf(given, given.application);
          await edit(interview.uid, changed);
          onSaved(changed);
        }}
        error={ERRORS.interviewUnsaved}
        onClose={onClose}
        now={now}
      />
    </InterviewDialog>
  );
}
