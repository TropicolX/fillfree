import { misfit } from './shape.ts';

/** What fillfree asks: the words, and the shape the answer is to have, where it's to have one. */
export interface Ask {
  /** fillfree's own id for it, so the same one asked again is never written twice. */
  id: string;
  text: string;
  /** A JSON Schema, where the answer is a value and not words. */
  schema?: unknown;
}

export type Answer =
  | { is: 'answered'; text: string }
  | { is: 'answered'; value: unknown }
  /** Given twice and not answered, or answered twice in the wrong shape. */
  | { is: 'failed'; why: 'unanswered' | 'shape' };

/**
 * How Claude stands, as far as can be told from here:
 * - `waiting`: it's asking for the next one;
 * - `writing`: it has one, and is at it, whether or not anyone still waits for that one;
 * - `between`: neither, but it was heard from a moment ago, as between one round and the next;
 * - `stopped`: it has had one for too long, as where a plan's limit was reached partway;
 * - `away`: nobody's asking.
 */
export type Standing = 'waiting' | 'writing' | 'between' | 'stopped' | 'away';

/** What `save` says back: the words for Claude, and whether it's to try again. */
export interface Saved {
  words: string;
  again: boolean;
}

/** How often one is given before it's let go: each giving is a request on the person's own plan. */
const MOST_TRIES = 2;
/** How long one may take. Past it, another session that's waiting may have it. */
const MOST_TIME = 90_000;
/** How long a session that isn't asking still counts as there: one round ends, the next starts. */
const STILL_THERE = 45_000;
/** How long one is kept with nobody asking after it, before it's taken as given up. */
const LEFT_AFTER = 40_000;
/** How long an answer waits for fillfree to come for it. */
const KEPT_FOR = 120_000;
/**
 * How many answers make a round. Claude starts the next with a fresh conversation, so no question is
 * sent along with all the ones before it. That takes some seconds, so a round goes on past its end
 * while there's one waiting, up to the most it may be.
 */
const ROUND = 8;
const LONGEST_ROUND = 30;

export const ROUND_OVER = 'That’s all for this round. End now with the one word “Done”.';
const ASKED_ALREADY =
  'You’re already waiting for the next request, in an earlier call. Don’t call this again: end your turn, and you’ll be told when it comes.';

interface Open extends Ask {
  state: 'queued' | 'given' | 'over';
  tries: number;
  holder?: string;
  givenAt: number;
  answer?: Answer;
  /** When fillfree last asked after it, or its answer came. */
  askedAt: number;
  /** fillfree's own waits for it, each told once. */
  told: Set<() => void>;
}

interface Waiter {
  holder: string;
  give: (words: string) => void;
}

/**
 * What fillfree has asked and Claude hasn't answered, in the order asked. All of it is in memory
 * and nowhere else: nothing here is ever written to a file or a log.
 */
export class Hub {
  private readonly open = new Map<string, Open>();
  private readonly waiters: Waiter[] = [];
  private readonly answered = new Map<string, number>();
  /**
   * The sessions that were given one and haven't been heard from since, and when that was. Kept
   * apart from the questions: one that's stopped or left is gone at once, and the session is still
   * at it.
   */
  private readonly atWork = new Map<string, number>();
  private heardAt = Number.NEGATIVE_INFINITY;
  private turnedAway = Number.NEGATIVE_INFINITY;
  private readonly now: () => number;

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  /**
   * fillfree's question, or the same one again: its answer, or nothing where none has come in
   * `within`. fillfree asks again until one does, so a question outlives this program and the
   * connection to it, and one nobody asks after any more is let go.
   */
  async ask(ask: Ask, within: number, signal?: AbortSignal): Promise<Answer | undefined> {
    const open = this.open.get(ask.id) ?? this.queue(ask);
    open.askedAt = this.now();
    this.feed();
    if (open.answer === undefined && signal?.aborted !== true)
      await this.toldOf(open, within, signal);
    open.askedAt = this.now();
    // Taken: it's theirs now, and nothing of it is kept.
    if (open.answer !== undefined && signal?.aborted !== true) this.open.delete(ask.id);
    return open.answer;
  }

