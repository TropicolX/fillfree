import { createElement, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it } from 'vitest';
import '../../ui/tokens.css';
import { accepts, type Fit } from '../../engine/fit';
import { snapshotOf, type Field } from '../snapshot/fields';
import { ElementIds } from '../snapshot/ids';
import { attach, fill } from './fill';

/* Putting a planned fill into a real page, the way the page's own code will notice. */

const page = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

afterEach(() => {
  document.body.replaceChildren();
});

/** The page read, and one of its fields by what it asks. */
function read(root: Element) {
  const ids = new ElementIds();
  const fields = snapshotOf(root, ids);
  const field = (label: string): Field => {
    const found = fields.find((each) => each.label === label);
    if (found === undefined) throw new Error(`no field "${label}"`);
    return found;
  };
  return { ids, field };
}

const text = (words: string): Fit => ({ kind: 'text', text: words, sure: true });

/** How many times each event reached an element. */
function heard(element: Element | null) {
  const counts = { input: 0, change: 0 };
  element?.addEventListener('input', () => (counts.input += 1));
  element?.addEventListener('change', () => (counts.change += 1));
  return counts;
}

/**
 * A box that writes its own shape round what's typed, as Workable's dates do: a change that no key
 * going down came before is given back what it held. The keys it heard.
 */
function takesKeys(input: HTMLInputElement | null) {
  const keys: string[] = [];
  let [held, typed] = [input?.value ?? '', false];
  input?.addEventListener('keydown', ({ key }) => {
    keys.push(key);
    typed = true;
  });
  input?.addEventListener('input', () => {
    if (typed) held = input.value;
    else input.value = held;
    typed = false;
  });
  return keys;
}

