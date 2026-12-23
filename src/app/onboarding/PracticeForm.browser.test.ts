import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import type { Standing } from '../../bank/standing';
import { plan, type Step } from '../../engine/plan';
import { snapshotOf } from '../../page/snapshot/fields';
import { ElementIds } from '../../page/snapshot/ids';
import { Profile } from '../../profiles/profile';
import '../../ui/tokens.css';
import '../../ui/base.css';
import { withMotion } from '../../ui/browser-test-motion';
import { sentRows } from './practice-done';
import { fillPractice } from './practice-run';
import { PracticeForm } from './PracticeForm';
import { fitWords } from '../../engine/fit';

/*
 * The practice application as fillfree's form engine meets it (SPEC 4.1, step 7): the page snapshot
 * reads each question as it would a real form's, the plan answers every one from the person's
 * profile and saved answers, leaving only what they're looking for next, and the fill puts them in.
 */

let root: Root | undefined;

afterEach(() => {
  root?.unmount();
  root = undefined;
  document.body.replaceChildren();
});

function show() {
  const host = document.createElement('div');
  document.body.append(host);
  const shown = createRoot(host);
  root = shown;
  flushSync(() => {
    shown.render(createElement(PracticeForm, { job: 'Harbour Pilot', onSubmit: () => undefined }));
  });
  return host;
}

const profile = Profile.parse({
  id: 'p1',
  createdAt: 1,
  updatedAt: 1,
  name: 'Pilotage',
  contact: {
    fullName: 'Marisol Quenby',
    email: 'marisol.q@example.com',
    phone: '+44 20 7946 0000',
    location: { city: 'Inverness' },
  },
  links: [{ id: 'l1', kind: 'linkedin', url: 'https://www.linkedin.com/in/marisol-example' }],
  experience: [
    {
      id: 'r1',
      company: 'Tidewater Ferries',
      title: 'Harbour Pilot',
      start: '2019',
      current: true,
    },
  ],
});
// They can work in Ireland, and would need sponsorship anywhere else.
const saved: Standing[] = [
  { topic: 'work', country: 'IE', choice: 'yes' },
  { topic: 'elsewhere', choice: 'sponsor' },
];

/** What a step does with its field, in words: who answers it, and with what. */
function outcome(step: Step) {
  if (step.by !== 'code') return step.by;
  return fitWords(step.fit);
}

describe('the practice application', () => {
  it('is read as a real form, and filled from the profile and saved answers but for one question', () => {
    const fields = snapshotOf(show(), new ElementIds());
    const steps = plan(fields, { profile, saved, workIn: ['IE'] });
    expect(steps.map((step) => [step.field.label, step.field.kind, outcome(step)])).toEqual([
      ['First name', 'text', 'Marisol'],
      ['Last name', 'text', 'Quenby'],
      ['Email', 'email', 'marisol.q@example.com'],
      ['Phone', 'tel', '+44 20 7946 0000'],
      ['City', 'text', 'Inverness'],
      ['LinkedIn profile', 'url', 'https://www.linkedin.com/in/marisol-example'],
      ['Current company', 'text', 'Tidewater Ferries'],
      ['Current title', 'text', 'Harbour Pilot'],
      ['Will you now or in the future need visa sponsorship to work in the UK?', 'select', 'Yes'],
      ['What are you looking for in your next role?', 'longText', 'model'],
    ]);
    // Each is the page's own question, its words as the form gives them.
    expect(steps.every((step) => step.field.group === '' && step.field.hint === '')).toBe(true);
  });

  it('leaves the person what fillfree doesn’t know, and guesses none of it', () => {
    const fields = snapshotOf(show(), new ElementIds());
    const steps = plan(fields, { profile: undefined, saved: [], workIn: null });
    expect(steps.map((step) => [step.field.label, step.by])).toEqual([
      ['First name', 'person'],
      ['Last name', 'person'],
      ['Email', 'person'],
      ['Phone', 'person'],
      ['City', 'person'],
      ['LinkedIn profile', 'person'],
      ['Current company', 'person'],
      ['Current title', 'person'],
      ['Will you now or in the future need visa sponsorship to work in the UK?', 'person'],
      ['What are you looking for in your next role?', 'model'],
    ]);
  });
});

