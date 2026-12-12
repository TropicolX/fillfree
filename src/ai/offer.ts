import { priceOf, requestCost } from './prices';
import { PROVIDERS, type ProviderRef } from './providers';
import { route, type Needs, type NoRoute } from './router';
import { isFree } from './spent';
import type { YourAis } from './your-ai';

/*
 * What asking their AI for something would be, said before anything is sent: whose AI it goes to,
 * and whether that costs them, and about what, where the model's price is known. A request goes
 * only where its offer said: where that has changed since, nothing is sent and the new offer is
 * given.
 */

/** What asking their AI would be, before anything is sent. */
export interface Offer {
  /** The connection it goes to. */
  id: string;
  /** The provider it goes to, for what its failures say. */
  ref: ProviderRef;
  /** The provider it goes to, as fillfree names it ("Anthropic"). */
  account: string;
  /** Whether it costs them nothing more: their plan, a free key, a model on their computer. */
  free: boolean;
  /** About what it costs, in US dollars, where it isn't free and the model's price is known. */
  price?: number;
}

/** Where what asking would be isn't what was offered any more: nothing was sent. */
export class OfferChanged extends Error {
  override name = 'OfferChanged';
  /** What asking would be now; none where no AI of theirs can do it now. */
  constructor(readonly offer: Offer | undefined) {
    super('What asking would be has changed since it was offered.');
  }
}

/** Whether two offers go to the same connection at the same cost. */
export const sameOffer = (one: Offer, other: Offer): boolean =>
  one.id === other.id && one.free === other.free && one.price === other.price;

/** A price as it's said, in tenths of a US cent, rounded up so it's never said under. */
export const saidPrice = (dollars: number): number => Math.max(1, Math.ceil(dollars * 1000 - 1e-9));

/**
 * Whether asking now goes where `shown` said, free as it said, at a price said no higher. A
 * request that sends what they're typing is priced again as they type, so its price moves a
 * little under the one they saw.
 */
export const noDearer = (now: Offer, shown: Offer): boolean =>
  now.id === shown.id &&
  now.free === shown.free &&
  (now.price === undefined || shown.price === undefined
    ? now.price === shown.price
    : saidPrice(now.price) <= saidPrice(shown.price));

/** Their AIs, as a request is routed among them, and each connection's model. */
export interface OfferFrom {
  /** Their AIs, as a task is routed among them (`yourAis`). */
  ais: () => Promise<YourAis>;
  /** Each connection's model, by the connection's id. */
  models: () => Promise<ReadonlyMap<string, string>>;
}

/**
 * What asking would be for a request with these needs, priced at `outputTokens` at most, as their
 * AIs are now; none where none of them can do it.
 */
export async function offerFor(
  needs: Needs,
  outputTokens: number,
  from: OfferFrom,
): Promise<Offer | undefined> {
  const found = await offerOrWhy(needs, outputTokens, from);
  return 'offer' in found ? found.offer : undefined;
}

/** What asking would be, as `offerFor` says it, or why none of their AIs can do it now. */
export async function offerOrWhy(
  needs: Needs,
  outputTokens: number,
  { ais, models }: OfferFrom,
): Promise<{ offer: Offer } | { why: NoRoute }> {
  const { connected, defaultId, spent } = await ais();
  const routed = route(needs, connected, defaultId, spent);
  if (!routed.ok) return { why: routed.reason };
  const { id, ref } = routed.provider;
  const going = { id, ref, account: PROVIDERS[ref.kind].name };
  if (isFree(routed.provider)) return { offer: { ...going, free: true } };
  const model = (await models()).get(id);
  const rates = model === undefined ? undefined : priceOf(ref.kind, model);
  const price = rates && requestCost(rates, needs.inputTokens ?? 0, outputTokens);
  return { offer: { ...going, free: false, ...(price === undefined ? {} : { price }) } };
}
