import { describe, expect, it } from 'vitest';
import { DEFAULT_CAPABILITIES } from './connections';
import { theirsFirst } from './their-model';

/** The models tried, in order, where a connection made before uses this one. */
const tried = (had: string) =>
  theirsFirst(
    ['gpt-sol', 'gpt-luna', 'gpt-terra'],
    (model) => model,
    {
      list: () =>
        Promise.resolve([
          {
            id: 'other',
            kind: 'chatgpt',
            model: 'gpt-luna',
            capabilities: DEFAULT_CAPABILITIES.chatgpt,
          },
          { id: 'mine', kind: 'chatgpt', model: had, capabilities: DEFAULT_CAPABILITIES.chatgpt },
        ]),
    },
    'mine',
  );

describe('the models to try as a connection is made', () => {
  it('have the one it already uses first, once, and the rest as they were', async () => {
    expect(await tried('gpt-terra')).toEqual(['gpt-terra', 'gpt-sol', 'gpt-luna']);
  });

  it('are in the order given where the one it used isn’t offered', async () => {
    expect(await tried('gpt-gone')).toEqual(['gpt-sol', 'gpt-luna', 'gpt-terra']);
  });
});
