import { afterEach, describe, expect, it } from 'vitest';
import type { Fit } from '../engine/fit';
import { pageHandlers } from './answer';
import type { Field } from './snapshot/fields';
import { ElementIds } from './snapshot/ids';

/*
 * What fillfree's script on a job site does when asked, on a real page: it reads the form, and
 * fills one named field after checking it against the page as it stands at that moment.
 */

afterEach(() => {
  document.body.replaceChildren();
  document.title = '';
});

/** A page with this form on it, its handlers, and its questions as first read. */
async function open(html: string) {
  document.body.innerHTML = html;
  const handlers = pageHandlers(document, new ElementIds(), 'this-frame');
  const { fields } = await handlers.readPage({}, {});
  const field = (label: string): Field => {
    const found = fields.find((each) => each.label === label);
    if (found === undefined) throw new Error(`no field "${label}"`);
    return found;
  };
  const fill = (id: string, fit: Fit) => handlers.fillField({ id, fit }, {});
  return { handlers, field, fill };
}

const text = (words: string): Fit => ({ kind: 'text', text: words, sure: true });
const option = (of: Field, label: string): Fit => {
  const found = of.options.find((each) => each.label === label);
  if (found === undefined) throw new Error(`no option "${label}"`);
  return { kind: 'option', option: found, sure: true };
};
const input = (name: string) => {
  const found = document.querySelector<HTMLInputElement>(`[name="${name}"]`);
  if (found === null) throw new Error(`no input "${name}"`);
  return found;
};

const FORM = `
  <form>
    <label>First name <input name="first"></label>
    <label>Email <input name="email" type="email"></label>
    <label>Country <select name="country">
      <option value="">Select…</option><option value="IE">Ireland</option><option value="SE">Sweden</option>
    </select></label>
    <fieldset><legend>Will you need sponsorship?</legend>
      <label><input type="radio" name="sponsor" value="yes"> Yes</label>
      <label><input type="radio" name="sponsor" value="no"> No</label>
    </fieldset>
    <label>Resume <input name="resume" type="file"></label>
    <label>Employee ID <input name="employee" readonly></label>
    <button type="submit">Submit application</button>
  </form>`;

