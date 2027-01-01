import { useEffect, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';

/** A reader told of a part as it comes, before its words are, says them when they're put in it. */
const COMING = 100;
/** Long enough to have been said: it's on the screen too, and would be found there twice. */
const OVER = 7_000;

/**
 * Says something aloud once, for a screen reader alone, where it's already on the screen and comes
 * with the part that shows it. A line that's read as it changes has to be there before its words
 * are, so this one comes empty, is given them, and is emptied again.
 */
export function Told({ children }: { children: string }) {
  const [isSaying, setSaying] = useState(false);
  useEffect(() => {
    const timers = [
      setTimeout(() => {
        setSaying(true);
      }, COMING),
      setTimeout(() => {
        setSaying(false);
      }, OVER),
    ];
    return () => {
      timers.forEach(clearTimeout);
    };
  }, []);
  return (
    <VisuallyHidden role="status" aria-live="polite">
      {isSaying ? children : ''}
    </VisuallyHidden>
  );
}
