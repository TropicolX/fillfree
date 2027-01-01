import { useRef } from 'react';
import type { InterviewsByHand } from '../../calendars/interviews-by-hand';
import { ERRORS } from '../../errors/errors';
import { logger } from '../../lib/logger';
import type { ApplicationRecord } from '../../tracker/record';
import type { Adding } from '../applications/AddApplication';
import { applicationOf, BLANK, ELSEWHERE, type Given, interviewOf } from './add-interview';
import { InterviewDialog, InterviewForm } from './InterviewForm';
import type { Named } from './interviews-read';

/** What was added: the interview, and its application where that came with it. */
export interface AddedInterview {
  uid: string;
  application?: ApplicationRecord;
}

interface AddInterviewProps {
  /** The applications it can be for, in the order they're offered. */
  applications: readonly Named[];
  /** Keeps it: its id. Rejects where it can't be kept. */
  add: InterviewsByHand['add'];
  /** Adds the application too, for a job that's not on the board, and takes it off again. */
  adding: Adding;
  /** Told what was added, once it's kept. */
  onAdded: (added: AddedInterview) => void;
  onClose: () => void;
  now?: () => number;
}

/**
 * "Add an interview" (DESIGN 7, "What's next leads: Interviews and an application"): for one that's
 * in no calendar fillfree reads.
 */
export function AddInterview({ isOpen, ...rest }: AddInterviewProps & { isOpen: boolean }) {
  return (
    <InterviewDialog title="Add an interview" isOpen={isOpen} onClose={rest.onClose}>
      <Add {...rest} />
    </InterviewDialog>
  );
}

function Add({
  applications,
  add,
  adding: { add: addApplication, undo: undoApplication },
  onAdded,
  onClose,
  now,
}: AddInterviewProps) {
  // The application added for an interview that couldn't be kept, until it's taken off again.
  const left = useRef<string>(undefined);
  /** Takes it off, unless it's the one `chosen` since, which is theirs to keep. */
  const takeOff = async (chosen: string) => {
    if (left.current !== undefined && left.current !== chosen) await undoApplication(left.current);
    left.current = undefined;
  };
  /** Adds it to the application chosen, or to one added for it, which goes again if it can't be. */
  const keep = async (given: Given): Promise<AddedInterview> => {
    // One still there from the last try would be on the board twice.
    await takeOff(given.application);
    if (given.application !== ELSEWHERE)
      return { uid: await add(interviewOf(given, given.application)) };
    const result = await addApplication(applicationOf(given));
    // One on the board already isn't "Undo"'s to take off.
    if ('already' in result) return { uid: await add(interviewOf(given, result.already.id)) };
    const application = result.added;
    try {
      return { uid: await add(interviewOf(given, application.id)), application };
    } catch (error) {
      left.current = application.id;
      await takeOff(given.application).catch((stays: unknown) => {
        logger.error('Interviews: an application added for one that wasn’t kept stays', stays);
      });
      throw error;
    }
  };
  return (
    <InterviewForm
      // With nothing on the board there's nothing to choose: the job is asked straight away.
      start={{ ...BLANK, application: applications.length > 0 ? '' : ELSEWHERE }}
      applications={applications}
      elsewhere
      submit="Add interview"
      working="Adding"
      save={async (given) => {
        onAdded(await keep(given));
      }}
      error={ERRORS.interviewUnadded}
      onClose={onClose}
      now={now}
    />
  );
}
