import { describe, expect, it } from 'vitest';
import type { Field, FieldOption } from '../page/snapshot/fields';
import { codeAlone, dialFit, fit, fitYesNo, holdsValue, plain, plainWords } from './fit';

const field = (more: Partial<Field> = {}): Field => ({
  id: 'e1',
  kind: 'text',
  label: '',
  group: '',
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
  ...more,
});

const options = (...labels: (string | [string, string])[]): FieldOption[] =>
  labels.map((each) => {
    const [label, value] = typeof each === 'string' ? [each, each] : each;
    return { label, value, chosen: false };
  });

describe('text as it’s compared', () => {
  it('has no case, no accents and no punctuation', () => {
    expect(plain('  Île-de-France ')).toBe('ile de france');
    expect(plain('Master’s')).toBe('master s');
  });

  it('writes out the letters that aren’t a plain letter with a mark, so two spellings compare', () => {
    expect(plain('Tromsø')).toBe(plain('Tromso'));
    expect(plain('Łódź')).toBe('lodz');
    expect(plain('Straße')).toBe('strasse');
    expect(plain('STRASSE')).toBe(plain('Straẞe'));
    expect(plain('Æbelø Œuvre')).toBe('aebelo oeuvre');
    expect(plain('Đakovo, Þingvellir, Diyarbakır')).toBe('dakovo thingvellir diyarbakir');
  });

  it('is the same however much of a text is in plain letters', () => {
    for (const text of [
      ...['  Night  Purser (Ystad), 2nd class ', 'C++/C# Diver_3', '~{Deck}|`hand`', '', ' - '],
      ...['Purser\u00a0II\tNight\ufeff', 'Löpare i Föhrhafen', 'Night\u2013Purser’s', 'Cook ½ ²'],
      ...['Straẞe, Æbelø', 'Λιμάνι\u0301', 'Cook\u0301 e\u0301', 'ﬁve ٣ ３', 'İzmir K', '\u0301'],
    ]) {
      // With a letter that no other is written for, none of the text is read as plain letters are.
      const [first, ...rest] = plain(`海 ${text}`).split(' ');
      expect(first, text).toBe('海');
      expect(plain(text), text).toBe(rest.join(' '));
    }
  });

  it('are the same words whether they’re in plain letters or not', () => {
    for (const text of [
      ...['Night Purser (Ystad), 2nd  class', 'C++/C# Diver_3', '', ' - ', 'Purser\u00a0II\tNight'],
      ...['Löpare i Föhrhafen', 'Night\u2013Purser', '航海士 Purser', 'Cook\u2003Baker', 'ß'],
    ]) {
      expect(plainWords(text)).toEqual(plain(text).split(' ').filter(Boolean));
    }
    expect(plainWords('Night Purser (Ystad), 2nd')).toEqual(['night', 'purser', 'ystad', '2nd']);
  });
});

