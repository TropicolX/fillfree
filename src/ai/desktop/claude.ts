import type { Ask, Answer } from '../../../helper/hub';
import { schemaFor } from '../adapters/json-schema';
import { ProviderError } from '../errors';
import type { Capabilities, Message, Provider, Request, StreamEvent } from '../provider';
import type { Asked, Door, Missing } from './door';

/**
 * Who writes, as the usage log names it: the helper's folder has an agent of its own do it, on this
 * model of the person's plan.
 */
export const DESKTOP_MODEL = 'Claude Sonnet';

/** How long one ask waits at the door. The next takes its place, so nothing hangs on one. */
const ASKS_FOR = 20_000;
/** The same while nobody seems to be there, so that's known soon. */
const LOOKS_FOR = 1500;
/**
 * How long there may be nobody before the request fails: another copy of the helper takes the door
 * in a second, and a computer that was asleep needs a moment.
 */
const NOBODY_FOR = 8000;

/** Why a request can't be answered, as `describeError` tells them apart. */
export type DesktopReason = Missing['is'] | 'away' | 'stopped' | 'passed-over';

const WHY: Readonly<Record<DesktopReason, string>> = {
  closed: 'Nothing answered at the helper’s door.',
  refused: 'The helper doesn’t know this key.',
  older: 'The helper is an older one.',
  away: 'No Claude session is asking for questions.',
  stopped: 'A Claude session took the question and went quiet.',
  'passed-over': 'Claude was given the question twice and answered neither time.',
};
const failure = (why: DesktopReason) =>
  new ProviderError(why === 'refused' ? 'auth' : 'unavailable', WHY[why], { code: why });
const goOn = (signal: AbortSignal | undefined) => {
  if (signal?.aborted === true) throw new ProviderError('cancelled', 'Stopped by the user');
};

/** Why nobody would answer now, where that's so. */
const nobodyIn = (asked: Asked): DesktopReason | undefined => {
  if (asked.is === 'closed' || asked.is === 'refused' || asked.is === 'older') return asked.is;
  if (asked.is !== 'open') return undefined;
  return asked.standing === 'away' || asked.standing === 'stopped' ? asked.standing : undefined;
};

/**
 * Claude, in its own desktop app, on the plan the person already has (SPEC 2.3): each request goes
 * to the helper program in that app, and a session the person started there answers it. It answers
 * one at a time and all at once, so nothing is streamed and no tokens are counted.
 */
export function desktopClaude({
  id,
  door,
  capabilities,
  wait = (ms) => new Promise((done) => setTimeout(done, ms)),
  now = Date.now,
}: {
  id: string;
  door: Pick<Door, 'ask' | 'cancel'>;
  capabilities: Capabilities;
  /** Injected in tests. */
  wait?: (ms: number) => Promise<unknown>;
  now?: () => number;
}): Provider {
  /** The same question at the door, over and over, till it's answered, stopped or there's nobody. */
  async function answerTo(ask: Ask, signal?: AbortSignal): Promise<Answer> {
    let nobodySince: number | undefined;
    let within = LOOKS_FOR;
    for (;;) {
      goOn(signal);
      const asked = await door.ask(ask, within, signal);
      goOn(signal);
      if (asked.is === 'answered' || asked.is === 'failed') return asked;
      const nobody = nobodyIn(asked);
      within = nobody === undefined ? ASKS_FOR : LOOKS_FOR;
      if (nobody === undefined) {
        nobodySince = undefined;
        continue;
      }
      nobodySince ??= now();
      // Turned off, or too old to talk to: waiting changes neither.
      if (nobody === 'refused' || nobody === 'older' || now() - nobodySince > NOBODY_FOR) {
        throw failure(nobody);
      }
      // Nobody at the door says so at once.
      if (asked.is === 'closed') await wait(500);
    }
  }

  async function ask(request: Request, schema?: object): Promise<Answer & { is: 'answered' }> {
    const asked: Ask = {
      id: crypto.randomUUID(),
      text: wordsOf(request.messages),
      ...(schema && { schema }),
    };
    const answer = await answerTo(asked, request.signal).catch((error: unknown) => {
      // Nobody waits for it here any more, so Claude isn't to spend the plan on it.
      void door.cancel(asked.id);
      throw error;
    });
    if (answer.is === 'answered') return answer;
    throw answer.why === 'shape'
      ? new ProviderError('invalid-output', 'Claude answered twice in the wrong shape.')
      : failure('passed-over');
  }

  const text = async (request: Request) => {
    const answer = await ask(request);
    return { text: 'text' in answer ? answer.text : '', model: DESKTOP_MODEL };
  };
  return {
    id,
    ref: { kind: 'desktop' },
    capabilities,
    text,
    async structured(request) {
      const answer = await ask(request, schemaFor(request.schema));
      const parsed = request.schema.safeParse('value' in answer ? answer.value : undefined);
      if (!parsed.success) {
        throw new ProviderError('invalid-output', `The answer didn’t match ${request.name}.`);
      }
      return { value: parsed.data, model: DESKTOP_MODEL };
    },
    async *stream(request): AsyncGenerator<StreamEvent> {
      const { text: whole, model } = await text(request);
      yield { type: 'text', text: whole };
      yield { type: 'done', model };
    },
  };
}

const TURNS = { user: 'They said', assistant: 'You answered' } as const;

/** A request as one text: what fillfree asks for first, then what it's about, turn by turn. */
function wordsOf(messages: readonly Message[]): string {
  const system = messages.flatMap(({ role, content }) => (role === 'system' ? [content] : []));
  const turns = messages.flatMap(({ role, content }) =>
    role === 'system' ? [] : [{ role, content }],
  );
  return [
    ...system,
    ...turns.map(({ role, content }) =>
      turns.length === 1 ? content : `${TURNS[role]}:\n${content}`,
    ),
  ].join('\n\n');
}
