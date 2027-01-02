import { useId, useState } from 'react';
import { browser } from 'wxt/browser';
import { PROVIDERS } from '../../ai/providers';
import { ERRORS } from '../../errors/errors';
import { Failure } from '../../errors/Failure';
import { logger } from '../../lib/logger';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { Notice, Value } from '../../ui/components/OneForYou';
import { serverWayIn, TURNED_AWAY, type ServerKind } from '../ai-sign-in/own-server';
import { ADDRESS_FIRST } from './connect-first';
import { ConnectPage, type ConnectPageProps } from './ConnectPage';
import styles from './connect-page.module.css';

export const SERVER_KINDS: readonly ServerKind[] = ['ollama', 'lm-studio', 'local', 'compatible'];
export const isServerKind = (kind: string): kind is ServerKind =>
  (SERVER_KINDS as readonly string[]).includes(kind);

const SERVERS: Readonly<
  Record<
    ServerKind,
    {
      address: string;
      /** Where the box starts empty, an address of the shape it takes, said under it. */
      example?: string;
      lead: string;
    }
  >
> = {
  ollama: {
    address: 'http://localhost:11434/v1',
    lead: 'fillfree talks to Ollama on this computer, so nothing you send leaves it.',
  },
  'lm-studio': {
    address: 'http://localhost:1234/v1',
    lead: 'fillfree talks to LM Studio’s server on this computer, so nothing you send leaves it. Start the server in LM Studio first.',
  },
  local: {
    address: '',
    example: 'http://localhost:8080/v1',
    lead: 'Any OpenAI-compatible server on this computer, such as llama.cpp or vLLM. Nothing you send leaves the computer.',
  },
  compatible: {
    address: '',
    example: 'https://llm.example.com/v1',
    lead: 'Any OpenAI-compatible service. fillfree sends your key, if it needs one, only to this address.',
  },
};

/** The address as a URL fillfree can send to, or undefined. */
function addressOf(text: string): URL | undefined {
  try {
    const url = new URL(text.trim());
    return url.protocol === 'http:' || url.protocol === 'https:' ? url : undefined;
  } catch {
    return undefined;
  }
}

/** The one setting Ollama needs before it answers an extension, its value there to copy. */
function OllamaSetting() {
  // The extension's own origin: what Ollama must be told to answer.
  const origin = browser.runtime.getURL('/').replace(/\/$/, '');
  const [copied, setCopied] = useState<'not yet' | 'copied' | 'refused'>('not yet');
  const copy = () => {
    navigator.clipboard.writeText(origin).then(
      () => {
        setCopied('copied');
      },
      (error: unknown) => {
        logger.warn('Setup: the browser wouldn’t copy Ollama’s setting', error);
        setCopied('refused');
      },
    );
  };
  return (
    <div className={styles['toSet']}>
      <p>
        Set <Value>OLLAMA_ORIGINS</Value> to this, then restart Ollama.
      </p>
      <div className={styles['setting']}>
        <Value>{origin}</Value>
        <Button variant="secondary" onPress={copy}>
          {copied === 'copied' ? 'Copied' : 'Copy'}
        </Button>
      </div>
      {copied === 'refused' && <Failure error={ERRORS.settingNotCopied} step="ai" />}
    </div>
  );
}

/**
 * Connecting a server that speaks OpenAI's API: Ollama, LM Studio, another on this computer, or a
 * service elsewhere with its own key.
 */
export function ConnectServer({ kind, ...page }: ConnectPageProps & { kind: ServerKind }) {
  const { name } = PROVIDERS[kind];
  const server = SERVERS[kind];
  const [address, setAddress] = useState(server.address);
  const [key, setKey] = useState('');
  const [addressError, setAddressError] = useState<string>();
  const field = useId();
  /** The server to connect, or nothing where the address needs them again: the field says why. */
  const wayFrom = () => {
    const url = addressOf(address);
    if (url !== undefined) return serverWayIn(kind, url, key.trim() || undefined);
    setAddressError(
      address.trim() === ''
        ? ADDRESS_FIRST
        : 'This isn’t an address fillfree can use. It starts with http:// or https://.',
    );
    document.getElementById(field)?.focus();
    return undefined;
  };
  return (
    <ConnectPage
      {...page}
      title={`connect ${name}.`}
      lead={server.lead}
      find="Find its models"
      isOnline={kind === 'compatible'}
      wayFrom={wayFrom}
      toFix={(ending) => ending === TURNED_AWAY && <OllamaSetting />}
    >
      {({ refused, onEdited }) => (
        <>
          {kind === 'ollama' && (
            <Notice title="Let Ollama answer fillfree" below={<OllamaSetting />}>
              Ollama only answers browser extensions you allow.
            </Notice>
          )}
          <Field
            id={field}
            label="Address"
            value={address}
            autoComplete="off"
            spellCheck="false"
            onChange={(value) => {
              setAddress(value);
              setAddressError(undefined);
              onEdited();
            }}
            help={
              // Under the box, not in it: it wraps, where the box would cut it, and an address in
              // the box's grey reads as one already typed.
              server.example === undefined
                ? 'Up to and including /v1.'
                : `Up to and including /v1, like ${server.example}.`
            }
            {...(addressError === undefined ? {} : { error: addressError })}
          />
          {kind !== 'ollama' && (
            <Field
              label="Key, if it needs one"
              type="password"
              autoComplete="off"
              spellCheck="false"
              value={key}
              onChange={(value) => {
                setKey(value);
                onEdited();
              }}
              {...(refused === undefined ? {} : { error: refused })}
            />
          )}
        </>
      )}
    </ConnectPage>
  );
}