describe('fitting a value to its field', () => {
  it('types the value into a text field, never cut short to fit', () => {
    expect(fit(field(), '  Fleet Planner ')).toEqual({
      kind: 'text',
      text: 'Fleet Planner',
      sure: true,
    });
    expect(fit(field({ kind: 'email' }), 'linnea.h@example.com')?.kind).toBe('text');
    expect(fit(field({ kind: 'longText' }), 'A line')?.kind).toBe('text');
    expect(fit(field({ limits: { maxLength: 5 } }), 'Fleet Planner')).toBeUndefined();
    expect(fit(field({ limits: { maxLength: 13 } }), 'Fleet Planner')?.kind).toBe('text');
  });

  it('fills nothing the person can’t change, or that isn’t words: locked, a password, a box', () => {
    expect(fit(field({ locked: true }), 'Fleet Planner')).toBeUndefined();
    expect(fit(field({ kind: 'password' }), 'anything')).toBeUndefined();
    expect(fit(field({ kind: 'file' }), 'resume.pdf')).toBeUndefined();
    expect(fit(field({ kind: 'checkbox' }), 'Yes')).toBeUndefined();
    expect(fit(field(), '   ')).toBeUndefined();
  });

  it('puts only a number in a number field', () => {
    expect(fit(field({ kind: 'number' }), '271')).toEqual({
      kind: 'text',
      text: '271',
      sure: true,
    });
    expect(fit(field({ kind: 'number' }), '2.5')?.kind).toBe('text');
    expect(fit(field({ kind: 'number' }), 'about five')).toBeUndefined();
    // An amount as a person writes one, and no two of them, nor one said in part.
    const amount = (said: string) => {
      const fitted = fit(field({ kind: 'number' }), said);
      return fitted?.kind === 'text' ? fitted.text : undefined;
    };
    expect(['45,000', '£45,000', '$ 1,045,000.50', '25.50 '].map(amount)).toEqual([
      ...['45000', '45000', '1045000.50', '25.50'],
    ]);
    expect(['₹12,00,000', '1,20,00,000', 'US$45,000', 'SEK 45,000'].map(amount)).toEqual([
      ...['1200000', '12000000', '45000', '45000'],
    ]);
    const notOne = [
      '£45,000 to £55,000',
      '45,00',
      '45k',
      '£45,000 a year',
      '45,0000',
      '€45.000',
      '12,00',
      'Sek 45',
      'ABC123',
    ];
    expect(notOne.filter((said) => amount(said) !== undefined)).toEqual([]);
    // Within the page's own limits, as numbers.
    const pay = field({ kind: 'number', limits: { min: '30000', max: '60000' } });
    expect([fit(pay, '£45,000')?.kind, fit(pay, '£75,000')?.kind]).toEqual(['text', undefined]);
    const upTo10 = field({ kind: 'number', limits: { min: '0', max: '10' } });
    expect(fit(upTo10, '9')?.kind).toBe('text');
    expect(fit(upTo10, '271')).toBeUndefined();
    expect(fit(upTo10, '-1')).toBeUndefined();
  });

  it('writes a date as a date field takes it, unsure of a day or month made up', () => {
    const date = field({ kind: 'date' });
    expect(fit(date, '2017-06-14')).toEqual({ kind: 'text', text: '2017-06-14', sure: true });
    expect(fit(date, '2017-06')).toEqual({ kind: 'text', text: '2017-06-01', sure: false });
    expect(fit(date, '2017')).toEqual({ kind: 'text', text: '2017-01-01', sure: false });
    expect(fit(date, 'last summer')).toBeUndefined();
    // A time, a week or a date with a time takes no date form.
    for (const inputType of ['time', 'week', 'datetime-local']) {
      expect(fit(field({ kind: 'date', limits: { inputType } }), '2017-06-14')).toBeUndefined();
    }
    // Outside the page's own limits, it doesn't fit.
    expect(
      fit(field({ kind: 'date', limits: { min: '2020-01-01' } }), '2017-06-14'),
    ).toBeUndefined();
    expect(fit(field({ kind: 'date', limits: { max: '2016-12-31' } }), '2017-06')).toBeUndefined();
  });

  it('writes a date into a box for words as its placeholder asks, unsure of a month or day made up', () => {
    const as = (format: string, value: string) =>
      fit(field({ limits: { format } }), value) as { text: string; sure: boolean };

    expect(as('MM/YYYY', '2021-04')).toMatchObject({ text: '04/2021', sure: true });
    expect(as('MM/YYYY', '2021')).toMatchObject({ text: '01/2021', sure: false });
    expect(as('DD/MM/YYYY', '2021-04-09')).toMatchObject({ text: '09/04/2021', sure: true });
    expect(as('MM/DD/YYYY', '2021-04')).toMatchObject({ text: '04/01/2021', sure: false });
    expect(as('YYYY-MM', '2021-04-09')).toMatchObject({ text: '2021-04', sure: true });
    expect(as('MM/YY', '2021-04')).toMatchObject({ text: '04/21', sure: true });
    // Words that aren't such a date go in as they are.
    expect(as('MM/YYYY', 'Since spring')).toMatchObject({ text: 'Since spring', sure: true });
    // And it still fits the box: never cut short.
    expect(fit(field({ limits: { format: 'MM/YYYY', maxLength: 5 } }), '2021-04')).toBeUndefined();
  });

  it('writes a date into a date picker’s box for words as the picker writes one, never as words', () => {
    const picker = field({ kind: 'date', limits: { inputType: 'text', format: 'MM/DD/YYYY' } });
    expect(fit(picker, '2027-01-15')).toEqual({ kind: 'text', text: '01/15/2027', sure: true });
    expect(fit(picker, '2027-01')).toEqual({ kind: 'text', text: '01/01/2027', sure: false });
    // Words the picker can't read as a day aren't typed: it would drop them.
    expect(fit(picker, 'In a month')).toBeUndefined();
    // The browser's own date field takes its own form, whatever its placeholder says.
    const native = field({ kind: 'date', limits: { inputType: 'date', format: 'MM/DD/YYYY' } });
    expect(fit(native, '2027-01-15')).toEqual({ kind: 'text', text: '2027-01-15', sure: true });
  });

  it('writes a month as a month field takes it', () => {
    const month = field({ kind: 'month' });
    expect(fit(month, '2017-06')).toEqual({ kind: 'text', text: '2017-06', sure: true });
    expect(fit(month, '2017-06-14')).toEqual({ kind: 'text', text: '2017-06', sure: true });
    expect(fit(month, '2017')).toEqual({ kind: 'text', text: '2017-01', sure: false });
  });

  it('picks a list’s degree by what it means where no option says its words', () => {
    const degrees = field({
      kind: 'select',
      options: options('Select…', "Associate's", "Bachelor's (Hons)", "Master's (Taught)"),
    });

    expect(fit(degrees, 'B.A.')).toMatchObject({
      kind: 'option',
      option: { label: "Bachelor's (Hons)" },
    });
    expect(fit(degrees, 'Ph.D.')).toBeUndefined();
  });

  it('picks the option the value names, by its words or its value', () => {
    const degree = field({
      kind: 'select',
      options: options(['Select…', ''], 'Diploma', 'LICENTIATE', ['Master’s', 'masters']),
    });
    expect(fit(degree, 'Licentiate')).toEqual({
      kind: 'option',
      option: { label: 'LICENTIATE', value: 'LICENTIATE', chosen: false },
      sure: true,
    });
    expect(fit(degree, 'masters')).toMatchObject({ option: { label: 'Master’s' } });
    // A town a list spells in plain letters is the one a resume spells in its own.
    const town = field({ kind: 'select', options: options('Tromso', 'Trondheim') });
    expect(fit(town, 'Tromsø')).toMatchObject({ option: { label: 'Tromso' } });
    expect(fit(degree, 'Doctorate')).toBeUndefined();
    // A placeholder is never the answer.
    expect(fit(degree, 'Select')).toBeUndefined();
  });

  it('picks a country by its code, whatever the list calls it', () => {
    const country = field({
      kind: 'select',
      options: options(['Choose a country', ''], ['United Kingdom', 'GB'], ['Sverige', 'SE']),
    });
    expect(fit(country, 'UK')).toMatchObject({ option: { value: 'GB' } });
    expect(fit(country, 'Great Britain')).toMatchObject({ option: { value: 'GB' } });
    expect(fit(country, 'Sweden')).toMatchObject({ option: { value: 'SE' } });
    expect(fit(country, 'Norway')).toBeUndefined();
  });

  it('gives a typeahead the words to type, its list showing only once typed into', () => {
    expect(fit(field({ kind: 'combobox' }), 'Sweden')).toEqual({
      kind: 'text',
      text: 'Sweden',
      sure: true,
    });
    // One that shows its options already is picked from like any list.
    expect(
      fit(field({ kind: 'combobox', options: options('Norway', 'Sweden') }), 'Sweden'),
    ).toMatchObject({ kind: 'option', option: { label: 'Sweden' } });
  });

  it('picks a radio button by its own option, with its ID', () => {
    const asked = field({
      kind: 'choice',
      options: [
        { id: 'e2', label: 'Diploma', value: 'd', chosen: false },
        { id: 'e3', label: 'Licentiate', value: 'l', chosen: false },
      ],
    });
    expect(fit(asked, 'licentiate')).toMatchObject({ option: { id: 'e3' }, sure: true });
  });
});

