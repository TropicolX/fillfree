import { afterEach, describe, expect, it } from 'vitest';
import { snapshotOf } from './fields';
import { ElementIds } from './ids';

/* The form on a page as fields: what each asks, what kind it is, what it holds and what it allows. */

const page = (html: string) => {
  const root = document.createElement('div');
  root.innerHTML = html;
  document.body.append(root);
  return root;
};

afterEach(() => {
  document.body.replaceChildren();
});

describe('reading a form as fields', () => {
  it('reads each native field: its kind, question, value, options, limits and whether it’s required', () => {
    const root = page(`
      <form>
        <label for="name">Full name *</label>
        <input id="name" name="name" autocomplete="name" value="Ama Mensah" maxlength="80">
        <label>Email <input type="email" name="email" required></label>
        <label>Phone <input type="tel" name="phone" aria-required="true"></label>
        <label>Country
          <select name="country">
            <option value="">Pick one</option><option value="GH" selected>Ghana</option><option value="NG">Nigeria</option>
          </select>
        </label>
        <fieldset><legend>Can you work here? *</legend>
          <label><input type="radio" name="auth" value="yes" checked> Yes</label>
          <label><input type="radio" name="auth" value="no"> No</label>
        </fieldset>
        <fieldset><legend>Where would you work?</legend>
          <label><input type="checkbox" name="where" value="acc" checked> Accra</label>
          <label><input type="checkbox" name="where" value="kum"> Kumasi</label>
        </fieldset>
        <label><input type="checkbox" name="terms"> I agree</label>
        <label>Resume <input type="file" name="resume" accept=".pdf,.docx"></label>
        <label>Why us? <textarea name="why" maxlength="500">Because the routes</textarea></label>
        <label>Password <input type="password" name="secret"></label>
      </form>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { kind: 'text', label: 'Full name', required: true, value: 'Ama Mensah' },
      { kind: 'email', label: 'Email', required: true, value: '' },
      { kind: 'tel', label: 'Phone', required: true },
      {
        kind: 'select',
        label: 'Country',
        required: false,
        value: 'Ghana',
        options: [
          { label: 'Pick one', value: '', chosen: false },
          { label: 'Ghana', value: 'GH', chosen: true },
          { label: 'Nigeria', value: 'NG', chosen: false },
        ],
      },
      {
        kind: 'choice',
        label: 'Can you work here?',
        required: true,
        value: 'Yes',
        options: [
          { label: 'Yes', value: 'yes', chosen: true },
          { label: 'No', value: 'no', chosen: false },
        ],
      },
      {
        kind: 'checkboxes',
        label: 'Where would you work?',
        value: ['Accra'],
        options: [
          { label: 'Accra', value: 'acc', chosen: true },
          { label: 'Kumasi', value: 'kum', chosen: false },
        ],
      },
      { kind: 'checkbox', label: 'I agree', value: false },
      { kind: 'file', label: 'Resume', limits: { accept: '.pdf,.docx' } },
      {
        kind: 'longText',
        label: 'Why us?',
        value: 'Because the routes',
        limits: { maxLength: 500 },
      },
      { kind: 'password', label: 'Password' },
    ]);
  });

  it('says which choices the page holds as its markup sets them, and none chosen since', () => {
    const root = page(`
      <form>
        <label>Office <select name="office"><option>Harbourside</option><option>Old Town</option></select></label>
        <label>Shift <select name="shift"><option value="">Select...</option><option>Day</option><option selected>Night</option></select></label>
        <label>Crew <select name="crew"><option value="">Select...</option><option>Deck</option></select></label>
        <fieldset><legend>Team</legend>
          <label><input type="radio" name="team" value="ferries" checked> Ferries</label>
          <label><input type="radio" name="team" value="freight"> Freight</label>
        </fieldset>
        <label><input type="checkbox" name="news" checked> Send me news from Coastal Crossings</label>
        <label><input type="checkbox" name="alerts"> Send me job alerts</label>
      </form>`);
    const read = () =>
      Object.fromEntries(
        snapshotOf(root, new ElementIds()).map(({ label, byDefault }) => [label, byDefault]),
      );

    // A list on its first option where none is marked, or on the one marked; a radio and a box
    // ticked in the markup. A list on "Select..." and a box not ticked hold no choice.
    expect(read()).toEqual({
      Office: true,
      Shift: true,
      Crew: undefined,
      Team: true,
      'Send me news from Coastal Crossings': true,
      'Send me job alerts': undefined,
    });

    const office = root.querySelector<HTMLSelectElement>('[name="office"]');
    const shift = root.querySelector<HTMLSelectElement>('[name="shift"]');
    const freight = root.querySelector<HTMLInputElement>('[value="freight"]');
    const alerts = root.querySelector<HTMLInputElement>('[name="alerts"]');
    if (!office || !shift || !freight || !alerts) throw new Error('The form isn’t there.');
    office.selectedIndex = 1;
    shift.selectedIndex = 1;
    freight.checked = true;
    alerts.checked = true;

    expect(read()).toEqual({
      Office: undefined,
      Shift: undefined,
      Crew: undefined,
      Team: undefined,
      'Send me news from Coastal Crossings': true,
      'Send me job alerts': undefined,
    });
  });

  it('keeps the limits a field sets, and names a group by its first member, each option by its own', () => {
    const root = page(`
      <label>Full name <input name="name" autocomplete="name" maxlength="80"></label>
      <fieldset><legend>Can you work here?</legend>
        <label><input type="radio" name="auth" value="yes"> Yes</label>
        <label><input type="radio" name="auth" value="no"> No</label>
        <input type="radio" name="auth" value="bot" style="position: absolute; left: -9999px">
      </fieldset>`);
    const [name, auth] = snapshotOf(root, new ElementIds());

    expect(name).toMatchObject({ id: 'e1', limits: { autocomplete: 'name', maxLength: 80 } });
    // A radio button set off the page isn't one of the choices.
    expect(auth).toMatchObject({ id: 'e2', options: [{ id: 'e2' }, { id: 'e3' }] });
    expect(auth?.options).toHaveLength(2);
  });

  it('reads a date picker’s box for words as a date, written as the picker writes one', () => {
    // Ashby's: react-datepicker's box, under a label whose "for" names nothing on the page.
    const picker = (placeholder: string) => `
      <div>
        <label for="nowhere">When can you start a new role?</label>
        <div class="react-datepicker-wrapper"><div class="react-datepicker__input-container">
          <input type="text" placeholder="${placeholder}" required value="">
        </div></div>
      </div>`;
    const root = page(`${picker('Pick date...')}${picker('DD/MM/YYYY')}
      <label>Date of birth <input type="text" placeholder="Pick date..."></label>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      {
        kind: 'date',
        label: 'When can you start a new role?',
        required: true,
        limits: { inputType: 'text', format: 'MM/DD/YYYY' },
      },
      // Where its placeholder says how, it's written that way.
      { kind: 'date', limits: { format: 'DD/MM/YYYY' } },
      // A box for words that's in no picker stays one.
      { kind: 'text', limits: { inputType: 'text' } },
    ]);
  });

  it.each([
    ['Full name *', 'Full name'],
    ['Full name*', 'Full name'],
    ['Full name✱', 'Full name'],
    ['Full name ✱', 'Full name'],
    ['✱ Email', 'Email'],
    ['* Email', 'Email'],
    ['Phone＊', 'Phone'],
    ['City **', 'City'],
  ])(
    'takes a site’s required mark off a question, and reads it as required: %s',
    (asked, label) => {
      const root = page(`<label>${asked} <input name="it"></label>`);

      expect(snapshotOf(root, new ElementIds())).toMatchObject([{ label, required: true }]);
    },
  );

  it('reads the mark in an element of its own, as sites that draw it in colour write it', () => {
    const root = page(`
      <label>
        <div>Full name<span class="mark">✱</span></div>
        <div><input name="name"></div>
      </label>
      <div class="question">
        <div>Will you need sponsorship?<span class="mark">✱</span></div>
        <ul>
          <li><label><input type="radio" name="sponsor" value="1"> Yes</label></li>
          <li><label><input type="radio" name="sponsor" value="0"> No</label></li>
        </ul>
      </div>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { kind: 'text', label: 'Full name', required: true },
      { kind: 'choice', label: 'Will you need sponsorship?', required: true },
    ]);
  });

  it.each([
    ['Photo', 'Choose file', 'Photo'],
    // Its button is all that names it, or says which file, or that the site reads it.
    ['', 'Choose file', 'Choose file'],
    ['Attachment', 'Upload resume', 'Attachment Upload resume'],
    ['Resume', 'Autofill from resume', 'Resume Autofill from resume'],
  ])('names a file box asked for by “%s”, with a button “%s”', (asked, pressed, label) => {
    const root = page(`
      <div><strong id="asked">${asked}</strong>
        <label role="button" tabindex="0" for="file" id="pressed">${pressed}</label>
        <input type="file" id="file" aria-labelledby="asked pressed">
      </div>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([{ kind: 'file', label }]);
  });

  it('names a box that isn’t for a file by all its page says, a button’s words too', () => {
    const root = page(`
      <strong id="asked">Tide table</strong><button type="button" id="pressed">for Ystad</button>
      <input aria-labelledby="asked pressed">`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { kind: 'text', label: 'Tide table for Ystad' },
    ]);
  });

  it('reads “required” from a star the stylesheet draws on a question’s label, which is in no text', () => {
    // As Ashby marks a question: a class on its label, and the star drawn after it.
    const root = page(`
      <style>
        .must::after { content: '*'; }
        .first::before { content: "✱ "; }
        .next::after { content: ' →'; }
      </style>
      <div><label class="must" for="resume">Resume</label><input type="file" id="resume"></div>
      <div>
        <label class="must" for="an-id-nothing-has">Which country will you work from?</label>
        <div><p>Start typing to search.</p></div>
        <div><input role="combobox" placeholder="Start typing…"></div>
      </div>
      <div>
        <label class="must" for="an-id-nothing-has-either">Will you need sponsorship?</label>
        <div><button aria-pressed="false">Yes</button><button aria-pressed="false">No</button></div>
      </div>
      <fieldset>
        <label class="first">When could you start?</label>
        <div><input type="radio" id="now" name="start"><label for="now">Right away</label></div>
        <div><input type="radio" id="later" name="start"><label for="later">Later</label></div>
      </fieldset>
      <div><label class="next" for="company">Current company</label><input id="company"></div>
      <div><label for="notes">Notes</label><input id="notes"></div>`);

    expect(
      snapshotOf(root, new ElementIds()).map(({ label, required }) => [label, required]),
    ).toEqual([
      ['Resume', true],
      ['Which country will you work from?', true],
      ['Will you need sponsorship?', true],
      ['When could you start?', true],
      // Something drawn that isn't a required mark, and nothing drawn at all.
      ['Current company', false],
      ['Notes', false],
    ]);
  });

  it('takes a star drawn on a group’s question for the group, not for each field set under it', () => {
    // A legend over several questions is a section's title: its star says nothing of each
    // one, as a star written in its words doesn't either.
    const root = page(`
      <style>.must::after { content: '*'; }</style>
      <fieldset>
        <legend class="must">Address</legend>
        <label for="street">Street</label><input id="street">
        <label for="line2">Line 2 (optional)</label><input id="line2">
      </fieldset>
      <fieldset>
        <legend>Address *</legend>
        <label for="city">City</label><input id="city">
      </fieldset>
      <fieldset>
        <legend class="must">Can you work here?</legend>
        <label><input type="radio" name="auth" value="yes"> Yes</label>
        <label><input type="radio" name="auth" value="no"> No</label>
      </fieldset>`);

    expect(
      snapshotOf(root, new ElementIds()).map(({ label, required }) => [label, required]),
    ).toEqual([
      ['Street', false],
      ['Line 2 (optional)', false],
      ['City', false],
      ['Can you work here?', true],
    ]);
  });

  it('leaves a question with no mark as it is, and an asterisk inside one where it is', () => {
    const root = page(`
      <label>Email <input name="email"></label>
      <label>Rate 4* hotels you have worked in <input name="hotels"></label>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { label: 'Email', required: false },
      { label: 'Rate 4* hotels you have worked in', required: false },
    ]);
  });

  it('asks a group of radio buttons the question set before it, when it has no legend', () => {
    const root = page(`
      <div class="field">
        <label>Will you need sponsorship? *</label>
        <div class="options">
          <label><input type="radio" name="sponsor" value="1"> Yes</label>
          <label><input type="radio" name="sponsor" value="0"> No</label>
        </div>
      </div>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { kind: 'choice', label: 'Will you need sponsorship?', required: true, value: '' },
    ]);
  });

  it('asks a fieldset’s radio buttons the question drawn before it, not a name that’s never drawn', () => {
    const root = page(`
      <p>Will you need sponsorship?</p>
      <fieldset aria-label="Are you authorised to work here?">
        <label><input type="radio" name="sponsor" value="1"> Yes</label>
        <label><input type="radio" name="sponsor" value="0"> No</label>
      </fieldset>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { kind: 'choice', label: 'Will you need sponsorship?' },
    ]);
  });

  it('reads a radio group of one as a lone box asked by its question, as Ashby asks a consent', () => {
    // The shape measured on a real Ashby form, in made-up words.
    const root = page(`
      <fieldset>
        <label for="q9">I understand my answers will be used as Practice Studio's privacy notice says.</label>
        <div><p><a href="https://example.com/privacy">Privacy notice</a></p></div>
        <div>
          <span><input type="radio" id="q9-0" name="q9"></span>
          <label for="q9-0">I have read and acknowledge Practice Studio's privacy notice.</label>
        </div>
      </fieldset>
      <fieldset>
        <legend>Do you hold a boat licence?</legend>
        <label><input type="radio" name="licence" value="yes"> Yes</label>
        <label><input type="radio" name="licence" value="no"> No</label>
      </fieldset>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      {
        kind: 'checkbox',
        label: "I understand my answers will be used as Practice Studio's privacy notice says.",
        hint: expect.stringContaining(
          "I have read and acknowledge Practice Studio's privacy notice.",
        ) as unknown,
        value: false,
        options: [],
      },
      // Two radios are still a choice between them.
      { kind: 'choice', label: 'Do you hold a boat licence?' },
    ]);
  });

  it('asks a file input with only its button’s hidden word for a label its group’s question', () => {
    // Greenhouse's newer form, as measured live, in made-up words.
    const root = page(`
      <div role="group" aria-labelledby="upload-label-resume">
        <div id="upload-label-resume">Resume/CV<span>*</span></div>
        <button type="button">Attach</button>
        <label class="hidden" for="resume" style="position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0)">Attach</label>
        <input id="resume" type="file" accept=".pdf" style="position: absolute; width: 1px; height: 1px; opacity: 0">
      </div>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { kind: 'file', label: 'Resume/CV', group: '', required: true },
    ]);
  });

  it('asks a file input its own group’s question, not the words of the button drawn beside it', () => {
    // Personio's, as measured live, in made-up words.
    const root = page(`
      <div role="group" aria-labelledby="cv">
        <div id="cv">CV<span aria-hidden="true">*</span></div>
        <div>
          <button type="button">Add file</button>
          <input type="file" style="display: none" aria-label="Upload CV">
        </div>
      </div>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { kind: 'file', label: 'CV', group: '', required: true },
    ]);
  });

  it('reads the files a site has moved beside a file input', () => {
    // Personio's list, then Teamtailor's, as measured live, in made-up words. In both the input is
    // a new one, for the next file.
    const remove = '<button aria-label="Remove">×</button>';
    const root = page(`
      <div role="group" aria-labelledby="papers">
        <div id="papers">Your papers</div>
        <div>
          <div role="list">
            <div role="listitem"><span>Sea chart, 2026.PDF</span>${remove}</div>
            <div role="listitem"><span>boat.licence.docx</span>${remove}</div>
          </div>
          <button type="button">Add file</button><input type="file" style="display: none">
        </div>
      </div>
      <div>
        <label for="resume">Upload resume</label>
        <div><span>Drop a file here</span><input type="file" id="resume"></div>
        <div>
          <b><a href="javascript:void(0)">alex-rivera.pdf</a></b>${remove}
          <input type="text" style="display: none">
        </div>
        <button type="button">Upload more</button>
      </div>`);

    expect(snapshotOf(root, new ElementIds()).map(({ value }) => value)).toEqual([
      ['Sea chart, 2026.PDF', 'boat.licence.docx'],
      ['alex-rivera.pdf'],
    ]);
  });

  it('takes no other words by a file input for a file', () => {
    const remove = '<button aria-label="Remove">×</button>';
    const upload = (beside: string) =>
      `<div>${beside}<div><button type="button">Add file</button><input type="file"></div></div>`;
    const root = page(`
      ${upload('')}
      ${upload(`<p>Accepted: .doc, .pdf${remove}</p><p><b>Accepted: .doc, .pdf</b>${remove}</p>`)}
      ${upload(`<p><b>papers/yours.pdf</b>${remove}</p><p><b>yours.pdf, please</b>${remove}</p>`)}
      ${upload('<p>yours.pdf</p>')}
      ${upload(`<p><a href="https://harbour.example/form"><b>Boat form.docx</b></a>${remove}</p>`)}
      ${upload(`<p style="display: none"><b>hidden.pdf</b>${remove}</p>`)}
      <section><p><b>whose.pdf</b>${remove}</p>${upload('')}${upload('')}</section>
      <form><p><b>notes.pdf</b>${remove}</p><input type="file"></form>`);

    expect(snapshotOf(root, new ElementIds()).map(({ value }) => value)).toEqual(
      Array.from({ length: 9 }, () => []),
    );
  });

  it('takes no file listed for another question, whose own input has gone', () => {
    // Greenhouse takes an input away once it has a file.
    const listed = '<div><p>alex-rivera.pdf</p><button aria-label="Remove">×</button></div>';
    const upload = '<div><button type="button">Attach</button><input type="file"></div>';
    const group = (id: string, inside: string) =>
      `<div role="group" aria-labelledby="${id}"><div id="${id}">${id}</div>${inside}</div>`;
    const root = page(`
      <section>${group('Resume', listed)}${group('Letter', upload)}</section>
      <div>
        <fieldset><legend>Resume</legend>${listed}</fieldset>
        <fieldset><legend>Letter</legend>${upload}</fieldset>
      </div>
      <section>
        <div><label for="gone">Resume</label>${listed}</div>
        <div><label for="letter">Letter</label><input type="file" id="letter"></div>
      </section>`);

    expect(snapshotOf(root, new ElementIds()).map(({ value }) => value)).toEqual([[], [], []]);
  });

  it('takes a file’s name for none it holds on a page with no button', () => {
    const root = page('<div><p>yours.pdf</p><input type="file"></div>');

    expect(snapshotOf(root, new ElementIds())).toMatchObject([{ value: [] }]);
  });

  it('reads the file a file input holds itself, however the site lists it', () => {
    const root = page(`
      <div><p><b>Sea ch….pdf</b><button>Remove</button></p><input type="file"></div>`);
    const chosen = new DataTransfer();
    chosen.items.add(new File([''], 'Sea chart.pdf'));
    const input = root.querySelector('input');
    if (input !== null) input.files = chosen.files;

    expect(snapshotOf(root, new ElementIds())).toMatchObject([{ value: ['Sea chart.pdf'] }]);
  });

  it('keeps the button’s words for a file input whose group asks for more, or draws no name', () => {
    const upload = (words: string) =>
      `<div><button type="button">${words}</button><input type="file" style="display: none"></div>`;
    const root = page(`
      <h2 id="papers">Your papers</h2>
      <div role="group" aria-labelledby="papers">
        ${upload('Upload your resume')}${upload('Upload sea charts')}
      </div>
      <div role="group" aria-labelledby="papers">
        <fieldset><legend>One more</legend>${upload('Upload a licence')}</fieldset>
      </div>
      <fieldset aria-labelledby="papers">${upload('Upload a map')}</fieldset>
      <div role="group" aria-label="File upload">${upload('Upload a photo')}</div>
      <div role="group">${upload('Upload a letter')}</div>`);

    expect(snapshotOf(root, new ElementIds()).map(({ label }) => label)).toEqual([
      'Upload your resume',
      'Upload sea charts',
      'Upload a licence',
      'Upload a map',
      'Upload a photo',
      'Upload a letter',
    ]);
  });

  it('keeps the button’s words where they say which file, whatever its group', () => {
    const upload = (group: string, words: string) => `
      <h2 id="${group}">${group}</h2>
      <div role="group" aria-labelledby="${group}">
        <button type="button">${words}</button><input type="file" style="display: none">
      </div>`;
    const root = page(
      upload('Documents', 'Upload your CV') +
        upload('Letters', 'Add a cover letter') +
        // The site reads this one to fill its own form: it's no place for their resume.
        upload('Resume', 'Autofill from resume'),
    );

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { label: 'Upload your CV', group: 'Documents' },
      { label: 'Add a cover letter', group: 'Letters' },
      { label: 'Autofill from resume', group: 'Resume' },
    ]);
  });

  it('keeps the words set before a file input that aren’t a button, whatever its group', () => {
    const root = page(`
      <h2 id="more">More about you</h2>
      <div role="group" aria-labelledby="more">
        <div><span>Boat licence</span><input type="file"></div>
      </div>
      <div role="group" aria-labelledby="more">
        <span>Sea chart</span><button type="button"><svg></svg></button><input type="file">
      </div>
      <h2 id="contact">Contact</h2>
      <div role="group" aria-labelledby="contact">
        <div><button type="button">Your phone</button><input name="phone"></div>
      </div>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { kind: 'file', label: 'Boat licence', group: 'More about you' },
      { kind: 'file', label: 'Sea chart', group: 'More about you' },
      { kind: 'text', label: 'Your phone', group: 'Contact' },
    ]);
  });

  it('takes no unnamed radio for a box, though each is a group of one', () => {
    const root = page(`
      <fieldset>
        <legend>Are you a veteran?</legend>
        <label><input type="radio"> Yes</label>
        <label><input type="radio"> No</label>
      </fieldset>`);

    expect(snapshotOf(root, new ElementIds()).map(({ kind }) => kind)).not.toContain('checkbox');
  });

  it('reads a yes or no asked as two buttons that say whether they’re pressed, as one choice', () => {
    // As Ashby asks one: a label that names nothing, two buttons, and a box that isn't drawn.
    const root = page(`
      <div>
        <label for="an-id-nothing-has">Will you need sponsorship?</label>
        <div>
          <button aria-pressed="false" data-option="yes">Yes</button>
          <button aria-pressed="true" data-option="no">No</button>
          <input type="checkbox" name="q1" tabindex="-1" style="display: none">
        </div>
      </div>
      <div><input id="after" placeholder="Phone"></div>`);

    const [field, after, ...more] = snapshotOf(root, new ElementIds());

    expect(more).toEqual([]);
    expect(field).toMatchObject({
      kind: 'choice',
      label: 'Will you need sponsorship?',
      value: 'No',
      locked: false,
    });
    expect(field?.options.map(({ label, value, chosen }) => [label, value, chosen])).toEqual([
      ['Yes', 'Yes', false],
      ['No', 'No', true],
    ]);
    expect(field?.options.every(({ id }) => id !== undefined)).toBe(true);
    // The buttons are a question of their own: the label isn't the next control's too.
    expect(after).toMatchObject({ kind: 'text', label: 'Phone' });
  });

  it('reads a yes or no by its question, not by the advice set between the question and its buttons', () => {
    // As a real Ashby form asks about sponsorship: the label, two points of advice, the buttons.
    const root = page(`
      <style>.must::after { content: '*'; }</style>
      <div>
        <label class="must" for="an-id-nothing-has">Will you need sponsorship to work here?</label>
        <div><ul><li>Say yes if you will need it later.</li><li>Say no only if you never will.</li></ul></div>
        <div>
          <button aria-pressed="false">Yes</button><button aria-pressed="false">No</button>
          <input type="checkbox" name="q1" tabindex="-1" style="display: none">
        </div>
      </div>
      <div>
        <label>About the role</label>
        <div>Can you start in May?</div>
        <div><button aria-pressed="false">Yes</button><button aria-pressed="false">No</button></div>
        <div>Can you travel?</div>
        <div><button aria-pressed="false">Yes</button><button aria-pressed="false">No</button></div>
      </div>`);

    expect(
      snapshotOf(root, new ElementIds()).map(({ label, required }) => [label, required]),
    ).toEqual([
      ['Will you need sponsorship to work here?', true],
      // A label over two questions is their section's title: each keeps its own nearer words.
      ['Can you start in May?', false],
      ['Can you travel?', false],
    ]);
  });

  it('takes no button for an answer that is alone, has no words, or is in a toolbar, a menu or a row of tabs', () => {
    const root = page(`
      <button aria-pressed="false">Show the password</button>
      <div role="toolbar">
        <button aria-pressed="false">Bold</button><button aria-pressed="true">Italic</button>
      </div>
      <div role="tablist">
        <button aria-pressed="true">Overview</button><button aria-pressed="false">Apply</button>
      </div>
      <div>
        <button aria-pressed="false"><svg></svg></button><button aria-pressed="false"><svg></svg></button>
      </div>
      <div><button>Back</button><button>Next</button></div>`);

    expect(snapshotOf(root, new ElementIds())).toEqual([]);
  });

  it('reads the boxes of a group that holds nothing else as one question, each box a choice', () => {
    // As Ashby writes "tick all that apply": a fieldset with no legend, a label for the
    // question, and boxes that each have a name of their own.
    const root = page(`
      <fieldset>
        <label>Which languages do you work in?</label>
        <div><input type="checkbox" id="en" name="English" checked><label for="en">English</label></div>
        <div><input type="checkbox" id="fr" name="French"><label for="fr">French</label></div>
        <div><input type="checkbox" id="sv" name="Swedish" checked><label for="sv">Swedish</label></div>
      </fieldset>`);

    const fields = snapshotOf(root, new ElementIds());

    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({
      kind: 'checkboxes',
      label: 'Which languages do you work in?',
      value: ['English', 'Swedish'],
    });
    expect(fields[0]?.options.map(({ label, value, chosen }) => [label, value, chosen])).toEqual([
      ['English', 'English', true],
      ['French', 'French', false],
      ['Swedish', 'Swedish', true],
    ]);
  });

  it('puts each box of such a group in one question, once, though some share a name and others don’t', () => {
    const root = page(`
      <fieldset>
        <legend>Where would you work?</legend>
        <label><input type="checkbox" name="where" value="acc"> Accra</label>
        <label><input type="checkbox" name="where" value="kum"> Kumasi</label>
        <label><input type="checkbox" name="remote"> Remote</label>
      </fieldset>`);

    const fields = snapshotOf(root, new ElementIds());

    expect(
      fields.map(({ kind, label, options }) => [kind, label, options.map((each) => each.label)]),
    ).toEqual([['checkboxes', 'Where would you work?', ['Accra', 'Kumasi', 'Remote']]]);
    // No box is two questions' choice, and no two questions share an ID.
    const ids = fields.flatMap(({ id, options }) => [id, ...options.map((each) => each.id)]);
    expect(new Set(ids).size).toBe(ids.length - 1);
  });

  it('counts only the boxes and controls a person can see when it reads a group', () => {
    const root = page(`
      <fieldset>
        <legend>One box showing</legend>
        <label><input type="checkbox" name="a"> Tell me about jobs</label>
        <label style="display: none"><input type="checkbox" name="b"> And about news</label>
      </fieldset>
      <fieldset>
        <legend>Which days?</legend>
        <label><input type="checkbox" name="mon"> Monday</label>
        <label><input type="checkbox" name="tue"> Tuesday</label>
        <input type="text" name="other" style="display: none">
      </fieldset>`);

    expect(
      snapshotOf(root, new ElementIds()).map(({ kind, label, options }) => [
        kind,
        label,
        options.length,
      ]),
    ).toEqual([
      // One box a person can see is a box, not a group of one.
      ['checkbox', 'Tell me about jobs', 0],
      // A control that isn't drawn asks nothing: the two boxes are the whole group.
      ['checkboxes', 'Which days?', 2],
    ]);
  });

  it('leaves boxes as questions of their own where a group asks other things too, has no question, or holds one box', () => {
    const root = page(`
      <fieldset>
        <legend>Keeping in touch</legend>
        <label><input type="checkbox" name="news"> Send me news</label>
        <label><input type="checkbox" name="jobs"> Send me jobs</label>
        <label>Email <input type="email" name="email"></label>
      </fieldset>
      <fieldset>
        <label><input type="checkbox" name="a"> Remote</label>
        <label><input type="checkbox" name="b"> On site</label>
      </fieldset>
      <fieldset>
        <legend>One thing</legend>
        <label><input type="checkbox" name="terms"> I agree</label>
      </fieldset>`);

    expect(snapshotOf(root, new ElementIds()).map(({ kind, label }) => [kind, label])).toEqual([
      ['checkbox', 'Send me news'],
      ['checkbox', 'Send me jobs'],
      ['email', 'Email'],
      ['checkbox', 'Remote'],
      ['checkbox', 'On site'],
      ['checkbox', 'I agree'],
    ]);
  });

  it('takes a box with no name beside a named group into it, where they share nothing else, as Lever’s “Custom” pronouns box', () => {
    // As Lever draws its pronouns: boxes named alike in a list, then "Custom", unnamed, which
    // opens a hidden box to write in.
    const root = page(`
      <div class="application-label">Pronouns</div>
      <ul>
        <li><label><input type="checkbox" name="pronouns" value="He/him"><span>He/him</span></label></li>
        <li><label><input type="checkbox" name="pronouns" value="She/her"><span>She/her</span></label></li>
        <li><label><input type="checkbox" name="pronouns" value="They/them"><span>They/them</span></label></li>
        <hr>
        <li><label><input type="checkbox" name="pronouns" value="Use name only"><span>Use name only</span></label></li>
        <hr>
        <li>
          <label><input type="checkbox" value="Custom"><span>Custom</span></label>
          <input type="text" name="pronouns" style="display:none" placeholder="Write here...">
        </li>
      </ul>`);

    const fields = snapshotOf(root, new ElementIds());

    expect(fields).toHaveLength(1);
    expect(fields[0]).toMatchObject({ kind: 'checkboxes', label: 'Pronouns' });
    expect(fields[0]?.options.map(({ label }) => label)).toEqual([
      'He/him',
      'She/her',
      'They/them',
      'Use name only',
      'Custom',
    ]);
  });

  it('takes a box with no name into the group when it comes first, once', () => {
    const root = page(`
      <div class="application-label">Pronouns</div>
      <ul>
        <li><label><input type="checkbox" value="Custom"><span>Custom</span></label></li>
        <li><label><input type="checkbox" name="pronouns" value="He/him"><span>He/him</span></label></li>
        <li><label><input type="checkbox" name="pronouns" value="She/her"><span>She/her</span></label></li>
      </ul>`);

    const fields = snapshotOf(root, new ElementIds());

    expect(fields.map(({ kind, label }) => [kind, label])).toEqual([['checkboxes', 'Pronouns']]);
    expect(fields[0]?.options.map(({ label }) => label)).toEqual(['Custom', 'He/him', 'She/her']);
  });

  it('takes a box with no name into a group one of whose named boxes isn’t drawn', () => {
    const root = page(`
      <div class="application-label">Pronouns</div>
      <ul>
        <li><label><input type="checkbox" name="pronouns" value="He/him"><span>He/him</span></label></li>
        <li><label><input type="checkbox" name="pronouns" value="She/her"><span>She/her</span></label></li>
        <li style="display:none"><label><input type="checkbox" name="pronouns" value="Xe/xem"><span>Xe/xem</span></label></li>
        <li><label><input type="checkbox" value="Custom"><span>Custom</span></label></li>
      </ul>`);

    const fields = snapshotOf(root, new ElementIds());

    expect(fields.map(({ kind, label }) => [kind, label])).toEqual([['checkboxes', 'Pronouns']]);
    expect(fields[0]?.options.map(({ label }) => label)).toEqual(['He/him', 'She/her', 'Custom']);
  });

  it('leaves a box with no name as its own question where what it shares with a group holds more', () => {
    const root = page(`
      <div>
        <label><input type="checkbox" name="where" value="acc"> Accra</label>
        <label><input type="checkbox" name="where" value="kum"> Kumasi</label>
        <label>Email <input type="email" name="email"></label>
        <label><input type="checkbox"> Send me news</label>
      </div>
      <div>
        <label><input type="checkbox" name="when" value="am"> Mornings</label>
        <label><input type="checkbox" name="when" value="pm"> Evenings</label>
        <label><input type="checkbox" name="other" value="we"> Weekends</label>
        <label><input type="checkbox"> Any time</label>
      </div>`);

    expect(snapshotOf(root, new ElementIds()).map(({ kind, label }) => [kind, label])).toEqual([
      ['checkboxes', ''],
      ['email', 'Email'],
      ['checkbox', 'Send me news'],
      ['checkboxes', ''],
      ['checkbox', 'Weekends'],
      ['checkbox', 'Any time'],
    ]);
  });

  it('reads a site’s radio buttons drawn around the browser’s own as one question', () => {
    // As Workable draws a yes or no: the browser's own can't be reached, and says nothing.
    const option = (value: string, words: string, chosen: boolean) => `
      <div role="radio" aria-labelledby="q w-${value}" aria-checked="${String(chosen)}" aria-required="true" tabindex="0">
        <label><input type="radio" name="q1" value="${value}" aria-hidden="true" tabindex="-1" style="opacity: 0">
          <span id="w-${value}">${words}</span></label>
      </div>`;
    const root = page(`
      <span id="q">Will you need sponsorship?</span>
      <fieldset role="radiogroup" aria-labelledby="q">
        ${option('true', 'YES', false)}${option('false', 'NO', true)}
      </fieldset>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      {
        kind: 'choice',
        label: 'Will you need sponsorship?',
        required: true,
        value: 'NO',
        options: [
          { label: 'YES', chosen: false },
          { label: 'NO', chosen: true },
        ],
      },
    ]);
  });

  it('reads custom controls by their roles and states', () => {
    const root = page(`
      <p id="notice-q">Notice period</p>
      <div role="radiogroup" aria-labelledby="notice-q" aria-required="true">
        <div role="radio" aria-checked="false" tabindex="0">None</div>
        <div role="radio" aria-checked="true" tabindex="-1">Two weeks</div>
      </div>
      <div role="switch" aria-checked="true" aria-label="Email me about new jobs" tabindex="0" style="width: 40px; height: 20px"></div>
      <p id="langs">Languages</p>
      <div role="listbox" aria-labelledby="langs" aria-multiselectable="true" tabindex="0">
        <div role="option" aria-selected="true">Dagbani</div><div role="option" aria-selected="false">Nzema</div>
      </div>
      <label for="city">City</label>
      <div role="combobox" aria-expanded="false"><input id="city" value="Tamale"></div>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      {
        kind: 'choice',
        label: 'Notice period',
        required: true,
        value: 'Two weeks',
        options: [
          { label: 'None', chosen: false },
          { label: 'Two weeks', chosen: true },
        ],
      },
      { kind: 'switch', label: 'Email me about new jobs', value: true },
      {
        kind: 'listbox',
        label: 'Languages',
        value: ['Dagbani'],
        options: [
          { label: 'Dagbani', chosen: true },
          { label: 'Nzema', chosen: false },
        ],
        limits: { multiple: true },
      },
      { kind: 'combobox', label: 'City', value: 'Tamale' },
    ]);
  });

  it('reads a radio button tied to its form from outside it, and one with no name', () => {
    const root = page(`
      <form id="apply"><label><input type="radio" name="shift" value="day"> Days</label></form>
      <label><input type="radio" name="shift" value="night" form="apply"> Nights</label>
      <label><input type="radio" name="alone" value="x" form="apply"> Only me</label>
      <label><input type="radio" value="nameless"> No name</label>`);

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { kind: 'choice', options: [{ label: 'Days' }, { label: 'Nights' }] },
      { kind: 'choice', options: [{ label: 'Only me' }] },
      {
        kind: 'choice',
        value: '',
        options: [{ label: 'No name', value: 'nameless', chosen: false }],
      },
    ]);
  });

  it('reads “required” off the hidden field a site’s own dropdown sends its choice in', () => {
    const dropdown = (label: string, sent: string) => `
      <div>
        <label><span>${label}</span><input role="combobox" readonly aria-haspopup="listbox"></label>
        ${sent}
      </div>`;
    const twin = '<input required tabindex="-1" aria-hidden="true" style="opacity: 0">';
    const root = page(`
      <form>
        ${dropdown('Harbour', twin)}
        ${dropdown('Pier', twin.replace('required', ''))}
        ${dropdown('Lock', '<label hidden>Which one? <input name="which" required></label>')}
        <div><label>Notes <input name="notes"></label>${twin}</div>
        <div><label>Town <input role="combobox"></label><label>Boat <input name="boat"></label>${twin}</div>
      </form>
      <form>${dropdown('Berth', '')}${twin}</form>`);

    expect(
      snapshotOf(root, new ElementIds()).map(({ label, required }) => [label, required]),
    ).toEqual([
      ['Harbour', true],
      ['Pier', false],
      // A question of its own that isn't shown yet.
      ['Lock', false],
      // Only a dropdown's, and only where the hidden field can be no other question's.
      ['Notes', false],
      ['Town', false],
      ['Boat', false],
      ['Berth', false],
    ]);
  });

  it('marks a field the person can’t change, and leaves the page as it was', () => {
    const root = page(`
      <label>Job id <input name="job" value="R-1042" readonly></label>
      <label>Start <input type="date" name="start" disabled></label>`);
    const before = root.innerHTML;

    expect(snapshotOf(root, new ElementIds())).toMatchObject([
      { kind: 'text', label: 'Job id', value: 'R-1042', locked: true },
      { kind: 'date', label: 'Start', locked: true },
    ]);
    expect(root.innerHTML).toBe(before);
  });
});
