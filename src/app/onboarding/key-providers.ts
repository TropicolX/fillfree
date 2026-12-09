import type { ProviderKind } from '../../ai/providers';
import { API_SITES } from '../../ai/sites';

/** The providers a person connects with an API key of their own (SPEC 2.3). */
export type KeyKind = Extract<ProviderKind, 'openai' | 'anthropic' | 'gemini' | 'openrouter'>;

export const KEY_KINDS: readonly KeyKind[] = ['gemini', 'openai', 'anthropic', 'openrouter'];

/**
 * What connecting each one needs: the site fillfree asks the browser for (an optional permission,
 * asked for when the person connects it, SPEC 2.7), and how its keys start, so a pasted key can be
 * checked at a glance.
 */
export const KEY_PROVIDERS: Readonly<
  Record<KeyKind, { site: string; host: string; keyStart: string; keyFrom: string }>
> = {
  gemini: {
    site: API_SITES.gemini,
    host: 'generativelanguage.googleapis.com',
    keyStart: 'AIza',
    keyFrom: 'Google AI Studio',
  },
  openai: {
    site: API_SITES.openai,
    host: 'api.openai.com',
    keyStart: 'sk-',
    keyFrom: 'your OpenAI account',
  },
  anthropic: {
    site: API_SITES.anthropic,
    host: 'api.anthropic.com',
    keyStart: 'sk-ant-',
    keyFrom: 'your Anthropic account',
  },
  openrouter: {
    site: API_SITES.openrouter,
    host: 'openrouter.ai',
    keyStart: 'sk-or-',
    keyFrom: 'your OpenRouter account',
  },
};

export const isKeyKind = (kind: string): kind is KeyKind =>
  (KEY_KINDS as readonly string[]).includes(kind);
