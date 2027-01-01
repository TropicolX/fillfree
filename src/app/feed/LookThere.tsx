import { type ReactNode, type SyntheticEvent, useEffect, useRef, useState } from 'react';
import { VisuallyHidden } from 'react-aria-components';
import { Failure } from '../../errors/Failure';
import { type Pointed, pointedAt } from '../../feed/pointed-at';
import { Button, ButtonLink } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { Field } from '../../ui/components/Field';
import { Refused } from '../../ui/components/States';
import styles from './feed.module.css';
import { lookFailure, type LookingFor, NO_SITE, NOT_A_SITE } from './look-for-words';

/*
 * Where a company is, asked once its name alone didn't find it (DESIGN 7, "A company by its name"):
 * its own site or its page on a job board, pasted, and looked on at the press.
 */

export function LookThere({
  looking,
  onLook,
  after,
}: {
  looking: LookingFor;
  onLook: (pointed: Pointed) => void;
  /** What's beside it, such as the way to another search. */
  after?: ReactNode;
}) {
  const [typed, setTyped] = useState('');
  const [wrong, setWrong] = useState<string>();
  const form = useRef<HTMLFormElement>(null);
  // Where it comes in the place of what they pressed, what they'd do next has the focus. Whatever
  // else they've gone on to keeps it.
  useEffect(() => {
    if (document.activeElement !== document.body) return;
    form.current?.querySelector('input')?.focus();
  }, []);
  const look = (event: SyntheticEvent) => {
    event.preventDefault();
    const pointed = pointedAt(typed);
    setWrong(pointed !== undefined ? undefined : typed.trim() === '' ? NO_SITE : NOT_A_SITE);
    if (pointed === undefined) form.current?.querySelector('input')?.focus();
    // Straight from the press, as a browser asks for a site only while it handles one.
    if (pointed !== undefined) onLook(pointed);
  };
  const { is, on } = looking;
  const error = lookFailure(looking);
  const site = is === 'not-found' && on !== undefined && 'site' in on ? on : undefined;
  return (
    <form ref={form} noValidate className={styles['lookThere']} onSubmit={look}>
      {/* Over the box, as beside it the line would take its width. */}
      <NeedsInternet>
        <Field
          label="Its website or careers page"
          inputMode="url"
          autoComplete="off"
          value={typed}
          onChange={(value) => {
            setTyped(value);
            setWrong(undefined);
          }}
          {...(wrong !== undefined && { error: wrong })}
          action={
            <Button
              variant="secondary"
              type="submit"
              isPending={is === 'looking'}
              working="Looking"
            >
              Look there
            </Button>
          }
        />
      </NeedsInternet>
      {wrong !== undefined && (
        // Read out as it comes, as the focus stays in the field.
        <VisuallyHidden role="alert">{wrong}</VisuallyHidden>
      )}
      {is === 'refused' && on !== undefined && (
        <Refused title={`You didn’t allow ${'site' in on ? on.site : on.board}.`}>
          fillfree hasn’t looked there. To look, try again and say yes when your browser asks.
        </Refused>
      )}
      {error && <Failure error={error} step="jobs" className={styles['problem']} />}
      {(site !== undefined || after !== undefined) && (
        <div className={styles['waysOn']}>
          {site !== undefined && (
            <ButtonLink variant="link" href={site.address} target="_blank" rel="noreferrer">
              Open {site.site}
            </ButtonLink>
          )}
          {after}
        </div>
      )}
    </form>
  );
}
