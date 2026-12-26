import { describe, expect, it } from 'vitest';
import type { Field } from '../page/snapshot/fields';
import { classify } from './classify';
import { DETAILS_ELSEWHERE, ENTRY_ELSEWHERE, SOMEONE_ELSEWHERE } from './profile-languages';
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
    // One word for the name, beside the surname's own.
    ['Name', 'Nachname'],
    ['Name', 'Last name'],
    ['Nom', 'Nom de famille'],
    ['Naam', 'Achternaam'],
    ['Namn', 'Efternamn'],
    ['Navn', 'Etternavn'],
    ['Navn', 'Efternavn'],
    ['Nimi', 'Sukunimi'],
    // And beside the first name's.
    ['First name', 'Name'],
    ['Förnamn', 'Namn'],
    ['Primeiro nome', 'Apelido'],
    ['Nome', 'Apelido'],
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

  it('reads one word for the name as all of it where both halves are asked for too', () => {
    expect(read('Namn', 'Förnamn', 'Efternamn')).toEqual(['full-name', 'first-name', 'last-name']);
  });

  it('reads “Apelido” as a nickname, not theirs to fill, where the surname is asked for too', () => {
    expect(read('Nome', 'Sobrenome', 'Apelido')).toEqual(['first-name', 'last-name', 'unknown']);
    expect(read('Primeiro nome', 'Último nome', 'Apelido').at(-1)).toBe('unknown');
  });

  it('reads the first of two surnames as the surname only with no box for the second', () => {
    expect(read('Primer apellido')).toEqual(['last-name']);
    expect(read('Nombre', 'Primer apellido', 'Segundo apellido').slice(1)).toEqual([
      'unknown',
      'unknown',
    ]);
  });

  it('tells half a name only by a box in its own group, as someone else’s name has one of its own', () => {
    const form = [
      field('Name'),
      field('Vorname', { group: 'Bürge' }),
      field('Name', { group: 'Bürge' }),
    ];
    expect(form.map((each) => classify(each, form).topic)).toEqual([
      'full-name',
      'first-name',
      'last-name',
    ]);
  });

  it.each([
    'Berufserfahrung 1',
    '2. Berufserfahrung',
    'Letzter Arbeitgeber',
    'Ausbildung',
    'Expérience professionnelle 1',
    'Formation 2',
    'Experiencia laboral 1',
    'Educación',
    'Werkervaring 1',
    'Opleiding #2',
    'Experiência profissional 1',
    'Formação acadêmica',
    'Esperienza lavorativa 1',
    'Istruzione',
    'Arbetslivserfarenhet 1',
    'Utbildning (1)',
    'Arbeidserfaring',
    'Uddannelse 1',
    'Nåværende arbeidsgiver',
    'Formación académica',
    'Työkokemus 1',
    'Doświadczenie zawodowe 1',
    'Pracovní zkušenosti 1',
  ])('are never put in for a job or a school of theirs, in a group “%s”', (group) => {
    const its = [
      field('Ort', { group }),
      field('Lieu', { group }),
      field('City', { group }),
      field('Name', { group }),
      field('Telefon', { group, kind: 'tel' }),
    ];
    expect(its.map((each) => classify(each, its).topic)).toEqual(its.map(() => 'unknown'));
  });

  it('are still theirs in a group that only has a word of a job’s or a school’s in its name', () => {
    for (const group of ['Kontakt für die Ausbildung', 'Ausbildung bei uns']) {
      expect(ENTRY_ELSEWHERE.test(group.toLowerCase())).toBe(false);
      expect(classify(field('Ort', { group })).topic).toBe('city');
    }
  });

  it.each([
    'Notfallkontakt',
    'Empfohlen durch',
    'Ehepartner',
    'Vorgesetzte Person',
    'Personne à prévenir',
    'Conjoint',
    'Coopté par',
    'Recommandé par',
    'Qui vous a recommandé ?',
    'Supérieur hiérarchique',
    'Nombre de un familiar',
    'Recomendada por',
    '¿Quién te recomendó?',
    'Cónyuge',
    'Leidinggevende',
    'Contato de um familiar',
    'Quem te indicou?',
    'Cônjuge',
    'Coniuge',
    'Närmaste chef',
    'Anbefalet af',
    'Anbefalt av',
    'Nærmeste leder',
    'Puoliso',
    'Małżonek',
    'Przełożony',
    'Kdo vás doporučil?',
    'Doporučení',
    'Nadřízený',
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

  it.each([
    'CV (recommandé)',
    'Teléfono (recomendado)',
    'Motivační dopis (doporučeno)',
    'What are you most familiar with?',
    'Travailler conjointement',
    'Referenznummer',
    'Référentiel',
  ])('aren’t anyone else’s in “%s”', (words) => {
    expect(SOMEONE_ELSEWHERE.test(words.toLowerCase())).toBe(false);
  });
});