describe('filling a field on the page', () => {
  it('types words into a text field and a text area, and tells the page', async () => {
    const root = page(`
      <label>First name <input name="first"></label>
      <label>Why do you want to work here? <textarea name="why"></textarea></label>`);
    const { ids, field } = read(root);
    const first = root.querySelector('input');
    const events = heard(first);

    expect(await fill(field('First name'), text('Linnea'), ids)).toEqual({
      done: true,
      value: 'Linnea',
    });
    expect(first?.value).toBe('Linnea');
    expect(events).toEqual({ input: 1, change: 1 });
    await fill(field('Why do you want to work here?'), text('The routes.'), ids);
    expect(root.querySelector('textarea')?.value).toBe('The routes.');
  });

  it('reaches a field React controls, so its state takes the words', async () => {
    function Email() {
      const [value, setValue] = useState('');
      return createElement(
        'label',
        null,
        'Email ',
        createElement('input', {
          name: 'email',
          value,
          onChange: (event: { target: HTMLInputElement }) => {
            setValue(event.target.value);
          },
        }),
        createElement('output', null, value),
      );
    }
    const host = page('');
    const root = createRoot(host);
    root.render(createElement(Email));
    await expect.poll(() => host.querySelector('input')).not.toBeNull();

    const { ids, field } = read(host);
    await fill(field('Email'), text('linnea.h@example.com'), ids);
    // React's own state has it, not just the element: a re-render keeps it.
    await expect.poll(() => host.querySelector('output')?.textContent).toBe('linnea.h@example.com');
    expect(host.querySelector('input')?.value).toBe('linnea.h@example.com');
    root.unmount();
  });

  it('picks a list’s option by its value, and a radio button by pressing it', async () => {
    const root = page(`
      <label>Gender
        <select name="gender"><option value="">Select…</option><option value="w">Woman</option></select>
      </label>
      <fieldset>
        <legend>Are you legally authorized to work in the United States?</legend>
        <label><input type="radio" name="authorized" value="1"> Yes</label>
        <label><input type="radio" name="authorized" value="0"> No</label>
      </fieldset>`);
    const { ids, field } = read(root);
    const select = root.querySelector('select');
    const events = heard(select);

    const gender = field('Gender');
    const woman = gender.options.find((option) => option.label === 'Woman');
    if (woman === undefined) throw new Error('no option');
    expect(await fill(gender, { kind: 'option', option: woman, sure: true }, ids)).toEqual({
      done: true,
      value: 'Woman',
    });
    expect(select?.value).toBe('w');
    expect(events).toEqual({ input: 1, change: 1 });

    const asked = field('Are you legally authorized to work in the United States?');
    const [yes] = asked.options;
    if (yes === undefined) throw new Error('no option');
    const radios = heard(root.querySelector('input[value="1"]'));
    expect(await fill(asked, { kind: 'option', option: yes, sure: true }, ids)).toEqual({
      done: true,
      value: 'Yes',
    });
    expect(root.querySelector<HTMLInputElement>('input[value="1"]')?.checked).toBe(true);
    expect(radios.change).toBe(1);
  });

  it('writes a date as a date field takes it', async () => {
    const root = page('<label>Available start date <input type="date" name="start"></label>');
    const { ids, field } = read(root);
    await fill(field('Available start date'), text('2026-03-10'), ids);
    expect(root.querySelector('input')?.value).toBe('2026-03-10');
  });

  it('leaves a field that has gone, or that the person couldn’t change either', async () => {
    const root = page(`
      <label>First name <input name="first"></label>
      <label>Requisition ID <input name="req"></label>
      <fieldset>
        <legend>Are you a veteran?</legend>
        <label><input type="radio" name="veteran" value="1"> Yes</label>
        <label><input type="radio" name="veteran" value="0"> No</label>
      </fieldset>`);
    const { ids, field } = read(root);
    const first = field('First name');
    const requisition = field('Requisition ID');
    const veteran = field('Are you a veteran?');
    root.querySelector('input[name="first"]')?.remove();
    root.querySelector('input[name="req"]')?.setAttribute('readonly', '');
    for (const radio of root.querySelectorAll('input[name="veteran"]')) {
      radio.setAttribute('disabled', '');
    }
    const [yes] = veteran.options;
    if (yes === undefined) throw new Error('no option');

    expect(await fill(first, text('Linnea'), ids)).toEqual({ done: false, why: 'gone' });
    expect(await fill(requisition, text('R-1'), ids)).toEqual({ done: false, why: 'locked' });
    expect(await fill(veteran, { kind: 'option', option: yes, sure: true }, ids)).toEqual({
      done: false,
      why: 'locked',
    });
    expect(root.querySelector<HTMLInputElement>('input[name="veteran"]')?.checked).toBe(false);
  });

  it('says so when the field throws the words away', async () => {
    const root = page(`
      <label>Hours a week <input type="number" name="hours"></label>
      <label>Interview slot <input type="time" name="slot"></label>`);
    const { ids, field } = read(root);
    expect(await fill(field('Hours a week'), text('about five'), ids)).toEqual({
      done: false,
      why: 'refused',
    });
    expect(await fill(field('Interview slot'), text('2026-03-10'), ids)).toEqual({
      done: false,
      why: 'refused',
    });
  });

  /** A plain box whose script keeps the figures of what's typed, in threes, as Workable's does. */
  const onlyFigures = (box: HTMLInputElement | HTMLTextAreaElement | null) => {
    box?.addEventListener('input', () => {
      const figures = box.value.replace(/\D/g, '');
      box.value = figures.replace(/\B(?=(\d{3})+$)/g, ',');
    });
  };

  it.each([
    ['<input name="pay">', ''],
    ['<textarea name="pay"></textarea>', ''],
    ['<input name="pay" value="40,000">', '40,000'],
  ])(
    'takes back a number made of two amounts, and reads the box as a number’s after: %s',
    async (box, held) => {
      const root = page(`<label>Salary expectations ${box}</label>`);
      const input = root.querySelector<HTMLInputElement | HTMLTextAreaElement>('[name="pay"]');
      onlyFigures(input);
      const before = read(root);
      const asked = before.field('Salary expectations');
      expect(asked.kind).not.toBe('number');
      expect(await fill(asked, text('£45,000 to £55,000 a year'), before.ids)).toEqual({
        done: false,
        why: 'refused',
      });
      expect(input?.value).toBe(held);

      const { ids, field } = read(root);
      const again = field('Salary expectations');
      expect(again.kind).toBe('number');
      expect(await fill(again, text('48000'), ids)).toEqual({ done: true, value: '48,000' });
    },
  );

  it('leaves a box as it was read where all it did was write an amount its own way', async () => {
    const root = page('<label>Salary expectations <input name="pay"></label>');
    onlyFigures(root.querySelector('input'));
    const { ids, field } = read(root);
    expect(await fill(field('Salary expectations'), text('£45,000'), ids)).toEqual({
      done: true,
      value: '45,000',
    });
    expect(read(root).field('Salary expectations').kind).toBe('text');
  });

  it('leaves a list box’s options for later, rather than calling them gone', async () => {
    const root = page(`
      <div role="listbox" aria-label="Preferred office">
        <div role="option" aria-selected="false">Ystad</div>
        <div role="option" aria-selected="false">Kalmar</div>
      </div>`);
    const { ids, field } = read(root);
    const office = field('Preferred office');
    const [first] = office.options;
    if (first === undefined) throw new Error('no option');
    expect(await fill(office, { kind: 'option', option: first, sure: true }, ids)).toEqual({
      done: false,
      why: 'not-yet',
    });
  });

  it('types into a rich-text editor, over what it held, and tells the page', async () => {
    const root = page(
      '<div contenteditable="true" role="textbox" aria-label="Cover note"><p>Draft</p></div>',
    );
    const { ids, field } = read(root);
    const events = heard(root.querySelector('[contenteditable]'));
    expect(await fill(field('Cover note'), text('Hello there'), ids)).toEqual({
      done: true,
      value: 'Hello there',
    });
    expect(root.querySelector('[contenteditable]')?.textContent).toBe('Hello there');
    expect(events.input).toBeGreaterThan(0);
  });

  it('reaches an editor that keeps its own words, as editors reading "beforeinput" do', async () => {
    const root = page('<div contenteditable="true" role="textbox" aria-label="Cover note"></div>');
    const editor = root.querySelector<HTMLElement>('[contenteditable]');
    if (editor === null) throw new Error('no editor');
    // Its own record of the words, which it draws the page from, as Lexical or Slate keeps one.
    let words = '';
    editor.addEventListener('beforeinput', (event) => {
      event.preventDefault();
      if (event.inputType === 'insertText') words = event.data ?? '';
      editor.textContent = words;
    });
    const { ids, field } = read(root);
    expect(await fill(field('Cover note'), text('Hello'), ids)).toMatchObject({ done: true });
    expect(words).toBe('Hello');
  });

  it('presses a key first in a box that takes a change only after one, and in no other', async () => {
    const root = page('<label>Start date <input></label><label>Town <input></label>');
    const { ids, field } = read(root);
    const [date, town] = root.querySelectorAll('input');
    const keys = takesKeys(date ?? null);
    const others: string[] = [];
    town?.addEventListener('keydown', ({ key }) => others.push(key));

    expect(await fill(field('Start date'), text('03/2021'), ids)).toEqual({
      done: true,
      value: '03/2021',
    });
    expect(date?.value).toBe('03/2021');
    expect(keys).toEqual(['0']);
    await fill(field('Town'), text('Ystad'), ids);
    expect(others).toEqual([]);
  });

  it('presses a key in such a box over what it holds, and none where the page writes it its own way', async () => {
    const root = page('<label>Start date <input value="03/2021"></label>');
    const { ids, field } = read(root);
    const input = root.querySelector('input');
    const keys = takesKeys(input);

    expect(await fill(field('Start date'), text('02/1998'), ids)).toEqual({
      done: true,
      value: '02/1998',
    });
    expect(input?.value).toBe('02/1998');
    expect(keys).toEqual(['0']);

    const phones = page('<label>Phone <input value="+1 555 0100"></label>');
    const phone = phones.querySelector('input');
    const pressed: string[] = [];
    phone?.addEventListener('keydown', ({ key }) => pressed.push(key));
    phone?.addEventListener('input', () => {
      phone.value = phone.value.replace('+1555', '+1 555 ');
    });
    const again = read(phones);
    expect(await fill(again.field('Phone'), text('+15550200'), again.ids)).toEqual({
      done: true,
      value: '+1 555 0200',
    });
    expect(pressed).toEqual([]);
  });

  it('says so when an editor takes no typing, even with a draft in it', async () => {
    const draft = page(
      '<div contenteditable="true" role="textbox" aria-label="Cover note"><p>Draft</p></div>',
    );
    draft.querySelector('[contenteditable]')?.addEventListener('beforeinput', (event) => {
      event.preventDefault();
    });
    const reread = read(draft);
    expect(await fill(reread.field('Cover note'), text('Hello'), reread.ids)).toEqual({
      done: false,
      why: 'refused',
    });
    draft.remove();
    const root = page('<div contenteditable="true" role="textbox" aria-label="Cover note"></div>');
    root.querySelector('[contenteditable]')?.addEventListener('beforeinput', (event) => {
      event.preventDefault();
    });
    const { ids, field } = read(root);
    expect(await fill(field('Cover note'), text('Hello'), ids)).toEqual({
      done: false,
      why: 'refused',
    });
  });
});

