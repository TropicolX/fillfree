import { useId, useState } from 'react';
import type { Connections } from '../../ai/connections';
import { aiWords, describeError } from '../../ai/error-messages';
import { listModels } from '../../ai/models';
import { PROVIDERS } from '../../ai/providers';
import { Button } from '../../ui/components/Button';
import { Field } from '../../ui/components/Field';
import { Notice } from '../../ui/components/OneForYou';
import { KEY_FIRST } from './connect-first';
import { siteAccess, useConnectFlow } from './connect-flow';
import { ChooseModel, Connected, Problem } from './ConnectSteps';
import { KEY_PROVIDERS, type KeyKind } from './key-providers';
import styles from './onboarding.module.css';

/**
 * What a provider with a free way in may do with what's sent that way, said before the key is
 * pasted, so before anything is sent (SPEC 2.3, "Upfront about data"): Google's free tier, and
 * OpenRouter's free models, which go to whichever companies the account's privacy settings allow.
 */
const FREE_NOTICES: Partial<Record<KeyKind, { title: string; words: string }>> = {
  gemini: {
    title: 'Before you use a free key',
    words:
      'Google may use what you send on its free tier to improve its products, and human ' +
      'reviewers may read it. Your resume is personal, so if that matters to you, use a paid ' +
      'key or another option.',
  },
  openrouter: {
    title: 'Before you use a free model',
    words:
      'OpenRouter sends free requests only to the AI companies your OpenRouter privacy ' +
      'settings allow, and some of them keep what they’re sent, or learn from it. Your resume ' +
      'is personal, so if that matters to you, choose a paid model.',
  },
};

/**
 * Connecting an AI with the person's own key (SPEC 2.3, providers 2 and 5): the key, then the
 * models that key can use, then one small request to show it works. Nothing is saved until it does.
 */
export function ConnectKey({
  kind,
  connections,
  onDone,
}: {
  kind: KeyKind;
  connections: Connections;
  onDone: () => void;
}) {
  const { name } = PROVIDERS[kind];
  const { site, host, keyStart, keyFrom } = KEY_PROVIDERS[kind];
  const [key, setKey] = useState('');
  // "Find my models" pressed with no key: said under the field till one's pasted.
  const [early, setEarly] = useState(false);
  const field = useId();
  const notice = FREE_NOTICES[kind];
  // A refused key is shown on the key field, where it's fixed; anything else below the form.
  const flow = useConnectFlow(kind, connections, (failure) =>
    failure.kind === 'auth'
      ? { field: `${name} didn’t accept this key. Check that the whole key was copied.` }
      : { problem: describeError(failure, { kind }) },
  );

  if (flow.phase === 'connected') {
    return <Connected flow={flow} name={name} where={`your ${name} account`} onDone={onDone} />;
  }
  return (
    <>
      <h1 className={styles['title']}>Connect {name}</h1>
      <p className={styles['lead']}>
        Paste a key from {keyFrom}. It stays on this computer, and fillfree sends it only to {name}.
      </p>
      {notice !== undefined && <Notice title={notice.title}>{notice.words}</Notice>}
      <Field
        id={field}
        label="Key"
        type="password"
        autoComplete="off"
        spellCheck="false"
        value={key}
        onChange={(value) => {
          setKey(value);
          setEarly(false);
          flow.edited();
        }}
        help={`${name} keys start with ${keyStart}.`}
        {...(flow.fieldError !== undefined
          ? { error: flow.fieldError }
          : early
            ? { error: KEY_FIRST }
            : {})}
        isDisabled={flow.busy}
      />
      {flow.phase === 'details' || flow.phase === 'finding' ? (
        <div className={styles['actions']}>
          <Button
            variant="secondary"
            onPress={() => {
              // Before the browser's ask for the site, which a key not yet pasted doesn't need.
              if (key.trim() === '') {
                setEarly(true);
                document.getElementById(field)?.focus();
                return;
              }
              flow.findModels({
                allow: siteAccess(site),
                list: () => listModels(kind, { apiKey: key.trim() }),
                denied: aiWords('siteNotAllowed', { name, sites: host }),
                none: {
                  title: `Your ${name} account has no models fillfree can use`,
                  body: 'Check the key belongs to the account you meant, then try again.',
                },
              });
            }}
            isDisabled={flow.busy}
          >
            {flow.phase === 'finding' ? 'Finding your models' : 'Find my models'}
          </Button>
        </div>
      ) : (
        <ChooseModel
          flow={flow}
          name={name}
          onConnect={() => {
            flow.connect({ id: kind }, key.trim());
          }}
        />
      )}
      <Problem flow={flow} />
    </>
  );
}
