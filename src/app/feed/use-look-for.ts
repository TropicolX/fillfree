import { useState } from 'react';
import { logger } from '../../lib/logger';
import { showToast } from '../../ui/components/Toast';
import { ERRORS, withCode } from '../../errors/errors';
import type { LookFor } from './look-for';
import { foundWords, type LookingFor } from './look-for-words';

/** Where a look stands, `empty` for a company whose job board is there with nothing on it. */
type Stands = LookingFor['is'] | 'empty';

/**
 * Looks for the company a role's words may name, as they ask, and says what came of it. `show` reads
 * the jobs again. Where some were found it's given what had the focus as they pressed, to take them
 * to the first unless they've gone on to something else.
 */
export function useLookFor(
  lookFor: LookFor | undefined,
  role: string | undefined,
  name: string | undefined,
  show: (pressed?: Element | null) => Promise<void>,
): {
  /** What to say, where there's a company to look for. */
  looking: LookingFor | undefined;
  /** The company, once it's found that its job board is empty. */
  empty: string | undefined;
  look: () => void;
} {
  const [told, setTold] = useState<{ role: string; is: Stands }>();
  if (lookFor === undefined || role === undefined || name === undefined) {
    return { looking: undefined, empty: undefined, look: () => undefined };
  }
  const is = told?.role === role ? told.is : 'offered';
  const putBack = async (undo: () => Promise<void>): Promise<void> => {
    try {
      await undo();
    } catch (error) {
      logger.warn('Jobs: an employer looked for wasn’t taken out again', error);
      showToast({ text: withCode(ERRORS.settingSaved), undo: () => putBack(undo) });
      return;
    }
    // They may be looking for another by now.
    setTold((now) => (now?.role === role ? undefined : now));
    await show();
  };
  const look = async () => {
    const pressed = document.activeElement;
    setTold({ role, is: 'looking' });
    const found = await lookFor(name).catch((error: unknown) => {
      logger.warn('Jobs: a company looked for couldn’t be kept', error);
      return { is: 'unkept' as const };
    });
    // Unless they've asked for another since.
    const tell = (is: Stands) => {
      setTold((now) => (now?.role === role ? { role, is } : now));
    };
    if (found.is !== 'added') {
      tell(found.is);
      return;
    }
    const { company, open, undo } = found;
    if (open > 0) await show(pressed);
    tell(open > 0 ? 'offered' : 'empty');
    showToast({ text: foundWords(company, open), undo: () => putBack(undo) });
  };
  return {
    looking: is === 'empty' ? undefined : { name, is },
    empty: is === 'empty' ? name : undefined,
    look: () => {
      void look();
    },
  };
}
