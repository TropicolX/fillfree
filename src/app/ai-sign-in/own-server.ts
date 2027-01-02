import { PROVIDERS } from '../../ai/providers';
import { capitalized } from '../../lib/text';
import { sitePattern } from '../../permissions/access';
import { ELSEWHERE } from './endings';
import { listedWayIn, type ListedWayIn } from './listed';
import type { Ending, WayOn } from './way-in';

/** The servers that speak OpenAI's API: on this computer, or anywhere (SPEC 2.3, providers 4, 5). */
export type ServerKind = 'ollama' | 'lm-studio' | 'local' | 'compatible';

/** What each one's to do where it has no model to use. */
const ADD_ONE: Readonly<Record<ServerKind, string>> = {
  ollama: 'Pull one with ollama pull, then look again.',
  'lm-studio': 'Load a model in LM Studio, then look again.',
  local: 'Add a model to the server, then look again.',
  compatible: 'Add a model to the service, then look again.',
};

const LOOK_AGAIN: WayOn = { does: 'again', words: 'Look again' };
const ADDRESS: WayOn = { does: 'edit', words: 'Change the address' };

/** Ollama answers only the extensions it's told to: the one setting is under it, to copy. */
export const TURNED_AWAY: Ending = {
  title: 'Ollama turned fillfree away.',
  body: 'It only answers browser extensions you allow.',
  ways: [LOOK_AGAIN, ELSEWHERE],
};

/** A server that speaks OpenAI's API, at its address, with the key it needs where it needs one. */
export function serverWayIn(kind: ServerKind, url: URL, key: string | undefined): ListedWayIn {
  const { name } = PROVIDERS[kind];
  return listedWayIn({
    ...{ connection: { id: kind, kind, baseUrl: url.href }, key, host: url.host },
    site: sitePattern(url.href),
    words: { find: 'Find its models', finding: 'finding its models.' },
    // Ollama has no keys: its one refusal is an extension it hasn't been told to answer. Another
    // server can ask for one (LM Studio's token, llama.cpp's --api-key).
    refused:
      kind === 'ollama'
        ? TURNED_AWAY
        : {
            title: capitalized(
              key === undefined ? `${name} asks for a key.` : `${name} didn’t accept this key.`,
            ),
            body:
              key === undefined
                ? 'Paste the one it gave you.'
                : 'Check that the whole key was copied.',
            onField: true,
            ways: [],
          },
    noModels: {
      title: capitalized(`${name} has no models yet.`),
      body: ADD_ONE[kind],
      ways: [LOOK_AGAIN, ELSEWHERE],
    },
    waysOn: [LOOK_AGAIN, ADDRESS, ELSEWHERE],
  });
}