  /** The person stopped it: an answer that comes after is dropped. */
  cancel(id: string): void {
    this.open.delete(id);
  }

  /** The next question, for the session `holder`; nothing where the wait for it was ended. */
  async next(holder: string, signal: AbortSignal): Promise<string | undefined> {
    this.heard(holder);
    if (this.isRoundOver(holder)) {
      this.answered.delete(holder);
      return ROUND_OVER;
    }
    if (this.waiters.some((each) => each.holder === holder)) return ASKED_ALREADY;
    return new Promise((resolve) => {
      const waiter = { holder, give: resolve };
      this.waiters.push(waiter);
      signal.addEventListener(
        'abort',
        () => {
          const at = this.waiters.indexOf(waiter);
          if (at !== -1) {
            this.waiters.splice(at, 1);
            // Stopped in Claude, or closed: nobody's there now.
            this.heardAt = Number.NEGATIVE_INFINITY;
          }
          resolve(undefined);
        },
        { once: true },
      );
      this.feed();
    });
  }

  /** Claude's answer to one. */
  save(holder: string, id: string, given: { text?: unknown; value?: unknown }): Saved {
    this.heard(holder);
    const open = this.open.get(id);
    if (open?.state !== 'given') {
      return {
        words: 'That request is over, so nothing was kept. Call next_request.',
        again: false,
      };
    }
    const answer = answerIn(open, given);
    if ('wrong' in answer) {
      if (open.tries >= MOST_TRIES) {
        this.end(open, { is: 'failed', why: 'shape' });
        return {
          words: 'That didn’t fit either, so this request is over. Call next_request.',
          again: false,
        };
      }
      open.tries += 1;
      this.atWork.set(holder, this.now());
      return { words: `That doesn’t fit: ${answer.wrong}. Save it again, put right.`, again: true };
    }
    this.answered.set(holder, (this.answered.get(holder) ?? 0) + 1);
    this.end(open, answer);
    // One that's waiting already goes along with the word, which saves Claude a turn.
    const after = this.isRoundOver(holder) ? undefined : this.pick(holder);
    return {
      words:
        after === undefined
          ? 'Saved. Call next_request now.'
          : `Saved. Here’s the next one.\n\n${this.giveTo(holder, after)}`,
      again: false,
    };
  }

  /** A session that ended: what it had and didn't answer is for the next one. */
  left(holder: string): void {
    this.answered.delete(holder);
    this.atWork.delete(holder);
    for (const open of this.stillAsked()) {
      if (open.state !== 'given' || open.holder !== holder) continue;
      if (open.tries < MOST_TRIES) open.state = 'queued';
      else this.end(open, { is: 'failed', why: 'unanswered' });
    }
    this.feed();
  }

  /** How Claude stands. */
  standing(): Standing {
    if (this.waiters.length > 0) return 'waiting';
    const since = [...this.atWork.values()];
    if (since.some((at) => this.now() - at < MOST_TIME)) return 'writing';
    if (this.now() - this.heardAt < STILL_THERE) return 'between';
    return since.length > 0 ? 'stopped' : 'away';
  }

  /**
   * Whether a session that's about to start is one too many, as another is there already: it would
   * only use the person's plan. One that's waiting is there for certain. One that's writing, or
   * between two rounds, may have been stopped since, so a start that's tried again goes through.
   */
  isOneTooMany(): boolean {
    const standing = this.standing();
    if (standing === 'waiting') return true;
    if (standing === 'away' || standing === 'stopped') return false;
    const isTriedAgain = this.now() - this.turnedAway < MOST_TIME;
    this.turnedAway = this.now();
    return !isTriedAgain;
  }

  /** Ends every wait of Claude's, as where fillfree was turned off. */
  close(words: string): void {
    for (const { give } of this.waiters.splice(0)) give(words);
    this.open.clear();
  }

  /** A session has called: it isn't at one any more, and one that went quiet long ago is past. */
  private heard(holder: string): void {
    this.heardAt = this.now();
    for (const [each, at] of this.atWork) {
      if (each === holder || this.now() - at >= MOST_TIME) this.atWork.delete(each);
    }
  }

