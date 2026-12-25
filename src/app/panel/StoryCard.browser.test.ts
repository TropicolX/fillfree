import { createElement } from 'react';
import { fakeRecognition } from '../../speech/fake-recognition';
import type { Speech } from '../../ui/components/SayIt';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, onTestFinished } from 'vitest';
import { page, userEvent } from 'vitest/browser';
import '../../ui/tokens.css';
import '../../ui/base.css';
import type { Said } from '../../bank/entry';
import buttons from '../../ui/components/button.module.css';
import { contrast } from '../../ui/browser-test-contrast';
import { withMotion } from '../../ui/browser-test-motion';
import { expectMenuCoversLine, fromMenu, inMenu, more } from './more-menu.fixture';
import { wheresFrom, type StoryDraft } from './story';
import { StoryCard } from './StoryCard';

/* The story card on its own, keeping what a made-up person tells it. */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

/** The colour an element is seen on: the first background behind it that isn't clear. */
function groundOf(element: Element): string {
  for (let at: Element | null = element; at !== null; at = at.parentElement) {
    const colour = getComputedStyle(at).backgroundColor;
    if (colour !== 'rgba(0, 0, 0, 0)') return colour;
  }
  return 'rgb(255, 255, 255)';
}

const SPARKS = [
  'You and a teammate saw it differently',
  'A plan you pushed back on',
  'Someone who wanted something else',
];

function show(
  question = 'Tell us about a time you disagreed with a teammate.',
  hear?: (words: string, told: readonly Said[]) => Promise<readonly string[]>,
  onNotAsked?: () => void,
  speech?: Speech,
  canType = true,
) {
  const kept: StoryDraft[] = [];
  const closed: boolean[] = [];
  const typed: true[] = [];
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(
      createElement(StoryCard, {
        question,
        sparks: SPARKS,
        wheres: wheresFrom(undefined),
        onKeep: (story) => kept.push(story),
        onClose: (keptAny) => closed.push(keptAny),
        ...(canType ? { onType: () => typed.push(true) } : {}),
        ...(hear === undefined ? {} : { hear }),
        ...(onNotAsked === undefined ? {} : { onNotAsked }),
        speech,
      }),
    );
  });
  return { kept, closed, typed };
}

