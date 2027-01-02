import { ON_DEVICE_ID, type Connection } from '../../ai/connection';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';

/** What each kind of connection is, as the person connected it: their plan, their key, a server. */
const NAMES: Readonly<Record<Connection['kind'], string>> = {
  chatgpt: 'Your ChatGPT plan',
  desktop: 'Your Claude plan',
  gemini: 'Your Gemini key',
  'chrome-ai': 'Chrome’s built-in AI',
  ollama: 'Ollama',
  'lm-studio': 'LM Studio',
  local: 'Your local model server',
  compatible: 'Your endpoint',
  openai: 'Your OpenAI key',
  anthropic: 'Your Anthropic key',
  openrouter: 'Your OpenRouter key',
};

/**
 * A connection's name in settings: the person's own name for it if they gave one, else what they
 * connected, as onboarding's AI step names it ("Free AI with OpenRouter", "Your OpenAI key").
 */
export function connectionName(connection: Connection): string {
  const label = connection.label?.trim();
  if (label !== undefined && label !== '') return label;
  return connection.id === FREE_CONNECTION_ID ? 'Free AI with OpenRouter' : NAMES[connection.kind];
}

/**
 * What a connection that's gone was, from what's left of it in the usage log: its ID and its kind.
 * The free one keeps its one ID, so it isn't taken for a key of the person's. Chrome's built-in
 * AI, where it took light tasks without being connected, was never one, so it isn't "removed".
 */
export const removedName = (id: string, kind: Connection['kind']): string =>
  id === ON_DEVICE_ID
    ? NAMES['chrome-ai']
    : `${id === FREE_CONNECTION_ID ? 'Free AI with OpenRouter' : NAMES[kind]}, removed`;

/** The same name inside a sentence: "fillfree uses your Gemini key now." Their own name stays as written. */
export function connectionNameInSentence(
  connection: Pick<Connection, 'id' | 'kind' | 'label'>,
): string {
  const label = connection.label?.trim();
  if (label !== undefined && label !== '') return label;
  if (connection.id === FREE_CONNECTION_ID) return 'the free AI with OpenRouter';
  const name = NAMES[connection.kind];
  return name.startsWith('Your ') ? `your ${name.slice('Your '.length)}` : name;
}
