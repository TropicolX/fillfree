import type { Connection } from '../../ai/connection';
import { FREE_CONNECTION_ID } from '../../ai/openrouter/free-connection';
import { PROVIDERS } from '../../ai/providers';

/** What fillfree now uses, in a sentence, once an AI is connected (SPEC 4.1, step 2). */
export function inUseWords(connection: Connection | undefined): string {
  if (connection === undefined) return '';
  const { id, kind, model } = connection;
  if (id === FREE_CONNECTION_ID) return 'fillfree now uses OpenRouter’s free models.';
  switch (kind) {
    case 'chatgpt':
      return 'fillfree now uses your ChatGPT plan. You can see what it uses in your ChatGPT settings.';
    case 'desktop':
      return 'fillfree now uses your Claude plan. Leave Claude open while you apply.';
    case 'chrome-ai':
      return 'fillfree gives Chrome’s built-in AI the small tasks, on this computer. For whole answers, add another.';
    case 'ollama':
    case 'lm-studio':
    case 'local':
      return `fillfree now uses ${model}, on this computer.`;
    case 'compatible':
      return `fillfree now uses ${model}, at your address.`;
    case 'openai':
    case 'anthropic':
    case 'gemini':
    case 'openrouter':
      return `fillfree now uses ${model}, with your ${PROVIDERS[kind].name} key.`;
  }
}
