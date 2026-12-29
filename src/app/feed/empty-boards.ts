import { shownName } from '../../feed/add-employer';
import { askHosted, unzipped } from '../../job-board/hosted';
import { hostedIndex } from '../../job-board/kept-shelves';
import { goesBy, NoneOpen } from '../../job-board/none-open';
import { SHELF_FILES } from '../../job-board/shelf-index';
import { companyAsked } from '../../jobs/company-asked';
import { namedAfterAt } from '../../jobs/search';

/** How long the list lasts: it's written anew every few hours. */
const LASTS = 60 * 60 * 1000;

/** The companies' names, by what each goes by. */
async function readAll(send: typeof fetch): Promise<ReadonlyMap<string, string>> {
  const { none } = await hostedIndex(send);
  if (none === undefined) return new Map();
  const answer = await askHosted(send, `${SHELF_FILES}/${none}`, 'default');
  const names = NoneOpen.parse(await unzipped(new Uint8Array(await answer.arrayBuffer())));
  return new Map(names.map((name) => [goesBy(name), name]));
}

/**
 * The company a role's words name whose job board is there and empty (DESIGN 7, "A company by its
 * name"). The list of them is asked for whole, the first time there's a name to look for in it, so
 * whoever hosts it never learns the name.
 */
export function emptyBoards(
  send: typeof fetch = fetch,
  now: () => number = Date.now,
): (role: string) => Promise<string | undefined> {
  let list: { at: number; names: Promise<ReadonlyMap<string, string>> } | undefined;
  return async (role) => {
    if (list === undefined || now() - list.at > LASTS) {
      list = { at: now(), names: readAll(send) };
    }
    const its = list;
    const names = await its.names.catch((error: unknown) => {
      // Asked for again with the next name.
      if (list === its) list = undefined;
      throw error;
    });
    for (const typed of [role, ...namedAfterAt(role).map(({ company }) => company)]) {
      const name = names.get(goesBy(typed));
      if (name === undefined) continue;
      // One known only by its board's name for it may have its words run together there.
      const hasWords = (one: string) => companyAsked(one).includes(' ');
      return hasWords(typed) && !hasWords(name) ? shownName(typed) : name;
    }
    return undefined;
  };
}
