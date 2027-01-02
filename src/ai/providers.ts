/**
 * The AI providers SPEC 2.3 allows, in the order onboarding recommends them. There is no Claude
 * sign-in: Claude answers through an Anthropic API key, or in its own desktop app, where a session
 * the person started answers by way of the helper program (`helper/`).
 */
export const PROVIDER_KINDS = [
  'chatgpt', // the user's ChatGPT plan, through Sign in with ChatGPT
  'desktop', // the user's Claude plan, in Claude's desktop app
  'gemini', // a Gemini API key, free from Google AI Studio or paid
  'chrome-ai', // Chrome's built-in model (Gemini Nano), on the device
  'ollama', // local model servers
  'lm-studio',
  'local',
  'openai', // the user's own API keys
  'anthropic',
  'openrouter',
  'compatible',
] as const;

export type ProviderKind = (typeof PROVIDER_KINDS)[number];

interface ProviderFacts {
  /** How fillfree names the provider to the user. */
  name: string;
  /** Runs on the user's machine, so a failure to connect usually means it isn't running. */
  local: boolean;
}

export const PROVIDERS: Readonly<Record<ProviderKind, ProviderFacts>> = {
  chatgpt: { name: 'ChatGPT', local: false },
  // On this computer, but what it's asked goes to Anthropic: it needs the internet, as the others do.
  desktop: { name: 'Claude', local: false },
  gemini: { name: 'Gemini', local: false },
  'chrome-ai': { name: 'Chrome’s built-in AI', local: true },
  ollama: { name: 'Ollama', local: true },
  'lm-studio': { name: 'LM Studio', local: true },
  local: { name: 'your local model server', local: true },
  openai: { name: 'OpenAI', local: false },
  anthropic: { name: 'Anthropic', local: false },
  openrouter: { name: 'OpenRouter', local: false },
  compatible: { name: 'your endpoint', local: false },
};

/** One connection the user set up: which provider, and where, for messages that name it. */
export interface ProviderRef {
  kind: ProviderKind;
  /** The user's own label, if they gave one ("Work OpenRouter"). */
  label?: string;
  /** For local and custom endpoints: the host, as in "localhost:11434". */
  host?: string;
}

export function providerName(ref: ProviderRef): string {
  const label = ref.label?.trim();
  return label === undefined || label === '' ? PROVIDERS[ref.kind].name : label;
}
