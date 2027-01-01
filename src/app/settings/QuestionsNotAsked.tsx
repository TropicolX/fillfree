import { useEffect, useRef, useState } from 'react';
import { QUESTION_KINDS, type QuestionKind } from '../../questions/kind-names';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { Trouble } from '../../errors/Trouble';
import { Button } from '../../ui/components/Button';
import { useGlide } from '../../ui/components/Glide';
import shell from '../shell.module.css';
import styles from './questions-not-asked.module.css';
import { SettingsSection } from './SettingsSection';

/*
 * Settings' "Questions fillfree leaves to you" (SPEC 4.14's "don't ask me this kind again";
 * DESIGN 6's capture cards): the kinds the person turned off on a card, each with "Ask again".
 * Shown only where one is off, or where that can't be read: there's nothing to say otherwise.
 */

export interface NotAskedServices {
  read: () => Promise<readonly QuestionKind[]>;
  /** Asks about a kind again: it's taken off the list, which is kept. */
  askAgain: (kind: QuestionKind) => Promise<unknown>;
}

/** Kinds in their own order, whatever order they were turned off in, so the list never shifts. */
const inOrder = (kinds: readonly QuestionKind[]): QuestionKind[] =>
  QUESTION_KINDS.filter((kind) => kinds.includes(kind));

/** Each kind of question in the person's words. */
const KIND_WORDS: Readonly<Record<QuestionKind, string>> = {
  'a-time-when': 'Stories: “tell us about a time when…”',
  'how-you-work': 'How you work',
  why: 'Why this job',
  opinion: 'What you think',
  'skill-check': 'How well you know a skill',
  'about-you': 'About you',
  sensitive: 'Questions only you answer',
  factual: 'Facts about you',
};

const SECTION = {
  id: 'settings-not-asked',
  title: 'Questions fillfree leaves to you',
  lead: 'You said not to ask about these on a card. fillfree leaves them for you to answer on the form.',
};

export function QuestionsNotAsked({ read, askAgain }: NotAskedServices) {
  const [kinds, setKinds] = useState<readonly QuestionKind[]>();
  const [unread, setUnread] = useState(false);
  // The list as it is now, so a press that fails puts back only what it took.
  const latest = useRef<readonly QuestionKind[] | undefined>(undefined);
  const [unsaved, setUnsaved] = useState(false);
  // Kept showing once it has shown, so "Ask again" on the last kind doesn't take the section,
  // and what it said, away from under the press.
  const [hadSome, setHadSome] = useState(false);

  useEffect(() => {
    const gone = new AbortController();
    read().then(
      (kept) => {
        if (gone.signal.aborted) return;
        const shown = inOrder(kept);
        latest.current = shown;
        setKinds(shown);
        setHadSome(shown.length > 0);
      },
      () => {
        if (!gone.signal.aborted) setUnread(true);
      },
    );
    return () => {
      gone.abort();
    };
  }, [read]);

  useGlide();
  if (unread) {
    return (
      <SettingsSection id={SECTION.id} title={SECTION.title}>
        <Trouble error={ERRORS.settingsRead} step="settings" />
      </SettingsSection>
    );
  }
  if (kinds === undefined || !hadSome) return null;

  const ask = (kind: QuestionKind) => {
    const before = latest.current;
    if (before === undefined) return;
    const next = before.filter((each) => each !== kind);
    latest.current = next;
    setKinds(next);
    setUnsaved(false);
    askAgain(kind).catch(() => {
      // Back into the list as it is now, in its place: another press meanwhile, or another kind
      // put back meanwhile, stands.
      const back = inOrder([...(latest.current ?? []), kind]);
      latest.current = back;
      setKinds(back);
      setUnsaved(true);
    });
  };

  return (
    <SettingsSection {...SECTION}>
      {kinds.length === 0 ? (
        <p data-glide className={shell['sectionText']} role="status">
          fillfree asks about every kind again.
        </p>
      ) : (
        <ul className={styles['kinds']} aria-label="Kinds of question fillfree leaves to you">
          {kinds.map((kind) => (
            <li key={kind} data-glide data-fades-out className={styles['kind']}>
              <span className={styles['name']}>{KIND_WORDS[kind]}</span>
              <Button
                variant="link"
                aria-label={`Ask again about ${KIND_WORDS[kind]}`}
                onPress={() => {
                  ask(kind);
                }}
              >
                Ask again
              </Button>
            </li>
          ))}
        </ul>
      )}
      {unsaved && (
        <Failure error={ERRORS.settingSaved} step="settings" className={styles['problem']} />
      )}
    </SettingsSection>
  );
}
