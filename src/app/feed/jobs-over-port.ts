import type { FitAgainst } from '../../jobs/fit/against';
import { fitter } from '../../jobs/fit/fit';
import type { AskedJobs, ReadOf } from './asked-jobs';
import type { FitInUse } from './fit-scores';
import type { ReadAs, ReadJobs } from './read-jobs';

/*
 * The jobs read and asked in a thread of their own (DESIGN 7, "Every job there is"), so the page is
 * never held up while hundreds of thousands of them are gone over: the page's end, which asks as if
 * they were in the page (`AskedJobs`), and theirs, which answers.
 */

/** What's asked of the jobs once they're read, and what with. */
type Asks = {
  [What in Exclude<keyof AskedJobs, 'read' | 'subscribe' | 'version' | 'hasOrder' | 'workOut'>]: {
    what: What;
    with: Parameters<AskedJobs[What]>;
  };
};
type Ask = Asks[keyof Asks];

/** What the page sends. Each has a number of its own, and jobs go by that of what they were read for. */
type Sent =
  | { is: 'read'; id: number; since: number; lastly: boolean; fit: SentFit | undefined }
  /** Which jobs the ones read take the place of, as `whichNow` asks. */
  | { is: 'before'; id: number; of: number | undefined }
  | { is: 'ask'; id: number; of: number; ask: Ask }
  | { is: 'workOut'; id: number; of: number }
  /** What was asked for by this number is no longer wanted. */
  | { is: 'stop'; id: number }
  /** The page has let go of the jobs read for this number. */
  | { is: 'gone'; id: number };

/** What's sent back. */
type SentBack =
  | { is: 'answer'; id: number; answer: unknown }
  | { is: 'failed'; id: number; error: unknown }
  /** The jobs asked for by this number have been read: which are shown now? */
  | { is: 'whichNow'; id: number }
  /** What's known of some jobs, as there's more of it. */
  | { is: 'told'; of: number; known: Known };

/** What the page knows of jobs without asking. */
interface Known {
  times: number;
  hasOrder: boolean;
}

/** The fit against a profile, by a number while the scores worked out by it are still right. */
interface SentFit {
  of: number;
  against: FitAgainst;
}

/** One end of the way between the two: a worker, a worker's own end, or a port. */
export interface End {
  postMessage: (message: unknown) => void;
  onmessage: ((event: MessageEvent) => unknown) | null;
}

/** Jobs that are in the other thread, as the page asks of them. */
class JobsThere implements AskedJobs {
  private readonly listeners = new Set<() => void>();
  readonly all;
  readonly page;
  readonly freshFor;
  readonly jobAt;
  readonly atCompanyOf;
  readonly become;
  readonly newBeside;

  constructor(
    readonly of: number,
    readonly read: ReadOf,
    private known: Known,
    readonly workOut: AskedJobs['workOut'],
    asker: <What extends keyof Asks>(what: What) => AskedJobs[What],
  ) {
    this.all = asker('all');
    this.page = asker('page');
    this.freshFor = asker('freshFor');
    this.jobAt = asker('jobAt');
    this.atCompanyOf = asker('atCompanyOf');
    this.become = asker('become');
    this.newBeside = asker('newBeside');
  }

  told(known: Known) {
    this.known = known;
    for (const listener of this.listeners) listener();
  }

  readonly subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  readonly version = () => this.known.times;
  readonly hasOrder = () => this.known.hasOrder;
}

/** Someone waiting for an answer. */
interface Waiting {
  answer: (answer: unknown) => void;
  fail: (error: unknown) => void;
  before?: ReadAs['before'];
}

/**
 * Reads the jobs in another thread, which is started as they're first read. Where it breaks, whatever
 * was asked of it fails, and the next read starts another.
 */
