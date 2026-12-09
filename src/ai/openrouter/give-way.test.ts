import { describe, expect, it, vi } from 'vitest';
import { ProviderError } from '../errors';
import type { FreeModel } from '../models';
import { scriptedProvider, type ScriptStep } from '../scripted-provider';
import { givingWay } from './give-way';

/* The free OpenRouter connection as its model is taken away, with made-up models. */

const gone = () => new ProviderError('model-not-found', 'No endpoints found for heron/lark:free.');
const free = (id: string, structured = true): FreeModel => ({ id, name: id, structured });
const on = (steps: ScriptStep[], structured = true) =>
  scriptedProvider(steps, {
    id: 'openrouter-free',
    ref: { kind: 'openrouter' },
    capabilities: { structured },
  });
const ask = { messages: [] };

describe('a free model that’s gone', () => {
  it('gives way to the account’s next free model, which answers the request and is kept', async () => {
    const heron = on([{ error: gone() }]);
    const finch = on([{ text: 'first' }, { text: 'second' }]);
    const list = vi.fn(() => Promise.resolve([free('heron'), free('finch'), free('wren')]));
    const keep = vi.fn(() => Promise.resolve());
    const rebuild = vi.fn(() => Promise.resolve(finch));
    const provider = givingWay(heron, { model: 'heron', list, rebuild, keep });

    expect((await provider.text(ask)).text).toBe('first');
    expect((await provider.text(ask)).text).toBe('second');
    expect(list).toHaveBeenCalledOnce();
    expect(rebuild.mock.calls).toEqual([[free('finch')]]);
    expect(keep.mock.calls).toEqual([[free('finch')]]);
    expect(provider.id).toBe('openrouter-free');
  });

  it('gives way only to one that answers in a fixed shape, where its own did', async () => {
    const heron = on([{ error: gone() }]);
    const rebuild = vi.fn(() => Promise.resolve(on([{ text: 'done' }])));
    const provider = givingWay(heron, {
      model: 'heron',
      list: () => Promise.resolve([free('wren', false), free('finch')]),
      rebuild,
      keep: () => Promise.resolve(),
    });

    expect((await provider.text(ask)).text).toBe('done');
    expect(rebuild.mock.calls).toEqual([[free('finch')]]);
  });

  it('hands the failure back where no other free model is left, the list can’t be read, or three have stood in', async () => {
    const none = givingWay(on([{ error: gone() }]), {
      model: 'heron',
      list: () => Promise.resolve([free('heron')]),
      rebuild: () => Promise.reject(new Error('Never rebuilt.')),
      keep: () => Promise.resolve(),
    });
    await expect(none.text(ask)).rejects.toMatchObject({ kind: 'model-not-found' });

    const unread = givingWay(on([{ error: gone() }]), {
      model: 'heron',
      list: () => Promise.reject(new ProviderError('network', 'Offline.')),
      rebuild: () => Promise.reject(new Error('Never rebuilt.')),
      keep: () => Promise.resolve(),
    });
    await expect(unread.text(ask)).rejects.toMatchObject({ kind: 'model-not-found' });

    const rebuild = vi.fn(() => Promise.resolve(on([{ error: gone() }])));
    const many = givingWay(on([{ error: gone() }]), {
      model: 'heron',
      list: () => Promise.resolve(['a', 'b', 'c', 'd', 'e'].map((id) => free(id))),
      rebuild,
      keep: () => Promise.resolve(),
    });
    await expect(many.text(ask)).rejects.toMatchObject({ kind: 'model-not-found' });
    expect(rebuild).toHaveBeenCalledTimes(3);
  });

  it('gives way for a gone model only, not a used-up allowance or a busy one', async () => {
    const list = vi.fn(() => Promise.resolve([free('finch')]));
    const provider = givingWay(
      on([
        { error: new ProviderError('quota', 'Used up for today.') },
        { error: new ProviderError('rate-limit', 'Busy.') },
      ]),
      { model: 'heron', list, rebuild: () => Promise.reject(new Error('No.')), keep: vi.fn() },
    );

    await expect(provider.text(ask)).rejects.toMatchObject({ kind: 'quota' });
    await expect(provider.text(ask)).rejects.toMatchObject({ kind: 'rate-limit' });
    expect(list).not.toHaveBeenCalled();
  });
});