describe('filling the practice application', () => {
  /** What each box and list of the form holds now, in the form's order. */
  const values = (form: Element) =>
    [...form.querySelectorAll('input, select, textarea')].map(
      (control) => (control as HTMLInputElement).value,
    );

  it('puts in every answer code has, and leaves the person the rest, first in line for focus', async () => {
    const form = show().querySelector('form');
    if (form === null) throw new Error('no form');
    const result = await fillPractice(form, { profile, saved, workIn: ['IE'] });
    expect(values(form)).toEqual([
      'Marisol',
      'Quenby',
      'marisol.q@example.com',
      '+44 20 7946 0000',
      'Inverness',
      'https://www.linkedin.com/in/marisol-example',
      'Tidewater Ferries',
      'Harbour Pilot',
      'Yes',
      '',
    ]);
    expect(result).toEqual({
      filled: 9,
      total: 10,
      yours: 1,
      firstYours: form.querySelector('textarea'),
      stopped: false,
    });
  });

  it('fills one field after another, the pace apart, and says which as it goes', async () => {
    const form = show().querySelector('form');
    if (form === null) throw new Error('no form');
    const told: { element: Element; at: number }[] = [];
    const result = await fillPractice(
      form,
      { profile, saved, workIn: ['IE'] },
      {
        pace: 40,
        onFilled: (element) => told.push({ element, at: performance.now() }),
      },
    );
    expect(result).toMatchObject({ filled: 9, stopped: false });
    // Each of the eight boxes, then the list, in the form's order.
    expect(told.map(({ element }) => element)).toEqual([...form.querySelectorAll('input, select')]);
    const gaps = told.slice(1).map(({ at }, index) => at - (told[index]?.at ?? 0));
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(35);
  });

  it('stops before the next field once told to, and the rest stay empty', async () => {
    const form = show().querySelector('form');
    if (form === null) throw new Error('no form');
    let told = 0;
    const result = await fillPractice(
      form,
      { profile, saved, workIn: ['IE'] },
      {
        onFilled: () => {
          told += 1;
        },
        stopped: () => told === 3,
      },
    );
    expect(result).toMatchObject({ filled: 3, total: 10, stopped: true });
    expect(values(form)).toEqual([
      'Marisol',
      'Quenby',
      'marisol.q@example.com',
      '',
      '',
      '',
      '',
      '',
      '',
      '',
    ]);
  });

  it('keeps what the person typed, and counts only what it filled', async () => {
    const form = show().querySelector('form');
    const first = form?.querySelector('input');
    if (!form || !first) throw new Error('no form');
    first.value = 'Mari';
    const result = await fillPractice(form, { profile, saved: [], workIn: null });
    expect(values(form).slice(0, 2)).toEqual(['Mari', 'Quenby']);
    // The sponsorship question has no saved answer now, so it's theirs, before the last.
    expect(result).toMatchObject({ filled: 7, total: 10, yours: 2 });
    expect(result.firstYours).toBe(form.querySelector('select'));
  });
});

