import { useEffect, useState } from 'react';
import { ERRORS } from '../../errors/errors';
import { Trouble } from '../../errors/Trouble';
import { figure } from '../../lib/written-in';
import { ButtonLink } from '../../ui/components/Button';
import type { HowAnswered } from '../onboarding/answer-once-questions';
import styles from './saved-answers.module.css';
import { SettingsSection } from './SettingsSection';

/*
 * Settings' "Saved answers" (DESIGN 7, "Settings in parts"): the questions fillfree never guesses,
 * seen and changed on onboarding's "answer once", opened from here. It says how many are answered,
 * and while some are neither answered nor left for a form, as setup may have ended before they were
 * asked, its button asks for the rest.
 */

export interface SavedAnswersServices {
  /** How many of "answer once"'s questions are answered, and how many are left for a form. */
  standing: () => Promise<HowAnswered>;
  /** "Answer once", opened from Settings, which leads back here. */
  address: string;
}

/** "3 of 13 answered", and how many they left for a form, where they left any. */
const standingWords = ({ answered, later, of }: HowAnswered) => {
  if (answered === of) return `All ${figure(of)} answered`;
  const said =
    answered === 0
      ? `None of ${figure(of)} answered yet`
      : `${figure(answered)} of ${figure(of)} answered`;
  return later === 0 ? said : `${said}, ${figure(later)} left for a form to ask`;
};

const buttonWords = ({ answered, later, of }: HowAnswered) => {
  if (answered + later === of) return 'See and change them';
  return answered + later === 0 ? 'Answer them' : 'Answer the rest';
};

export function SavedAnswersSetting({ standing, address }: SavedAnswersServices) {
  const [shown, setShown] = useState<HowAnswered | 'unread'>();
  useEffect(() => {
    const gone = new AbortController();
    standing().then(
      (read) => {
        if (!gone.signal.aborted) setShown(read);
      },
      () => {
        if (!gone.signal.aborted) setShown('unread');
      },
    );
    return () => {
      gone.abort();
    };
  }, [standing]);
  return (
    <SettingsSection
      id="settings-answers"
      title="Saved answers"
      lead="What fillfree never guesses, such as pay and where you can work. You answer once, and forms get your answer from then on."
    >
      {/* The way to the answers is there all the same. */}
      {shown === 'unread' && <Trouble error={ERRORS.answersUnread} step="settings" />}
      {typeof shown === 'object' && <p className={styles['count']}>{standingWords(shown)}</p>}
      {shown !== undefined && (
        <ButtonLink variant="secondary" href={address}>
          {shown === 'unread' ? 'See and change them' : buttonWords(shown)}
        </ButtonLink>
      )}
    </SettingsSection>
  );
}
