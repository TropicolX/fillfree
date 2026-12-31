import type { ReactNode } from 'react';
import type { useSignIn } from '../ai-sign-in/use-sign-in';
import { Button } from '../../ui/components/Button';
import styles from './ai-step.module.css';
import { CardProblem } from './CardProblem';

/**
 * The foot of a card that signs in on its company's page: its button (`children`) and why the last
 * try didn't connect, or while one is under way how far it is, with "Stop" till they're signed in.
 */
export function SignInAction({
  signIn: { doing, problem, stop },
  children,
}: {
  signIn: ReturnType<typeof useSignIn>;
  children: ReactNode;
}) {
  if (doing !== undefined) {
    return (
      <>
        <p className={styles['doing']}>{doing.words}</p>
        {doing.canStop && (
          <Button variant="link" onPress={stop}>
            Stop
          </Button>
        )}
      </>
    );
  }
  return (
    <>
      {children}
      {problem !== undefined && <CardProblem problem={problem} />}
    </>
  );
}
