import { useEffect, useState } from 'react';
import { hearing, recognitionClass, type Hearing, type RecognitionClass } from '../../speech/hear';
import type { Speech } from './SayIt';

/**
 * Speech for the boxes a page shows (SPEC 4.14: "a mic on every card"): where this browser would
 * hear the person, found once without asking them anything, and their yes to that. The yes is kept
 * here for the visit, so a box shown again, or the next card, doesn't ask again.
 * Nothing where the browser can't hear: typing only, and no "Say it".
 */
export function useSpeech(browser: 'chrome' | 'edge' | 'firefox'): Speech | undefined {
  const [found, setFound] = useState<{ Class: RecognitionClass; hearing: Hearing }>();
  const [agreed, setAgreed] = useState(false);
  useEffect(() => {
    const Class = recognitionClass();
    if (Class === undefined) return;
    let shown = true;
    void hearing(Class, browser).then((where) => {
      if (shown && where.kind !== 'none') setFound({ Class, hearing: where });
    });
    return () => {
      shown = false;
    };
  }, [browser]);
  return (
    found && {
      ...found,
      agreed,
      onAgreed: () => {
        setAgreed(true);
      },
    }
  );
}
