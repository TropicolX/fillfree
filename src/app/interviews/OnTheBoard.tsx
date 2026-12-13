import { useId } from 'react';
import type { ErrorEntry } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { Select } from '../../ui/components/Select';
import parts from '../applications/application.module.css';
import { applicationWords } from '../applications/due-steps';
import { InterviewCard } from '../applications/Interviews';
import { hrefOf } from '../router';
import type { Listed, Named } from './interviews-read';

/*
 * "Coming up" or "Past" on the Interviews page (DESIGN 7, "The Interviews page"): interviews on
 * applications, each naming its own, with "Change application" where there's another to move it
 * to. Its "Which application?" is there only while its list is open: the list closed without
 * another chosen, the field goes.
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
  onTick,
  onAdd,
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
  /** A step of a card's "Get ready" ticked or unticked; rejected where that isn't kept. */
  onTick: (uid: string, step: string, on: boolean) => Promise<unknown>;
  /** A step of their own added to a card's "Get ready": its id, or none where it isn't kept. */
  onAdd: (uid: string, words: string) => Promise<string | undefined>;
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
          // The one it's on is offered first where it's not among them, as a Saved one isn't.
          const offered = applications.some(({ id }) => id === application.id)
            ? applications
            : [application, ...applications];
          // Said with what it's for, as every card has the same words.
          const what = interview.title.trim() || applicationWords(application);
          return (
            <InterviewCard
              key={interview.uid}
              interview={interview}
              contacts={contacts}
              now={now}
              application={application}
              ready={{
                ticked: interview.ready ?? [],
                own: interview.own ?? [],
                told: `${hrefOf('applications', application.id)}?focus=told`,
                onTick: (step, on) => onTick(interview.uid, step, on),
                onAdd: (words) => onAdd(interview.uid, words),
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
                offered.length > 1 ? (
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
