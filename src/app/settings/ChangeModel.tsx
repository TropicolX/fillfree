import { useEffect, useId, useRef, useState } from 'react';
import type { OfferedModel } from '../../ai/change-model';
import type { Connection } from '../../ai/connection';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import { PROVIDERS } from '../../ai/providers';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import { Select } from '../../ui/components/Select';
import { Waiting } from '../../ui/components/Waiting';
import { MODEL_FIRST } from '../onboarding/connect-first';
import { connectionName, connectionNameInSentence } from './connection-name';
import { Failure } from '../../errors/Failure';
import { failureWords, type Failed } from './failure-words';
import { useTryOut } from './use-try-out';
import styles from './your-ai.module.css';

/** What "Change model" asks of the AI layer. */
export interface ModelChange {
  /** The models the connection could use instead, from its provider. */
  models: (connection: Connection) => Promise<OfferedModel[]>;
  /** Tries the model on the connection with one small request, and keeps it once it answers. */
  change: (connection: Connection, model: OfferedModel, signal: AbortSignal) => Promise<Connection>;
}

/** The provider's list: asked for, not got (said in words, with a code), or got, maybe empty. */
type Found =
  | { status: 'finding' }
  | { status: 'failed'; failed: Failed }
  | { status: 'found'; models: readonly OfferedModel[] };

interface ChooseProps extends ModelChange {
  connection: Connection;
  /**
   * The connection's models, asked for as "Change" was pressed: `models` may ask the browser for
   * the provider's site first, which it can only do while the press is being handled.
   */
  listing: Promise<OfferedModel[]>;
  /** How long a try may take, in milliseconds. */
  limit: number;
  /** The model is changed: the connection as it's kept now, and the model by its name. */
  onChanged: (changed: Connection, model: OfferedModel) => void;
  onClose: () => void;
}

/**
 * Settings' "Change model": the models the connection's provider offers, asked for
 * as it's opened with the key or sign-in the connection has, the one in use chosen to start with.
 * "Test and use it" tries the chosen one with one small request and keeps it only once it
 * answers, so a connection never ends up on a model that doesn't work: followed in the list's place,
 * and stopped as the dialog closes. `connection` stays as it was while the dialog closes, so its words don't change
 * under it.
 */
export function ChangeModel({
  connection,
  listing,
  isOpen,
  ...rest
}: Omit<ChooseProps, 'connection' | 'listing'> & {
  connection: Connection | undefined;
  listing: Promise<OfferedModel[]> | undefined;
  isOpen: boolean;
}) {
  return (
    <Dialog
      title="Change the model"
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) rest.onClose();
      }}
    >
      {connection !== undefined && listing !== undefined && (
        <Choose connection={connection} listing={listing} {...rest} />
      )}
    </Dialog>
  );
}

function Choose({ connection, listing, models, change, limit, onChanged, onClose }: ChooseProps) {
  const [found, setFound] = useState<Found>({ status: 'finding' });
  // The list being waited on: the one asked for as the dialog opened, then each "Try again"'s.
  const [asked, setAsked] = useState(listing);
  const [chosen, setChosen] = useState<string | null>(null);
  const [problem, setProblem] = useState<Failed>();
  useEffect(() => {
    let open = true;
    asked.then(
      (list) => {
        if (!open) return;
        setFound({ status: 'found', models: list });
        // The one in use, where the provider still lists it, so they see where they are.
        setChosen(list.some(({ id }) => id === connection.model) ? connection.model : null);
      },
      (error: unknown) => {
        if (open) {
          setFound({ status: 'failed', failed: failureWords(error, connection, false, 'listing') });
        }
      },
    );
    return () => {
      open = false;
    };
  }, [asked, connection]);
  const button = useRef<HTMLButtonElement>(null);
  const { start, shown, aloud } = useTryOut({ limit, otherwise: button });

  const list = found.status === 'found' ? found.models : [];
  const picked = list.find(({ id }) => id === chosen);
  // "Test and use it" pressed with no model picked: said under the list till one is.
  const [early, setEarly] = useState(false);
  if (early && picked !== undefined) setEarly(false);
  const field = useId();
  const use = () => {
    if (picked === undefined) {
      setEarly(true);
      document.getElementById(field)?.focus();
      return;
    }
    setProblem(undefined);
    start({
      step: `Try ${picked.name}`,
      asks: connectionNameInSentence(connection),
      attempt: (signal) => change(connection, picked, signal),
      onCame: (changed) => {
        onChanged(changed, picked);
      },
      onFailed: (error, isLate) => {
        // With one model listed there's no other to choose: it says what a list not got says.
        setProblem(
          failureWords(error, connection, isLate, list.length > 1 ? 'choosing' : 'listing'),
        );
      },
    });
  };
  const none = found.status === 'found' && list.length === 0;

  return (
    <>
      <p className={styles['which']}>
        <span className={styles['name']}>{connectionName(connection)}</span>
        <span className={styles['model']}>The model {connection.model}</span>
      </p>
      {aloud}
      {shown ?? (
        <>
          {found.status === 'finding' && <Waiting>Finding its models</Waiting>}
          {found.status === 'failed' && (
            <Failure error={found.failed} step="settings" className={styles['failed']} />
          )}
          {none && (
            <p role="alert" className={styles['failed']}>
              {connectionName(connection)} has no models to choose from right now.
            </p>
          )}
          {list.length > 0 && (
            <Select
              id={field}
              label="Model"
              options={list.map(({ id, name }) => ({ id, label: name }))}
              value={chosen}
              onChange={(selected) => {
                setChosen(typeof selected === 'string' ? selected : null);
                setProblem(undefined);
              }}
              {...(connection.id === FREE_CONNECTION_ID
                ? { help: 'Only the free models your OpenRouter account can use.' }
                : {})}
              {...(early ? { error: MODEL_FIRST } : {})}
            />
          )}
          {problem !== undefined && (
            <Failure error={problem} step="settings" className={styles['failed']} />
          )}
          <OverlayActions>
            {list.length > 0 && (
              <NeedsInternet where={!PROVIDERS[connection.kind].local}>
                <Button ref={button} variant="primary" onPress={use}>
                  Test and use it
                </Button>
              </NeedsInternet>
            )}
            {(found.status === 'failed' || none) && (
              <Button
                variant="primary"
                onPress={() => {
                  setFound({ status: 'finding' });
                  // Asked for here, in the press, as the first one was.
                  setAsked(models(connection));
                }}
              >
                Try again
              </Button>
            )}
            <Button variant="link" onPress={onClose}>
              Cancel
            </Button>
          </OverlayActions>
        </>
      )}
    </>
  );
}
