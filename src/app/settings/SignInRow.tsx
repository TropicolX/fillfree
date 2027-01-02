import { useRef, useState } from 'react';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import type { Made } from '../../ai/first-to-answer';
import { Button } from '../../ui/components/Button';
import { ChatGptButton } from '../../ui/components/ChatGptButton';
import { NeedsInternet } from '../../ui/components/Offline';
import { Ended, Followed } from '../ai-sign-in/Followed';
import { useHandOver } from '../ai-sign-in/use-hand-over';
import { useWayIn } from '../ai-sign-in/use-way-in';
import type { Ending, WayIn } from '../ai-sign-in/way-in';
import { SignedOutRow, type SignedOutRowProps } from './SignedOutRow';

/** What the row says by the connection's name, as it's signed in to. */
function saysOf(isBack: boolean, isSignedIn: boolean): string {
  if (isBack) return 'Connected again.';
  return isSignedIn ? 'You’re signed in.' : 'Sign in again and fillfree can use it.';
}

/**
 * The row of a signed-out connection that's signed in to on its company's page: the sign-in's
 * followed from here, its steps under the row, and so is how it ended where it didn't connect.
 * ChatGPT's button is OpenAI's own.
 */
export function SignInRow({
  isNext,
  signInTo,
  connections,
  onConnected,
  onEnded,
  onElsewhere,
  say,
  ...row
}: SignedOutRowProps & {
  /** Whether signing in again is the one thing to do: none of theirs can be used. */
  isNext: boolean;
  signInTo: (connection: Connection) => WayIn;
  connections: Pick<Connections, 'list' | 'save'>;
  /** It's back; with why, where they're signed in and no model could answer yet. */
  onConnected: (made: Made, why: Ending | undefined) => void;
  /** A try ended without connecting, though they may be signed in by then all the same. */
  onEnded: (why: Ending) => void;
  /** Where another way is picked. */
  onElsewhere: () => void;
  say: (words: string) => void;
}) {
  // One for as long as the row's here: it knows who has signed in by it.
  const [way] = useState(() => signInTo(row.connection));
  const button = useRef<HTMLButtonElement>(null);
  const under = useRef<HTMLDivElement>(null);
  const { now, isBack, start, stop } = useWayIn({
    ...{ connections, onEnded, say },
    onConnected: (made) => {
      onConnected(made, made.waits && way.endingOf(made.waits, true));
    },
  });
  useHandOver(now, under, button);

  const isUnderWay = now?.is === 'going' || isBack;
  const isIn = now?.is === 'going' && now.at > 0;
  const go = () => {
    start(way);
  };
  const again = { ref: button, 'aria-describedby': row.nameId, onPress: go };
  return (
    <SignedOutRow
      {...row}
      says={saysOf(isBack, isIn)}
      isSigningIn={isUnderWay}
      isSignedIn={isBack || isIn}
      under={
        now !== undefined && (
          <div ref={under}>
            {now.is === 'going' ? (
              <Followed now={now} size="row" onStop={stop} />
            ) : (
              <Ended
                now={now}
                size="row"
                step="settings"
                on={{ again: go, account: go, elsewhere: onElsewhere }}
              />
            )}
          </div>
        )
      }
    >
      {now === undefined &&
        !isBack &&
        (row.connection.kind === 'chatgpt' ? (
          <NeedsInternet alone>
            <ChatGptButton {...again} />
          </NeedsInternet>
        ) : (
          <NeedsInternet alone>
            <Button variant={isNext ? 'primary' : 'secondary'} {...again}>
              Sign in again
            </Button>
          </NeedsInternet>
        ))}
    </SignedOutRow>
  );
}