describe('fillfree’s script on a job site, asked by fillfree’s own pages', () => {
  it('says which questions aren’t the application’s, a group’s by its first choice', async () => {
    const { handlers } = await open(`
      <header><label>Search jobs <input></label></header>${FORM}
      <form><label>Your email <input type="email"></label>
        <fieldset><legend>How often?</legend>
          <label><input type="radio" name="often" value="day"> Daily</label>
          <label><input type="radio" name="often" value="week"> Weekly</label>
        </fieldset><button>Subscribe</button></form>`);

    const { fields } = await handlers.readPage({}, {});

    expect(fields.filter(({ apart }) => apart === true).map(({ label }) => label)).toEqual([
      'Search jobs',
      'Your email',
      'How often?',
    ]);
    expect(fields.filter((each) => !('apart' in each))).toHaveLength(6);
  });

  it('reads the page’s title and its questions', async () => {
    document.title = 'Harbour Pilot at Practice Studio';
    document.body.innerHTML = FORM;

    const read = await pageHandlers(document, new ElementIds(), 'this-frame').readPage({}, {});

    expect(read.title).toBe('Harbour Pilot at Practice Studio');
    // The name its script answers under, for a fill to be addressed to.
    expect(read.frame).toBe('this-frame');
    // Its own page's address, where the job is looked up.
    expect(read.address).toBe(document.location.href);
    expect(read.fields.map(({ label }) => label)).toEqual([
      'First name',
      'Email',
      'Country',
      'Will you need sponsorship?',
      'Resume',
      'Employee ID',
    ]);
  });

  it('fills the field it’s asked to: words typed, a list’s option chosen, a choice pressed', async () => {
    const { field, fill } = await open(FORM);
    const country = field('Country');
    const sponsor = field('Will you need sponsorship?');

    expect(await fill(field('First name').id, text('Linnea'))).toEqual({
      done: true,
      value: 'Linnea',
    });
    expect(await fill(country.id, option(country, 'Sweden'))).toEqual({
      done: true,
      value: 'Sweden',
    });
    expect(await fill(sponsor.id, option(sponsor, 'No'))).toEqual({ done: true, value: 'No' });

    expect(input('first').value).toBe('Linnea');
    expect(document.querySelector('select')?.value).toBe('SE');
    expect(document.querySelector<HTMLInputElement>('[value="no"]')?.checked).toBe(true);
  });

  it('leaves alone a field the person has typed in since it was read', async () => {
    const { field, fill } = await open(FORM);
    const first = field('First name');
    // Read empty and planned; then the person gets there first.
    input('first').value = 'Lin';

    expect(await fill(first.id, text('Linnea'))).toEqual({ done: false, why: 'filled' });
    expect(input('first').value).toBe('Lin');
  });

  it('leaves alone a choice the person has made since', async () => {
    const { field, fill } = await open(FORM);
    const sponsor = field('Will you need sponsorship?');
    const yes = document.querySelector<HTMLInputElement>('[value="yes"]');
    yes?.click();

    expect(await fill(sponsor.id, option(sponsor, 'No'))).toEqual({ done: false, why: 'filled' });
    expect(yes?.checked).toBe(true);
  });

  it('fills nothing for a field that has gone from the page, or that it never read', async () => {
    const { field, fill } = await open(FORM);
    const email = field('Email');
    input('email').closest('label')?.remove();

    expect(await fill(email.id, text('linnea@example.com'))).toEqual({ done: false, why: 'gone' });
    expect(await fill('e999', text('Linnea'))).toEqual({ done: false, why: 'gone' });
  });

  it('presses only one of the field’s own choices, never another element', async () => {
    const { field, fill } = await open(FORM);
    let submitted = false;
    document.querySelector('form')?.addEventListener('submit', (event) => {
      event.preventDefault();
      submitted = true;
    });
    const first = field('First name');
    const sponsor = field('Will you need sponsorship?');
    const country = field('Country');

    // Another field's choice, named as this field's: not pressed.
    expect(await fill(first.id, option(sponsor, 'Yes'))).toEqual({ done: false, why: 'gone' });
    // A choice the list doesn't have.
    expect(
      await fill(country.id, {
        kind: 'option',
        option: { label: 'Norway', value: 'NO', chosen: false },
        sure: true,
      }),
    ).toEqual({ done: false, why: 'gone' });
    // The radio group's field ID with an ID that isn't one of its choices: here, the field's own.
    expect(
      await fill(sponsor.id, {
        kind: 'option',
        option: { id: first.id, label: 'Yes', value: 'yes', chosen: false },
        sure: true,
      }),
    ).toEqual({ done: false, why: 'gone' });

    expect(document.querySelectorAll('input:checked')).toHaveLength(0);
    expect(document.querySelector('select')?.value).toBe('');
    expect(submitted).toBe(false);
  });

  it('types no words into a field that takes none: a file, a list, a choice', async () => {
    const { field, fill } = await open(FORM);

    for (const label of ['Resume', 'Country', 'Will you need sponsorship?']) {
      expect(await fill(field(label).id, text('Linnea'))).toEqual({ done: false, why: 'gone' });
    }
    expect(input('resume').value).toBe('');
    expect(document.querySelector('select')?.value).toBe('');
  });

  it('says what a field offers: its own options, or a closed list’s once opened, and never opens one that holds something', async () => {
    // A list as real sites draw one: no option on the page until the down arrow opens it.
    document.body.innerHTML = `
      <label>Country <select name="country"><option value="">Select…</option><option value="SE">Sweden</option></select></label>
      <div class="field">
        <label for="notice">Notice period</label>
        <div class="select">
          <div style="display: flex; align-items: center; height: 34px">
            <div class="shown"></div>
            <input id="notice" role="combobox" aria-expanded="false" style="width: 4px">
          </div>
        </div>
      </div>`;
    const notice = document.querySelector<HTMLInputElement>('#notice');
    const box = document.querySelector('.select');
    if (notice === null || box === null) throw new Error('no list');
    let opened = 0;
    notice.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') {
        opened += 1;
        const menu = document.createElement('div');
        menu.id = 'notice-list';
        menu.setAttribute('role', 'listbox');
        for (const words of ['None', 'Two weeks']) {
          const option = document.createElement('div');
          option.setAttribute('role', 'option');
          option.textContent = words;
          menu.append(option);
        }
        box.append(menu);
        notice.setAttribute('aria-controls', 'notice-list');
        notice.setAttribute('aria-expanded', 'true');
      }
      if (event.key === 'Escape') {
        box.querySelector('[role="listbox"]')?.remove();
        notice.setAttribute('aria-expanded', 'false');
      }
    });
    const handlers = pageHandlers(document, new ElementIds(), 'this-frame');
    const { fields } = await handlers.readPage({}, {});
    const idOf = (label: string) => fields.find((each) => each.label === label)?.id ?? '';
    const choices = async (id: string) =>
      (await handlers.readChoices({ id }, {})).options.map(({ label }) => label);

    expect(await choices(idOf('Country'))).toEqual(['Select…', 'Sweden']);
    expect(await choices(idOf('Notice period'))).toEqual(['None', 'Two weeks']);
    expect(document.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(await choices('e999')).toEqual([]);

    // Once it shows a choice, it's left alone: nothing is opened over what the person chose.
    const shown = document.querySelector('.shown');
    if (shown !== null) shown.textContent = 'Two weeks';
    expect(await choices(idOf('Notice period'))).toEqual([]);
    expect(opened).toBe(1);
  });

  it('attaches a file to a file input, and never over one the person chose or to another kind of field', async () => {
    const { handlers, field } = await open(FORM);
    const file = { name: 'linnea-haverkamp.pdf', type: 'application/pdf', data: 'JVBERgD/gAo=' };
    const attachTo = (id: string) => handlers.attachFile({ id, file }, {});

    expect(await attachTo(field('First name').id)).toEqual({ done: false, why: 'gone' });
    expect(await attachTo('e999')).toEqual({ done: false, why: 'gone' });
    expect(input('first').value).toBe('');

    expect(await attachTo(field('Resume').id)).toEqual({
      done: true,
      value: 'linnea-haverkamp.pdf',
    });
    const [attached] = input('resume').files ?? [];
    expect([attached?.name, attached?.size]).toEqual(['linnea-haverkamp.pdf', 8]);
    // It holds a file now: another is turned down, and the first stays.
    expect(
      await handlers.attachFile(
        { id: field('Resume').id, file: { ...file, name: 'other.pdf' } },
        {},
      ),
    ).toEqual({ done: false, why: 'filled' });
    expect(input('resume').files?.[0]?.name).toBe('linnea-haverkamp.pdf');
  });

  it('fills a tick into a lone box, as a run does a job’s “I currently work here”, and into nothing else', async () => {
    const { field, fill } = await open(`
      <form>
        <label>Job Title <input name="title"></label>
        <label><input type="checkbox" name="current"> I currently work here</label>
        <label><input type="checkbox" name="news" checked> Send me news</label>
      </form>`);
    const ticked: Fit = { kind: 'tick', sure: true };

    expect(await fill(field('I currently work here').id, ticked)).toEqual({
      done: true,
      value: 'Ticked',
    });
    expect(input('current').checked).toBe(true);
    // Not a box for words, and never a box the person has ticked.
    expect(await fill(field('Job Title').id, ticked)).toEqual({ done: false, why: 'gone' });
    expect(input('title').value).toBe('');
    expect(await fill(field('Send me news').id, ticked)).toEqual({ done: false, why: 'filled' });
  });

  it('fills a group’s named boxes, as a run does a saved ethnicity, and none of another group or the person’s', async () => {
    const { field, fill } = await open(`
      <form>
        <label>First name <input name="first"></label>
        <fieldset><legend>Race (select all that apply)</legend>
          <label><input type="checkbox" name="asian"> Asian</label>
          <label><input type="checkbox" name="black"> Black or African American</label>
          <label><input type="checkbox" name="white"> White</label>
        </fieldset>
        <fieldset><legend>Which shifts can you work?</legend>
          <label><input type="checkbox" name="days" checked> Days</label>
          <label><input type="checkbox" name="nights"> Nights</label>
        </fieldset>
      </form>`);
    const race = field('Race (select all that apply)');
    const shifts = field('Which shifts can you work?');
    const boxes = (of: Field, ...labels: string[]): Fit => ({
      kind: 'ticks',
      options: of.options.filter(({ label }) => labels.includes(label)),
      sure: true,
    });

    expect(await fill(race.id, boxes(race, 'White', 'Black or African American'))).toEqual({
      done: true,
      value: 'Black or African American\nWhite',
    });
    expect(['asian', 'black', 'white'].map((name) => input(name).checked)).toEqual([
      false,
      true,
      true,
    ]);
    // Never another group's box, a field that isn't a group, or a group the person has ticked.
    expect(await fill(race.id, boxes(shifts, 'Nights'))).toEqual({ done: false, why: 'gone' });
    expect(await fill(field('First name').id, boxes(race, 'Asian'))).toEqual({
      done: false,
      why: 'gone',
    });
    expect(await fill(shifts.id, boxes(shifts, 'Nights'))).toEqual({ done: false, why: 'filled' });
    expect(input('nights').checked).toBe(false);
  });

  it('ticks a box only when asked by name: a box of the field’s own, and never one the person has ticked', async () => {
    const { handlers, field } = await open(`
      <form>
        <label>First name <input name="first"></label>
        <label><input type="checkbox" name="agree"> I agree to the privacy notice</label>
        <label><input type="checkbox" name="news" checked> Send me news</label>
        <fieldset><legend>Which of these have you used?</legend>
          <label><input type="checkbox" name="radar"> Radar</label>
          <label><input type="checkbox" name="sonar"> Sonar</label>
        </fieldset>
        <fieldset><legend>Which shifts can you work?</legend>
          <label><input type="checkbox" name="days" checked> Days</label>
          <label><input type="checkbox" name="nights"> Nights</label>
        </fieldset>
      </form>`);
    const tick = (of: Field, ...labels: string[]) =>
      handlers.tickBoxes(
        {
          id: of.id,
          ...(labels.length === 0
            ? {}
            : { boxes: of.options.filter(({ label }) => labels.includes(label)) }),
        },
        {},
      );
    const used = field('Which of these have you used?');
    const shifts = field('Which shifts can you work?');

    // A box, and the named boxes of a group.
    expect(await tick(field('I agree to the privacy notice'))).toEqual({
      done: true,
      value: 'Ticked',
    });
    expect(await tick(used, 'Sonar')).toEqual({ done: true, value: 'Sonar' });
    expect(input('agree').checked).toBe(true);
    expect([input('radar').checked, input('sonar').checked]).toEqual([false, true]);

    // Never a field that isn't a box, a group with no box named, or a box of another group.
    expect(await tick(field('First name'))).toEqual({ done: false, why: 'gone' });
    expect(await tick(used)).toEqual({ done: false, why: 'gone' });
    expect(await handlers.tickBoxes({ id: used.id, boxes: shifts.options.slice(1) }, {})).toEqual({
      done: false,
      why: 'gone',
    });
    expect(await handlers.tickBoxes({ id: 'e999' }, {})).toEqual({ done: false, why: 'gone' });
    // Nothing is added to a tick of the person's own.
    expect(await tick(field('Send me news'))).toEqual({ done: false, why: 'filled' });
    expect(await tick(shifts, 'Nights')).toEqual({ done: false, why: 'filled' });
    expect(input('nights').checked).toBe(false);
  });

  it('leaves a locked field as it is', async () => {
    const { field, fill } = await open(FORM);

    expect(await fill(field('Employee ID').id, text('4100'))).toEqual({
      done: false,
      why: 'locked',
    });
    expect(input('employee').value).toBe('');
  });

  it('takes out of a field what it put in, when asked, and nothing the person has changed', async () => {
    const { handlers, field, fill } = await open(`
      <label for="name">Preferred name</label><input id="name" name="name">
      <label for="city">City</label><input id="city" name="city">`);
    const emptied = (id: string, was: string) => handlers.emptyField({ id, was }, {});
    await fill(field('Preferred name').id, text('Linnea'));
    await fill(field('City').id, text('Malmö'));
    input('city').value = 'Lund';

    expect(await emptied(field('Preferred name').id, 'Linnea')).toEqual({ done: true });
    expect(await emptied(field('City').id, 'Malmö')).toEqual({ done: false, why: 'changed' });
    expect(await emptied('e999', 'Linnea')).toEqual({ done: false, why: 'gone' });
    expect(input('name').value).toBe('');
    expect(input('city').value).toBe('Lund');
  });

  describe('asked to take out a file the site has taken out of its input', () => {
    // Two spaces in it, which a page draws as one.
    const NAME = 'Linnea  Haverkamp.pdf';
    const file = { name: NAME, type: 'application/pdf', data: 'JVBERgD/gAo=' };

    /** The form with the resume attached, and what's said of taking it out after `then`. */
    async function taken(then: (resume: HTMLInputElement, block: HTMLElement) => void) {
      document.body.innerHTML = `<form>
        <div class="block"><label for="resume">Resume</label>
          <input id="resume" name="resume" type="file"></div>
        <label>Email <input name="email" type="email"></label></form>`;
      const ids = new ElementIds();
      const handlers = pageHandlers(document, ids, 'this-frame');
      const { fields } = await handlers.readPage({}, {});
      const id = fields.find(({ label }) => label === 'Resume')?.id ?? '';
      await handlers.attachFile({ id, file }, {});
      const block = document.querySelector<HTMLElement>('.block');
      if (block !== null) then(input('resume'), block);
      const result = await handlers.emptyField({ id, was: NAME }, {});
      return { result, at: 'at' in result ? ids.elementOf(result.at ?? '') : undefined };
    }

    it('says it’s still in, and where, whether the input was taken away or left empty', async () => {
      const away = await taken((_, block) => {
        block.innerHTML = `<p><b>Resume</b></p><p class="name"><svg></svg>
          ${NAME} </p><button type="button">Remove file</button>`;
      });
      expect(away.result).toMatchObject({ done: false, why: 'not-yet' });
      expect(away.at?.className).toBe('name');

      const emptied = await taken((resume, block) => {
        resume.value = '';
        block.insertAdjacentHTML(
          'beforeend',
          `<div role="list"><div role="listitem"><span class="name">${NAME}</span>
            <button type="button">×</button></div></div>`,
        );
      });
      expect(emptied.result).toMatchObject({ done: false, why: 'not-yet' });
      expect(emptied.at?.className).toBe('name');
    });

    it('says it’s still in where the site holds on to it, and out where it lets it go in a moment', async () => {
      const list = (block: HTMLElement) => {
        block.insertAdjacentHTML(
          'beforeend',
          `<div><p class="name">${NAME}</p><button type="button">Remove</button></div>`,
        );
      };
      // Its input still has the file, and emptying that does nothing to the site's own copy.
      const holds = await taken((_, block) => {
        list(block);
      });
      expect(input('resume').files).toHaveLength(0);
      expect(holds.result).toMatchObject({ done: false, why: 'not-yet' });
      expect(holds.at?.className).toBe('name');

      const lets = await taken((resume, block) => {
        list(block);
        resume.addEventListener('change', () => {
          setTimeout(() => {
            block.querySelector('.name')?.remove();
          }, 80);
        });
      });
      expect(lets.result).toEqual({ done: true });
    });

    it('has no file to look for beside a field of words, though they name one', async () => {
      document.body.innerHTML = `<form><div><label>Portfolio <input name="portfolio"></label>
        <p><span>${NAME}</span><button type="button">Remove</button></p></div></form>`;
      const ids = new ElementIds();
      const handlers = pageHandlers(document, ids, 'this-frame');
      const id = (await handlers.readPage({}, {})).fields[0]?.id ?? '';
      input('portfolio').value = NAME;

      expect(await handlers.emptyField({ id, was: NAME }, {})).toEqual({ done: true });
    });

    it('takes no file of another box for the one it emptied', async () => {
      const out = await taken((_, block) => {
        block.insertAdjacentHTML(
          'afterend',
          `<div><label for="more">More files</label><input id="more" type="file">
            <p>${NAME}</p><button type="button">Remove</button></div>`,
        );
      });
      expect(out.result).toEqual({ done: true });
    });

    it('finds it in a form the site draws in a shadow root', async () => {
      const host = document.createElement('div');
      const root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `<form><div class="block"><label for="resume">Resume</label>
        <input id="resume" type="file"></div></form>`;
      document.body.replaceChildren(host);
      const ids = new ElementIds();
      const handlers = pageHandlers(document, ids, 'this-frame');
      const { fields } = await handlers.readPage({}, {});
      const id = fields[0]?.id ?? '';
      await handlers.attachFile({ id, file }, {});
      root.querySelector('.block')?.replaceChildren();
      root
        .querySelector('.block')
        ?.insertAdjacentHTML(
          'beforeend',
          `<span class="name">${NAME}</span><button type="button">Remove</button>`,
        );

      const result = await handlers.emptyField({ id, was: NAME }, {});

      expect(result).toMatchObject({ done: false, why: 'not-yet' });
      const at = 'at' in result ? ids.elementOf(result.at ?? '') : undefined;
      expect(at?.className).toBe('name');
    });

    it('says nothing is left of it where the page shows it no more', async () => {
      const out = await taken((resume) => {
        resume.remove();
      });
      expect(out.result).toEqual({ done: false, why: 'gone' });

      const failed = await taken((resume, block) => {
        resume.remove();
        block.innerHTML = `<p>We couldn’t take ${NAME}</p>`;
      });
      expect(failed.result).toEqual({ done: false, why: 'gone' });

      // One to download isn't the one they sent.
      const linked = await taken((resume, block) => {
        resume.remove();
        block.innerHTML = `<a href="https://files.example/${NAME}">${NAME}</a>`;
      });
      expect(linked.result).toEqual({ done: false, why: 'gone' });

      const other = await taken((resume) => {
        const theirs = new DataTransfer();
        theirs.items.add(new File(['x'], 'theirs.pdf'));
        resume.files = theirs.files;
      });
      expect(other.result).toEqual({ done: false, why: 'changed' });
    });

    it('takes no words but a file’s name for one', async () => {
      const { handlers, field, fill } = await open(FORM);
      const { id } = field('First name');
      await fill(id, text('Linnea'));
      document.body.innerHTML = '<p>Linnea</p>';
      expect(await handlers.emptyField({ id, was: 'Linnea' }, {})).toEqual({
        done: false,
        why: 'gone',
      });
    });
  });

  it('changes an answer fillfree put in, where the field still holds exactly that, and nothing of the person’s', async () => {
    const { handlers, field } = await open(FORM);
    const over = (label: string, fit: Fit, was?: string) =>
      handlers.fillField(
        { id: field(label).id, fit, ...(was === undefined ? {} : { over: was }) },
        {},
      );
    const sponsorship = field('Will you need sponsorship?');
    const country = field('Country');
    await over('First name', text('Linnea'));
    await over('Country', option(country, 'Ireland'));
    await over('Will you need sponsorship?', option(sponsorship, 'No'));

    // Told what it put in, it changes it: words, a list's choice, and the other radio button.
    expect(await over('First name', text('Linn'), 'Linnea')).toEqual({ done: true, value: 'Linn' });
    expect(await over('Country', option(country, 'Sweden'), 'Ireland')).toEqual({
      done: true,
      value: 'Sweden',
    });
    expect(await over('Will you need sponsorship?', option(sponsorship, 'Yes'), 'No')).toEqual({
      done: true,
      value: 'Yes',
    });
    expect(input('first').value).toBe('Linn');
    expect(document.querySelector<HTMLSelectElement>('[name="country"]')?.value).toBe('SE');
    expect(document.querySelector<HTMLInputElement>('[value="yes"]')?.checked).toBe(true);

    // Not told, it leaves what's there, as ever; and told wrongly, it does too: the person has
    // changed the field since, so it's theirs.
    expect(await over('First name', text('Lena'))).toEqual({ done: false, why: 'filled' });
    input('first').value = 'Lin';
    expect(await over('First name', text('Lena'), 'Linn')).toEqual({ done: false, why: 'filled' });
    expect(input('first').value).toBe('Lin');
  });

  it('changes nothing where a change could lose an answer: a list that looks words up, and one that holds choices of the person’s too', async () => {
    const { handlers, field } = await open(`
      <label for="city">City</label>
      <input id="city" name="city" role="combobox" aria-expanded="false" value="Malmö">
      <label for="shifts">Shifts</label>
      <select id="shifts" name="shifts" multiple>
        <option value="d" selected>Days</option><option value="n" selected>Nights</option>
        <option value="w">Weekends</option>
      </select>`);
    const shifts = field('Shifts');

    // Typed words that find nothing are cleared: over the answer there, that would lose it.
    expect(
      await handlers.fillField({ id: field('City').id, fit: text('Lund'), over: 'Malmö' }, {}),
    ).toEqual({ done: false, why: 'not-yet' });
    expect(input('city').value).toBe('Malmö');
    // "Days" was fillfree's, and the person added "Nights": the list isn't only fillfree's now.
    expect(
      await handlers.fillField(
        { id: shifts.id, fit: option(shifts, 'Weekends'), over: 'Days' },
        {},
      ),
    ).toEqual({ done: false, why: 'filled' });
    expect(await handlers.emptyField({ id: shifts.id, was: 'Days' }, {})).toEqual({
      done: false,
      why: 'changed',
    });
    const chosen = [
      ...(document.querySelector<HTMLSelectElement>('#shifts')?.selectedOptions ?? []),
    ];
    expect(chosen.map(({ label }) => label)).toEqual(['Days', 'Nights']);
  });

  it('reads the job the page shows when asked to save it, at its address without its “#”', async () => {
    const was = location.href;
    history.replaceState(null, '', '#apply');
    try {
      document.body.innerHTML = '<main><h1>Fleet Planner</h1><p>Plan the routes.</p></main>';
      const handlers = pageHandlers(document, new ElementIds(), 'this-frame');

      const read = await handlers.readPosting({}, {});

      expect(read.job).toMatchObject({ title: 'Fleet Planner', from: 'page' });
      expect(read.address).toBe(was.split('#')[0]);

      document.body.innerHTML = '<main></main>';
      expect(await handlers.readPosting({}, {})).toEqual({ address: was.split('#')[0] });
    } finally {
      history.replaceState(null, '', was);
    }
  });

  it('reads who the page is of when asked to add them, at its address without its “#”', async () => {
    const was = location.href;
    history.replaceState(null, '', '#about');
    try {
      document.title = 'Ama Mensah | LinkedIn';
      document.body.innerHTML =
        '<main><section><div><div><h2>Ama Mensah</h2></div><p>Second Officer at Island Lines</p>' +
        '<div><a href="/in/ama-mensah/overlay/contact-info/">Contact info</a></div></div>' +
        '</section></main>';
      const handlers = pageHandlers(document, new ElementIds(), 'this-frame');

      expect(await handlers.readPerson({}, {})).toEqual({
        person: { name: 'Ama Mensah', headline: 'Second Officer at Island Lines' },
        address: was.split('#')[0],
      });

      document.body.innerHTML = '<main></main>';
      expect(await handlers.readPerson({}, {})).toEqual({ address: was.split('#')[0] });
    } finally {
      history.replaceState(null, '', was);
    }
  });
});
