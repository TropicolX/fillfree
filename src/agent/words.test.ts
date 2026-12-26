import { describe, expect, it } from 'vitest';
import type { AgentElement } from './action';
import { actingOf, lineOf } from './words';

/* What the person is shown of the agent's run: a log line for each thing done, and the ring. */

const WHY: AgentElement = { id: 'e7', role: 'longText', label: 'Why Northwind?' };
const NEXT: AgentElement = { id: 'e12', role: 'button', label: 'Next' };
const fill = { action: 'fill' as const, id: 'e7', value: 'The routes.' };
const press = { action: 'click' as const, id: 'e12' };
const DONE = { done: true as const };

describe('the activity log’s lines for the agent', () => {
  it('says what it does by each element’s label, from the person’s side, and never its ID', () => {
    const lines = [
      lineOf({ is: 'drafted', filled: 2 }),
      lineOf({ is: 'drafted', filled: 1 }),
      lineOf({ is: 'picked', filled: 3 }),
      lineOf({ is: 'picked', filled: 1 }),
      lineOf({ is: 'looking' }),
      lineOf({ is: 'doing', action: fill, element: WHY }),
      lineOf({ is: 'done', action: fill, element: WHY, outcome: DONE }),
      lineOf({ is: 'doing', action: press, element: NEXT }),
      lineOf({ is: 'done', action: press, element: NEXT, outcome: DONE }),
      lineOf({ is: 'doing', action: { action: 'go_to', url: 'https://jobs.lever.co/a/b?c=d' } }),
    ];

    expect(lines).toEqual([
      { icon: 'done', text: 'Wrote 2 answers from what you’ve told fillfree' },
      { icon: 'done', text: 'Wrote 1 answer from what you’ve told fillfree' },
      { icon: 'done', text: 'Chose 3 answers from your resume' },
      { icon: 'done', text: 'Chose 1 answer from your resume' },
      { icon: 'looking', text: 'Looking at what’s left' },
      { icon: 'writing', text: 'Writing “Why Northwind?”' },
      { icon: 'done', text: 'Filled “Why Northwind?”', detail: '“The routes.”' },
      { icon: 'writing', text: 'Pressing “Next”' },
      { icon: 'done', text: 'Pressed “Next”' },
      { icon: 'writing', text: 'Opening jobs.lever.co' },
    ]);
    expect(JSON.stringify(lines)).not.toMatch(/\be\d+\b/);
  });

  it('says why its AI stopped in the AI’s own words, quoted, where the run ends as its form does', () => {
    expect(lineOf({ is: 'stopped', reason: 'The posting\nhas closed.' })).toEqual({
      icon: 'done',
      text: 'Your AI stopped here',
      detail: '“The posting has closed.”',
    });
    const long = lineOf({ is: 'stopped', reason: 'All done. '.repeat(40) });
    expect(long?.detail?.length).toBeLessThanOrEqual(162);
    expect(long?.detail).toMatch(/…”$/);
  });

  it('shows nothing of a scroll or of what didn’t take, and cuts what’s long to one short line', () => {
    const long: AgentElement = { ...WHY, label: `Tell us about a time\nyou ${'led '.repeat(30)}` };
    const scroll = { action: 'scroll' as const, direction: 'down' as const };
    const events: Parameters<typeof lineOf>[0][] = [
      { is: 'doing', action: scroll },
      { is: 'done', action: scroll, outcome: DONE },
      { is: 'done', action: fill, element: WHY, outcome: { done: false, why: 'no' } },
    ];

    expect(events.map(lineOf)).toEqual([undefined, undefined, undefined]);
    const line = lineOf({ is: 'doing', action: fill, element: long });
    expect(line?.text).toMatch(/^Writing “Tell us about a time you led led .*…”$/);
    expect(line?.text.length).toBeLessThanOrEqual('Writing “”'.length + 60);
    expect(lineOf({ is: 'doing', action: fill })?.text).toBe('Writing a field');
  });

  it('quotes what went in, cut to one short line at a word’s end, and shows nothing where it left a field empty', () => {
    const filled = (value: string) =>
      lineOf({ is: 'done', action: { ...fill, value }, element: WHY, outcome: DONE });

    expect(filled(`The routes\nand the ${'night crew '.repeat(10)}`)?.detail).toMatch(
      /^“The routes and the night crew .*…”$/,
    );
    expect(
      filled('I grew up by the harbour and spent three summers crewing the ferries')?.detail,
    ).toBe('“I grew up by the harbour and spent three summers crewing…”');
    expect(filled(' \n ')).toEqual({ icon: 'done', text: 'Filled “Why Northwind?”' });
  });
});

describe('the ring on the page as the agent acts', () => {
  it('goes round a field it’s filling or a button it’s pressing, and nothing else', () => {
    expect(actingOf({ is: 'doing', action: fill, element: WHY })).toEqual({
      id: 'e7',
      doing: 'filling',
    });
    expect(actingOf({ is: 'doing', action: press, element: NEXT })).toEqual({
      id: 'e12',
      doing: 'pressing',
    });
    expect(actingOf({ is: 'done', action: press, element: NEXT, outcome: DONE })).toBeUndefined();
    expect(
      actingOf({ is: 'doing', action: { action: 'scroll', direction: 'up' } }),
    ).toBeUndefined();
    expect(actingOf({ is: 'code', topic: 'email', from: 'profile' })).toBeUndefined();
    expect(actingOf({ is: 'looking' })).toBeUndefined();
  });
});