describe('answering a yes or no asked as two buttons', () => {
  /**
   * Two buttons that say whether they're pressed. With `deaf`, ones that ignore a press; with
   * `late`, ones that say so a moment after it, as a page that draws from its own state does.
   */
  function yesNo(deaf = false, late = 0) {
    const root = page(`
      <label for="an-id-nothing-has">Will you need sponsorship?</label>
      <div><button aria-pressed="false">Yes</button><button aria-pressed="false">No</button></div>`);
    const buttons = [...root.querySelectorAll('button')];
    for (const button of buttons) {
      button.addEventListener('click', () => {
        if (deaf) return;
        const say = () => {
          for (const each of buttons) each.setAttribute('aria-pressed', String(each === button));
        };
        if (late === 0) say();
        else setTimeout(say, late);
      });
    }
    return { root, buttons };
  }
  const option = (field: Field, label: string): Fit => {
    const found = field.options.find((each) => each.label === label);
    if (found === undefined) throw new Error(`no choice "${label}"`);
    return { kind: 'option', option: found, sure: true };
  };

  it('presses the button that says the answer, and the page has it', async () => {
    const { root, buttons } = yesNo();
    const { ids, field } = read(root);
    const asked = field('Will you need sponsorship?');

    expect(await fill(asked, option(asked, 'No'), ids)).toEqual({ done: true, value: 'No' });

    expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual(['false', 'true']);
  });

  it('waits for a page that says a button is pressed a moment after the press', async () => {
    // React puts a press's change on the page after the click has returned.
    const { root, buttons } = yesNo(false, 60);
    const { ids, field } = read(root);
    const asked = field('Will you need sponsorship?');

    expect(await fill(asked, option(asked, 'Yes'), ids)).toEqual({ done: true, value: 'Yes' });

    expect(buttons.map((button) => button.getAttribute('aria-pressed'))).toEqual(['true', 'false']);
  });

  it('says a press the page ignored answered nothing', async () => {
    const { root } = yesNo(true);
    const { ids, field } = read(root);
    const asked = field('Will you need sponsorship?');

    expect(await fill(asked, option(asked, 'Yes'), ids)).toEqual({ done: false, why: 'refused' });
  });
});

