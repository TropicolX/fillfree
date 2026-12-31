import { useEffect, useRef, useState } from 'react';
import type { Connection } from '../../ai/connection';
import type { Connections } from '../../ai/connections';
import { ErrorCode } from '../../errors/Failure';
import { Button } from '../../ui/components/Button';
import { ChatGptButton } from '../../ui/components/ChatGptButton';
import { OutcomeWords } from '../ai-sign-in/OutcomeWords';
import { useSignIn, type SignIn } from '../ai-sign-in/use-sign-in';
import { SignedOutRow, type SignedOutRowProps } from './SignedOutRow';
import styles from './your-ai.module.css';

/**
 * The row of a signed-out connection that's signed in to on its company's page: the sign-in's
 * done from here, in place. While it runs the row says how far it is, with "Stop" till they're
 * signed in, and a try that didn't connect says why under it. ChatGPT's button is OpenAI's own.
 */
export function SignInRow({
  isNext,
  makeSignIn,
  connections,
  onConnected,
  say,
  ...row
}: SignedOutRowProps & {
  /** Whether signing in again is the one thing to do: none of theirs can be used. */
  isNext: boolean;
  makeSignIn: () => SignIn;
  connections: Pick<Connections, 'list' | 'save'>;
  onConnected: (connection: Connection) => void;
  say: (words: string) => void;
}) {
  const button = useRef<HTMLButtonElement>(null);
  const stopButton = useRef<HTMLButtonElement>(null);
  // Connected, till the list is read again and the row is one that works.
  const [isBack, setBack] = useState(false);
  const { doing, problem, start, stop } = useSignIn({
    ...{ makeSignIn, button, connections, say },
    onConnected: (connection) => {
      setBack(true);
      onConnected(connection);
    },
  });
  // Each button goes as it's pressed, or as there's nothing left to stop: the keyboard goes on to
  // what's in its place, unless they've left the row.
  const canStop = doing?.canStop;
  useEffect(() => {
    if (canStop === undefined || document.activeElement !== document.body) return;
    if (canStop) stopButton.current?.focus();
    else document.getElementById(row.nameId)?.focus();
  }, [canStop, row.nameId]);

  const isUnderWay = doing !== undefined || isBack;
  const again = { ref: button, 'aria-describedby': row.nameId, onPress: start };
  return (
    <SignedOutRow
      {...row}
      says={
        doing?.words ?? (isBack ? 'Connected again.' : 'Sign in again and fillfree can use it.')
      }
      isSigningIn={isUnderWay}
      isSignedIn={canStop === false || isBack}
      under={
        !isUnderWay &&
        problem !== undefined && (
          <div
            className={styles['result']}
            data-status={problem.quiet === true ? undefined : 'failed'}
          >
            <p className={styles['resultWords']}>
              <OutcomeWords outcome={problem} />
            </p>
            {problem.code !== undefined && (
              <ErrorCode error={{ code: problem.code }} step="settings" />
            )}
          </div>
        )
      }
    >
      {canStop === true && (
        <Button variant="link" ref={stopButton} aria-describedby={row.nameId} onPress={stop}>
          Stop
        </Button>
      )}
      {!isUnderWay &&
        (row.connection.kind === 'chatgpt' ? (
          <ChatGptButton {...again} />
        ) : (
          <Button variant={isNext ? 'primary' : 'secondary'} {...again}>
            Sign in again
          </Button>
        ))}
    </SignedOutRow>
  );
}
