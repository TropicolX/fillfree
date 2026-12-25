import { useId } from 'react';
import { isByHand } from '../../calendars/interviews-by-hand';
import type { ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { Select } from '../../ui/components/Select';
import parts from '../applications/application.module.css';
import { applicationWords } from '../applications/due-steps';
import { readyFor } from '../applications/GetReady';
import { type CardChanges, InterviewCard } from '../applications/Interviews';
import { timeWords } from '../applications/interview-words';
import { hrefOf } from '../router';
import { type Listed, type Named, offeredFor } from './interviews-read';

/*
 * "Coming up" or "Past" on the Interviews page (DESIGN 7, "The Interviews page"): interviews on
 * applications, each naming its own, with "Change application" where there's another to move it
 * to. Its "Which application?" is there only while its list is open: the list closed without
 * another chosen, the field goes. One they added themselves has "Edit" and "Delete" in its place,
 * as "Edit" asks which application too.
 */

export function OnTheBoard({
  title,
  listed,
  applications,
  now,
  changing,
  failed,
  onOpen,
  onMove,
  onClose,
  onEdit,
  onDelete,
  changes,
  readyOpen,
  onReadyOpen,
}: {
  title: string;
  /** In the order they're shown. */
  listed: readonly Listed[];
  /** Those an interview can be moved to, in the order they're offered. */
  applications: readonly Named[];
  now: number;
  /** The interview whose "Which application?" is open. */
  changing: string | undefined;
  /** A move that wasn't kept, said under the part. */
  failed: ErrorEntry | undefined;
  onOpen: (listed: Listed) => void;
  onMove: (listed: Listed, application: Named) => void;
  /** Its list closed, after a move or without one. */
  onClose: () => void;
  /** "Edit" and "Delete", on one they added themselves. */
  onEdit: (listed: Listed) => void;
  onDelete: (listed: Listed) => void;
  /** What changes a card: its "Get ready", and how it went. */
  changes: CardChanges;
  /** The cards whose "Get ready" is open, by their interviews' ids. */
  readyOpen: ReadonlyMap<string, boolean>;
  /** A card's "Get ready" opened or closed from its own toggle, or started on while it's open. */
  onReadyOpen: (uid: string, open: boolean) => void;
}) {
  const named = useId();
  return (
    <section className={parts['part']} aria-labelledby={named}>
      <h2 id={named} tabIndex={-1} className={parts['partTitle']}>
        {title}
      </h2>
      <ul className={parts['interviews']}>
        {listed.map((each) => {
          const { interview, application, contacts } = each;
          const offered = offeredFor(application, applications);
          // Said with what it's for, as every card has the same words.
          const what = interview.title.trim() || applicationWords(application);
          return (
            <InterviewCard
              key={interview.uid}
              interview={interview}
              contacts={contacts}
              now={now}
              application={application}
              ready={readyFor(
                interview,
                `${hrefOf('applications', application.id)}?focus=told`,
                changes,
              )}
              afterIt={changes}
              readyOpen={readyOpen.get(interview.uid) === true}
              onReadyOpen={(open) => {
                onReadyOpen(interview.uid, open);
              }}
              choice={
                changing === interview.uid && (
                  <div className={parts['interviewChoice']}>
                    <Select
                      label="Which application?"
                      options={offered.map((one) => ({ id: one.id, label: applicationWords(one) }))}
                      value={application.id}
                      defaultOpen
                      onChange={(id) => {
                        // Called only for another: React Aria doesn't for the one chosen.
                        const chosen = offered.find((one) => one.id === id);
                        if (chosen !== undefined) onMove(each, chosen);
                      }}
                      onOpenChange={(open) => {
                        if (!open) onClose();
                      }}
                    />
                  </div>
                )
              }
              more={
                isByHand(interview) ? (
                  <ByHand
                    what={`${what}, ${timeWords(interview.start, interview.end, now)}`}
                    onEdit={() => {
                      onEdit(each);
                    }}
                    onDelete={() => {
                      onDelete(each);
                    }}
                  />
                ) : offered.length > 1 ? (
                  <Button
                    variant="link"
                    aria-label={`Change application: ${what}`}
                    onPress={() => {
                      onOpen(each);
                    }}
                  >
                    Change application
                  </Button>
                ) : undefined
              }
            />
          );
        })}
      </ul>
      {failed !== undefined && (
        <Failure error={failed} step="interviews" className={parts['problem']} />
      )}
    </section>
  );
}

/**
 * What one they added offers. Two can be for one application, as a first and a second round are, so
 * each is said with when it is too; and its steps have an "Edit" and a "Delete" of their own.
 */
function ByHand({
  what,
  onEdit,
  onDelete,
}: {
  what: string;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <>
      <Button variant="link" aria-label={`Edit the interview: ${what}`} onPress={onEdit}>
        Edit
      </Button>
      <Button variant="link" aria-label={`Delete the interview: ${what}`} onPress={onDelete}>
        Delete
      </Button>
    </>
  );
}
