import { useEffect, useState } from 'react';
import { ButtonLink } from '../../ui/components/Button';
import shell from '../shell.module.css';
import { figure } from '../../lib/written-in';

/*
 * Settings' "Saved answers" (DESIGN 6, "Self-ID on “answer once”", after setup): the questions
 * fillfree never guesses, seen and changed on onboarding's "answer once", opened from here. It
 * says how many are neither answered nor left for a form, as setup may have ended before some
 * were asked.
 */

export interface SavedAnswersServices {
  /** How many of "answer once"'s questions are neither answered nor left for a form. */
  stillOpen: () => Promise<number>;
  /** "Answer once", opened from Settings, which leads back here. */
  address: string;
}

export function SavedAnswersSetting({ stillOpen, address }: SavedAnswersServices) {
  const [open, setOpen] = useState<number>();
  useEffect(() => {
    const gone = new AbortController();
    // Where it can't be read, the count isn't said: the way to the answers is all the same.
    stillOpen().then(
      (count) => {
        if (!gone.signal.aborted) setOpen(count);
      },
      () => undefined,
    );
    return () => {
      gone.abort();
    };
  }, [stillOpen]);
  return (
    <section data-glide className={shell['section']} aria-labelledby="settings-answers">
      <h2 id="settings-answers" className={shell['sectionTitle']}>
        Saved answers
      </h2>
      <p className={shell['sectionText']}>
        The questions fillfree never guesses, as you answered them on “answer once”.
        {open !== undefined && open > 0 && ` ${figure(open)} not answered yet.`}
      </p>
      <ButtonLink variant="secondary" href={address}>
        See and change them
      </ButtonLink>
    </section>
  );
}
