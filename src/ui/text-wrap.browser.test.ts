import { afterEach, describe, expect, it } from 'vitest';
import { page } from 'vitest/browser';
import './tokens.css';
import './base.css';
import tap from './components/tap-card.module.css';
import told from '../app/panel/told-them.module.css';
import answers from '../app/applications/applications.module.css';
import answer from '../app/applications/application.module.css';
import report from '../app/report/report-page.module.css';
import stories from '../app/stories/stories.module.css';
import posting from '../app/feed/posting.module.css';
import fit from '../app/feed/fit.module.css';
import tailoring from '../app/documents/tailoring-ask.module.css';
import practice from '../app/onboarding/practice-form.module.css';
import step from '../app/onboarding/step.module.css';
import onboarding from '../app/onboarding/onboarding.module.css';
import welcome from '../app/onboarding/welcome-wall.module.css';
import back from '../app/onboarding/welcome-back.module.css';
import connect from './components/connect-card.module.css';
import states from './components/states.module.css';
import log from './components/log.module.css';
import saving from '../app/panel/saving.module.css';
import panelView from '../app/panel/application.module.css';
import card from './components/card.module.css';
import failure from '../errors/failure.module.css';
import totals from '../app/settings/anonymous-totals.module.css';
import { DOT } from '../lib/text';

/* How lines end: short text balanced, running text and what's typed not. */

afterEach(async () => {
  document.body.replaceChildren();
  await page.viewport(414, 896);
});

/** The words of `element`'s text, a list for each line they're drawn on. */
function linesOf(element: Element): string[][] {
  const lines: { top: number; words: string[] }[] = [];
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
    const text = node.textContent ?? '';
    for (const word of text.matchAll(/\S+/gu)) {
      const range = document.createRange();
      range.setStart(node, word.index);
      range.setEnd(node, word.index + word[0].length);
      const { top, height } = range.getBoundingClientRect();
      const line = lines.find((each) => Math.abs(each.top - top) < height / 2);
      if (line === undefined) lines.push({ top, words: [word[0]] });
      else line.words.push(word[0]);
    }
  }
  return lines.sort((a, b) => a.top - b.top).map(({ words }) => words);
}

/** How wide `words` are, set as `element` sets them, on one line. */
function widthOf(element: HTMLElement, words: string): number {
  const probe = element.cloneNode() as HTMLElement;
  probe.textContent = words;
  Object.assign(probe.style, { position: 'absolute', width: 'max-content', whiteSpace: 'nowrap' });
  document.body.append(probe);
  const { width } = probe.getBoundingClientRect();
  probe.remove();
  return width;
}

/**
 * Puts `element` in a box just too narrow for its last `tail` words, so wrapping each line as full
 * as it goes would leave those words alone on a second line.
 */
function justTooNarrow(element: HTMLElement, tail: number): HTMLElement {
  const words = element.textContent.split(' ');
  const host = document.createElement('div');
  host.append(element);
  document.body.append(host);
  const room = Math.ceil(widthOf(element, words.slice(0, -tail).join(' '))) + 1;
  host.style.width = `${String(room)}px`;
  // As full as it goes, the first line keeps all but the tail: one word more doesn't fit.
  expect(widthOf(element, words.slice(0, -tail + 1 || undefined).join(' '))).toBeGreaterThan(room);
  return host;
}

describe('short text', () => {
  it('is balanced, so a caption’s last line isn’t a word or two alone', () => {
    const caption = document.createElement('p');
    caption.className = tap['from'] ?? '';
    caption.textContent =
      'For when the job’s form asks why you want it. The pay stays out of your answer.';
    justTooNarrow(caption, 2);

    const lines = linesOf(caption);
    expect(lines).toHaveLength(2);
    expect(lines.at(-1)?.length).toBeGreaterThan(2);
  });

  it('is balanced in a heading, and in a button’s words, which aren’t paragraphs', () => {
    const heading = document.createElement('h2');
    heading.textContent = 'What draws you to working on the water?';
    justTooNarrow(heading, 1);
    const button = document.createElement('button');
    const words = document.createElement('span');
    words.textContent = 'You took charge when no one else did';
    button.append(words);
    justTooNarrow(button, 1);

    for (const lines of [linesOf(heading), linesOf(button)]) {
      expect(lines).toHaveLength(2);
      expect(lines.at(-1)?.length).toBeGreaterThan(1);
    }
  });
});

