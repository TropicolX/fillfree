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

/** The logos of a name: none where its pack has none, or `failed` where it didn't come. */
type Had = LogosOfName | 'none' | 'failed';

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
  const wanted = new Map<number, Set<string>>();
  const listeners = new Set<() => void>();
  let isDown = false;

  async function bring(pack: number, names: ReadonlySet<string>) {
    let came: LogoPack | undefined;
    try {
      came = LogoPack.parse(await askLogos(send, logoPackFile(pack)));
      isDown = false;
    } catch (error) {
      // Once, as a page of jobs asks for two dozen, and none comes while the person's offline.
      if (!isDown) logger.warn('Logos: a pack of them didn’t come', error);
      isDown = true;
    }
    wanted.delete(pack);
    for (const name of names) {
      had.set(name, came === undefined ? 'failed' : (logosNamed(came, name) ?? 'none'));
    }
    for (const heard of listeners) heard();
  }

  return {
    now: (asked) => had.get(asked),
    want: (asked) => {
      const known = had.get(asked);
      // One that failed is asked for again by the next that wants it, and stays as it is until then.
      if (known !== undefined && known !== 'failed') return;
      const pack = logoPackOf(asked);
      const names = wanted.get(pack);
      if (names !== undefined) {
        names.add(asked);
        return;
      }
      const first = new Set([asked]);
      wanted.set(pack, first);
      void bring(pack, first);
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
  const [wasAwaited] = useState(had === undefined);
  useEffect(() => {
    logos.want(asked);
  }, [logos, asked]);
  const image = typeof had === 'object' ? logoIn(had, employers) : undefined;
  return { image, isComing: had === undefined, wasAwaited };
}
