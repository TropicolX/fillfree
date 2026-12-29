import { useState } from 'react';
import { sourceName } from '../../feed/names';
import type { Pointed } from '../../feed/pointed-at';
import { logger } from '../../lib/logger';
import { showToast } from '../../ui/components/Toast';
import { ERRORS, withCode } from '../../errors/errors';
import type { LookFor } from './look-for';
import { foundWords, type LookingFor } from './look-for-words';

/** Where a look stands, `empty` for a company whose job board is there with nothing on it. */
type Stands = LookingFor['is'] | 'empty';

/** Asks the browser for a company's own site, by its domain, which it does only from a press. */
export type AllowSite = (domain: string) => Promise<boolean>;

/** Whether fillfree may look where they point, asked for at once: `true`, or why not. */
function mayLook(pointed: Pointed | undefined, allowSite: AllowSite) {
  if (pointed?.is !== 'site') return true;
  return allowSite(pointed.domain).then(
    (isAllowed) => isAllowed || ('refused' as const),
    (error: unknown) => {
      logger.warn('Jobs: the browser couldn’t ask for a company’s site', error);
      return 'unasked' as const;
    },
  );
}

/** Where they pointed to, as it's said. */
const saidOf = (pointed: Pointed): LookingFor['on'] =>
  pointed.is === 'site'
    ? { site: pointed.domain, address: pointed.address }
    : { board: sourceName(pointed.on.board) };

/**
 * Looks for the company a role's words may name, as they ask, by its name or where they point to,
 * and says what came of it. `show` reads the jobs again. Where some were found it's given the name
 * they're kept by, and what had the focus as they pressed, to take them to the first unless they've
 * gone on to something else.
 */
export function useLookFor(
  { lookFor, allowSite }: { lookFor: LookFor | undefined; allowSite: AllowSite | undefined },
  role: string | undefined,
  name: string | undefined,
  show: (found?: { company: string; pressed: Element | null }) => Promise<void>,
): {
  /** What to say, where there's a company to look for. */
  looking: LookingFor | undefined;
  /** The company, once it's found that its job board is empty. */
  empty: string | undefined;
  look: (pointed?: Pointed) => void;
} {
  const [told, setTold] = useState<{ role: string; is: Stands; on?: LookingFor['on'] }>();
  if (lookFor === undefined || role === undefined || name === undefined) {
    return { looking: undefined, empty: undefined, look: () => undefined };
  }
  const { is, on } = told?.role === role ? told : { is: 'offered' as const };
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
  const look = async (pointed?: Pointed) => {
    const pressed = document.activeElement;
    const asked = mayLook(pointed, allowSite ?? (() => Promise.resolve(false)));
    const to = pointed && { on: saidOf(pointed) };
    setTold({ role, is: 'looking', ...to });
    // Unless they've asked for another since.
    const tell = (is: Stands) => {
      // Once it's found, where they pointed was right.
      const on = is === 'offered' ? undefined : to;
      setTold((now) => (now?.role === role ? { role, is, ...on } : now));
    };
    const allowed = await asked;
    if (allowed !== true) {
      tell(allowed);
      return;
    }
    const found = await lookFor(name, pointed).catch((error: unknown) => {
      logger.warn('Jobs: a company looked for couldn’t be kept', error);
      return { is: 'unkept' as const };
    });
    if (found.is !== 'added') {
      tell(found.is);
      return;
    }
    const { company, open, undo } = found;
    if (open > 0) await show({ company, pressed });
    tell(open > 0 ? 'offered' : 'empty');
    showToast({ text: foundWords(company, open), undo: () => putBack(undo) });
  };
  return {
    looking: is === 'empty' ? undefined : { name, is, ...(on && { on }) },
    empty: is === 'empty' ? name : undefined,
    look: (pointed) => {
      // Enter sends a form while its button waits.
      if (is !== 'looking') void look(pointed);
    },
  };
}
