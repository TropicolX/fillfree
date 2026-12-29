import { createContext, use, useEffect, useState, useSyncExternalStore } from 'react';
import { askLogos } from '../job-board/hosted';
import {
  logoIn,
  type LogoOf,
  LogoPack,
  logoPackFile,
  logoPackOf,
  logosNamed,
  type LogosOfName,
} from '../job-board/logo-packs';
import { companyAsked } from '../jobs/company-asked';
import { logger } from '../lib/logger';

/*
 * The companies' logos, as the pages that show them ask for them. Each comes in a pack, which the
 * browser keeps; what's kept here is the logos of the names that were asked for.
 */

/** The logos of a name: none where its pack has none, or `not-here` where it didn't come, or not yet. */
type Had = LogosOfName | 'none' | 'not-here';

/** How long a name's logo is waited for before it's as good as not there. */
const WAIT = 1000;

/** Where the pages look for logos. */
export interface CompanyLogos {
  /** What's known of a name now: nothing before its pack has come. */
  now: (asked: string) => Had | undefined;
  /** Sees to it that a name's pack is asked for, if it hasn't come. */
  want: (asked: string) => void;
  /** Hears of each pack that comes, until it's called off. */
  subscribe: (heard: () => void) => () => void;
}

export function hostedLogos(send: typeof fetch): CompanyLogos {
  const had = new Map<string, Had>();
  /** The packs that were asked for and haven't come, each with the names it's wanted for. */
  const wanted = new Map<number, { names: Set<string>; isLate: boolean }>();
  const listeners = new Set<() => void>();
  let isDown = false;

  function tell(names: Iterable<string>, known: (name: string) => Had) {
    for (const name of names) had.set(name, known(name));
    for (const heard of listeners) heard();
  }

  async function bring(pack: number, first: string) {
    const its = { names: new Set([first]), isLate: false };
    wanted.set(pack, its);
    const late = setTimeout(() => {
      its.isLate = true;
      tell(its.names, () => 'not-here');
    }, WAIT);
    let came: LogoPack | undefined;
    try {
      came = LogoPack.parse(await askLogos(send, logoPackFile(pack)));
      isDown = false;
    } catch (error) {
      // Once, as a page of jobs asks for two dozen, and none comes while the person's offline.
      if (!isDown) logger.warn('Logos: a pack of them didn’t come', error);
      isDown = true;
    }
    clearTimeout(late);
    wanted.delete(pack);
    tell(its.names, (name) =>
      came === undefined ? 'not-here' : (logosNamed(came, name) ?? 'none'),
    );
  }

  return {
    now: (asked) => had.get(asked),
    want: (asked) => {
      const known = had.get(asked);
      // One that didn't come is asked for again by the next that wants it.
      if (known !== undefined && known !== 'not-here') return;
      const pack = logoPackOf(asked);
      const its = wanted.get(pack);
      if (its === undefined) {
        void bring(pack, asked);
        return;
      }
      its.names.add(asked);
      if (its.isLate) tell([asked], () => 'not-here');
    },
    subscribe: (heard) => {
      listeners.add(heard);
      return () => {
        listeners.delete(heard);
      };
    },
  };
}

/** None to look in, so a tile has its company's initials at once. */
const NOWHERE: CompanyLogos = {
  now: () => 'none',
  want: () => undefined,
  subscribe: () => () => undefined,
};
export const CompanyLogosFrom = createContext<CompanyLogos>(NOWHERE);

/** A company's logo as an image's address, once it's come, and whether it had to be waited for. */
export function useCompanyLogo({ company, employers = [] }: LogoOf) {
  const from = use(CompanyLogosFrom);
  // By its name alone there'd be nothing to show, so nothing's asked for.
  const logos = employers.length > 0 ? from : NOWHERE;
  const asked = companyAsked(company);
  const had = useSyncExternalStore(logos.subscribe, () => logos.now(asked));
  const [wasAwaited] = useState(typeof had !== 'object');
  useEffect(() => {
    logos.want(asked);
  }, [logos, asked]);
  const image = typeof had === 'object' ? logoIn(had, employers) : undefined;
  return { image, isComing: had === undefined, wasAwaited };
}