describe('the story card', () => {
  it('takes the story told out loud, into the box they can fix', async () => {
    const { Class, hears } = fakeRecognition();
    const { kept } = show(undefined, undefined, undefined, {
      Class,
      hearing: { kind: 'device' },
      agreed: false,
      onAgreed: () => undefined,
    });
    await userEvent.click(page.getByRole('button', { name: /A plan you pushed back on/ }));
    await userEvent.click(page.getByRole('button', { name: /Volunteering/ }));

    // The big button first, the box under it an equal way in.
    await userEvent.click(page.getByRole('button', { name: 'Say it' }));
    hears('The rota left us short so I swapped the shifts');
    const told = page.getByLabelText('Tell me what happened, like you’d tell a friend.');
    await expect.element(told).toHaveValue('The rota left us short so I swapped the shifts');
    await userEvent.click(page.getByRole('button', { name: 'Stop' }));
    await userEvent.fill(told, 'The rota left us short, so I swapped the shifts round.');
    await userEvent.click(page.getByRole('button', { name: 'Next' }));

    expect(kept.at(-1)?.words).toBe('The rota left us short, so I swapped the shifts round.');
  });

  it('ends its title line with its count and then its menu, and has no bar', async () => {
    // With no menu, to measure the line without it.
    show(undefined, undefined, undefined, undefined, false);
    const line = () => page.getByText('One for you', { exact: true }).element().parentElement;
    await expect.element(page.getByText('Step 1 of 5', { exact: true })).toBeVisible();
    expect(more().query()).toBeNull();
    const bare = line()?.getBoundingClientRect().height;
    root?.unmount();
    document.body.replaceChildren();

    show();
    const count = page.getByText('Step 1 of 5', { exact: true });
    await expect.element(count).toBeVisible();
    const title = page.getByText('One for you', { exact: true }).element().getBoundingClientRect();
    const said = count.element().getBoundingClientRect();
    const dots = more().element().querySelector('svg')?.getBoundingClientRect();
    const card = page.getByRole('region').element();
    const style = getComputedStyle(card);
    // Where the card's content ends: inside its border and padding.
    const inner =
      card.getBoundingClientRect().right -
      parseFloat(style.borderRightWidth) -
      parseFloat(style.paddingRight);
    // The count on the title's line, then the dots, which end it, on it too.
    expect(Math.abs(said.bottom - title.bottom)).toBeLessThan(3);
    expect(dots?.right).toBeCloseTo(inner, 0);
    expect(said.right).toBeLessThan(dots?.left ?? 0);
    expect(
      Math.abs((dots?.top ?? 0) + (dots?.height ?? 0) / 2 - (title.top + title.bottom) / 2),
    ).toBeLessThan(2);
    // A whole target to press, though the line is no taller for it, its circle clear of the count.
    const target = more().element().getBoundingClientRect();
    expect(target.height).toBe(44);
    expect(target.left - said.right).toBeCloseTo(4, 0);
    expect(line()?.getBoundingClientRect().height).toBe(bare);
    expect(card.querySelector('[class*="segments"]')).toBeNull();
  });

  it('opens its menu over the whole of the question’s line, not from halfway down it', async () => {
    const question = 'Tell us about a time you disagreed with a teammate.';
    show(question);
    await expectMenuCoversLine(question);
  });

  it('asks for a spark, where it was and what happened, keeping each as it goes', async () => {
    const { kept, closed } = show();

    await expect.element(page.getByText('Step 1 of 5', { exact: true })).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: /A plan you pushed back on/ }));
    await expect.element(page.getByText('Step 2 of 5', { exact: true })).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: /Volunteering/ }));
    await expect
      .element(page.getByLabelText('Tell me what happened, like you’d tell a friend.'))
      .toHaveFocus();
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      '  The rota left two of us short, so I swapped shifts round and we kept every crossing.  ',
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));

    const spark = 'A plan you pushed back on';
    const where = { kind: 'volunteering', name: 'Volunteering' };
    expect(kept).toEqual([
      { spark },
      { spark, where },
      {
        spark,
        where,
        words:
          'The rota left two of us short, so I swapped shifts round and we kept every crossing.',
      },
    ]);
    expect(closed).toEqual([true]);
  });

  it('has what each step asks as its headline, the form’s question over it past the first', async () => {
    const question = 'Tell us about a time you disagreed with a teammate.';
    show(question);
    const size = (words: string) => getComputedStyle(page.getByText(words).element()).fontSize;
    await expect.element(page.getByText('Which comes to mind?')).toBeVisible();
    expect([size(question), size('Which comes to mind?')]).toEqual(['20px', '13px']);
    // “Skip” reaches into the card's padding, so its words sit near the foot.
    const skip = page.getByRole('button', { name: 'Skip' }).element().getBoundingClientRect();
    const foot = page.getByRole('region').element().getBoundingClientRect().bottom;
    expect(foot - skip.bottom).toBeLessThan(8);

    await userEvent.click(page.getByRole('button', { name: /A plan you pushed back on/ }));
    await expect.element(page.getByText('Where was it?')).toBeVisible();
    expect([size(question), size('Where was it?')]).toEqual(['15px', '20px']);
    // Still the card's name, wherever it's drawn.
    await expect.element(page.getByRole('heading', { level: 2, name: question })).toBeVisible();
  });

  it('keeps no spark for “Something else”, and moves on', async () => {
    const { kept } = show();

    await userEvent.click(page.getByRole('button', { name: /Something else/ }));

    await expect.element(page.getByText('Where was it?')).toBeVisible();
    expect(kept).toEqual([]);
  });

  it('lets every step be skipped, and keeps nothing where nothing was given', async () => {
    const { kept, closed } = show();

    for (let step = 1; step <= 3; step += 1) {
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    }

    expect(kept).toEqual([]);
    expect(closed).toEqual([false]);
  });

  it('holds the step it ended on, past pressing, for the question’s card to take its place', async () => {
    const { closed } = show();
    await userEvent.click(page.getByRole('button', { name: /A plan you pushed back on/ }));
    await userEvent.click(page.getByRole('button', { name: 'Volunteering' }));
    await expect.element(page.getByRole('button', { name: 'Next' })).toBeVisible();
    const card = page.getByRole('region').element();
    const before = { words: card.textContent, tall: card.getBoundingClientRect().height };

    await userEvent.click(page.getByRole('button', { name: 'Skip' }));

    expect(closed).toEqual([true]);
    expect(card).toHaveAttribute('inert');
    expect({ words: card.textContent, tall: card.getBoundingClientRect().height }).toEqual(before);
  });

  it('asks for what the story’s missing, two at most, ticking each off as it’s given', async () => {
    const { kept, closed } = show();
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      'The rota was short in the busy season and the crossings were at risk.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));

    await expect.element(page.getByText('Step 4 of 5', { exact: true })).toBeVisible();
    const bar = page.getByRole('list', { name: 'What your story has' });
    // What it has and what it'll ask, the one asked now marked: no number, as it won't ask one.
    const current = () =>
      bar
        .getByRole('listitem')
        .elements()
        .map((item) => item.getAttribute('aria-current'));
    await expect
      .element(bar)
      .toHaveTextContent('What was going on: saidYour part: not yetHow it ended: not yet');
    expect(current()).toEqual([null, 'step', null]);
    await expect.element(page.getByLabelText('What was your part?')).toHaveFocus();
    await userEvent.fill(page.getByLabelText('What was your part?'), 'I swapped the shifts round');
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    await expect
      .element(bar)
      .toHaveTextContent('What was going on: saidYour part: saidHow it ended: not yet');
    expect(current()).toEqual([null, null, 'step']);
    // Each question is a step of its own, so the last one is the last (DESIGN 7).
    await expect.element(page.getByText('Step 5 of 5', { exact: true })).toBeVisible();
    // The next question takes the keyboard, as each step does.
    await expect.element(page.getByRole('button', { name: /Shipped on time/ })).toHaveFocus();
    await userEvent.click(page.getByRole('button', { name: /Shipped on time/ }));

    const words = 'The rota was short in the busy season and the crossings were at risk.';
    expect(kept.at(-1)).toEqual({
      words,
      part: 'I swapped the shifts round',
      ending: 'Shipped on time',
    });
    expect(closed).toEqual([true]);
  });

  it('passes over the steps for what the story said already', async () => {
    show();
    const skip = page.getByRole('button', { name: 'Skip' });
    await userEvent.click(skip);
    await userEvent.click(skip);
    await expect.element(page.getByText('Step 3 of 5', { exact: true })).toBeVisible();
    // Their part and a number told, so how it ended is all that's left to ask.
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      'The rota was short, so I swapped 12 shifts round with the night crew.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    await expect.element(page.getByText('How did it end?', { exact: true })).toBeVisible();
    await expect.element(page.getByText('Step 5 of 5', { exact: true })).toBeVisible();
  });

  it('shows what was pressed taken, then brings the next step in from the right, its card still', async () => {
    await withMotion();
    const { kept } = show();
    const spark = page.getByRole('button', { name: /A plan you pushed back on/ });
    // Each step's arrival, held as it starts, so it's read before it's over.
    const arrivals: Animation[] = [];
    const hold = (event: AnimationEvent) => {
      if (!event.animationName.includes('onward') || !(event.target instanceof Element)) return;
      for (const each of event.target.getAnimations()) {
        each.pause();
        arrivals.push(each);
      }
    };
    document.addEventListener('animationstart', hold);
    onTestFinished(() => {
      document.removeEventListener('animationstart', hold);
    });

    (spark.element() as HTMLElement).click();
    await expect.poll(() => spark.element().hasAttribute('data-landing')).toBe(true);
    expect(kept).toEqual([]);
    await expect.element(page.getByText('Step 1 of 5', { exact: true })).toBeVisible();

    await expect.element(page.getByText('Where was it?', { exact: true })).toBeInTheDocument();
    const step = page.getByText('Where was it?', { exact: true }).element().parentElement;
    // One arrival, the step's own: the first came with its card.
    await expect.poll(() => arrivals.length).toBe(1);
    const [arrival] = arrivals;
    if (arrival === undefined || step === null) throw new Error('The step just appears.');
    expect(step.getAnimations()).toEqual([arrival]);
    arrival.currentTime = 0;
    const style = getComputedStyle(step);
    expect(new DOMMatrixReadOnly(style.transform).e).toBe(12);
    expect(Number(style.opacity)).toBeCloseTo(0.4, 2);
    expect(kept).toEqual([{ spark: 'A plan you pushed back on' }]);
  });

  it('grows a piece’s dot into its tick as it’s given, and leaves the ones there before it still', async () => {
    await withMotion();
    show();
    const skip = page.getByRole('button', { name: 'Skip' });
    await userEvent.click(skip);
    await expect.element(page.getByText('Where was it?', { exact: true })).toBeVisible();
    await userEvent.click(skip);
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      'The rota was short in the busy season and the crossings were at risk.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    const list = page.getByRole('list', { name: 'What your story has' });
    const popped = () =>
      list
        .getByRole('listitem')
        .elements()
        .map((item) => {
          const mark = item.querySelector('span');
          return mark !== null && getComputedStyle(mark).animationName.includes('given');
        });
    await expect.element(list).toBeVisible();
    expect(popped()).toEqual([false, false, false]);

    await userEvent.fill(page.getByLabelText('What was your part?'), 'I swapped the shifts round');
    await userEvent.click(page.getByRole('button', { name: 'Next' }));

    await expect.element(page.getByText('How did it end?', { exact: true })).toBeVisible();
    expect(popped()).toEqual([false, true, false]);
  });

  it('marks a question passed without an answer as left out, not still to come', async () => {
    show();
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      'The rota was short in the busy season and the crossings were at risk.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    await expect.element(page.getByLabelText('What was your part?')).toHaveFocus();
    // Passed with the box empty.
    await userEvent.click(page.getByRole('button', { name: 'Next' }));

    await expect.element(page.getByRole('button', { name: /Shipped on time/ })).toHaveFocus();
    const bar = page.getByRole('list', { name: 'What your story has' });
    await expect
      .element(bar)
      .toHaveTextContent('What was going on: saidYour part: left outHow it ended: not yet');
    const items = bar.getByRole('listitem').elements();
    expect(items.map((item) => item.getAttribute('aria-current'))).toEqual([null, null, 'step']);
    // A dash by the one passed, where a question to come has a dot.
    expect(
      items.map((item) => {
        const mark = item.querySelector('[aria-hidden="true"]');
        return mark?.querySelector('rect')
          ? 'dash'
          : mark?.querySelector('circle')
            ? 'dot'
            : 'check';
      }),
    ).toEqual(['check', 'dash', 'dot']);
    const dash = items[1]?.querySelector('rect')?.getBoundingClientRect();
    expect([dash?.width, dash?.height]).toEqual([8, 2]);
  });

  it('gives each example in its box as an example, not as words already typed', async () => {
    show();
    // As wide as the panel's body at its narrowest, the card drawn inside it.
    const host = document.body.firstElementChild;
    if (!(host instanceof HTMLElement)) throw new Error('No card.');
    host.style.width = '288px';
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    const told = page.getByLabelText('Tell me what happened, like you’d tell a friend.');
    await expect
      .element(told)
      .toHaveAttribute('placeholder', expect.stringMatching(/^For example, \S/u));
    // Said with "we" alone, so it asks for their part, then how it ended.
    await userEvent.fill(told, 'We were short on the rota in the busy season.');
    await userEvent.click(page.getByRole('button', { name: 'Next' }));

    const part = page.getByLabelText('What was your part?');
    await expect.element(part).toHaveAttribute('placeholder', 'For example, I redid the rota');
    // The whole example shows: a cut one reads as the start of an answer.
    const box = part.element();
    if (!(box instanceof HTMLTextAreaElement)) throw new Error('No box.');
    const style = getComputedStyle(box);
    const pen = document.createElement('canvas').getContext('2d');
    if (pen === null) throw new Error('No canvas.');
    pen.font = style.font;
    const room =
      box.clientWidth -
      Number.parseFloat(style.paddingLeft) -
      Number.parseFloat(style.paddingRight);
    expect(pen.measureText(box.placeholder).width).toBeLessThanOrEqual(room);
  });

  it('gives the example of a figure as an example, in the unit picked', async () => {
    show();
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    // Their part and how it ended, but no figure: it asks for one.
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      'I redid the rota for the busy season and we shipped on time.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    await userEvent.click(page.getByRole('button', { name: 'Time', exact: true }));

    await expect
      .element(page.getByLabelText('How long?'))
      .toHaveAttribute('placeholder', 'For example, 3 weeks');
  });

  it('draws what the story has as a checklist down one column, as it’s asked, not as a meter', async () => {
    show();
    // As narrow as the card's words get, in the panel at 320.
    const host = document.body.firstElementChild;
    if (!(host instanceof HTMLElement)) throw new Error('No card.');
    host.style.width = '256px';
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      'The rota was short in the busy season and the crossings were at risk.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));

    const items = page
      .getByRole('list', { name: 'What your story has' })
      .getByRole('listitem')
      .elements();
    expect(items).toHaveLength(3);
    const marks = items.map((item) => item.querySelector('[aria-hidden="true"]'));
    // A check on a done disc by the piece it has; by each it lacks, a dot that keeps the mark's
    // place: no ring that reads as a choice to tap.
    expect(marks.map((mark) => (mark?.querySelector('circle') == null ? 'check' : 'dot'))).toEqual([
      'check',
      'dot',
      'dot',
    ]);
    // The done colour as the page computes it.
    const probe = document.createElement('span');
    probe.style.color = 'var(--done)';
    document.body.append(probe);
    const done = getComputedStyle(probe).color;
    probe.remove();
    for (const [index, mark] of marks.entries()) {
      if (mark == null) continue;
      const drawn = getComputedStyle(mark);
      if (index === 0) {
        expect(drawn.backgroundColor).toBe(done);
        continue;
      }
      expect(drawn.backgroundColor).toBe('rgba(0, 0, 0, 0)');
      // No border, not a clear one, which forced colours would draw.
      expect(drawn.borderTopStyle).toBe('none');
      // The dot in the label's muted colour, at the middle of the mark's room, seen on the card.
      const dot = mark.querySelector('circle');
      const room = mark.getBoundingClientRect();
      const drawnDot = dot?.getBoundingClientRect();
      if (dot == null || drawnDot === undefined) throw new Error('No dot.');
      expect(getComputedStyle(dot).fill).toBe(getComputedStyle(items[index] as Element).color);
      expect(drawnDot.width).toBe(6);
      expect(drawnDot.left + drawnDot.width / 2).toBe(room.left + room.width / 2);
      expect(drawnDot.top + drawnDot.height / 2).toBe(room.top + room.height / 2);
      expect(contrast(getComputedStyle(dot).fill, groundOf(mark))).toBeGreaterThanOrEqual(3);
    }
    // One under another in the story's order, so it reads down as it's asked.
    const [first, second, third] = items.map((item) => item.getBoundingClientRect());
    if (!first || !second || !third) throw new Error('Not three pieces.');
    expect(second.top).toBeGreaterThanOrEqual(first.bottom);
    expect(third.top).toBeGreaterThanOrEqual(second.bottom);
    expect([second.left, third.left]).toEqual([first.left, first.left]);
    // The one asked now in the text's colour, its dot too, and no heavier, as the question under
    // it names it again; the one after it still muted.
    const [had, now, later] = items.map((item) => getComputedStyle(item));
    if (!had || !now || !later) throw new Error('Not three pieces.');
    expect(now.color).toBe(had.color);
    expect(now.fontWeight).toBe(later.fontWeight);
    expect(later.color).not.toBe(had.color);
    // Each mark beside its label, not over it.
    for (const [index, item] of items.entries()) {
      const words = [...item.childNodes].find((node) => node.nodeType === Node.TEXT_NODE);
      const mark = marks[index];
      if (words === undefined || mark == null)
        throw new Error('A piece without its mark or words.');
      const range = document.createRange();
      range.selectNodeContents(words);
      expect(range.getBoundingClientRect().left).toBeGreaterThanOrEqual(
        mark.getBoundingClientRect().right,
      );
    }
  });

  /** Skips to the gaps with a story that has their part and an ending, but no figure. */
  async function toTheFigure() {
    const shown = show();
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      'I rewrote the rota and in the end the crossings ran.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));
    return shown;
  }

  it('takes a rough figure as a unit and an amount, asked to fit the unit', async () => {
    const { kept } = await toTheFigure();
    await userEvent.click(page.getByRole('button', { name: '%', exact: true }));
    await expect.element(page.getByLabelText('How much?')).toHaveFocus();
    await userEvent.fill(page.getByLabelText('How much?'), '12');
    await userEvent.click(page.getByRole('button', { name: 'Add it' }));
    expect(kept.at(-1)).toMatchObject({ figure: '12%' });
  });

  it('asks how many for people', async () => {
    const { kept } = await toTheFigure();
    await userEvent.click(page.getByRole('button', { name: 'People', exact: true }));
    await userEvent.fill(page.getByLabelText('How many?'), '4');
    await userEvent.click(page.getByRole('button', { name: 'Add it' }));
    expect(kept.at(-1)).toMatchObject({ figure: '4 people' });
  });

  it('keeps no figure for “No idea”', async () => {
    const { kept, closed } = await toTheFigure();
    await userEvent.click(page.getByRole('button', { name: 'No idea', exact: true }));
    expect(kept.at(-1)).not.toHaveProperty('figure');
    expect(closed).toEqual([true]);
  });

  it('says it’s fine if it went wrong, where the question asks about a failure', async () => {
    show('Tell us about a time you failed.');
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));

    await expect
      .element(page.getByText('It’s fine if it went wrong. How you handled it is the point.'))
      .toBeVisible();
  });

  it('offers to turn the kind off where it can be, and only there', async () => {
    const turnedOff: true[] = [];
    show(undefined, undefined, () => turnedOff.push(true));

    await fromMenu('Don’t ask me for stories again');
    expect(turnedOff).toEqual([true]);

    root?.unmount();
    document.body.replaceChildren();
    show();
    await expect.element(page.getByRole('button', { name: 'Skip' })).toBeVisible();
    expect(await inMenu()).toEqual(['I’ll type it myself']);
  });

  it('ends each step in its way on, Back and Skip beside it, the rarer ways in its menu', async () => {
    show(undefined, undefined, () => undefined);
    const card = document.body.firstElementChild as HTMLElement;
    const box = (name: string) =>
      page.getByRole('button', { name, exact: true }).element().getBoundingClientRect();
    const skip = page.getByRole('button', { name: 'Skip', exact: true });

    // Under the taps, Skip alone, as there's nothing to go back to; the rest in the menu, not on
    // the card.
    await expect.element(skip).toBeVisible();
    expect(page.getByRole('button', { name: 'Back' }).query()).toBeNull();
    expect(box('Skip').top).toBeGreaterThan(box('Something else').bottom);
    for (const rarer of ['I’ll type it myself', 'Don’t ask me for stories again']) {
      expect(page.getByRole('button', { name: rarer }).query()).toBeNull();
    }
    expect(await inMenu()).toEqual(['I’ll type it myself', 'Don’t ask me for stories again']);

    // Then Back and Skip alone, reaching into the card's padding as Skip did.
    await userEvent.click(skip);
    await expect.element(page.getByText('Where was it?')).toBeVisible();
    expect(box('Skip').left - box('Back').right).toBe(16);
    const foot = page.getByRole('region').element().getBoundingClientRect().bottom;
    expect(foot - box('Back').bottom).toBeLessThan(8);

    // On "Tell it", "Next" stays the microphone's secondary, and Back and Skip are each 16px
    // after the one before on its row, at the panel's widest and its narrowest.
    await userEvent.click(skip);
    const next = page.getByRole('button', { name: 'Next', exact: true });
    await expect.element(next).toBeVisible();
    expect(next.element().classList.contains(buttons['secondary'] ?? '')).toBe(true);
    for (const width of ['448px', '288px']) {
      card.style.width = width;
      const [on, back, past] = [box('Next'), box('Back'), box('Skip')];
      expect([back.left - on.right, past.left - back.right]).toEqual([16, 16]);
      for (const link of [back, past]) {
        expect(link.top + link.height / 2).toBeCloseTo(on.top + on.height / 2, 0);
      }
    }
  });

  it('makes a step’s way on the primary pill where it’s its only button', async () => {
    show(undefined, async () => Promise.resolve(['short on the rota']));
    const skip = page.getByRole('button', { name: 'Skip', exact: true });
    const isPrimary = (name: string) =>
      page
        .getByRole('button', { name, exact: true })
        .element()
        .classList.contains(buttons['primary'] ?? '');
    const middle = (button: Element) => {
      const { top, bottom } = button.getBoundingClientRect();
      return (top + bottom) / 2;
    };
    const besideSkip = (name: string) =>
      Math.abs(
        middle(page.getByRole('button', { name, exact: true }).element()) - middle(skip.element()),
      ) < 1;
    await userEvent.click(skip);
    await userEvent.click(skip);
    // Said with "we" alone, so it asks for their part.
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      'We were short on the rota in the busy season.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));

    // The gaps: "Next" under the box, with Skip beside it.
    await expect.element(page.getByLabelText('What was your part?')).toBeVisible();
    expect([isPrimary('Next'), besideSkip('Next')]).toEqual([true, true]);

    // Skip passes that question alone: how it ended is still asked.
    await userEvent.click(skip);
    await expect.element(page.getByText('How did it end?', { exact: true })).toBeVisible();

    // The check: "These are right", with Skip beside it.
    await userEvent.click(skip);
    await expect.element(page.getByRole('button', { name: 'These are right' })).toBeVisible();
    expect([isPrimary('These are right'), besideSkip('These are right')]).toEqual([true, true]);
  });

  it('asks no one who someone is where there’s no AI to hear the story', async () => {
    const { kept } = show();
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      'Four of the crew were off sick, so I covered for Tunde, and in the end we sailed on time.',
    );
    await userEvent.click(page.getByRole('button', { name: 'Next' }));

    expect(page.getByText('Who’s Tunde?').query()).toBeNull();
    expect(kept.at(-1)).not.toHaveProperty('people');
  });

  it('keeps what was given before the rest was skipped', async () => {
    const { kept, closed } = show();

    await userEvent.click(page.getByRole('button', { name: /Someone who wanted something else/ }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));

    expect(kept).toEqual([{ spark: 'Someone who wanted something else' }]);
    expect(closed).toEqual([true]);
  });

  it('keeps what’s typed on “Tell it” where they leave to type it, with no AI to hear a name', async () => {
    const told = 'Four of the crew were off sick, so I covered for Tunde.';
    const { kept, typed } = show();
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.click(page.getByRole('button', { name: 'Skip' }));
    await userEvent.fill(
      page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
      told,
    );
    await fromMenu('I’ll type it myself');

    expect(typed).toEqual([true]);
    expect(kept).toEqual([{ words: told }]);
  });

  it('leaves at any step for the question’s own card, keeping what it was given', async () => {
    const { kept, closed, typed } = show();

    await userEvent.click(page.getByRole('button', { name: /A plan you pushed back on/ }));
    await fromMenu('I’ll type it myself');

    expect(kept).toEqual([{ spark: 'A plan you pushed back on' }]);
    expect(typed).toEqual([true]);
    // Left, not finished: the card's end isn't reached, so nothing is drafted from it.
    expect(closed).toEqual([]);

    root?.unmount();
    document.body.replaceChildren();
    show(undefined, undefined, undefined, undefined, false);
    await expect.element(page.getByRole('button', { name: 'Skip' })).toBeVisible();
    expect(await inMenu()).toEqual([]);
  });

  describe('a way back', () => {
    const TELL = 'Tell me what happened, like you’d tell a friend.';
    const SHORT = 'The rota was short in the busy season and the crossings were at risk.';
    const WHOLE = 'I rewrote the rota and in the end the crossings ran.';
    const press = (name: string | RegExp) =>
      userEvent.click(page.getByRole('button', { name, ...(name === '%' && { exact: true }) }));
    const back = () => press('Back');
    const sees = (words: string) =>
      expect.element(page.getByText(words, { exact: true })).toBeVisible();
    /** The pill filled as the one they picked, by its words. */
    const picked = () => {
      const pill = document.querySelector('[data-picked]');
      return pill?.querySelector('span > span:last-of-type')?.textContent;
    };
    const has = (name: string) => page.getByRole('button', { name, exact: true }).query() !== null;

    /** Tells it `words`, past the first two steps. */
    async function tellIt(words: string) {
      await press('Skip');
      await press('Skip');
      await userEvent.fill(page.getByLabelText(TELL), words);
      await press('Next');
    }

    it('goes back a question at a time, each with what they gave it, and on again with it kept', async () => {
      const { kept, closed } = show();
      await press(/A plan you pushed back on/);
      await press(/Volunteering/);
      await userEvent.fill(page.getByLabelText(TELL), SHORT);
      await press('Next');
      await userEvent.fill(page.getByLabelText('What was your part?'), 'I swapped the shifts');
      await press('Next');
      await sees('How did it end?');
      const given = kept.at(-1);

      await back();
      await sees('Step 4 of 5');
      const part = page.getByLabelText('What was your part?');
      await expect.element(part).toHaveValue('I swapped the shifts');
      await expect.element(part).toHaveFocus();
      // A box with their answer in it is kept with its way on: nothing else to say so.
      expect([has('Skip'), has('Keep it')]).toEqual([false, false]);
      await back();
      await sees('Step 3 of 5');
      await expect.element(page.getByLabelText(TELL)).toHaveValue(SHORT);
      await expect.element(page.getByLabelText(TELL)).toHaveFocus();
      await back();
      await sees('Step 2 of 5');
      expect(picked()).toBe('Volunteering');
      await expect.element(page.getByRole('button', { name: /Volunteering/ })).toHaveFocus();
      await back();
      await sees('Step 1 of 5');
      expect(picked()).toBe('A plan you pushed back on');
      // The first: nothing before it.
      expect([has('Back'), has('Skip'), has('Keep it')]).toEqual([false, false, true]);

      await press('Keep it');
      await sees('Where was it?');
      await press('Keep it');
      await press('Next');
      await press('Next');
      await press(/Shipped on time/);
      expect(kept.at(-1)).toEqual({ ...given, ending: 'Shipped on time' });
      expect(closed).toEqual([true]);
    });

    it('goes back to their words in the box, not to saying them out loud again', async () => {
      const { Class } = fakeRecognition();
      show(undefined, undefined, undefined, {
        Class,
        hearing: { kind: 'device' },
        agreed: false,
        onAgreed: () => undefined,
      });
      await press('Skip');
      await press('Skip');
      await expect.element(page.getByRole('button', { name: 'Say it' })).toHaveFocus();
      await userEvent.fill(page.getByLabelText(TELL), SHORT);
      await press('Next');
      await sees('What was your part?');
      await back();
      await expect.element(page.getByLabelText(TELL)).toHaveFocus();
    });

    it('puts another answer in the last one’s place, and takes out one taken back', async () => {
      const { kept } = show();
      await press(/A plan you pushed back on/);
      await back();
      await press(/You and a teammate saw it differently/);
      expect(kept.at(-1)).toEqual({ spark: 'You and a teammate saw it differently' });
      await back();
      await press(/Something else/);
      // There, and empty: what's saved is laid over the last save, so it has to say so.
      expect(kept.at(-1)).toStrictEqual({ spark: undefined });
      await back();
      expect(picked()).toBe('Something else');

      await press('Keep it');
      await press('Skip');
      await userEvent.fill(page.getByLabelText(TELL), SHORT);
      await press('Next');
      await userEvent.fill(page.getByLabelText('What was your part?'), 'I swapped the shifts');
      await press('Next');
      await back();
      await userEvent.clear(page.getByLabelText('What was your part?'));
      await press('Next');
      await expect
        .element(page.getByRole('list', { name: 'What your story has' }))
        .toHaveTextContent('What was going on: saidYour part: left outHow it ended: not yet');
      expect(kept.at(-1)).toStrictEqual({ spark: undefined, words: SHORT, part: undefined });
    });

    it('keeps what’s typed and not sent, on the way back and on again', async () => {
      const { kept } = show();
      await tellIt(SHORT);
      await userEvent.fill(page.getByLabelText('What was your part?'), 'I swapped');
      await back();
      await userEvent.fill(page.getByLabelText(TELL), `${SHORT} So we met.`);
      await back();
      await press('Skip');
      await expect.element(page.getByLabelText(TELL)).toHaveValue(`${SHORT} So we met.`);
      expect(kept).toEqual([{ words: SHORT }]);
      await press('Next');
      await expect.element(page.getByLabelText('What was your part?')).toHaveValue('I swapped');
    });

    it('keeps their part in its box while they give an amount', async () => {
      const { kept } = show(undefined, () => Promise.resolve(['ran the crossings']));
      // How it ended is in it, so it's their part and then a figure that's asked.
      await tellIt('The crossings were at risk in the busy season, and in the end they ran.');
      await userEvent.fill(page.getByLabelText('What was your part?'), 'I swapped the shifts');
      await press('Next');
      await press('%');
      await userEvent.fill(page.getByLabelText('How much?'), '12');
      await back();
      await back();
      await expect
        .element(page.getByLabelText('What was your part?'))
        .toHaveValue('I swapped the shifts');
      await press('Next');
      expect(kept.at(-1)).toMatchObject({ part: 'I swapped the shifts' });
      await press('%');
      await expect.element(page.getByLabelText('How much?')).toHaveValue('12');
    });

    it('says a piece once where they go back and put it in the story itself', async () => {
      const { kept } = show(undefined, () => Promise.resolve(['redid the rota']));
      await tellIt(SHORT);
      await userEvent.fill(page.getByLabelText('What was your part?'), 'I redid the rota');
      await press('Next');
      await press(/Shipped on time/);
      await sees('What I heard');
      await back();
      await back();
      await back();
      // Their part and how it ended are in it now, so neither is asked, or said after it.
      const whole = `${SHORT} I redid the rota, and in the end we were a day late.`;
      await userEvent.fill(page.getByLabelText(TELL), whole);
      await press('Next');
      await sees('Roughly how much?');
      expect(kept.at(-1)).toStrictEqual({ words: whole, part: undefined, ending: undefined });
      await press('%');
      await userEvent.fill(page.getByLabelText('How much?'), '12');
      await press('Add it');
      await sees('What I heard');

      // Taken out of the words again, each is asked again, with nothing picked for it.
      await back();
      await back();
      await back();
      await userEvent.fill(page.getByLabelText(TELL), SHORT);
      await press('Next');
      await expect.element(page.getByLabelText('What was your part?')).toBeVisible();
      await press('Skip');
      await sees('How did it end?');
      expect([picked(), has('Skip')]).toEqual([undefined, true]);
      // A figure still isn't in the words, so it's still theirs.
      expect(kept.at(-1)).toMatchObject({ words: SHORT, figure: '12%' });
      await back();
      await back();
      await userEvent.fill(page.getByLabelText(TELL), `${SHORT} We were 9 short.`);
      await press('Next');
      expect(kept.at(-1)?.figure).toBeUndefined();
    });

    it('goes back from an amount to its unit, and asks another unit’s afresh', async () => {
      // With an AI, so the figure isn't the last thing asked.
      const { kept } = show(undefined, () => Promise.resolve(['rewrote the rota']));
      await tellIt(WHOLE);
      await press('%');
      await userEvent.fill(page.getByLabelText('How much?'), '12');
      await press('Add it');
      await sees('What I heard');
      expect(kept.at(-1)).toMatchObject({ figure: '12%' });

      await back();
      await expect.element(page.getByLabelText('How much?')).toHaveValue('12');
      expect([has('Skip'), has('Keep it')]).toEqual([false, false]);
      await back();
      await sees('Roughly how much?');
      expect(picked()).toBe('%');
      // The one there is kept, its amount with it.
      await press('Keep it');
      await sees('What I heard');
      expect(kept.at(-1)).toMatchObject({ figure: '12%' });
      await back();
      await back();
      await press('%');
      await expect.element(page.getByLabelText('How much?')).toHaveValue('12');
      expect(kept.at(-1)).toMatchObject({ figure: '12%' });
      await back();
      await press('People');
      await expect.element(page.getByLabelText('How many?')).toHaveValue('');
      expect(kept.at(-1)?.figure).toBeUndefined();
      await press('Skip');
      await sees('What I heard');

      await back();
      await back();
      await press('No idea');
      await sees('What I heard');
      await back();
      await sees('Roughly how much?');
      expect(picked()).toBe('No idea');
      expect(has('Keep it')).toBe(true);
    });

    it('takes “Not sure” as an answer, with no ending kept for it', async () => {
      const { kept } = show(undefined, () => Promise.resolve(['swapped the shifts']));
      await tellIt(SHORT);
      await press('Skip');
      await press(/Shipped on time/);
      await sees('What I heard');
      expect(kept.at(-1)).toMatchObject({ ending: 'Shipped on time' });
      await back();
      await press('Not sure');
      await sees('What I heard');
      expect(kept.at(-1)).toStrictEqual({ words: SHORT, ending: undefined });
      await back();
      expect(picked()).toBe('Not sure');
      expect([has('Skip'), has('Keep it')]).toEqual([false, true]);
    });

    it('keeps a unit picked where its amount is passed, and asks the amount again', async () => {
      const { kept } = show(undefined, () => Promise.resolve(['rewrote the rota']));
      await tellIt(WHOLE);
      await press('%');
      await press('Skip');
      await sees('What I heard');
      expect(kept.at(-1)).not.toHaveProperty('figure');
      await back();
      await expect.element(page.getByLabelText('How much?')).toHaveValue('');
      expect([has('Skip'), has('Keep it')]).toEqual([true, false]);
      await back();
      // Its pill is filled, so it's there to keep, not to skip, and its amount comes after it.
      expect(picked()).toBe('%');
      expect([has('Skip'), has('Keep it')]).toEqual([false, true]);
      await press('Keep it');
      await userEvent.fill(page.getByLabelText('How much?'), '12');
      await press('Add it');
      await sees('What I heard');
      expect(kept.at(-1)).toMatchObject({ figure: '12%' });

      // The same where the story said a number for a while: the unit and its amount are there.
      for (const words of [`${WHOLE} We were 9 short.`, WHOLE]) {
        while (page.getByLabelText(TELL).query() === null) await back();
        await userEvent.fill(page.getByLabelText(TELL), words);
        await press('Next');
      }
      await sees('Roughly how much?');
      expect(kept.at(-1)?.figure).toBeUndefined();
      expect([picked(), has('Skip'), has('Keep it')]).toEqual(['%', false, true]);
      await press('Keep it');
      await expect.element(page.getByLabelText('How much?')).toHaveValue('12');
    });

    it('brings a question gone back to in from the left, once, with the story’s list still', async () => {
      await withMotion();
      show();
      await tellIt(SHORT);
      await sees('What was your part?');
      await press('Next');
      await sees('How did it end?');
      // Once its own arrival is over.
      await Promise.all(document.getAnimations().map((each) => each.finished));
      const list = page.getByRole('list', { name: 'What your story has' }).element();
      const moves: [string, Element][] = [];
      const start = (event: AnimationEvent) => {
        if (!/onward|back/.test(event.animationName) || !(event.target instanceof Element)) return;
        moves.push([event.animationName.includes('back') ? 'back' : 'onward', event.target]);
        for (const each of event.target.getAnimations()) {
          each.pause();
          each.currentTime = 0;
        }
      };
      document.addEventListener('animationstart', start);
      onTestFinished(() => {
        document.removeEventListener('animationstart', start);
      });

      // Within the gaps: the question alone.
      await back();
      await expect.poll(() => moves.length).toBe(1);
      const question = moves[0]?.[1];
      expect(moves[0]?.[0]).toBe('back');
      expect(question?.contains(page.getByLabelText('What was your part?').element())).toBe(true);
      expect(question?.contains(list)).toBe(false);
      expect(list.isConnected).toBe(true);
      expect(new DOMMatrixReadOnly(getComputedStyle(question ?? list).transform).e).toBe(-12);

      // Back out of them: the step whole.
      await back();
      await expect.poll(() => moves.length).toBe(2);
      expect(moves[1]?.[0]).toBe('back');
      expect(moves[1]?.[1].contains(page.getByLabelText(TELL).element())).toBe(true);
      // And in again from the right, its question with it and not on its own.
      await press('Next');
      await sees('What was your part?');
      await expect.poll(() => moves.length).toBe(3);
      expect(moves[2]?.[0]).toBe('onward');
      expect(moves[2]?.[1].querySelector('ul')).not.toBeNull();
    });

    describe('with who’s who and what was heard', () => {
      const CREW =
        'Four of the crew were off sick, so I ran the handover with Tunde and Kemi, and in the ' +
        'end we sailed on time.';
      const HEARD = ['ran the handover', 'sailed on time', 'saved the crossing'];

      /** The card with an AI that hears, and what it was sent. */
      function heard(facts: () => Promise<readonly string[]> = () => Promise.resolve(HEARD)) {
        const sent: [string, readonly Said[]][] = [];
        const shown = show(undefined, (words, told) => {
          sent.push([words, told]);
          return facts();
        });
        return { ...shown, sent };
      }

      it('skips who’s who in one go, each name said as someone', async () => {
        const { kept } = heard();
        await tellIt(CREW);
        await sees('Who’s Tunde?');
        await press('Skip');
        await sees('What I heard');
        expect(kept.at(-1)?.people).toEqual([
          { name: 'Tunde', as: 'someone' },
          { name: 'Kemi', as: 'someone' },
        ]);
      });

      it('goes back to who someone is, and changes who they said', async () => {
        const { kept, sent } = heard();
        await tellIt(CREW);
        await sees('Who’s Tunde?');
        await press('A client');
        await sees('Who’s Kemi?');
        await back();
        expect(picked()).toBe('A client');
        await expect.element(page.getByRole('button', { name: 'A client' })).toHaveFocus();
        await press('A colleague');
        await press('My manager');
        await sees('What I heard');
        const people = [
          { name: 'Tunde', as: 'a colleague' },
          { name: 'Kemi', as: 'my manager' },
        ];
        expect(kept.at(-1)?.people).toEqual(people);

        await back();
        await sees('Who’s Kemi?');
        expect(picked()).toBe('My manager');
        await back();
        await press('Keep it');
        await press('Keep it');
        await sees('What I heard');
        expect(sent).toEqual([[CREW, people]]);
        // Then the box they were told in, before who they are.
        await back();
        await back();
        await back();
        await expect.element(page.getByLabelText(TELL)).toHaveValue(CREW);
      });

      it('asks again only for what changed in their words, and lets go of a name taken out', async () => {
        const { kept, sent } = heard();
        await tellIt(CREW);
        await press('A colleague');
        await press('My manager');
        await sees('What I heard');
        for (const question of ['Who’s Kemi?', 'Who’s Tunde?']) {
          await back();
          await sees(question);
        }
        await back();
        const alone = CREW.replace('Tunde and Kemi', 'Kemi');
        await userEvent.fill(page.getByLabelText(TELL), alone);
        await press('Next');

        await sees('Who’s Kemi?');
        expect(picked()).toBe('My manager');
        await press('Keep it');
        await sees('What I heard');
        const people = [{ name: 'Kemi', as: 'my manager' }];
        expect(kept.at(-1)).toEqual({ words: alone, people });
        expect(sent.map(([words, told]) => [words, told]).at(-1)).toEqual([alone, people]);
        expect(sent).toHaveLength(2);

        // With no one left in it, no one's kept with it.
        await back();
        await back();
        const none = CREW.replace(' with Tunde and Kemi', '');
        await userEvent.fill(page.getByLabelText(TELL), none);
        await press('Next');
        await sees('What I heard');
        expect(kept.at(-1)).toStrictEqual({ words: none, people: undefined });
      });

      it('has “Not a person” filled where they go back to a name they said that of', async () => {
        const { kept } = heard();
        await tellIt('I moved all 40 shifts to Harbour, and in the end we sailed on time.');
        await sees('Who’s Harbour?');
        await press('Not a person');
        await sees('What I heard');
        expect(kept.at(-1)?.people).toEqual([{ name: 'Harbour', as: null }]);
        await back();
        expect(picked()).toBe('Not a person');
        await press('Keep it');
        await sees('What I heard');
        expect(kept.at(-1)?.people).toEqual([{ name: 'Harbour', as: null }]);
      });

      it('says a name not answered as “someone” where they leave from a question before it', async () => {
        const { kept, typed } = heard();
        await tellIt(CREW);
        await press('A colleague');
        await sees('Who’s Kemi?');
        await back();
        await back();
        await back();
        await sees('Where was it?');
        await fromMenu('I’ll type it myself');
        expect(typed).toEqual([true]);
        expect(kept.at(-1)?.people).toEqual([
          { name: 'Tunde', as: 'a colleague' },
          { name: 'Kemi', as: 'someone' },
        ]);
      });

      it('has what was heard there again as they left it, and sends the story once', async () => {
        const { kept, sent } = heard();
        await tellIt(CREW.replace(' with Tunde and Kemi', ''));
        await sees('What I heard');
        await press('Remove saved the crossing');
        await press('Fix ran the handover');
        await userEvent.fill(page.getByLabelText('Fix “ran the handover”'), 'led the handover');
        await press('Done');
        await press('Fix sailed on time');
        await userEvent.fill(page.getByLabelText('Fix “sailed on time”'), 'left on time');
        // Left open: what's typed counts, as it does with "These are right".
        await back();
        await expect.element(page.getByLabelText(TELL)).toBeVisible();

        await press('Next');
        const chips = page.getByRole('list', { name: 'What I heard' });
        await expect.element(chips.getByRole('button', { name: /^Fix led/ })).toHaveFocus();
        expect(page.getByText('Reading your story back…').query()).toBeNull();
        await press('These are right');
        expect(kept.at(-1)?.facts).toEqual(['led the handover', 'left on time']);
        expect(sent).toHaveLength(1);
      });

      it('goes back while the story’s still being read, without sending it twice', async () => {
        let answer: (facts: readonly string[]) => void = () => undefined;
        const { sent, closed } = heard(
          () =>
            new Promise((resolve) => {
              answer = resolve;
            }),
        );
        await tellIt(CREW.replace(' with Tunde and Kemi', ''));
        await sees('Reading your story back…');
        await back();
        await expect.element(page.getByLabelText(TELL)).toBeVisible();
        await press('Next');
        await sees('Reading your story back…');
        await back();
        answer(HEARD);
        await expect.element(page.getByLabelText(TELL)).toBeVisible();
        await press('Next');
        // Heard while they were away: there as they come.
        await sees('What I heard');
        expect(sent).toHaveLength(1);
        expect(closed).toEqual([]);
      });

      it('keeps “Back” and “Skip” on one line where they don’t fit beside its way on', async () => {
        heard();
        (document.body.lastElementChild as HTMLElement).style.width = '288px';
        await tellIt(CREW.replace(' with Tunde and Kemi', ''));
        await sees('What I heard');
        const top = (name: string) =>
          page.getByRole('button', { name, exact: true }).element().getBoundingClientRect().top;
        expect(top('Back')).toBe(top('Skip'));
        expect(top('Back')).toBeGreaterThan(top('These are right') + 40);
      });

      it('ends once where they skip the check while the story’s still being read', async () => {
        let answer: (facts: readonly string[]) => void = () => undefined;
        const { closed } = heard(
          () =>
            new Promise((resolve) => {
              answer = resolve;
            }),
        );
        await tellIt(CREW.replace(' with Tunde and Kemi', ''));
        await sees('Reading your story back…');
        await press('Skip');
        expect(closed).toEqual([true]);
        answer([]);
        await new Promise((resolve) => setTimeout(resolve));
        expect(closed).toEqual([true]);
      });

      it('has nothing to check where they took every chip out, and ends there', async () => {
        const { kept, closed } = heard(() => Promise.resolve(['ran the handover']));
        const words = CREW.replace(' with Tunde and Kemi', '');
        await tellIt(words);
        await press('Remove ran the handover');
        await back();
        await press('Next');
        await expect.poll(() => closed).toEqual([true]);
        expect(kept.at(-1)).toEqual({ words });
      });
    });
  });

  describe('with an AI to hear the story', () => {
    const TOLD =
      'Four of the crew were off sick, so I led the handover and in the end we sailed on time.';
    const HEARD = ['4 of the crew off sick', 'led the handover', 'sailed on time'];

    /** The card with an AI that hears `heard`, told a story with every piece, at its check. */
    async function toTheCheck(heard: () => Promise<readonly string[]>) {
      const asked: string[] = [];
      const shown = show(undefined, (words) => {
        asked.push(words);
        return heard();
      });
      await expect.element(page.getByText('Step 1 of 6', { exact: true })).toBeVisible();
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
      await userEvent.fill(
        page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
        TOLD,
      );
      await userEvent.click(page.getByRole('button', { name: 'Next' }));
      return { ...shown, asked };
    }

    it('asks who the people in it are once it’s told, two at most, and hears it as they said', async () => {
      const told =
        'Four of the crew were off sick, so I covered for Tunde and ran the handover with ' +
        'Kemi Adeyemi, Dr Okafor thanked us, and in the end we sailed on time.';
      const heardWho: (readonly Said[])[] = [];
      const { kept, closed } = show(undefined, (_words, who) => {
        heardWho.push(who);
        return Promise.resolve([]);
      });
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
      await userEvent.fill(
        page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
        told,
      );
      await userEvent.click(page.getByRole('button', { name: 'Next' }));

      // Still telling it: asked before it's heard, its first answer taking the keyboard.
      await expect.element(page.getByText('Step 3 of 6', { exact: true })).toBeVisible();
      await expect.element(page.getByText('Who’s Tunde?')).toBeVisible();
      await expect
        .element(
          page.getByText('I’ll say this in place of their name, so it isn’t sent to your AI.'),
        )
        .toBeVisible();
      await expect.element(page.getByRole('button', { name: 'My manager' })).toHaveFocus();
      // "Covered for" says Tunde is someone: no "Not a person" for him.
      await expect
        .element(page.getByRole('button', { name: 'Not a person' }))
        .not.toBeInTheDocument();
      await userEvent.click(page.getByRole('button', { name: 'Someone else' }));

      // Nothing around Kemi Adeyemi's name says it's someone's.
      await expect.element(page.getByText('Who’s Kemi Adeyemi?')).toBeVisible();
      await userEvent.click(page.getByRole('button', { name: 'Not a person' }));

      // Two at most: Dr Okafor isn't asked about, and the story moves on to be heard.
      await expect.poll(() => closed).toEqual([true]);
      expect(page.getByText('Who’s Okafor?').query()).toBeNull();
      const people = [
        { name: 'Tunde', as: 'someone' },
        { name: 'Kemi Adeyemi', as: null },
      ];
      await expect.poll(() => heardWho).toEqual([people]);
      expect(kept.at(-1)).toMatchObject({ words: told, people });
    });

    it('says a name skipped, or past the second, as “someone”, so none goes out by name', async () => {
      const told =
        'Four of the crew were off sick, so I ran the handover with Tunde, Kemi and Femi, and in ' +
        'the end we sailed on time.';
      const heardWho: (readonly Said[])[] = [];
      const { kept } = show(undefined, (_words, who) => {
        heardWho.push(who);
        return Promise.resolve([]);
      });
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
      await userEvent.fill(
        page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
        told,
      );
      await userEvent.click(page.getByRole('button', { name: 'Next' }));
      await expect.element(page.getByText('Who’s Tunde?')).toBeVisible();
      await userEvent.click(page.getByRole('button', { name: 'A colleague' }));
      await expect.element(page.getByText('Who’s Kemi?')).toBeVisible();
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));

      const people = [
        { name: 'Femi', as: 'someone' },
        { name: 'Tunde', as: 'a colleague' },
        { name: 'Kemi', as: 'someone' },
      ];
      await expect.poll(() => heardWho).toEqual([people]);
      expect(kept.at(-1)).toMatchObject({ people });
    });

    it('says a name not yet answered as “someone” where they leave to type it', async () => {
      const heardWho: (readonly Said[])[] = [];
      const { kept, typed } = show(undefined, (_words, who) => {
        heardWho.push(who);
        return Promise.resolve([]);
      });
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
      await userEvent.fill(
        page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
        'Four of the crew were off sick, so I covered for Tunde, and in the end we sailed on time.',
      );
      await userEvent.click(page.getByRole('button', { name: 'Next' }));
      await expect.element(page.getByText('Who’s Tunde?')).toBeVisible();
      await fromMenu('I’ll type it myself');

      expect(typed).toEqual([true]);
      expect(kept.at(-1)).toMatchObject({ people: [{ name: 'Tunde', as: 'someone' }] });
      expect(heardWho).toEqual([]);
    });

    it('keeps what’s typed and not yet sent where they leave to type it, a name in it as “someone”', async () => {
      const told = 'Four of the crew were off sick, so I covered for Tunde.';
      const heardWho: (readonly Said[])[] = [];
      const { kept, typed } = show(undefined, (_words, who) => {
        heardWho.push(who);
        return Promise.resolve([]);
      });
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
      await userEvent.click(page.getByRole('button', { name: 'Skip' }));
      await userEvent.fill(
        page.getByLabelText('Tell me what happened, like you’d tell a friend.'),
        told,
      );
      await fromMenu('I’ll type it myself');

      expect(typed).toEqual([true]);
      expect(kept.at(-1)).toEqual({ words: told, people: [{ name: 'Tunde', as: 'someone' }] });
      expect(heardWho).toEqual([]);
    });

    it('checks what it heard: a chip fixed, one removed, and the rest kept as confirmed', async () => {
      const { kept, closed, asked } = await toTheCheck(() => Promise.resolve(HEARD));

      // Every piece is there, so the gaps are passed by, and the check is the last step.
      await expect.element(page.getByText('Step 6 of 6', { exact: true })).toBeVisible();
      await expect.element(page.getByRole('list', { name: 'What I heard' })).toBeVisible();
      // The chips take the keyboard as they come, as each step does.
      await expect
        .element(page.getByRole('button', { name: 'Fix 4 of the crew off sick' }))
        .toHaveFocus();
      expect(asked).toEqual([TOLD]);
      await userEvent.click(page.getByRole('button', { name: 'Fix led the handover' }));
      await expect.element(page.getByLabelText('Fix “led the handover”')).toHaveFocus();
      await userEvent.fill(page.getByLabelText('Fix “led the handover”'), 'ran the handover');
      await userEvent.click(page.getByRole('button', { name: 'Done' }));
      await userEvent.click(page.getByRole('button', { name: 'Remove sailed on time' }));
      await expect
        .element(page.getByText('Tap one to fix it. Only what you keep goes into an answer.'))
        .toBeVisible();
      await userEvent.click(page.getByRole('button', { name: 'These are right' }));

      expect(kept.at(-1)).toEqual({
        words: TOLD,
        facts: ['4 of the crew off sick', 'ran the handover'],
      });
      expect(closed).toEqual([true]);
    });

    it('keeps a fix still open as it’s typed, where “These are right” comes before “Done”', async () => {
      const { kept } = await toTheCheck(() => Promise.resolve(HEARD));
      await userEvent.click(page.getByRole('button', { name: 'Fix led the handover' }));
      await userEvent.fill(page.getByLabelText('Fix “led the handover”'), 'ran the handover');

      await userEvent.click(page.getByRole('button', { name: 'These are right' }));

      expect(kept.at(-1)?.facts).toEqual([
        '4 of the crew off sick',
        'ran the handover',
        'sailed on time',
      ]);
    });

    it('keeps a fix still open as it’s typed where another chip is removed', async () => {
      const { kept } = await toTheCheck(() => Promise.resolve(HEARD));
      await userEvent.click(page.getByRole('button', { name: 'Fix led the handover' }));
      await userEvent.fill(page.getByLabelText('Fix “led the handover”'), 'ran the handover');

      await userEvent.click(page.getByRole('button', { name: 'Remove sailed on time' }));
      await userEvent.click(page.getByRole('button', { name: 'These are right' }));

      expect(kept.at(-1)?.facts).toEqual(['4 of the crew off sick', 'ran the handover']);
    });

    it('keeps a fix still open as it’s typed where another chip is opened to fix', async () => {
      const { kept } = await toTheCheck(() => Promise.resolve(HEARD));
      await userEvent.click(page.getByRole('button', { name: 'Fix led the handover' }));
      await userEvent.fill(page.getByLabelText('Fix “led the handover”'), 'ran the handover');

      await userEvent.click(page.getByRole('button', { name: 'Fix sailed on time' }));
      await userEvent.click(page.getByRole('button', { name: 'These are right' }));

      expect(kept.at(-1)?.facts).toEqual([
        '4 of the crew off sick',
        'ran the handover',
        'sailed on time',
      ]);
    });

    it('gives the keyboard to “These are right” where the last chip is removed', async () => {
      const { kept } = await toTheCheck(() => Promise.resolve(['led the handover']));
      await userEvent.click(page.getByRole('button', { name: 'Remove led the handover' }));

      const keep = page.getByRole('button', { name: 'These are right' });
      await expect.element(keep).toHaveFocus();
      await userEvent.click(keep);
      expect(kept.at(-1)).toEqual({ words: TOLD });
    });

    it('keeps none of what it heard where the check is skipped', async () => {
      const { kept, closed } = await toTheCheck(() => Promise.resolve(HEARD));
      await expect.element(page.getByRole('button', { name: 'These are right' })).toBeVisible();

      await userEvent.click(page.getByRole('button', { name: 'Skip' }));

      expect(kept.at(-1)).toEqual({ words: TOLD });
      expect(closed).toEqual([true]);
    });

    it('leaves the check out where it heard nothing, or couldn’t hear', async () => {
      for (const heard of [
        () => Promise.resolve([]),
        () => Promise.reject(new Error('No AI answered.')),
      ]) {
        const { kept, closed } = await toTheCheck(heard);

        await expect.poll(() => closed).toEqual([true]);
        expect(kept.at(-1)).toEqual({ words: TOLD });
        root?.unmount();
        document.body.replaceChildren();
      }
    });
  });
});