  private queue(ask: Ask): Open {
    const open: Open = {
      ...ask,
      state: 'queued',
      tries: 0,
      givenAt: 0,
      askedAt: this.now(),
      told: new Set(),
    };
    this.open.set(ask.id, open);
    return open;
  }

  private end(open: Open, answer: Answer): void {
    open.state = 'over';
    open.answer = answer;
    open.askedAt = this.now();
    for (const tell of open.told) tell();
  }

  /** Waits till one is over, or `within` has gone by, or whoever asked has gone. */
  private toldOf(open: Open, within: number, signal?: AbortSignal): Promise<void> {
    return new Promise((resolve) => {
      const tell = () => {
        clearTimeout(timer);
        open.told.delete(tell);
        signal?.removeEventListener('abort', tell);
        resolve();
      };
      const timer = setTimeout(tell, within);
      open.told.add(tell);
      signal?.addEventListener('abort', tell, { once: true });
    });
  }

  /**
   * The ones somebody still asks after, in order. What's been left goes first: one nobody asks
   * after, and an answer nobody came for.
   */
  private stillAsked(): Open[] {
    for (const open of this.open.values()) {
      const kept = open.answer === undefined ? LEFT_AFTER : KEPT_FOR;
      if (open.told.size === 0 && this.now() - open.askedAt > kept) this.open.delete(open.id);
    }
    return [...this.open.values()];
  }

  private isRoundOver(holder: string): boolean {
    const round = this.answered.get(holder) ?? 0;
    return round >= LONGEST_ROUND || (round >= ROUND && !this.isWaitedFor());
  }

  private isWaitedFor(): boolean {
    return this.stillAsked().some(({ state }) => state === 'queued');
  }

  /** Gives what's waiting to whoever's waiting for it. */
  private feed(): void {
    for (const waiter of [...this.waiters]) {
      const open = this.pick(waiter.holder);
      if (open === undefined) continue;
      this.waiters.splice(this.waiters.indexOf(waiter), 1);
      waiter.give(this.giveTo(waiter.holder, open));
    }
  }

  private giveTo(holder: string, open: Open): string {
    open.state = 'given';
    open.holder = holder;
    open.givenAt = this.now();
    open.tries += 1;
    this.atWork.set(holder, open.givenAt);
    return wordsFor(open);
  }

  /**
   * The next one for a session. What it was given and never answered comes first: Claude Code puts
   * messages of its own between turns, and a question can be passed over for one. Then the next in
   * line, or one another session has had for too long.
   */
  private pick(holder: string): Open | undefined {
    const asked = this.stillAsked();
    for (const open of asked) {
      const isPassedOver =
        open.state === 'given' && (open.holder === holder || this.now() - open.givenAt > MOST_TIME);
      if (!isPassedOver) continue;
      if (open.tries < MOST_TRIES) return open;
      this.end(open, { is: 'failed', why: 'unanswered' });
    }
    return asked.find(({ state }) => state === 'queued');
  }
}

/** One question as Claude reads it: what's asked, then how to save the answer. */
function wordsFor({ id, text, schema }: Ask): string {
  const how =
    schema === undefined
      ? `Write the answer, then call save_answer with id "${id}" and the answer as "text".`
      : `Work out the answer, then call save_answer with id "${id}" and the answer as "value", a JSON object that matches this JSON Schema:\n${JSON.stringify(schema)}`;
  return `Request ${id}.\n\n${text}\n\n${how}`;
}

/** What was saved, as the answer it's meant to be, or what's wrong with it. */
function answerIn(
  { schema }: Ask,
  { text, value }: { text?: unknown; value?: unknown },
): Answer | { wrong: string } {
  if (schema === undefined) {
    return typeof text === 'string' && text.trim() !== ''
      ? { is: 'answered', text }
      : { wrong: 'the answer goes in "text"' };
  }
  // Given as the JSON's own text, now and then, and in the wrong one of the two.
  const given = asJson(value ?? text);
  const wrong = misfit(given, schema);
  return wrong === undefined ? { is: 'answered', value: given } : { wrong };
}

function asJson(given: unknown): unknown {
  if (typeof given !== 'string') return given;
  try {
    return JSON.parse(given);
  } catch {
    return given;
  }
}