describe('a question asked with the browser’s own radio buttons', () => {
  it('is answered though a page wrote on them once that they aren’t chosen', async () => {
    const root = page(`
      <fieldset><legend>Will you need sponsorship?</legend>
        <label><input type="radio" name="q" aria-checked="false">Yes</label>
        <label><input type="radio" name="q" aria-checked="false">No</label></fieldset>`);
    const { ids, field } = read(root);
    const asked = field('Will you need sponsorship?');
    const no = asked.options.find((each) => each.label === 'No');
    if (no === undefined) throw new Error('no choice "No"');

    const pressed = await fill(asked, { kind: 'option', option: no, sure: true }, ids);
    expect(pressed).toEqual({ done: true, value: 'No' });
    expect([...root.querySelectorAll('input')].map((each) => each.checked)).toEqual([false, true]);
  });
});

describe('a question asked with a site’s own radio buttons', () => {
  /** A yes or no as Workable draws it: a press reaches the browser's own radio button or nothing. */
  function drawnAround({ deaf = false, says = 'aria-checked', disabled = '' } = {}) {
    const root = page(`
      <span id="q">Will you need sponsorship?</span>
      <fieldset role="radiogroup" aria-labelledby="q">
        ${['Yes', 'No']
          .map(
            (words) => `
              <div role="radio" aria-labelledby="q w-${words}" ${says}="false">
                <label><input type="radio" name="q1" aria-hidden="true" ${disabled}>
                  <span id="w-${words}">${words}</span></label>
              </div>`,
          )
          .join('')}
      </fieldset>`);
    const radios = [...root.querySelectorAll('[role="radio"]')];
    for (const radio of radios) {
      radio.querySelector('input')?.addEventListener('change', () => {
        if (deaf) return;
        for (const each of radios) each.setAttribute(says, String(each === radio));
      });
    }
    const { ids, field } = read(root);
    const asked = field('Will you need sponsorship?');
    const no = asked.options.find((each) => each.label === 'No');
    if (no === undefined) throw new Error('no choice "No"');
    return {
      press: () => fill(asked, { kind: 'option', option: no, sure: true }, ids),
      said: () => radios.map((radio) => radio.getAttribute(says)),
    };
  }

  it('is answered through the browser’s own inside it, which is what takes the press', async () => {
    const { press, said } = drawnAround();

    expect(await press()).toEqual({ done: true, value: 'No' });
    expect(said()).toEqual(['false', 'true']);
  });

  it('isn’t answered where the button never says it’s chosen', async () => {
    expect(await drawnAround({ deaf: true }).press()).toEqual({ done: false, why: 'refused' });
  });

  it('is taken as answered where a button never says either way', async () => {
    const { press } = drawnAround({ deaf: true, says: 'data-on' });

    expect(await press()).toEqual({ done: true, value: 'No' });
  });

  it('is locked where the browser’s own is', async () => {
    expect(await drawnAround({ disabled: 'disabled' }).press()).toEqual({
      done: false,
      why: 'locked',
    });
  });

  it('is answered by a press on the button itself where there’s none inside it', async () => {
    const root = page(`
      <p id="q">Notice period</p>
      <div role="radiogroup" aria-labelledby="q"><div role="radio" aria-checked="false">None</div></div>`);
    const radio = root.querySelector('[role="radio"]');
    radio?.addEventListener('click', () => {
      setTimeout(() => {
        radio.setAttribute('aria-checked', 'true');
      }, 60);
    });
    const { ids, field } = read(root);
    const [none] = field('Notice period').options;
    if (none === undefined) throw new Error('no option');

    expect(
      await fill(field('Notice period'), { kind: 'option', option: none, sure: true }, ids),
    ).toEqual({ done: true, value: 'None' });
    expect(radio?.getAttribute('aria-checked')).toBe('true');
  });
});

