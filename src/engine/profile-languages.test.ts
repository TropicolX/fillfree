import { describe, expect, it } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import { classify } from './classify';
import { DETAILS_ELSEWHERE } from './profile-languages';
import { ASKED_IN_OTHER_LANGUAGES } from './question-set-languages';

/* A person's own details, as forms in other languages ask for them. */

const field = (label: string, more: Partial<Field> = {}): Field => ({
  id: label,
  kind: 'text',
  label,
  group: '',
  hint: '',
  value: '',
  options: [],
  required: false,
  locked: false,
  limits: {},
  ...more,
});

/** What each box of a form is read as, by its label, among the others. */
const read = (...labels: readonly string[]) => {
  const form = labels.map((label) => field(label));
  return form.map((each) => classify(each, form).topic);
};

describe('a person’s details asked for in another language', () => {
  it('have a question in the set for every wording', () => {
    const unasked = DETAILS_ELSEWHERE.flatMap(([topic, wordings]) =>
      wordings
        .filter(
          (wording) =>
            !ASKED_IN_OTHER_LANGUAGES.some(
              ([asked, , of]) => of === topic && wording.test(asked.toLowerCase()),
            ),
        )
        .map((wording) => `${topic}: ${wording.source}`),
    );
    expect(unasked).toEqual([]);
  });

  it.each([
    ['First', 'Last'],
    ['Name', 'Surname'],
    ['Vorname', 'Name'],
    ['Prénom', 'Nom'],
    ['Nombre', 'Apellidos'],
    ['Nombre', 'Primer apellido'],
    ['Voor', 'Achter'],
    ['Voornaam', 'Naam'],
    ['Primeiro', 'Último'],
    ['Nome', 'Cognome'],
    ['Nome', 'Sobrenome'],
    ['Nome próprio', 'Apelido'],
    ['Första', 'Sista'],
    ['Første', 'Sidst'],
    ['Jméno', 'Příjmení'],
    ['První', 'Poslední'],
  ])('reads “%s” and “%s” beside each other as the two halves of a name', (first, last) => {
    expect(read(first, last)).toEqual(['first-name', 'last-name']);
    expect(read(`${last}*`, 'E-Mail', first)).toEqual(['last-name', 'email', 'first-name']);
  });

  it('reads one of them alone as the whole name where that’s what it can mean, else as nothing', () => {
    for (const whole of ['Name', 'Nom', 'Nombre', 'Nome', 'Naam', 'Namn', 'Navn', 'Jméno']) {
      expect([whole, ...read(whole, 'E-Mail')]).toEqual([whole, 'full-name', 'email']);
    }
    for (const half of ['First', 'Last', 'Voor', 'Primeiro', 'Sista', 'Apelido', 'Poslední']) {
      expect([half, ...read(half, 'E-Mail')]).toEqual([half, 'unknown', 'email']);
    }
  });

  it.each([
    'Notfallkontakt',
    'Référent',
    'Contacto de emergencia',
    'Contactpersoon',
    'Referências',
    'Contatto di emergenza',
    'Anhöriga',
    'Nødkontakt',
    'Suosittelija',
    'Osoba kontaktowa',
    'Kontaktní osoba',
  ])('are never put in for someone else, in a group “%s”', (group) => {
    const theirs = [
      field('Vorname', { group }),
      field('Nom', { group }),
      field('Teléfono', { group }),
      field('E-Mail', { group, kind: 'email' }),
    ];
    expect(theirs.map((each) => classify(each, theirs).topic)).toEqual(theirs.map(() => 'unknown'));
  });
});
