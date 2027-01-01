import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CAPABILITIES } from '../ai/connections';
import type { ProviderKind } from '../ai/providers';
import { AppDb } from '../storage/db';
import { SettingsRepository } from '../storage/settings';
import { aiIsHereIn } from './ai-is-here';

/* Whether their AI is on this computer, which a press of its says nothing of being offline for. */

const db = new AppDb(`ai-is-here-${crypto.randomUUID()}`);
const settings = new SettingsRepository(db);
let stop: (() => void) | undefined;
afterEach(async () => {
  stop?.();
  await db.settings.clear();
});

const an = (kind: ProviderKind) => ({
  id: kind,
  kind,
  model: 'gpt-lark',
  capabilities: DEFAULT_CAPABILITIES[kind],
});

describe('their AI', () => {
  it('is here where the one they use is, and not once they use another', async () => {
    const here = aiIsHereIn(settings);
    const told = vi.fn();
    stop = here.subscribe(told);
    expect(here.value()).toBe(false);

    await settings.set('aiConnections', [an('ollama'), an('openai')]);
    await vi.waitFor(() => {
      expect(here.value()).toBe(true);
    });

    await settings.set('defaultConnection', 'openai');
    await vi.waitFor(() => {
      expect(here.value()).toBe(false);
    });
  });
});