export function jobsOver(start: (broke: (error: unknown) => void) => End): ReadJobs {
  let last = 0;
  const next = () => (last += 1);
  const fits = new WeakMap<FitInUse, number>();
  const fitOf = (fit: FitInUse | undefined): SentFit | undefined => {
    if (fit?.against === undefined) return undefined;
    const of = fits.get(fit) ?? next();
    fits.set(fit, of);
    return { of, against: fit.against };
  };

  const begin = (broke: () => void): ReadJobs => {
    const waiting = new Map<number, Waiting>();
    // Held by the page alone, so the other thread is told once it holds them no longer.
    const there = new Map<number, WeakRef<JobsThere>>();
    let failed: { error: unknown } | undefined;
    const end = start((error) => {
      // One can break again, and another may have taken its place by then.
      if (failed !== undefined) return;
      failed = { error };
      broke();
      for (const { fail } of waiting.values()) fail(error);
      waiting.clear();
    });
    const send = (message: Sent) => {
      end.postMessage(message);
    };
    const gone = new FinalizationRegistry<number>((id) => {
      there.delete(id);
      send({ is: 'gone', id });
    });
    const asked = (message: Sent, before?: ReadAs['before']): Promise<unknown> =>
      new Promise((answer, fail) => {
        if (failed !== undefined) throw failed.error;
        send(message);
        waiting.set(message.id, { answer, fail, before });
      });
    const settled = (id: number) => {
      const one = waiting.get(id);
      waiting.delete(id);
      return one;
    };
    const sayWhich = async (id: number) => {
      let of: number | undefined;
      try {
        const shown = await waiting.get(id)?.before?.();
        of = shown instanceof JobsThere ? shown.of : undefined;
      } catch (error) {
        settled(id)?.fail(error);
      }
      // Even where that failed, as they're waiting for it there.
      send({ is: 'before', id, of });
    };
    end.onmessage = ({ data }: MessageEvent<SentBack>) => {
      switch (data.is) {
        case 'answer':
          settled(data.id)?.answer(data.answer);
          break;
        case 'failed':
          settled(data.id)?.fail(data.error);
          break;
        case 'whichNow':
          void sayWhich(data.id);
          break;
        case 'told':
          there.get(data.of)?.deref()?.told(data.known);
          break;
      }
    };

    return async ({ since, fit, before, lastly = false }) => {
      const of = next();
      const { read, known } = (await asked(
        { is: 'read', id: of, since, lastly, fit: fitOf(fit) },
        before,
      )) as { read: ReadOf; known: Known };
      const workOut = async (signal: AbortSignal) => {
        if (signal.aborted) return;
        const id = next();
        const stop = () => {
          send({ is: 'stop', id });
        };
        signal.addEventListener('abort', stop);
        await asked({ is: 'workOut', id, of }).finally(() => {
          signal.removeEventListener('abort', stop);
        });
      };
      const jobs = new JobsThere(of, read, known, workOut, (what) => {
        const ask = (...args: unknown[]) =>
          asked({ is: 'ask', id: next(), of, ask: { what, with: args } as unknown as Ask });
        return ask as AskedJobs[typeof what];
      });
      there.set(of, new WeakRef(jobs));
      gone.register(jobs, of);
      return jobs;
    };
  };

  let reading: ReadJobs | undefined;
  return (as) => {
    reading ??= begin(() => {
      reading = undefined;
    });
    return reading(as);
  };
}

const knownOf = (jobs: AskedJobs): Known => ({ times: jobs.version(), hasOrder: jobs.hasOrder() });

function answerTo(jobs: AskedJobs, ask: Ask): Promise<unknown> {
  switch (ask.what) {
    case 'all':
      return jobs.all();
    case 'page':
      return jobs.page(...ask.with);
    case 'freshFor':
      return jobs.freshFor(...ask.with);
    case 'jobAt':
      return jobs.jobAt(...ask.with);
    case 'atCompanyOf':
      return jobs.atCompanyOf(...ask.with);
    case 'become':
      return jobs.become(...ask.with);
    case 'newBeside':
      return jobs.newBeside();
  }
}

/** Answers what the page asks (`jobsOver`), with jobs as `read` reads them. */
export function answerJobs(end: End, read: ReadJobs): void {
  const here = new Map<number, { jobs: AskedJobs; leave: () => void }>();
  const working = new Map<number, AbortController>();
  const befores = new Map<number, (of: number | undefined) => void>();
  const send = (message: SentBack) => {
    end.postMessage(message);
  };

  let lastFit: { of: number; from: string; fit: FitInUse | undefined } | undefined;
  /**
   * The fit a number stands for: the same one while the number is, as its scores are kept by it. It
   * measures by the one before where that's against the same, as the board's fits are kept by that.
   */
  const fitOf = ({ of, against }: SentFit): FitInUse | undefined => {
    if (lastFit?.of === of) return lastFit.fit;
    const from = JSON.stringify(against);
    const measure = lastFit?.from === from ? lastFit.fit?.of : fitter(against);
    const same = lastFit?.from === from ? lastFit.fit?.against : undefined;
    const fit = measure && { of: measure, against: same ?? against };
    lastFit = { of, from, fit };
    return fit;
  };

  const readFor = async ({ id, since, lastly, fit }: Extract<Sent, { is: 'read' }>) => {
    const jobs = await read({
      ...{ since, lastly, fit: fit && fitOf(fit) },
      before: async () => {
        const of = await new Promise<number | undefined>((tell) => {
          befores.set(id, tell);
          send({ is: 'whichNow', id });
        });
        befores.delete(id);
        return of === undefined ? undefined : here.get(of)?.jobs;
      },
    });
    const leave = jobs.subscribe(() => {
      send({ is: 'told', of: id, known: knownOf(jobs) });
    });
    here.set(id, { jobs, leave });
    return { read: jobs.read, known: knownOf(jobs) };
  };

  const workOut = async (id: number, of: number) => {
    const gone = new AbortController();
    working.set(id, gone);
    await jobsOf(of).workOut(gone.signal);
    working.delete(id);
  };

  const jobsOf = (of: number): AskedJobs => {
    const its = here.get(of);
    if (its === undefined) throw new Error('These jobs aren’t here any more.');
    return its.jobs;
  };

  const answer = async (id: number, asked: () => Promise<unknown>) => {
    try {
      send({ is: 'answer', id, answer: await asked() });
    } catch (error) {
      send({ is: 'failed', id, error });
    }
  };

  end.onmessage = ({ data }: MessageEvent<Sent>) => {
    switch (data.is) {
      case 'read':
        void answer(data.id, () => readFor(data));
        break;
      case 'before':
        befores.get(data.id)?.(data.of);
        break;
      case 'ask':
        void answer(data.id, async () => answerTo(jobsOf(data.of), data.ask));
        break;
      case 'workOut':
        void answer(data.id, () => workOut(data.id, data.of));
        break;
      case 'stop':
        working.get(data.id)?.abort();
        break;
      case 'gone':
        here.get(data.id)?.leave();
        here.delete(data.id);
        break;
    }
  };
}
