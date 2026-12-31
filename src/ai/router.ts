import type { Provider } from './provider';
import { PROVIDER_KINDS } from './providers';
import { isFree, isSpent, type Spent } from './spent';

/** What a task needs from a model. Every task declares it; plain code routes it (SPEC 3). */
export interface Needs {
  /** Tailoring, cover letters, Ask AI and the agent need a strong model; light tasks don't. */
  strong?: boolean;
  /**
   * Any model can do it, but it's only as good as the one that does: Chrome's built-in AI takes it
   * only where there's no other, or it's the default they chose.
   */
  best?: boolean;
  /** The answer must come back in a given JSON shape. */
  structured?: boolean;
  /** A rough count of the prompt's tokens, so a small model isn't handed a long resume. */
  inputTokens?: number;
  /** The task searches the web, with the provider's own search tool. */
  search?: boolean;
  /** Its search must give the words each page it cites said (`WebSearch.quotes`). */
  quotes?: boolean;
}

/** Why no connected provider can take a task, for a message that says what to do. */
export type NoRoute =
  | 'none-connected' // no provider is set up yet
  | 'signed-out' // the ones set up have no key or sign-in here, as after a restore
  | 'needs-stronger' // only light models are connected, such as Chrome's built-in AI (SPEC 2.3)
  | 'needs-structured' // no capable model can answer in a fixed shape
  | 'needs-search' // no capable model can search the web
  | 'too-large' // the prompt is longer than any capable model takes
  | 'all-spent'; // every free AI that can do it has used up today's allowance

export type Route =
  /** `instead`: the connection it stands in for, whose free allowance is used up for now. */
  | { ok: true; provider: Provider; instead?: Provider }
  /** `until`: where every free allowance is used up, when the first comes back. */
  | { ok: false; reason: NoRoute; until?: number };

/**
 * Picks the provider for a task: the user's default if it can do it, otherwise the first one that
 * can, in SPEC 2.3's recommended order. A light task goes to Chrome's built-in AI first where it's
 * there, to save the free requests (SPEC 2.3). Needs are applied one at a time, so when nothing
 * fits, the reason is the first need no connected provider meets. Where the one it would pick has used up
 * its free allowance for now (`spent`), the next free one that can do it stands in, never a paid
 * key (SPEC 4.9's "Running out"); where every one has, it says when the first comes back.
 */
export function route(
  needs: Needs,
  connected: readonly Provider[],
  defaultId?: string,
  spent: Spent = {},
  now = Date.now(),
): Route {
  if (connected.length === 0) return { ok: false, reason: 'none-connected' };
  const checks: [NoRoute, (provider: Provider) => boolean][] = [
    ['needs-stronger', ({ capabilities }) => !needs.strong || capabilities.strong],
    ['needs-structured', ({ capabilities }) => !needs.structured || capabilities.structured],
    [
      'needs-search',
      (provider) =>
        !needs.search ||
        (provider.capabilities.webSearch !== undefined &&
          provider.search !== undefined &&
          (needs.quotes !== true || provider.capabilities.webSearch.quotes)),
    ],
    ['too-large', ({ capabilities }) => (needs.inputTokens ?? 0) <= capabilities.contextTokens],
  ];
  let candidates = preferenceOrder(connected, defaultId, needs);
  for (const [reason, meets] of checks) {
    candidates = candidates.filter(meets);
    if (candidates.length === 0) return { ok: false, reason };
  }
  const [provider] = candidates;
  if (provider === undefined) return { ok: false, reason: 'none-connected' };
  if (!isSpent(spent, provider.id, now)) return { ok: true, provider };
  const standIn = candidates.find((each) => isFree(each) && !isSpent(spent, each.id, now));
  if (standIn !== undefined) return { ok: true, provider: standIn, instead: provider };
  const until = Math.min(
    ...candidates.flatMap(({ id }) => (isSpent(spent, id, now) ? [spent[id] ?? now] : [])),
  );
  return { ok: false, reason: 'all-spent', until };
}

/**
 * The default first, then SPEC 2.3's order; connections of the same kind keep the user's order. For
 * a light task, Chrome's built-in AI goes before them all; for one that wants the best, after
 * them all, unless it's the default.
 */
function preferenceOrder(
  connected: readonly Provider[],
  defaultId: string | undefined,
  { strong = false, best = false }: Needs,
): Provider[] {
  const rank = (provider: Provider) => {
    const { kind } = provider.ref;
    if (kind === 'chrome-ai' && !strong && !best) return -2;
    if (provider.id === defaultId) return -1;
    return kind === 'chrome-ai' && best ? PROVIDER_KINDS.length : PROVIDER_KINDS.indexOf(kind);
  };
  return [...connected].sort((a, b) => rank(a) - rank(b));
}
