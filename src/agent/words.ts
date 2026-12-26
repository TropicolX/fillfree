import type { AgentElement } from './action';
import type { RunEvent } from './loop';
import { cutAtWord } from '../lib/text';
import { oneLine } from './view';

/*
 * What the person is shown of the agent's run as it goes (SPEC 4.9, DESIGN 8's fourth moment): a
 * line in the panel's activity log for each thing it does, and the ring on the page round what
 * it's acting on. In fillfree's voice, about the person's things from their side ("Filled “Why
 * Northwind?”"), and never an element ID, a selector or a tool's name (DESIGN 3): those stay
 * inside the harness.
 */

/** A line in the activity log, as `ActivityLog` draws one: in progress, or done. */
export interface RunLine {
  icon: 'done' | 'writing' | 'looking';
  text: string;
  /** What went in, quoted, where that helps. */
  detail?: string;
}

/** The longest a label or a value is shown in a line, in characters. */
const LONGEST = 60;
/** The longest its AI's reason for stopping is, as the status line shows one where it's the end. */
const LONGEST_REASON = 160;

const cut = (words: string) => cutAtWord(oneLine(words), LONGEST);

/** What an element is called in a line: its label, quoted. */
const named = (element: AgentElement | undefined) =>
  element === undefined || oneLine(element.label) === '' ? 'a field' : `“${cut(element.label)}”`;

/** A site by its name alone, never the rest of its address. */
const siteOf = (url: string) => (URL.canParse(url) ? new URL(url).hostname : 'another page');

/** What the log tells a line at a time: what code fills is told in groups, as a fill's log is. */
type Told = Exclude<RunEvent, { is: 'code' }>;

/**
 * The activity log's line for something the run did, or nothing for what the person needn't
 * watch: a scroll, or an action that didn't take, which the model is told and tries otherwise.
 */
export function lineOf(event: Told): RunLine | undefined {
  if (event.is === 'looking') return { icon: 'looking', text: 'Looking at what’s left' };
  if (event.is === 'drafted') {
    const answers = event.filled === 1 ? 'answer' : 'answers';
    return {
      icon: 'done',
      text: `Wrote ${String(event.filled)} ${answers} from what you’ve told fillfree`,
    };
  }
  if (event.is === 'picked') {
    const answers = event.filled === 1 ? 'answer' : 'answers';
    return { icon: 'done', text: `Chose ${String(event.filled)} ${answers} from your resume` };
  }
  if (event.is === 'stopped') {
    const reason = cutAtWord(oneLine(event.reason), LONGEST_REASON);
    return { icon: 'done', text: 'Your AI stopped here', detail: `“${reason}”` };
  }
  const { action, element } = event;
  if (event.is === 'doing') {
    switch (action.action) {
      case 'fill':
        return { icon: 'writing', text: `Writing ${named(element)}` };
      case 'click':
        return { icon: 'writing', text: `Pressing ${named(element)}` };
      case 'go_to':
        return { icon: 'writing', text: `Opening ${siteOf(action.url)}` };
      case 'scroll':
        return undefined;
    }
  }
  if (!event.outcome.done) return undefined;
  switch (action.action) {
    case 'fill':
      return {
        icon: 'done',
        text: `Filled ${named(element)}`,
        // Quoted, as their answers are wherever fillfree shows one; none where it left it empty.
        ...(oneLine(action.value) === '' ? {} : { detail: `“${cut(action.value)}”` }),
      };
    case 'click':
      return { icon: 'done', text: `Pressed ${named(element)}` };
    case 'go_to':
      return { icon: 'done', text: `Opened ${siteOf(action.url)}` };
    case 'scroll':
      return undefined;
  }
}

/** What the ring on the page goes round as the run acts: a field filling, or a button pressing. */
export function actingOf(
  event: RunEvent,
): { id: string; doing: 'filling' | 'pressing' } | undefined {
  if (event.is !== 'doing') return undefined;
  if (event.action.action === 'fill') return { id: event.action.id, doing: 'filling' };
  if (event.action.action === 'click') return { id: event.action.id, doing: 'pressing' };
  return undefined;
}
