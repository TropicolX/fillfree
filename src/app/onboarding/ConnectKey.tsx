import { useId, useState } from 'react';
import { PROVIDERS } from '../../ai/providers';
import { Field } from '../../ui/components/Field';
import { Notice } from '../../ui/components/OneForYou';
import { keyWayIn } from '../ai-sign-in/own-key';
import { KEY_FIRST } from './connect-first';
import { ConnectPage, type ConnectPageProps } from './ConnectPage';
import { KEY_PROVIDERS, type KeyKind } from './key-providers';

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

/** Connecting an AI with the person's own key (SPEC 2.3, providers 2 and 5). */
export function ConnectKey({ kind, ...page }: ConnectPageProps & { kind: KeyKind }) {
  const { name } = PROVIDERS[kind];
  const { keyStart, keyFrom } = KEY_PROVIDERS[kind];
  const [key, setKey] = useState('');
  // "Find my models" pressed with no key: said under the field till one's pasted.
  const [early, setEarly] = useState(false);
  const field = useId();
  const notice = FREE_NOTICES[kind];
  return (
    <ConnectPage
      {...page}
      title={`connect ${name}.`}
      lead={`Paste a key from ${keyFrom}. It stays on this computer, and fillfree sends it only to ${name}.`}
      find="Find my models"
      isOnline
      wayFrom={() => {
        // Before the browser's ask for the site, which a key not yet pasted doesn't need.
        if (key.trim() !== '') return keyWayIn(kind, key.trim());
        setEarly(true);
        document.getElementById(field)?.focus();
        return undefined;
      }}
    >
      {({ refused, onEdited }) => (
        <>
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
              onEdited();
            }}
            help={`${name} keys start with ${keyStart}.`}
            {...(refused !== undefined ? { error: refused } : early ? { error: KEY_FIRST } : {})}
          />
        </>
      )}
    </ConnectPage>
  );
}