describe('fitting a phone’s calling code to its field', () => {
  const codes = (...labels: string[]) => field({ kind: 'select', options: options(...labels) });
  const chosen = (fitted: ReturnType<typeof dialFit>) =>
    fitted?.kind === 'option' ? fitted.option.label : fitted;

  it('chooses the option that says the code, however the list writes it', () => {
    expect(chosen(dialFit(codes('Norway (+47)', 'Sweden (+46)', 'Kenya (+254)'), '+46'))).toBe(
      'Sweden (+46)',
    );
    expect(chosen(dialFit(codes('+47', '+46', '+1'), '+1'))).toBe('+1');
    // "+3" isn't the start of "+375".
    expect(dialFit(codes('Belarus (+375)', 'Brazil (+55)'), '+3')).toBeUndefined();
  });

  it('takes the country it’s for where two options share the code, and none without it', () => {
    const both = codes('Canada (+1)', 'Norway (+47)', 'United States (+1)');
    expect(chosen(dialFit(both, '+1', 'United States'))).toBe('United States (+1)');
    expect(chosen(dialFit(both, '+1', 'Canada'))).toBe('Canada (+1)');
    expect(dialFit(both, '+1')).toBeUndefined();
    expect(dialFit(codes('Norway (+47)'), '+1')).toBeUndefined();
  });

  it('types the code into a box for words', () => {
    expect(dialFit(field(), '+46')).toMatchObject({ kind: 'text', text: '+46' });
  });
});

