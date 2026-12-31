import type { Outcome } from './use-sign-in';

/** Why a sign-in didn't connect, with its link after it where the AI's company has a page for it. */
export function OutcomeWords({ outcome: { words, link } }: { outcome: Outcome }) {
  return (
    <>
      {words}
      {link !== undefined && (
        <>
          {' '}
          <a href={link.href} target="_blank" rel="noreferrer">
            {link.label}
          </a>
        </>
      )}
    </>
  );
}
