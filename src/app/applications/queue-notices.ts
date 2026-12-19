import { oneLine } from '../../agent/view';
import type { QueueItem } from '../../queue/item';
import type { Notice } from '../panel/agent-notice';
import { clockTime } from '../clock';
import { queueWords } from './queue-words';
import { figure } from '../../lib/written-in';

/*
 * What the queue tells the person outside the page (SPEC 4.9): each application that
 * pauses for them, as it does, and one notification that sums the queue up once it's done. An
 * application that finishes, sent or ready for their own submit, sends none of its own: the
 * summing up counts it. Each says what its row on the Applications page says.
 */

/** The longest an application's name is in a notification's title, in characters. */
const LONGEST = 60;

const named = (title: string) => {
  const name = oneLine(title);
  return name.length > LONGEST ? `${name.slice(0, LONGEST - 1).trimEnd()}…` : name;
};

/** A paused application's notification, where it needs the person; none for one ready to submit. */
export function pauseNotice(item: QueueItem, now: number): Notice | undefined {
  const { group, words } = queueWords(item, now);
  if (group !== 'needs-you' || words === undefined) return undefined;
  return { title: named(item.title) || 'Your application', message: words };
}

/**
 * The queue's one notification as it's held, every free AI's allowance used up (SPEC 4.9's
 * "Running out"), with when it carries on by itself.
 */
export const heldNotice = (until: number): Notice => ({
  title: 'Your queue is waiting',
  message: `Your free AIs have used up today’s allowance. It carries on at ${clockTime(until)}.`,
});

/** "1 needs you", "2 need you": a count and its words, the verb agreeing. */
const counted = (count: number, one: string, more: string) =>
  `${figure(count)} ${count === 1 ? one : more}`;

/**
 * The queue's one notification once it's done, from the applications it worked on this time:
 * what went, what waits for the person's own submit, what needs them, and what was skipped, and
 * why. None where it worked on nothing.
 */
export function doneNotice(items: readonly QueueItem[]): Notice | undefined {
  const count = (test: (item: QueueItem) => boolean) => items.filter(test).length;
  const sent = count(
    ({ state, why }) => state === 'ended' && (why === 'sent' || why === 'you-sent'),
  );
  const ready = count((item) => item.state === 'paused' && queueWords(item, 0).group === 'ready');
  const needs = count(
    (item) => item.state === 'paused' && queueWords(item, 0).group === 'needs-you',
  );
  const linkedIn = count(({ state, why }) => state === 'ended' && why === 'refused');
  // A site they didn't allow skips it too (SPEC 2.7).
  const skipped = count(
    ({ state, why }) => state === 'ended' && (why === 'skipped' || why === 'not-allowed'),
  );
  const said = [
    sent > 0 ? `${figure(sent)} sent.` : '',
    ready > 0 ? `${counted(ready, 'is', 'are')} ready for you to submit.` : '',
    needs > 0 ? `${counted(needs, 'needs', 'need')} you.` : '',
    skipped > 0 ? `You skipped ${figure(skipped)}.` : '',
    linkedIn > 0
      ? `${counted(linkedIn, 'LinkedIn job', 'LinkedIn jobs')} skipped: LinkedIn jobs stay hands-on.`
      : '',
  ].filter((part) => part !== '');
  return said.length === 0 ? undefined : { title: 'Your queue is done', message: said.join(' ') };
}
