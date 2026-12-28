import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { AskedJobs } from './asked-jobs';
import { useAnswer } from './use-answer';

/* What's asked of the jobs, as a page draws it: answers given at the test's word. */

let root: Root;
let host: HTMLElement;
beforeEach(() => {
  host = document.createElement('div');
  document.body.append(host);
  root = createRoot(host);
});
afterEach(() => {
  root.unmount();
  document.body.replaceChildren();
});

/** Jobs that only say when they've changed. */
function changing(name: string) {
  let times = 0;
  const heard = new Set<() => void>();
  const jobs = {
    name,
    version: () => times,
    subscribe: (listener: () => void) => {
      heard.add(listener);
      return () => heard.delete(listener);
    },
  } as unknown as AskedJobs & { name: string };
  const change = () => {
    times += 1;
    flushSync(() => {
      for (const each of heard) each();
    });
  };
  return { jobs, change, heard };
}

/** A question that's answered at the test's word, and how often it was asked. */
function question() {
  const given: PromiseWithResolvers<string>[] = [];
  const ask = () => {
    const next = Promise.withResolvers<string>();
    given.push(next);
    return next.promise;
  };
  return { ask, given };
}

type Ask = (jobs: AskedJobs) => Promise<string>;
function Says({ jobs, ask }: { jobs: AskedJobs | undefined; ask: Ask }) {
  const answer = useAnswer(jobs, ask);
  const of = (answer?.jobs as { name?: string } | undefined)?.name;
  return answer === undefined ? 'nothing yet' : `${answer.is} of ${of ?? ''}`;
}
const show = (jobs: AskedJobs | undefined, ask: Ask) => {
  flushSync(() => {
    root.render(createElement(Says, { jobs, ask }));
  });
};
const says = (words: string) =>
  vi.waitFor(() => {
    expect(host.textContent).toBe(words);
  });

it('has the last answer until the next is in, with what it’s the answer to', async () => {
  const [first, second] = [question(), question()];
  const [one, other] = [changing('one'), changing('other')];
  show(undefined, first.ask);
  await says('nothing yet');
  expect(first.given).toHaveLength(0);
  show(one.jobs, first.ask);
  first.given[0]?.resolve('9');
  await says('9 of one');

  show(one.jobs, second.ask);
  expect(host.textContent).toBe('9 of one');
  second.given[0]?.resolve('4');
  await says('4 of one');
  show(other.jobs, second.ask);
  expect(host.textContent).toBe('4 of one');
  second.given[1]?.resolve('5');
  await says('5 of other');
  expect(one.heard.size).toBe(0);
});

it('leaves out an answer that comes once something else has been asked', async () => {
  const [slow, quick] = [question(), question()];
  const { jobs } = changing('one');
  show(jobs, slow.ask);
  show(jobs, quick.ask);
  quick.given[0]?.resolve('new');
  await says('new of one');
  slow.given[0]?.resolve('old');
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(host.textContent).toBe('new of one');
});

it('asks again as more is known of the jobs, and keeps what it has where that fails', async () => {
  const { ask, given } = question();
  const { jobs, change } = changing('one');
  show(jobs, ask);
  given[0]?.resolve('9');
  await says('9 of one');
  change();
  expect(given).toHaveLength(2);
  given[1]?.reject(new Error('gone'));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(host.textContent).toBe('9 of one');
  change();
  given[2]?.resolve('7');
  await says('7 of one');
});
