import { useId, useState } from 'react';
import { browser } from 'wxt/browser';
import type { Connections } from '../../ai/connections';
import { aiWords, describeError } from '../../ai/error-messages';
import { listModels } from '../../ai/models';
import { capitalized } from '../../lib/text';
import { PROVIDERS } from '../../ai/providers';
import { sitePattern } from '../../permissions/access';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { Notice, Value } from '../../ui/components/OneForYou';
import { ADDRESS_FIRST } from './connect-first';
import { siteAccess, useConnectFlow, type Placement } from './connect-flow';
import { ChooseModel, Connected, Problem } from './ConnectSteps';
import styles from './onboarding.module.css';

/** The servers that speak OpenAI's API: on this computer, or anywhere (SPEC 2.3, providers 4, 5). */
export type ServerKind = 'ollama' | 'lm-studio' | 'local' | 'compatible';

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
      noModels: string;
    }
  >
> = {
  ollama: {
    address: 'http://localhost:11434/v1',
    lead: 'fillfree talks to Ollama on this computer, so nothing you send leaves it.',
    noModels: 'Pull one with ollama pull, then try again.',
  },
  'lm-studio': {
    address: 'http://localhost:1234/v1',
    lead: 'fillfree talks to LM Studio’s server on this computer, so nothing you send leaves it. Start the server in LM Studio first.',
    noModels: 'Load a model in LM Studio, then try again.',
  },
  local: {
    address: '',
    example: 'http://localhost:8080/v1',
    lead: 'Any OpenAI-compatible server on this computer, such as llama.cpp or vLLM. Nothing you send leaves the computer.',
    noModels: 'Add a model to the server, then try again.',
  },
  compatible: {
    address: '',
    example: 'https://llm.example.com/v1',
    lead: 'Any OpenAI-compatible service. fillfree sends your key, if it needs one, only to this address.',
    noModels: 'Add a model to the service, then try again.',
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

/**
 * Connecting a server that speaks OpenAI's API: Ollama, LM Studio, another on this computer, or a
 * service elsewhere with its own key. Its address, then its models, then one small request.
 */
export function ConnectServer({
  kind,
  connections,
  onDone,
}: {
  kind: ServerKind;
  connections: Connections;
  onDone: () => void;
}) {
  const { name } = PROVIDERS[kind];
  const server = SERVERS[kind];
  const [address, setAddress] = useState(server.address);
  const [key, setKey] = useState('');
  const [addressError, setAddressError] = useState<string>();
  const field = useId();
  // The extension's own origin: what Ollama must be told to answer.
  const origin = browser.runtime.getURL('/').replace(/\/$/, '');
  const turnedAway = {
    title: 'Ollama turned fillfree away',
    body: 'Ollama only answers browser extensions you allow. Set OLLAMA_ORIGINS as the note above says, then restart Ollama.',
  };
  const flow = useConnectFlow(kind, connections, (failure): Placement => {
    if (failure.kind !== 'auth') {
      return {
        problem: describeError(failure, { kind, host: addressOf(address)?.host ?? address }),
      };
    }
    // Ollama has no keys: its one refusal is an extension it hasn't been told to answer.
    if (kind === 'ollama') return { problem: turnedAway };
    // Other servers can ask for a key (LM Studio's token, llama.cpp's --api-key): on its field.
    return {
      field: key.trim()
        ? capitalized(`${name} didn’t accept this key. Check that the whole key was copied.`)
        : capitalized(`${name} asks for a key. Paste the one it gave you.`),
    };
  });
  const url = addressOf(address);
  const where = kind === 'compatible' ? (url?.host ?? name) : `${name} on this computer`;

  if (flow.phase === 'connected') {
    return <Connected flow={flow} name={name} where={where} onDone={onDone} />;
  }
  return (
    <>
      <h1 className={styles['title']}>Connect {name}</h1>
      <p className={styles['lead']}>{server.lead}</p>
      {kind === 'ollama' && (
        <Notice title="Let Ollama answer fillfree">
          Ollama only answers browser extensions you allow. Set <Value>OLLAMA_ORIGINS</Value> to{' '}
          <Value>{origin}</Value>, then restart Ollama.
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
          flow.edited();
        }}
        help={
          // Under the box, not in it: it wraps, where the box would cut it, and an address in the
          // box's grey reads as one already typed.
          server.example === undefined
            ? 'Up to and including /v1.'
            : `Up to and including /v1, like ${server.example}.`
        }
        {...(addressError === undefined ? {} : { error: addressError })}
        isDisabled={flow.busy}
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
            flow.edited();
          }}
          {...(flow.fieldError === undefined ? {} : { error: flow.fieldError })}
          isDisabled={flow.busy}
        />
      )}
      {flow.phase === 'details' || flow.phase === 'finding' ? (
        <div className={styles['actions']}>
          <Button
            variant="secondary"
            onPress={() => {
              if (address.trim() === '') {
                setAddressError(ADDRESS_FIRST);
                document.getElementById(field)?.focus();
                return;
              }
              if (!url) {
                setAddressError(
                  'This isn’t an address fillfree can use. It starts with http:// or https://.',
                );
                return;
              }
              flow.findModels({
                allow: siteAccess(sitePattern(url.href)),
                list: () =>
                  listModels(kind, { baseUrl: url.href, apiKey: key.trim() || undefined }),
                denied: aiWords('siteNotAllowed', { name: url.host }),
                none: { title: capitalized(`${name} has no models yet`), body: server.noModels },
              });
            }}
            isDisabled={flow.busy}
          >
            {flow.phase === 'finding' ? 'Finding its models' : 'Find its models'}
          </Button>
        </div>
      ) : (
        <ChooseModel
          flow={flow}
          name={name}
          onConnect={() => {
            if (url) flow.connect({ id: kind, baseUrl: url.href }, key.trim() || undefined);
          }}
        />
      )}
      <Problem flow={flow} />
    </>
  );
}
