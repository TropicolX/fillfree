import { PROVIDERS } from '../../ai/providers';
import { route } from '../../ai/router';
import type { Task } from '../../ai/run-task';
import type { UsageApplication } from '../../ai/usage-log';
import type { YourAis } from '../../ai/your-ai';
import type { PostingPart } from '../../boards/description';
import { postingName } from '../../research/hooks';
import {
  companySearchTask,
  searchCompany,
  searchPrice,
  type Company,
} from '../../research/search-reading';
import { siteOf } from '../../research/site';
import type { PanelServices } from './seen';

/**
 * The why card's web search for the company, for the side panel (SPEC 4.14 with 2.4;
 * `PanelServices['webSearch']`). It's offered only where the job's posting names the company
 * (`postingName`) and the AI the search would go to searches the web and quotes the pages it
 * cites, so what it finds can be checked (`route`): that provider names the account that pays,
 * and its price list says about what, before anything runs. At the press, the search runs on
 * their AI (`searchCompany`), with the company's own site where the posting links to one.
 */
export function webSearchService({
  ais,
  posting,
  ask,
}: {
  /** Their AIs, as a task is routed among them (`yourAis`). */
  ais: () => Promise<YourAis>;
  /** The job's posting at an address: its company, as its board names it, and its parts. */
  posting: (
    address: string,
  ) => Promise<{ company: string; parts: readonly PostingPart[] } | undefined>;
  /** Runs a request on their AI (`runOnYourAi`), for the application it's for. */
  ask: <T>(task: Task<T>, application?: UsageApplication) => Promise<T>;
}): NonNullable<PanelServices['webSearch']> {
  // The company each posting names, as found, for the press to search for.
  const companies = new Map<string, { company: Company; board: string }>();
  return {
    find: async (address) => {
      const read = await posting(address);
      const name = read === undefined ? undefined : postingName(read.parts, read.company);
      if (read === undefined || name === undefined) return undefined;
      const domain = siteOf(read.parts, read.company)?.domain;
      const company: Company = {
        name,
        posting: address,
        ...(domain === undefined ? {} : { domain }),
      };
      const { connected, defaultId, spent } = await ais();
      const routed = route(companySearchTask(company).needs, connected, defaultId, spent);
      if (!routed.ok) return undefined;
      const { ref, capabilities } = routed.provider;
      companies.set(address, { company, board: read.company });
      const price = searchPrice(capabilities.webSearch);
      return { name, account: PROVIDERS[ref.kind].name, ...(price === undefined ? {} : { price }) };
    },
    run: (address, application) => {
      const known = companies.get(address);
      return known === undefined
        ? Promise.resolve({ read: false })
        : searchCompany(known.company, known.board, (task) => ask(task, application));
    },
  };
}
