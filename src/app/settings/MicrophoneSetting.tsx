import { useEffect, useRef, useState } from 'react';
import type { Microphone, MicrophoneState } from '../../speech/microphone';
import { Button } from '../../ui/components/Button';
import shell from '../shell.module.css';
import styles from './microphone.module.css';

/*
 * Settings' "Microphone" (SPEC 4.14's talking): where fillfree stands with the microphone, and
 * the press that asks for it. Chrome's side panel can't show the browser's prompt, so the yes for
 * its "Say it" is asked here, in a fillfree tab.
 */

/** What the section says once the browser has answered. */
const ANSWERED: Partial<Record<MicrophoneState, string>> = {
  granted: 'Allowed. “Say it” works on the side panel’s cards.',
  denied:
    'Your browser blocks the microphone for fillfree. Allow it in your browser’s settings for fillfree, then come back.',
};

/** Whether the section has been brought into view for an address that named it, once a visit. */
let shownForAddress = false;

export function MicrophoneSetting({
  microphone,
  opened = false,
}: {
  microphone: Microphone;
  /**
   * The page was opened for this section (the side panel's "Allow the microphone"): it's brought
   * into view, its heading with the keyboard, once a visit.
   */
  opened?: boolean;
}) {
  const [state, setState] = useState<MicrophoneState>();
  const title = useRef<HTMLHeadingElement>(null);
  const [asking, setAsking] = useState(false);
  // The press asked, and the browser gave neither a yes nor a no: no microphone, or the prompt
  // closed unanswered.
  const [unanswered, setUnanswered] = useState(false);

  useEffect(() => {
    let gone = false;
    void microphone.state().then((now) => {
      if (!gone) setState(now);
    });
    // Any answer the browser's settings give is newer than a press that got none.
    const stop = microphone.watch((now) => {
      setState(now);
      setUnanswered(false);
    });
    return () => {
      gone = true;
      stop();
    };
  }, [microphone]);

  useEffect(() => {
    if (!opened || state === undefined || shownForAddress) return;
    shownForAddress = true;
    title.current?.scrollIntoView({ block: 'start' });
    title.current?.focus();
  }, [opened, state]);

  if (state === undefined) return null;
  const answered = ANSWERED[state];
  return (
    <section data-glide className={shell['section']} aria-labelledby="settings-microphone">
      <h2 id="settings-microphone" ref={title} tabIndex={-1} className={shell['sectionTitle']}>
        Microphone
      </h2>
      <p className={shell['sectionText']}>
        For saying your answers out loud on the side panel’s cards. fillfree keeps your words, never
        the sound.
      </p>
      {answered === undefined ? (
        <div>
          <Button
            variant="secondary"
            isDisabled={asking}
            onPress={() => {
              setAsking(true);
              setUnanswered(false);
              void microphone.allow().then((now) => {
                setAsking(false);
                setState(now);
                setUnanswered(now !== 'granted' && now !== 'denied');
              });
            }}
          >
            Allow the microphone
          </Button>
        </div>
      ) : (
        <p className={styles['said']} role="status">
          {answered}
        </p>
      )}
      {/* Only while it's still unanswered: once the browser's settings answer, that says it. */}
      {unanswered && answered === undefined && (
        <p className={styles['problem']} role="alert">
          No microphone answered. Check one is connected, then try again.
        </p>
      )}
    </section>
  );
}