describe('running text', () => {
  it('isn’t balanced: a posting, an answer, their AI’s read, a story, an error, a list of sentences and the report wrap as text does', () => {
    // Firefox has no `pretty`, so there it wraps as it would anyway.
    const wanted = CSS.supports('text-wrap', 'pretty') ? 'pretty' : 'auto';
    for (const name of [
      posting['posting'],
      practice['posting'],
      fit['said'],
      tailoring['said'],
      told['said'],
      answers['said'],
      answer['said'],
      stories['words'],
      failure['words'],
      totals['counted'],
      report['preview'],
    ]) {
      const text = document.createElement('p');
      text.className = name ?? '';
      document.body.append(text);
      expect([name, getComputedStyle(text).getPropertyValue('text-wrap-style')]).toEqual([
        name,
        wanted,
      ]);
    }
  });

  it('isn’t balanced in a step’s lead or a way-in card’s line, which run two sentences', async () => {
    const wanted = CSS.supports('text-wrap', 'pretty') ? 'pretty' : 'auto';
    for (const name of [
      step['lead'],
      onboarding['lead'],
      welcome['lead'],
      back['lead'],
      connect['line'],
    ]) {
      const text = document.createElement('p');
      text.className = name ?? '';
      document.body.append(text);
      expect([name, getComputedStyle(text).getPropertyValue('text-wrap-style')]).toEqual([
        name,
        wanted,
      ]);
    }
    // As drawn at a step's measure: the first line runs to it, where balanced it stopped short
    // of it at "Skip" and started the next line at "any".
    await page.viewport(1280, 900);
    const lead = document.createElement('p');
    lead.className = step['lead'] ?? '';
    lead.textContent = 'fillfree never guesses these. Skip any, and it’ll ask when one comes up.';
    document.body.append(lead);
    await document.fonts.ready;
    const [first, ...rest] = linesOf(lead);
    expect(rest.length).toBeGreaterThan(0);
    expect(widthOf(lead, first?.join(' ') ?? '')).toBeGreaterThan(0.85 * lead.clientWidth);
    expect(first).toContain('any,');
  });

  it('isn’t balanced where it’s typed, so lines don’t move under the caret', () => {
    const box = document.createElement('textarea');
    document.body.append(box);
    expect(getComputedStyle(box).getPropertyValue('text-wrap-style')).toBe('auto');
  });
});

describe('a sentence a little over a line long, in a wide box', () => {
  /**
   * `words` in a paragraph of `name`, in a box of `container` `width` pixels wide inside; in the
   * log, as an entry is, with its time beside it.
   */
  const drawn = (container: string, name: string, words: string, width: number) => {
    const inLog = container === log['log'];
    const box = document.createElement(inLog ? 'ol' : 'div');
    box.className = container;
    Object.assign(box.style, { width: `${String(width)}px`, padding: '0', border: '0' });
    const text = document.createElement(inLog ? 'span' : 'p');
    text.className = name;
    text.textContent = words;
    if (inLog) {
      const entry = document.createElement('li');
      entry.className = log['entry'] ?? '';
      const time = document.createElement('span');
      time.className = log['time'] ?? '';
      time.textContent = '11:36 PM';
      entry.append(text, time);
      box.append(entry);
    } else box.append(text);
    document.body.append(box);
    return linesOf(text);
  };
  const SENTENCE = 'On a job page, fillfree reads the form when you ask, and fills it in with you.';
  const TIP = 'To save a job from any site, right-click its page and choose the menu’s item.';
  const ENTRY = 'Filled in “Will you now or in the future require visa sponsorship?”';
  const FROM = 'From your story: The crew was short on the night run and the skipper was stuck.';
  const APPLY =
    'It fills what it knows, answers the rest with your AI, and stops before submitting.';

  it('fills its first line in the brand card, the log, a card’s captions and the apply line where they’re wide, and is balanced where they’re narrow', () => {
    const brand = states['empty'] ?? '';
    for (const [container, name, words, wide, narrow] of [
      [brand, states['emptyText'] ?? '', SENTENCE, 400, 240],
      [brand, saving['menuTip'] ?? '', TIP, 400, 240],
      // The panel at 480px and at 320px, between its gutters.
      [log['log'] ?? '', log['text'] ?? '', ENTRY, 448, 288],
      // The card inside its padding, and the panel's foot, at the same two widths.
      [card['card'] ?? '', card['caption'] ?? '', FROM, 416, 256],
      [panelView['apply'] ?? '', panelView['applyCaption'] ?? '', APPLY, 448, 288],
    ] as const) {
      // Wide: the first line runs on as far as it goes, so the second holds what's left.
      const [first = [], second = []] = drawn(container, name, words, wide);
      expect([words, first.length > second.length * 1.5]).toEqual([words, true]);
      // Narrow: evened out over its lines, none of them a word or two alone.
      const lines = drawn(container, name, words, narrow);
      expect([words, lines.length > 1, Math.min(...lines.map((line) => line.length)) > 2]).toEqual([
        words,
        true,
        true,
      ]);
      document.body.replaceChildren();
    }
  });
});

describe('a dot between two things said in a row', () => {
  /** "Harbour Ferries · Rotterdam, Netherlands", joined by `dot`, in room for its first two words. */
  function where(dot: string): string[][] {
    const line = document.createElement('p');
    line.textContent = ['Harbour Ferries', 'Rotterdam, Netherlands'].join(dot);
    const host = document.createElement('div');
    host.append(line);
    document.body.append(host);
    host.style.width = `${String(Math.ceil(widthOf(line, 'Harbour Ferries')) + 2)}px`;
    return linesOf(line);
  }

  it('stays with the words before it, so no line starts with it', () => {
    // With a plain space before it, the dot starts a line.
    expect(where(' · ').some((words) => words[0] === '·')).toBe(true);

    const lines = where(DOT);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.map((words) => words[0])).not.toContain('·');
  });
});
