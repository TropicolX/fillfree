import type { ComponentProps } from 'react';
import { Highlighter } from '../../ui/components/Brand';
import { Tally } from '../../ui/components/Tally';
import type { OfferWords } from './head-words';

/**
 * The line where an application is at Offer (DESIGN 7, "An offer leads the Applications head"):
 * "an offer from Northwind Freight.", "2 offers, from Northwind Freight and Harbour Ferries.",
 * "3 offers.", the word on the highlighter sweeping in where one has just come.
 */
export function OfferLine({
  offers,
  risen = 0,
  size,
}: {
  offers: OfferWords;
  /** How many times the offers have risen while it's shown (`useNewOffers`). */
  risen?: number;
  /** The highlighter's, for the line it's in. */
  size: ComponentProps<typeof Highlighter>['size'];
}) {
  const one = offers.count === 1;
  return (
    <>
      {one ? (
        'an '
      ) : (
        <>
          <Tally count={offers.count} />{' '}
        </>
      )}
      <Highlighter key={risen} size={size} {...(risen > 0 ? { sweepAt: 0 } : {})}>
        {one ? 'offer' : 'offers'}
      </Highlighter>
      {offers.rest}
    </>
  );
}
