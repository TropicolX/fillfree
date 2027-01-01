import { useEffect, useId, useRef, useState } from 'react';
import { pastedKey } from '../../ai/change-key';
import type { Connection } from '../../ai/connection';
import { toProviderError } from '../../ai/errors';
import { PROVIDERS } from '../../ai/providers';
import { Button } from '../../ui/components/Button';
import { NeedsInternet } from '../../ui/components/Offline';
import { Field } from '../../ui/components/Field';
import { Dialog, OverlayActions } from '../../ui/components/Overlay';
import { KEY_FIRST } from '../onboarding/connect-first';
import { isKeyKind, KEY_PROVIDERS } from '../onboarding/key-providers';
import { connectionName } from './connection-name';
import { Failure } from '../../errors/Failure';
import { failureWords, type Failed } from './failure-words';
import styles from './your-ai.module.css';

/** What "Change key" asks of the AI layer. */
export interface KeyChange {
  /**
   * Tries the connection with `key` in place of the one it has, with one small request, and keeps
   * it once that answers; with no key, for a server that asks for none, drops the old one.
   */
  changeKey: (
    connection: Connection,
    key: string | undefined,
    signal: AbortSignal,
  ) => Promise<void>;
}

interface PasteProps extends KeyChange {
  connection: Connection;
  /** How long a try may take, in milliseconds. */
  limit: number;
  /** The key is changed: `kept` is false when the connection now sends none. */
  onChanged: (connection: Connection, kept: boolean) => void;
  onClose: () => void;
}

/**
 * Settings' "Change key": where a refused key's message sends people. The key
 * pasted is tried with one small request to the model the connection uses, in place of the key it
 * has, and kept only once that answers, so a key that doesn't work never replaces one that might.
 * A server that may ask for no key can be left with none. Closing it stops a try under way.
 * `connection` stays as it was while the dialog closes, so its words don't change under it.
 */
export function ChangeKey({
  connection,
  isMissing = false,
  isOpen,
  ...rest
}: Omit<PasteProps, 'connection'> & {
  connection: Connection | undefined;
  /** Whether it has no key here, as after a restore, so there's none to change. */
  isMissing?: boolean;
  isOpen: boolean;
}) {
  return (
    <Dialog
      title={isMissing ? 'Paste its key' : 'Change the key'}
      isOpen={isOpen}
      onOpenChange={(open) => {
        if (!open) rest.onClose();
      }}
    >
      {connection !== undefined && <Paste connection={connection} {...rest} />}
    </Dialog>
  );
}

function Paste({ connection, changeKey, limit, onChanged, onClose }: PasteProps) {
  const [key, setKey] = useState('');
  const [trying, setTrying] = useState(false);
  // A key the provider refused shows on the field that fixes it; anything else, under it.
  const [refused, setRefused] = useState<string>();
  const [problem, setProblem] = useState<Failed>();
  // "Test and keep it" pressed with no key where one's needed: said under the field till there is.
  const [early, setEarly] = useState(false);
  const field = useId();
  // A try still under way when the dialog goes is stopped: nothing is kept from it.
  const running = useRef(new Set<AbortController>());
  useEffect(() => {
    const all = running.current;
    return () => {
      for (const controller of all) controller.abort();
    };
  }, []);

  const optional = pastedKey(connection) === 'maybe';
  const pasted = key.trim();
  const ready = optional || pasted !== '';
  const use = async () => {
    if (trying) return;
    if (!ready) {
      setEarly(true);
      document.getElementById(field)?.focus();
      return;
    }
    const controller = new AbortController();
    running.current.add(controller);
    // A provider that takes the request and never answers would leave it trying for good.
    const late = AbortSignal.timeout(limit);
    setRefused(undefined);
    setProblem(undefined);
    setTrying(true);
    try {
      await changeKey(
        connection,
        pasted === '' ? undefined : pasted,
        AbortSignal.any([controller.signal, late]),
      );
      // Called off while it was trying: whatever came back, it isn't theirs to hear about.
      if (controller.signal.aborted) return;
      onChanged(connection, pasted !== '');
    } catch (error) {
      if (controller.signal.aborted) return;
      const failed = failureWords(error, connection, late.aborted, 'pasting');
      // A refused key is said on the field they typed it in, with no code: it's theirs to change.
      if (!late.aborted && toProviderError(error).kind === 'auth') setRefused(failed.words);
      else setProblem(failed);
    } finally {
      running.current.delete(controller);
      setTrying(false);
    }
  };

  return (
    <>
      <p className={styles['which']}>
        <span className={styles['name']}>{connectionName(connection)}</span>
        <span className={styles['model']}>The model {connection.model}</span>
      </p>
      <Field
        id={field}
        label={optional ? 'Key, if it needs one' : 'Key'}
        type="password"
        autoComplete="off"
        spellCheck="false"
        // The dialog opens for this one field, on the person's own press, so they can paste at once.
        // eslint-disable-next-line jsx-a11y/no-autofocus -- focus moves into a dialog they opened, not on page load
        autoFocus
        value={key}
        onChange={(value) => {
          setKey(value);
          setRefused(undefined);
          setEarly(false);
        }}
        help={
          isKeyKind(connection.kind)
            ? `Paste a key from ${KEY_PROVIDERS[connection.kind].keyFrom}. It stays on this computer.`
            : 'Leave it empty if the server asks for none. It stays on this computer.'
        }
        {...(refused !== undefined ? { error: refused } : early ? { error: KEY_FIRST } : {})}
        isDisabled={trying}
      />
      {problem !== undefined && (
        <Failure error={problem} step="settings" className={styles['failed']} />
      )}
      <OverlayActions>
        <NeedsInternet where={!PROVIDERS[connection.kind].local}>
          <Button
            variant="primary"
            isPending={trying}
            working="Trying it"
            onPress={() => void use()}
          >
            Test and keep it
          </Button>
        </NeedsInternet>
        <Button variant="link" onPress={onClose}>
          Cancel
        </Button>
      </OverlayActions>
    </>
  );
}
