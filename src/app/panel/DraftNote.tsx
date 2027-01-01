import { useContext } from 'react';
import { ERRORS } from '../../errors/errors';
import { Failure, ShownAt } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';

/** Who wrote a card's draft: their AI, the card from their taps, or the card as their AI couldn't. */
export type DraftBy = 'ai' | 'taps' | 'taps, not the AI';

/**
 * Under a card's draft, whose words they are, and that they're the person's to change (DESIGN 6,
 * "Tap cards"). Where their AI was asked and couldn't, that's said, with the way to ask it again
 * while the draft is still as the card wrote it (`again`).
 */
export function DraftNote({
  by,
  again,
  className,
}: {
  by: DraftBy;
  again?: (() => void) | undefined;
  className?: string | undefined;
}) {
  const shown = useContext(ShownAt);
  if (by !== 'taps, not the AI') {
    return (
      <p className={className}>
        {by === 'ai'
          ? 'Your AI wrote this from your taps. Change anything before you use it.'
          : 'From your taps. Change anything before you use it.'}
      </p>
    );
  }
  return (
    <Failure
      error={ERRORS.draftNotTheirs}
      role="status"
      way={
        again !== undefined && (
          <NeedsInternet ai alone>
            <Button variant="link" onPress={again}>
              Ask my AI again
            </Button>
          </NeedsInternet>
        )
      }
      {...shown}
    />
  );
}