describe('the practice application as it was sent', () => {
  it('is read back for practice done: the name, the email, sponsorship and what they want, as answered', async () => {
    const form = show().querySelector('form');
    if (form === null) throw new Error('no form');
    expect(sentRows(form)).toEqual([]);
    await fillPractice(form, { profile, saved, workIn: ['IE'] });
    expect(sentRows(form)).toEqual([
      { label: 'Name', value: 'Marisol Quenby' },
      { label: 'Email', value: 'marisol.q@example.com' },
      { label: 'Visa sponsorship for the UK', value: 'Yes' },
    ]);
  });

  it('reads back what they’re looking for by its first sentence, for its box on the picture', async () => {
    const form = show().querySelector('form');
    const answer = form?.querySelector('textarea');
    if (!form || !answer) throw new Error('no form');
    await fillPractice(form, { profile, saved, workIn: ['IE'] });
    answer.value =
      'I want my work to help small businesses, and room to grow as a designer.\n\n' +
      'For this job: I like that this team builds tools for independent shops.';
    expect(sentRows(form).at(-1)).toEqual({
      label: 'What you’re looking for',
      value: 'I want my work to help small businesses, and room to grow as a designer.',
    });
  });

  it('marks the question the panel’s card asks in the card’s yellow, with the card’s words, so it isn’t read as focus or as the fill', () => {
    const host = document.createElement('div');
    host.style.width = '788px';
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    const render = (asked?: string) => {
      flushSync(() => {
        shown.render(
          createElement(PracticeForm, {
            job: 'Harbour Pilot',
            onSubmit: () => undefined,
            ...(asked === undefined ? {} : { asked }),
          }),
        );
      });
    };
    render();
    expect(host.textContent).not.toContain('One for you');
    const question = [...host.querySelectorAll('label')].find(
      (label) => label.textContent === 'What are you looking for in your next role?',
    );
    const box = question === undefined ? null : document.getElementById(question.htmlFor);
    if (box === null) throw new Error('No question.');
    render(box.id);
    const tag = [...host.querySelectorAll('span')].find(
      (span) => span.textContent === 'One for you',
    );
    if (tag === undefined) throw new Error('No tag.');
    // On the band's top edge (4 pixels outside the box), at its right.
    const [ring, mark] = [box.getBoundingClientRect(), tag.getBoundingClientRect()];
    expect(Math.abs(mark.top + mark.height / 2 - (ring.top - 4))).toBeLessThanOrEqual(1);
    expect(mark.right).toBeLessThan(ring.right);
    expect(mark.left).toBeGreaterThan(ring.left + ring.width / 2);
    // The tag and the band are the highlighter's, as the card is; the accent is the fill's ring
    // and the focus ring's.
    const colourOf = (token: string) => {
      const probe = document.createElement('span');
      probe.style.background = `var(${token})`;
      document.body.append(probe);
      const colour = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return colour;
    };
    const slot = box.parentElement;
    if (slot === null) throw new Error('No slot.');
    expect(getComputedStyle(tag).backgroundColor).toBe(colourOf('--highlighter'));
    expect(getComputedStyle(slot, '::before').borderTopColor).toBe(colourOf('--highlighter'));
    expect(colourOf('--highlighter')).not.toBe(colourOf('--accent'));
    // Hugging the box: the band is as wide as the gap it stands in.
    expect(getComputedStyle(slot, '::before').borderTopWidth).toBe('4px');
  });

  it('is drawn in a site’s own colours, not on fillfree’s surfaces, in light and in dark', () => {
    const host = document.createElement('div');
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    flushSync(() => {
      shown.render(
        createElement(PracticeForm, { job: 'Harbour Pilot', onSubmit: () => undefined }),
      );
    });
    const form = host.querySelector('form');
    const box = host.querySelector('input');
    const label = host.querySelector('label');
    if (form === null || box === null || label === null) throw new Error('No form.');
    const colourOf = (token: string) => {
      const probe = document.createElement('span');
      probe.style.background = `var(${token})`;
      document.body.append(probe);
      const colour = getComputedStyle(probe).backgroundColor;
      probe.remove();
      return colour;
    };
    for (const theme of ['light', 'dark']) {
      document.documentElement.dataset['theme'] = theme;
      expect(getComputedStyle(form).backgroundColor, theme).toBe(colourOf('--site'));
      expect(getComputedStyle(box).backgroundColor, theme).toBe(colourOf('--site'));
      expect(getComputedStyle(box).borderTopColor, theme).toBe(colourOf('--site-input-border'));
      expect(getComputedStyle(label).color, theme).toBe(colourOf('--site-label'));
    }
    // In dark fillfree's panel is navy; the page beside it is a grey with no colour in it.
    document.documentElement.dataset['theme'] = 'dark';
    expect(colourOf('--site')).not.toBe(colourOf('--panel'));
    const [red, green, blue] = (colourOf('--site').match(/\d+/g) ?? []).map(Number);
    expect(Math.abs((blue ?? 0) - (red ?? 0))).toBeLessThanOrEqual(4);
    expect(green).toBe(red);
    delete document.documentElement.dataset['theme'];
  });

  it('flashes a field from full as its value lands, and rings only the one being written', async () => {
    await withMotion();
    const host = document.createElement('div');
    host.style.width = '788px';
    document.body.append(host);
    const shown = createRoot(host);
    root = shown;
    const render = (filled: ReadonlySet<string>, writing?: string) => {
      flushSync(() => {
        shown.render(
          createElement(PracticeForm, {
            job: 'Harbour Pilot',
            onSubmit: () => undefined,
            filled,
            ...(writing === undefined ? {} : { writing }),
          }),
        );
      });
    };
    render(new Set());
    const [first, last] = ['First name', 'Last name'].map((name) => {
      const label = [...host.querySelectorAll('label')].find((each) => each.textContent === name);
      const box = label === undefined ? null : document.getElementById(label.htmlFor);
      if (box === null) throw new Error(`No ${name}.`);
      return box;
    });
    if (first === undefined || last === undefined) throw new Error('No boxes.');
    // Writing the last name, with the first filled: one ring, round the last name's slot.
    render(new Set([first.id]), last.id);
    expect(host.querySelectorAll('[data-writing]')).toHaveLength(1);
    expect(last.parentElement?.hasAttribute('data-writing')).toBe(true);
    // The first name's flash starts at its brightest, as its value landed.
    const flash = first.parentElement
      ?.getAnimations({ subtree: true })
      .find(
        (animation) =>
          animation instanceof CSSAnimation && animation.animationName.includes('flash'),
      );
    expect(
      flash?.effect instanceof KeyframeEffect && flash.effect.getKeyframes()[0]?.['opacity'],
    ).toBe('0.5');
  });
});
