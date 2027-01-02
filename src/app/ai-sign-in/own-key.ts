import { PROVIDERS } from '../../ai/providers';
import { KEY_PROVIDERS, type KeyKind } from '../onboarding/key-providers';
import { AGAIN, ELSEWHERE } from './endings';
import { listedWayIn, type ListedWayIn } from './listed';

/** An AI by a key of the person's own, sent only to the company it's from. */
export function keyWayIn(kind: KeyKind, key: string): ListedWayIn {
  const { name } = PROVIDERS[kind];
  const { site, host } = KEY_PROVIDERS[kind];
  return listedWayIn({
    ...{ connection: { id: kind, kind }, key, site, host },
    words: { find: 'Find your models', finding: 'finding your models.' },
    refused: {
      title: `${name} didn’t accept this key.`,
      body: 'Check that the whole key was copied.',
      onField: true,
      ways: [],
    },
    noModels: {
      title: `Your ${name} account has no models fillfree can use.`,
      body: 'Check the key belongs to the account you meant.',
      ways: [{ does: 'edit', words: 'Paste another key' }, ELSEWHERE],
    },
    waysOn: [AGAIN, ELSEWHERE],
  });
}
