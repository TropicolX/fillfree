import type { Task } from '../../ai/run-task';
import type { UsageApplication } from '../../ai/usage-log';
import type { PostingPart } from '../../boards/description';
import type { SiteAccess } from '../../permissions/access';
import type { ModelHooks } from '../../research/ai-hooks';
import { siteOf, type Site } from '../../research/site';
import { readSite, type SiteReading } from '../../research/site-reading';
import type { PanelServices } from './seen';

/**
 * The why card's look at the company's own site, for the side panel (SPEC 4.14 with 2.7 and 2.4;
 * `PanelServices['site']`). It's found only where an AI of theirs is connected to read it with,
 * as the site its job's posting links to (`siteOf`). At the press, the browser is asked for it
 * before anything is awaited, as a browser asks only while it handles the press, and only with a
 * yes are its pages fetched and given to their AI (`readSite`).
 */
export function siteService({
  hasAi,
  posting,
  access,
  ask,
  send = fetch,
}: {
  /** Whether an AI of theirs is connected. */
  hasAi: () => Promise<boolean>;
  /** The job's posting at an address: its company, as its board names it, and its parts. */
  posting: (
    address: string,
  ) => Promise<{ company: string; parts: readonly PostingPart[] } | undefined>;
  access: Pick<SiteAccess, 'hasDomain' | 'requestDomain'>;
  /** Runs their AI's request for the hooks on the site's pages, for the application it's for. */
  ask: (task: Task<ModelHooks>, application?: UsageApplication) => Promise<ModelHooks>;
  send?: typeof fetch;
}): NonNullable<PanelServices['site']> {
  // The site each posting links to, as found, for the press to read.
  const sites = new Map<string, { site: Site; company: string }>();
  return {
    find: async (address) => {
      if (!(await hasAi())) return undefined;
      const read = await posting(address);
      const site = read === undefined ? undefined : siteOf(read.parts, read.company);
      if (read === undefined || site === undefined) return undefined;
      sites.set(address, { site, company: read.company });
      return { domain: site.domain, allowed: await access.hasDomain(site.domain) };
    },
    read: (address, application) => {
      const known = sites.get(address);
      if (known === undefined) return Promise.resolve({ read: false });
      // Asked first: a site the browser allows already is given at once, with no question.
      return access
        .requestDomain(known.site.domain)
        .then<SiteReading | 'refused'>((allowed) =>
          allowed
            ? readSite(known.site, known.company, (task) => ask(task, application), send)
            : 'refused',
        );
    },
  };
}