describe('a phone’s box that starts on a calling code', () => {
  const phone = (value: string, more: Partial<Field> = {}) =>
    field({ kind: 'tel', label: 'Phone number', value, ...more });

  it('holds nothing yet: the number is still to come', () => {
    for (const value of ['+47', '+1', ' +358 ']) {
      expect([value, holdsValue(phone(value))]).toEqual([value, false]);
      expect(codeAlone(phone(value))).toBe(value.trim());
    }
    for (const label of [
      'Phone (with country code)',
      'Phone number, including the code',
      'Telefonnummer mit Ländervorwahl',
      'Numéro de téléphone (avec indicatif)',
      'Teléfono (con código de país)',
    ]) {
      expect([label, holdsValue(phone('+47', { label }))]).toEqual([label, false]);
    }
  });

  it('holds a number once it has more than the code', () => {
    for (const value of ['+47 9', '+4791234567', '91234567', '47']) {
      expect([value, holdsValue(phone(value))]).toEqual([value, true]);
    }
  });

  it('holds its answer where the code itself is what it asks for, or it’s no phone’s', () => {
    for (const label of [
      'Phone country code',
      'Phone number country code',
      'Country code for your phone number',
      'Country code, to go with your number',
      'Phone prefix',
      'Préfixe',
      'Ländervorwahl',
      'Indicatif',
      'Prefijo telefónico',
      'Código de país',
      'Codice paese',
      'Landskod',
    ]) {
      expect([label, holdsValue(phone('+47', { label }))]).toEqual([label, true]);
    }
    const named = phone('+47', { limits: { autocomplete: 'section-1 tel-country-code' } });
    expect(holdsValue(named)).toBe(true);
    expect(holdsValue(field({ label: 'Tide', value: '+47' }))).toBe(true);
  });

  it('takes a number with its country’s code, and none that leaves the country unsaid', () => {
    expect(fit(phone('+47'), '+44 7700 900123')).toMatchObject({ text: '+44 7700 900123' });
    // As a resume often writes it.
    expect(fit(phone('+47'), '(+44) 7700 900123')).toMatchObject({ text: '(+44) 7700 900123' });
    expect(fit(phone('+47'), '07700 900123')).toBeUndefined();
    expect(fit(phone('+47'), '(07700) 900123')).toBeUndefined();
    // Nothing of the site's is in the way in an empty box.
    expect(fit(phone(''), '07700 900123')).toMatchObject({ text: '07700 900123' });
  });
});

describe('fitting a yes or a no to its field', () => {
  it('picks the one option that starts with it', () => {
    const asked = field({
      kind: 'choice',
      options: [
        { id: 'e2', label: 'Yes, I am authorized', value: '1', chosen: false },
        { id: 'e3', label: 'No, I will need sponsorship', value: '0', chosen: false },
      ],
    });
    expect(fitYesNo(asked, true)).toMatchObject({ option: { id: 'e2' }, sure: true });
    expect(fitYesNo(asked, false)).toMatchObject({ option: { id: 'e3' }, sure: true });
    const listed = field({
      kind: 'select',
      options: options(['Select…', ''], 'Yes', 'No', 'N/A'),
    });
    expect(fitYesNo(listed, false)).toMatchObject({ option: { label: 'No' } });
    // A letter alone is the word; "N/A" isn't a no.
    expect(fitYesNo(field({ kind: 'select', options: options('Y', 'N') }), false)).toMatchObject({
      option: { label: 'N' },
    });
  });

  it('writes the word in a text field, or its letter where only that fits', () => {
    expect(fitYesNo(field({ limits: { maxLength: 1 } }), true)).toEqual({
      kind: 'text',
      text: 'Y',
      sure: true,
    });
    expect(fitYesNo(field({ limits: { maxLength: 2 } }), false)).toMatchObject({ text: 'No' });
    expect(fitYesNo(field(), true)).toEqual({ kind: 'text', text: 'Yes', sure: true });
    expect(fitYesNo(field({ kind: 'longText' }), false)).toEqual({
      kind: 'text',
      text: 'No',
      sure: true,
    });
  });

  it('leaves it to the person when the list can’t say it once, or the field isn’t for it', () => {
    // "Not" doesn't start with "no", and two options start with "yes".
    const unclear = field({
      kind: 'select',
      options: options('Yes, now', 'Yes, later', 'Not applicable'),
    });
    expect(fitYesNo(unclear, true)).toBeUndefined();
    expect(fitYesNo(unclear, false)).toBeUndefined();
    expect(fitYesNo(field({ kind: 'checkbox' }), true)).toBeUndefined();
    expect(fitYesNo(field({ locked: true }), true)).toBeUndefined();
    // A text field with no room even for a letter.
    expect(fitYesNo(field({ limits: { maxLength: 0 } }), true)).toBeUndefined();
  });
});