describe('attaching a file', () => {
  const BYTES = new Uint8Array([37, 80, 68, 70, 0, 255, 128, 10]);
  const resume = (name = 'linnea-haverkamp.pdf', type = 'application/pdf') =>
    new File([BYTES], name, { type });

  it('gives a file input the file, as choosing it does, and tells the page', async () => {
    // As sites draw it: the input unseen, under a button of the site's own.
    const root = page(`
      <label>
        <div>Resume/CV</div>
        <a class="attach" style="position: relative; display: inline-block">
          <span>Attach resume/CV</span>
          <input type="file" name="resume" style="position: absolute; inset: 0; opacity: 0">
        </a>
      </label>`);
    const { ids, field } = read(root);
    const input = root.querySelector('input');
    const events = heard(input);

    expect(attach(field('Resume/CV'), resume(), ids)).toEqual({
      done: true,
      value: 'linnea-haverkamp.pdf',
    });
    const [file] = input?.files ?? [];
    expect([file?.name, file?.type, file?.size]).toEqual([
      'linnea-haverkamp.pdf',
      'application/pdf',
      8,
    ]);
    expect([...new Uint8Array((await file?.arrayBuffer()) ?? new ArrayBuffer(0))]).toEqual([
      ...BYTES,
    ]);
    expect(events).toEqual({ input: 1, change: 1 });
  });

  it('attaches nothing where the input says it doesn’t take such a file, or is locked', () => {
    const root = page(`
      <label>Resume <input type="file" name="resume" accept=".pdf"></label>
      <label>Portfolio <input type="file" name="portfolio" disabled></label>`);
    const { ids, field } = read(root);
    const word = resume(
      'linnea-haverkamp.docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );

    expect(attach(field('Resume'), word, ids)).toEqual({ done: false, why: 'refused' });
    expect(attach(field('Portfolio'), resume(), ids)).toEqual({ done: false, why: 'locked' });
    expect(root.querySelector<HTMLInputElement>('[name=resume]')?.files).toHaveLength(0);
  });

  it('says nothing was attached when the page clears the input as it hears of the file', () => {
    const root = page('<label>Resume <input type="file" name="resume"></label>');
    const { ids, field } = read(root);
    const input = root.querySelector('input');
    input?.addEventListener('change', () => {
      input.value = '';
    });

    expect(attach(field('Resume'), resume(), ids)).toEqual({ done: false, why: 'refused' });
  });

  it.each([
    [undefined, 'cv.pdf', 'application/pdf', true],
    ['', 'cv.pdf', 'application/pdf', true],
    ['.pdf,.doc,.docx,.txt,.rtf', 'cv.docx', '', true],
    ['.pdf, .DOCX', 'CV.Docx', '', true],
    ['.pdf', 'cv.docx', '', false],
    ['application/pdf', 'cv', 'application/pdf', true],
    ['application/pdf', 'cv.pdf', '', false],
    ['image/*', 'photo.png', 'image/png', true],
    ['image/*', 'cv.pdf', 'application/pdf', false],
  ])('reads what an input accepts: %s takes %s (%s)? %s', (accept, name, type, taken) => {
    expect(accepts(accept, { name, type })).toBe(taken);
  });
});
